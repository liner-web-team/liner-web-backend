import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { createDatabase } from "../../src/infrastructure/database/postgres.connection.js";
import { createPlaybackHistoryRepository } from "../../src/infrastructure/repositories/playback-history.repository.js";
import { createPlaybackHistoryService } from "../../src/infrastructure/services/playback-history.service.js";
import { createPlaybackEventRepository } from "../../src/infrastructure/repositories/playback-event.repository.js";
import type { CreatePlaybackEventInput } from "../../src/application/interfaces/repositories/playback-event-repository.interface.js";

//Подключается исключительно к изолированной тестовой базе.
function getTestDatabaseUrl(): string {
  const databaseUrl = process.env.TEST_HISTORY_DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("TEST_HISTORY_DATABASE_URL is required");
  }

  const url = new URL(databaseUrl);

  if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "15435" ||
    url.pathname !== "/liner_history_test"
  ) {
    throw new Error("Only the isolated history test database is allowed");
  }

  return databaseUrl;
}

//Создаёт структуру изолированной тестовой базы.
async function initializeHistorySchema(
  sql: ReturnType<typeof createDatabase>["sql"],
): Promise<void> {
  await sql`CREATE SCHEMA IF NOT EXISTS account`;
  await sql`CREATE SCHEMA IF NOT EXISTS listening`;

  await sql`
    CREATE TABLE IF NOT EXISTS account.users (
      id uuid PRIMARY KEY
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS listening.history (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL
        REFERENCES account.users(id) ON DELETE CASCADE,
      track_id text NOT NULL,
      track_snapshot jsonb NOT NULL,
      played_duration_ms integer NOT NULL,
      track_duration_ms integer,
      context_type text,
      context_id text,
      completed boolean NOT NULL DEFAULT false,
      skipped boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      playback_session_id text NOT NULL UNIQUE,
      listening_session_id text NOT NULL,
      completion_rate real NOT NULL,
      loop_count integer NOT NULL DEFAULT 0,
      has_seek_backward boolean NOT NULL DEFAULT false
    )
  `;
}

describe("Playback history with PostgreSQL", () => {
  it.skipIf(process.env.RUN_POSTGRES_HISTORY_TEST !== "1")(
    "preserves user isolation and cursor pagination",
    async () => {
      const databaseUrl = getTestDatabaseUrl();
      const { db, sql } = createDatabase(databaseUrl);

      const userId = randomUUID();
      const otherUserId = randomUUID();

      const prefix = randomUUID().slice(0, -1);

      const firstId = `${prefix}1`;
      const secondId = `${prefix}2`;
      const thirdId = `${prefix}3`;
      const fourthId = `${prefix}4`;
      const foreignId = `${prefix}5`;

      try {
        await initializeHistorySchema(sql);

        //Создаём двух независимых тестовых пользователей.
        await sql`
          INSERT INTO account.users (id)
          VALUES (${userId}), (${otherUserId})
        `;

        //Записи с одинаковым временем и разницей в микросекундах.
        const fixtures: [string, string, string][] = [
          [firstId, userId, "2026-12-25 10:00:00.123455+00"],
          [secondId, userId, "2026-12-25 10:00:00.123456+00"],
          [thirdId, userId, "2026-12-25 10:00:00.123456+00"],
          [fourthId, userId, "2026-12-25 10:00:00.123457+00"],
          [foreignId, otherUserId, "2026-12-25 10:00:00.123458+00"],
        ];

        for (const [id, ownerId, createdAt] of fixtures) {
          await sql`
            INSERT INTO listening.history (
              id,
              user_id,
              track_id,
              track_snapshot,
              played_duration_ms,
              track_duration_ms,
              playback_session_id,
              listening_session_id,
              completion_rate,
              created_at
            )
            VALUES (
              ${id},
              ${ownerId},
              'sc:123',
              jsonb_build_object(
                'id', 'sc:123',
                'title', 'Test track',
                'artists', jsonb_build_array(
                  jsonb_build_object('name', 'Artist')
                )
              ),
              60000,
              120000,
              ${id},
              ${id},
              0.5,
              ${createdAt}::timestamptz
            )
          `;
        }

        const repository = createPlaybackHistoryRepository(db);
        const service = createPlaybackHistoryService(repository);

        //Проверяем первую страницу.
        const firstPage = await service.getHistory(userId, {
          limit: 2,
        });

        expect(firstPage.items.map((item) => item.id)).toEqual([
          fourthId,
          thirdId,
        ]);

        expect(firstPage.nextCursor).toBe(thirdId);

        //Проверяем вторую страницу без пропусков и дублей.
        const secondPage = await service.getHistory(userId, {
          limit: 2,
          cursor: thirdId,
        });

        expect(secondPage.items.map((item) => item.id)).toEqual([
          secondId,
          firstId,
        ]);

        expect(secondPage.nextCursor).toBeNull();

        //Проверяем историю второго пользователя.
        const otherHistory = await service.getHistory(
          otherUserId,
          {},
        );

        expect(
          otherHistory.items.map((item) => item.id),
        ).toEqual([foreignId]);

        //Запрещаем использовать курсор другого пользователя.
        await expect(
          service.getHistory(userId, {
            cursor: foreignId,
          }),
        ).rejects.toMatchObject({
          code: "INVALID_HISTORY_CURSOR",
        });

        //Отклоняем несуществующий курсор.
        await expect(
          service.getHistory(userId, {
            cursor: randomUUID(),
          }),
        ).rejects.toMatchObject({
          code: "INVALID_HISTORY_CURSOR",
        });
      } finally {
        await sql.end();
      }
    },
    15000,
  );

  it.skipIf(process.env.RUN_POSTGRES_HISTORY_TEST !== "1")(
    "deduplicates concurrent events without losing separate playbacks",
    async () => {
      const databaseUrl = getTestDatabaseUrl();
      const firstConnection = createDatabase(databaseUrl);
      const secondConnection = createDatabase(databaseUrl);
      const { sql } = firstConnection;

      const userId = randomUUID();
      const otherUserId = randomUUID();
      const firstSessionId = randomUUID();
      const repeatSessionId = randomUUID();
      const contestedSessionId = randomUUID();

      try {
        await initializeHistorySchema(sql);

        await sql`
          INSERT INTO account.users (id)
          VALUES (${userId}), (${otherUserId})
        `;

        //Открываем оба независимых подключения до конкурентных запросов.
        await Promise.all([
          firstConnection.sql`SELECT 1`,
          secondConnection.sql`SELECT 1`,
        ]);

        const firstRepository = createPlaybackEventRepository(
          firstConnection.db,
        );
        const secondRepository = createPlaybackEventRepository(
          secondConnection.db,
        );

        const event: CreatePlaybackEventInput = {
          userId,
          playbackSessionId: firstSessionId,
          listeningSessionId: randomUUID(),
          trackId: "sc:123",
          trackSnapshot: {
            id: "sc:123",
            title: "Test track",
            artists: [{ name: "Artist" }],
            durationMs: 120000,
          },
          playedDurationMs: 60000,
          trackDurationMs: 120000,
          completionRate: 0.5,
          completed: false,
          skipped: false,
          loopCount: 0,
          hasSeekBackward: false,
          context: {
            type: "playlist",
            id: "test-playlist",
          },
        };

        //Два подключения одновременно записывают одно событие.
        const sameUserResults = await Promise.all([
          firstRepository.create(event),
          secondRepository.create(event),
        ]);

        expect([...sameUserResults].sort()).toEqual([
          "created",
          "duplicate",
        ]);

        //Повторная отправка не изменяет ранее сохранённую запись.
        await expect(
          secondRepository.create({
            ...event,
            playedDurationMs: 90000,
            completionRate: 0.75,
          }),
        ).resolves.toBe("duplicate");

        //Другой пользователь не может использовать тот же ID события.
        await expect(
          secondRepository.create({
            ...event,
            userId: otherUserId,
          }),
        ).resolves.toBe("conflict");

        //Новое прослушивание того же трека сохраняется отдельно.
        await expect(
          firstRepository.create({
            ...event,
            playbackSessionId: repeatSessionId,
          }),
        ).resolves.toBe("created");

        //Два пользователя одновременно используют новый одинаковый ID.
        const contestedResults = await Promise.all([
          firstRepository.create({
            ...event,
            playbackSessionId: contestedSessionId,
          }),
          secondRepository.create({
            ...event,
            userId: otherUserId,
            playbackSessionId: contestedSessionId,
            listeningSessionId: randomUUID(),
          }),
        ]);

        expect([...contestedResults].sort()).toEqual([
          "conflict",
          "created",
        ]);

        const winningUserId =
          contestedResults[0] === "created" ? userId : otherUserId;

        //Проверяем физически сохранённые записи, а не только результаты вызовов.
        const rows = await sql<{
          playbackSessionId: string;
          userId: string;
          playedDurationMs: number;
        }[]>`
          SELECT
            playback_session_id AS "playbackSessionId",
            user_id AS "userId",
            played_duration_ms AS "playedDurationMs"
          FROM listening.history
          WHERE playback_session_id IN (
            ${firstSessionId},
            ${repeatSessionId},
            ${contestedSessionId}
          )
        `;

        expect(rows).toHaveLength(3);
        expect(rows).toEqual(
          expect.arrayContaining([
            {
              playbackSessionId: firstSessionId,
              userId,
              playedDurationMs: 60000,
            },
            {
              playbackSessionId: repeatSessionId,
              userId,
              playedDurationMs: 60000,
            },
            {
              playbackSessionId: contestedSessionId,
              userId: winningUserId,
              playedDurationMs: 60000,
            },
          ]),
        );
      } finally {
        await Promise.all([
          firstConnection.sql.end(),
          secondConnection.sql.end(),
        ]);
      }
    },
    15000,
  );
});
