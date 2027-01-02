// Инфраструктурная реализация репозитория авторизации.
// Обеспечивает взаимодействие с PostgreSQL через Drizzle ORM.

import { eq, sql } from "drizzle-orm";

import type { createDatabase } from "../database/postgres.connection.js";
import { users } from "../database/schema/users.schema.js";
import { profiles } from "../database/schema/profiles.schema.js";
import { signupNetworks } from "../database/schema/signup-networks.schema.js";
import { AuthError } from "../../application/errors/auth.error.js";

import type {
  AuthRepository,
  CreateAuthAccountInput,
} from "../../application/interfaces/repositories/auth-repository.interface.js";

import { AccountAlreadyExistsError } from "../../application/errors/account-already-exists.error.js";
type Database = ReturnType<typeof createDatabase>["db"];

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  if ("code" in error && error.code === "23505") {
    return true;
  }

  return "cause" in error && isUniqueViolation(error.cause);
}

export function createAuthRepository(
  db: Database,
): AuthRepository {
  return {
    async findByEmail(email: string) {
      const emailNormalized = email.trim().toLowerCase();

      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.emailNormalized, emailNormalized))
        .limit(1);

      return user ?? null;
    },

    async createAccount(input: CreateAuthAccountInput) {
      const email = input.email.trim();

      try {
        return await db.transaction(async (tx) => {
          // Атомарно резервирует сетевой префикс на 30 суток.
          const blockedUntil = sql`clock_timestamp() + interval '720 hours'`;

          const [reservation] = await tx
            .insert(signupNetworks)
            .values({
              networkHash: input.signupNetwork,
              blockedUntil,
            })
            .onConflictDoUpdate({
              target: signupNetworks.networkHash,
              set: { blockedUntil },
              setWhere: sql`${signupNetworks.blockedUntil} <= clock_timestamp()`,
            })
            .returning({
              networkHash: signupNetworks.networkHash,
            });

          if (!reservation) {
            throw new AuthError(
              "Registration is currently unavailable for this network",
              "SIGNUP_NETWORK_LIMITED",
            );
          }

          //Проверяет конфликт с ранее сохранёнными ненормализованными именами.
          const [existingUser] = await tx
            .select({ id: users.id })
            .from(users)
            .where(
              sql`lower(btrim(${users.username})) = ${input.username}`,
            )
            .limit(1);

          if (existingUser) {
            throw new AccountAlreadyExistsError();
          }
          
          const [user] = await tx
            .insert(users)
            .values({
              email,
              emailNormalized: email.toLowerCase(),
              username: input.username.trim(),
              displayName: input.displayName.trim(),
              passwordHash: input.passwordHash,
              signupNetwork: input.signupNetwork,
            })
            .returning({ id: users.id });

          if (!user) {
            throw new Error("Failed to create user");
          }

          await tx.insert(profiles).values({
            userId: user.id,
          });

          return user.id;
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new AccountAlreadyExistsError();
        }

        throw error;
      }
    },
  };
}