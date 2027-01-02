// Инфраструктурная реализация репозитория
// пользовательских сессий через Drizzle ORM.

import { and, eq, gt, isNull } from "drizzle-orm";

import type { createDatabase } from "../database/postgres.connection.js";
import { sessions } from "../database/schema/sessions.schema.js";

import type { SessionRecord, SessionRepository } from "../../application/interfaces/repositories/session-repository.interface.js";

type Database = ReturnType<typeof createDatabase>["db"];
type SessionTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

//Отзывает последнюю активную сессию в заблокированной цепочке одного пользователя.
async function revokeSessionChain(
  tx: SessionTransaction,
  initialSession: SessionRecord,
  now: Date,
): Promise<void> {
  let currentSession = initialSession;

  const visited = new Set<string>();

  //Находим актуальную сессию с учётом выполненных ротаций.
  while (currentSession.replacedById !== null) {
    if (visited.has(currentSession.id)) {
      throw new Error("Invalid session replacement chain");
    }

    visited.add(currentSession.id);

    const [nextSession] = await tx
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.id, currentSession.replacedById),
          eq(sessions.userId, initialSession.userId),
        ),
      )
      .limit(1)
      .for("update");

    if (
      !nextSession ||
      nextSession.userId !== initialSession.userId
    ) {
      throw new Error("Invalid session replacement chain");
    }

    currentSession = nextSession;
  }

  //Не повторяем отзыв завершённой сессии.
  if (
    currentSession.revokedAt !== null ||
    currentSession.expiresAt.getTime() <= now.getTime()
  ) {
    return;
  }

  await tx
    .update(sessions)
    .set({ revokedAt: now })
    .where(
      and(
        eq(sessions.id, currentSession.id),
        eq(sessions.userId, initialSession.userId),
        isNull(sessions.revokedAt),
        isNull(sessions.replacedById),
        gt(sessions.expiresAt, now),
      ),
    );
}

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
          id: input.sessionId,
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
          //После проигранной ротации проверяем её результат под блокировкой.
          const [currentSession] = await tx
            .select()
            .from(sessions)
            .where(eq(sessions.id, input.sessionId))
            .limit(1)
            .for("update");

          //Замена означает повторное использование уже ротированного токена.
          if (currentSession && currentSession.replacedById !== null) {
            await revokeSessionChain(tx, currentSession, input.now);
          }

          //Возвращаем отказ, но не откатываем совершённый отзыв цепочки.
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
            id: input.newSessionId,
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
    //Проверяет активность сессии и её принадлежность пользователю.
    async isActiveSession(input) {
      const [session] = await db
        .select({ id: sessions.id })
        .from(sessions)
        .where(
          and(
            eq(sessions.id, input.sessionId),
            eq(sessions.userId, input.userId),
            isNull(sessions.revokedAt),
            isNull(sessions.replacedById),
            gt(sessions.expiresAt, input.now),
          ),
        )
        .limit(1);

      return session !== undefined;
    },

    //Обрабатывает повторное использование ранее ротированного Refresh Token.
    async revokeReusedSessionByTokenHash(tokenHash, now) {
      await db.transaction(async (tx) => {
        const [initialSession] = await tx
          .select()
          .from(sessions)
          .where(eq(sessions.tokenHash, tokenHash))
          .limit(1)
          .for("update");

        //Неизвестный либо не ротированный токен не является признаком повторного использования.
        if (!initialSession || initialSession.replacedById === null) {
          return;
        }

        //Срок действия старого токена не отменяет обнаруженный факт повторного использования.
        await revokeSessionChain(tx, initialSession, now);
      });
    },

    //Атомарно отзывает действующую сессию пользователя.
    async revokeSessionByTokenHash(tokenHash, now) {
      await db.transaction(async (tx) => {
        const [initialSession] = await tx
          .select()
          .from(sessions)
          .where(eq(sessions.tokenHash, tokenHash))
          .limit(1)
          .for("update");

        //Игнорируем неизвестные и просроченные токены.
        if (
          !initialSession ||
          initialSession.expiresAt.getTime() <= now.getTime()
        ) {
          return;
        }

        await revokeSessionChain(tx, initialSession, now);
      });
    },
  };
}