import { buildApp } from "../../src/app.js";
import { CryptoSignupNetworkService } from "../../src/infrastructure/security/crypto-signup-network.service.js";

vi.mock("../../src/config/env.js", async (importOriginal) => {
  const original = await importOriginal<
    typeof import("../../src/config/env.js")
  >();

  return {
    env: {
      ...original.env,
      corsOrigins: ["http://localhost:5173"],
      authRateLimitStore: "memory",
      catalogMode: "remote",
      signupNetworkSecret: "1a".repeat(32),
    },
  };
});

//Проверяет уникальность аккаунтов в изолированной базе PostgreSQL.

import { randomBytes, randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { createDatabase } from "../../src/infrastructure/database/postgres.connection.js";
import { createAuthRepository } from "../../src/infrastructure/repositories/auth.repository.js";
import { AccountAlreadyExistsError } from "../../src/application/errors/account-already-exists.error.js";

//Разрешает подключение только к выделенной тестовой базе.
function getTestDatabaseUrl(): string {
  const databaseUrl = process.env.TEST_AUTH_DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("TEST_AUTH_DATABASE_URL is required");
  }

  const url = new URL(databaseUrl);

  if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "15436" ||
    url.pathname !== "/liner_auth_test"
  ) {
    throw new Error(
      "Only the isolated auth test database is allowed",
    );
  }

  return databaseUrl;
}

//Создаёт необходимые таблицы исключительно в тестовой базе.
async function initializeAuthSchema(
  sql: ReturnType<typeof createDatabase>["sql"],
): Promise<void> {
  await sql`CREATE SCHEMA IF NOT EXISTS account`;

  await sql`
    CREATE TABLE IF NOT EXISTS account.signup_networks (
      network_hash text PRIMARY KEY,
      blocked_until timestamptz NOT NULL
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS account.users (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      email text NOT NULL,
      email_normalized text NOT NULL,
      password_hash text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      username text,
      display_name text,
      avatar_url text,
      banner_url text,
      avatar_animated boolean NOT NULL DEFAULT false,
      banner_animated boolean NOT NULL DEFAULT false,
      avatar_frame text,
      show_activity boolean NOT NULL DEFAULT true,
      show_history boolean NOT NULL DEFAULT true,
      password_changed_at timestamptz,
      last_ip text,
      signup_network text
    )
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS
      users_email_normalized_unique
    ON account.users (email_normalized)
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS
      users_username_unique
    ON account.users (username)
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS account.profiles (
      user_id uuid PRIMARY KEY
        REFERENCES account.users(id) ON DELETE CASCADE,
      layout jsonb,
      revision integer NOT NULL DEFAULT 0,
      bio text,
      name_font text,
      telegram_handle text,
      updated_at timestamptz NOT NULL DEFAULT now(),
      theme_primary text,
      theme_accent text
    )
  `;
}

//Формирует независимые данные для каждого теста.
function createTestInput() {
  const suffix = randomUUID()
    .replaceAll("-", "")
    .slice(0, 12);

  return {
    email: `${suffix}@example.com`,
    username: `user_${suffix}`,
    displayName: "Test User",
    passwordHash: "test-password-hash",
    signupNetwork: randomBytes(32).toString("hex"),
  };
}

describe.skipIf(
  process.env.RUN_POSTGRES_AUTH_TEST !== "1",
)("Account uniqueness with PostgreSQL", () => {
  let connection: ReturnType<typeof createDatabase>;

  beforeAll(async () => {
    connection = createDatabase(getTestDatabaseUrl());
    await initializeAuthSchema(connection.sql);
  });

  afterAll(async () => {
    await connection?.sql.end();
  });

  it("creates an account and related profile", async () => {
    const input = createTestInput();

    const repository = createAuthRepository(connection.db);

    const userId = await repository.createAccount(input);

    const [row] = await connection.sql`
      SELECT
        u.email_normalized,
        u.username,
        p.user_id AS profile_user_id
      FROM account.users u
      JOIN account.profiles p ON p.user_id = u.id
      WHERE u.id = ${userId}
    `;

    expect(row).toMatchObject({
      email_normalized: input.email,
      username: input.username,
      profile_user_id: userId,
    });
  });

  it("rejects duplicated normalized email", async () => {
    const input = createTestInput();

    const repository = createAuthRepository(connection.db);

    await repository.createAccount(input);

    await expect(
      repository.createAccount({
        ...input,
        signupNetwork: randomBytes(32).toString("hex"),
        email: input.email.toUpperCase(),
        username: `${input.username}_2`,
      }),
    ).rejects.toBeInstanceOf(AccountAlreadyExistsError);
  });

  it("rejects duplicated username", async () => {
    const input = createTestInput();

    const repository = createAuthRepository(connection.db);

    await repository.createAccount(input);

    await expect(
      repository.createAccount({
        ...input,
        signupNetwork: randomBytes(32).toString("hex"),
        email: `another_${input.email}`,
      }),
    ).rejects.toBeInstanceOf(AccountAlreadyExistsError);
  });

  it("rejects conflicts with a legacy username", async () => {
    const input = createTestInput();
    const legacyEmail = `legacy_${input.email}`;

    //Имитирует аккаунт, созданный до введения нормализации.
    await connection.sql`
      INSERT INTO account.users (
        email,
        email_normalized,
        username,
        display_name
      )
      VALUES (
        ${legacyEmail},
        ${legacyEmail},
        ${` ${input.username.toUpperCase()} `},
        'Legacy User'
      )
    `;

    const repository = createAuthRepository(connection.db);

    await expect(
      repository.createAccount(input),
    ).rejects.toBeInstanceOf(AccountAlreadyExistsError);

    const [row] = await connection.sql`
      SELECT count(*)::integer AS count
      FROM account.users
      WHERE email_normalized = ${input.email}
    `;

    expect(row?.count).toBe(0);
  });

  it.each(["email", "username"] as const)(
    "rejects concurrent registrations with the same %s",
    async (field) => {
      const firstInput = createTestInput();
      const secondInput = createTestInput();

      if (field === "email") {
        secondInput.email = firstInput.email.toUpperCase();
      } else {
        secondInput.username = firstInput.username;
      }

      //Использует независимое подключение к PostgreSQL.
      const secondConnection = createDatabase(
        getTestDatabaseUrl(),
      );

      try {
        const firstRepository = createAuthRepository(
          connection.db,
        );

        const secondRepository = createAuthRepository(
          secondConnection.db,
        );

        //Одновременно запускает две регистрации.
        const results = await Promise.allSettled([
          firstRepository.createAccount(firstInput),
          secondRepository.createAccount(secondInput),
        ]);

        const successful = results.filter(
          (result) => result.status === "fulfilled",
        );

        const rejected = results.filter(
          (result) => result.status === "rejected",
        );

        expect(successful).toHaveLength(1);
        expect(rejected).toHaveLength(1);

        expect(rejected[0]?.reason).toBeInstanceOf(
          AccountAlreadyExistsError,
        );

        //Проверяет отсутствие дубликатов и наличие профиля.
        const rows = await connection.sql`
        SELECT
          u.id,
          p.user_id AS profile_user_id
        FROM account.users u
        LEFT JOIN account.profiles p ON p.user_id = u.id
        WHERE u.email_normalized IN (
          ${firstInput.email.toLowerCase()},
          ${secondInput.email.toLowerCase()}
        )
        OR u.username IN (
          ${firstInput.username},
          ${secondInput.username}
        )
      `;

        expect(rows).toHaveLength(1);

        expect(rows[0]).toMatchObject({
          id: successful[0]?.value,
          profile_user_id: successful[0]?.value,
        });
      } finally {
        await secondConnection.sql.end();
      }
    },
  );

  it("rolls back account creation when profile creation fails", async () => {
    const input = createTestInput();

    const repository = createAuthRepository(connection.db);

    //Временно запрещает создание новых профилей в тестовой базе.
    await connection.sql`
    ALTER TABLE account.profiles
    ADD CONSTRAINT test_reject_profile_insert
    CHECK (false) NOT VALID
  `;

    try {
      await expect(
        repository.createAccount(input),
      ).rejects.toMatchObject({
        cause: {
          code: "23514",
        },
      });

      //Проверяет, что создание аккаунта было отменено.
      const users = await connection.sql`
      SELECT id
      FROM account.users
      WHERE email_normalized = ${input.email}
         OR username = ${input.username}
    `;

      expect(users).toHaveLength(0);

      const reservations = await connection.sql`
        SELECT network_hash
        FROM account.signup_networks
        WHERE network_hash = ${input.signupNetwork}
      `;

      expect(reservations).toHaveLength(0);
    } finally {
      //Восстанавливает структуру тестовой таблицы.
      await connection.sql`
      ALTER TABLE account.profiles
      DROP CONSTRAINT test_reject_profile_insert
    `;
    }

    //Подтверждает возможность повторной регистрации после отката.
    const userId = await repository.createAccount(input);

    const [row] = await connection.sql`
    SELECT
      u.id,
      p.user_id AS profile_user_id
    FROM account.users u
    JOIN account.profiles p ON p.user_id = u.id
    WHERE u.id = ${userId}
  `;

    expect(row).toMatchObject({
      id: userId,
      profile_user_id: userId,
    });
  });


  it("reserves the network and rejects repeated registration", async () => {
    const repository = createAuthRepository(connection.db);
    const first = createTestInput();
    const userId = await repository.createAccount(first);

    const [row] = await connection.sql`
      SELECT
        u.signup_network,
        s.blocked_until::text,
        s.blocked_until >
          clock_timestamp() + interval '719 hours 59 minutes'
          AS valid_ttl
      FROM account.users u
      JOIN account.signup_networks s
        ON s.network_hash = u.signup_network
      WHERE u.id = ${userId}
    `;

    expect(row).toMatchObject({
      signup_network: first.signupNetwork,
      valid_ttl: true,
    });

    await expect(
      repository.createAccount({
        ...createTestInput(),
        signupNetwork: first.signupNetwork,
      }),
    ).rejects.toMatchObject({
      code: "SIGNUP_NETWORK_LIMITED",
    });

    const [unchanged] = await connection.sql`
      SELECT blocked_until::text
      FROM account.signup_networks
      WHERE network_hash = ${first.signupNetwork}
    `;

    expect(unchanged?.blocked_until).toBe(row?.blocked_until);
  });

  it("preserves the restriction after account deletion", async () => {
    const repository = createAuthRepository(connection.db);
    const first = createTestInput();
    const userId = await repository.createAccount(first);

    await connection.sql`
      DELETE FROM account.users
      WHERE id = ${userId}
    `;

    await expect(
      repository.createAccount({
        ...createTestInput(),
        signupNetwork: first.signupNetwork,
      }),
    ).rejects.toMatchObject({
      code: "SIGNUP_NETWORK_LIMITED",
    });
  });

  it("allows registration after expiration", async () => {
    const repository = createAuthRepository(connection.db);
    const first = createTestInput();

    await repository.createAccount(first);

    await connection.sql`
      UPDATE account.signup_networks
      SET blocked_until = clock_timestamp() - interval '1 second'
      WHERE network_hash = ${first.signupNetwork}
    `;

    const userId = await repository.createAccount({
      ...createTestInput(),
      signupNetwork: first.signupNetwork,
    });

    expect(userId).toEqual(expect.any(String));

    const [row] = await connection.sql`
      SELECT blocked_until >
        clock_timestamp() + interval '719 hours 59 minutes'
        AS valid_ttl
      FROM account.signup_networks
      WHERE network_hash = ${first.signupNetwork}
    `;

    expect(row?.valid_ttl).toBe(true);
  });

  it.each(["new", "expired"] as const)(
    "prevents concurrent registration on a %s network",
    async (state) => {
      const first = createTestInput();
      const second = {
        ...createTestInput(),
        signupNetwork: first.signupNetwork,
      };

      if (state === "expired") {
        await connection.sql`
          INSERT INTO account.signup_networks (
            network_hash,
            blocked_until
          )
          VALUES (
            ${first.signupNetwork},
            clock_timestamp() - interval '1 second'
          )
        `;
      }

      const secondConnection = createDatabase(
        getTestDatabaseUrl(),
      );

      try {
        const firstRepository = createAuthRepository(connection.db);
        const secondRepository = createAuthRepository(
          secondConnection.db,
        );

        const results = await Promise.allSettled([
          firstRepository.createAccount(first),
          secondRepository.createAccount(second),
        ]);

        const successful = results.filter(
          (result) => result.status === "fulfilled",
        );

        const rejected = results.filter(
          (result) => result.status === "rejected",
        );

        expect(successful).toHaveLength(1);
        expect(rejected).toHaveLength(1);

        expect(rejected[0]?.reason).toMatchObject({
          code: "SIGNUP_NETWORK_LIMITED",
        });

        const [row] = await connection.sql`
          SELECT count(*)::integer AS count
          FROM account.users
          WHERE signup_network = ${first.signupNetwork}
        `;

        expect(row?.count).toBe(1);
      } finally {
        await secondConnection.sql.end();
      }
    },
  );

  it("allows registrations from different networks", async () => {
    const repository = createAuthRepository(connection.db);

    const first = createTestInput();
    const second = createTestInput();

    const firstUserId = await repository.createAccount(first);
    const secondUserId = await repository.createAccount(second);

    expect(firstUserId).not.toBe(secondUserId);
  });



  it.each(["IPv4", "IPv6"] as const)(
    "enforces network restrictions through HTTP for %s",
    async (family) => {
      const bytes = randomBytes(3);
      const a = bytes.readUInt8(0);
      const b = bytes.readUInt8(1);
      const c = bytes.readUInt8(2);

      const hex = (value: number) =>
        value.toString(16).padStart(2, "0");

      const ipv6Prefix = `${hex(a)}${hex(b)}`;

      const addresses = family === "IPv4"
        ? [
            `10.${a}.${b}.1`,
            `10.${a}.${b}.2`,
            `10.${a}.${(b + 1) % 256}.1`,
          ]
        : [
            `2001:db8:${ipv6Prefix}:${hex(c)}00::1`,
            `2001:db8:${ipv6Prefix}:${hex(c)}ff::2`,
            `2001:db8:${ipv6Prefix}:${hex((c + 1) % 256)}00::1`,
          ];

      const [firstIp, sameNetworkIp, otherNetworkIp] =
        addresses as [string, string, string];

      const secondConnection = createDatabase(
        getTestDatabaseUrl(),
      );

      const firstApp = buildApp(
        { trustProxy: false },
        { database: connection.db },
      );

      const secondApp = buildApp(
        { trustProxy: false },
        { database: secondConnection.db },
      );

      const hasher = new CryptoSignupNetworkService(
        "1a".repeat(32),
      );

      function register(
        app: typeof firstApp,
        remoteAddress: string,
      ) {
        const input = createTestInput();

        return app.inject({
          method: "POST",
          url: "/auth/register",
          remoteAddress,
          headers: {
            origin: "http://localhost:5173",
          },
          payload: {
            email: input.email,
            username: input.username,
            displayName: input.displayName,
            password: "TestPassword123!",
          },
        });
      }

      try {
        await Promise.all([
          firstApp.ready(),
          secondApp.ready(),
        ]);

        const first = await register(firstApp, firstIp);
        expect(first.statusCode).toBe(201);

        const repeated = await register(
          secondApp,
          sameNetworkIp,
        );

        expect(repeated.statusCode).toBe(429);
        expect(repeated.json()).toMatchObject({
          code: "SIGNUP_NETWORK_LIMITED",
        });

        const other = await register(
          secondApp,
          otherNetworkIp,
        );

        expect(other.statusCode).toBe(201);

        const { userId } = first.json();

        const [row] = await connection.sql`
          SELECT u.signup_network, s.network_hash
          FROM account.users u
          JOIN account.signup_networks s
            ON s.network_hash = u.signup_network
          WHERE u.id = ${userId}
        `;

        expect(row).toMatchObject({
          signup_network: hasher.hashNetwork(firstIp),
          network_hash: hasher.hashNetwork(firstIp),
        });
      } finally {
        await Promise.all([
          firstApp.close(),
          secondApp.close(),
        ]);

        await secondConnection.sql.end();
      }
    },
    20000,
  );

});
