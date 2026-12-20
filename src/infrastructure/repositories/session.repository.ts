// Инфраструктурная реализация репозитория
// пользовательских сессий через Drizzle ORM.

import { and, eq, gt, isNull } from "drizzle-orm";

import type { createDatabase } from "../database/postgres.connection.js";
import { sessions } from "../database/schema/sessions.schema.js";

import type { SessionRepository } from "../../application/interfaces/repositories/session-repository.interface.js";

type Database = ReturnType<typeof createDatabase>["db"];

// Создаёт репозиторий пользовательских сессий.
export function createSessionRepository(
  db: Database,
): SessionRepository {
  return {
    // Создаёт новую пользовательскую сессию.
    async createSession(input) {
      const [session] = await db
        .insert(sessions)
        .values({
          userId: input.userId,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
        })
        .returning({ id: sessions.id });

      if (!session) {
        throw new Error("Failed to create session");
      }

      return session.id;
    },

    // Находит пользовательскую сессию по хешу токена.
    async findByTokenHash(tokenHash) {
      const [session] = await db
        .select()
        .from(sessions)
        .where(eq(sessions.tokenHash, tokenHash))
        .limit(1);

      return session ?? null;
    },

    // Атомарно отзывает старую сессию и создаёт новую.
    async rotateSession(input) {
      return db.transaction(async (tx) => {
        const [previousSession] = await tx
          .update(sessions)
          .set({
            revokedAt: input.now,
          })
          .where(
            and(
              eq(sessions.id, input.sessionId),
              isNull(sessions.revokedAt),
              isNull(sessions.replacedById),
              gt(sessions.expiresAt, input.now),
            ),
          )
          .returning();

        if (!previousSession) {
          return null;
        }

        const [newSession] = await tx
          .insert(sessions)
          .values({
            userId: previousSession.userId,
            tokenHash: input.tokenHash,
            createdAt: input.now,
            expiresAt: input.expiresAt,
            userAgent: previousSession.userAgent,
            signedInAt:
              previousSession.signedInAt ??
              previousSession.createdAt,
          })
          .returning({ id: sessions.id });

        if (!newSession) {
          throw new Error("Failed to rotate session");
        }

        await tx
          .update(sessions)
          .set({
            replacedById: newSession.id,
          })
          .where(eq(sessions.id, previousSession.id));

        return newSession.id;
      });
    },
  };
}