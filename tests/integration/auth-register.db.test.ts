//Проверяет уникальность аккаунтов в изолированной базе PostgreSQL.

import { randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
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
});