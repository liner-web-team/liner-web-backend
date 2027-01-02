import { describe, expect, it, vi } from "vitest";
import { type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";

import { createPlaybackHistoryRepository } from "../../../src/infrastructure/repositories/playback-history.repository.js";
import { history } from "../../../src/infrastructure/database/schema/history.schema.js";

const USER_ID = "00000000-0000-4000-8000-000000000001";
const CURSOR = "00000000-0000-4000-8000-000000000002";
const TIMESTAMP = "2026-12-25 10:00:00.123456+00";

const dialect = new PgDialect();

//Преобразует условие Drizzle в SQL-запрос.
function renderSql(condition: SQL | undefined) {
  if (!condition) {
    throw new Error("SQL condition is missing");
  }

  return dialect.sqlToQuery(condition);
}

//Имитирует цепочки запросов Drizzle.
function setup() {
  const limit = vi.fn().mockResolvedValue([]);

  const orderBy = vi
    .fn<(...columns: SQL[]) => unknown>()
    .mockReturnValue({ limit });

  const where = vi
    .fn<(condition: SQL | undefined) => unknown>()
    .mockReturnValue({ orderBy, limit });

  const from = vi.fn().mockReturnValue({ where });
  const select = vi.fn().mockReturnValue({ from });

  const db = { select } as unknown as Parameters<
    typeof createPlaybackHistoryRepository
  >[0];

  return {
    repository: createPlaybackHistoryRepository(db),
    select,
    from,
    where,
    orderBy,
    limit,
  };
}

describe("PlaybackHistoryRepository", () => {
  it("queries only the requested user's history", async () => {
    const { repository, from, where, limit } = setup();

    await repository.findPage({
      userId: USER_ID,
      limit: 31,
    });

    expect(from).toHaveBeenCalledExactlyOnceWith(history);

    const query = renderSql(where.mock.calls[0]?.[0]);

    expect(query.sql).toContain('"user_id" = $1');
    expect(query.params).toEqual([USER_ID]);

    expect(limit).toHaveBeenCalledExactlyOnceWith(31);
  });

  it("orders history by date and ID in descending order", async () => {
    const { repository, orderBy } = setup();

    await repository.findPage({
      userId: USER_ID,
      limit: 31,
    });

    const [dateOrder, idOrder] =
      orderBy.mock.calls[0] ?? [];

    expect(renderSql(dateOrder).sql).toContain(
      '"created_at" desc',
    );

    expect(renderSql(idOrder).sql).toContain(
      '"id" desc',
    );
  });

  it("restricts cursor lookup to the current user", async () => {
    const { repository, where, limit } = setup();

    limit.mockResolvedValueOnce([
      {
        id: CURSOR,
        createdAt: TIMESTAMP,
      },
    ]);

    await repository.findPage({
      userId: USER_ID,
      limit: 31,
      cursor: CURSOR,
    });

    const query = renderSql(where.mock.calls[0]?.[0]);

    expect(query.sql).toContain('"user_id" = $1');
    expect(query.sql).toContain('"id" = $2');
    expect(query.params).toEqual([USER_ID, CURSOR]);
  });

  it("preserves user isolation and timestamp precision during pagination", async () => {
    const { repository, where, limit } = setup();

    limit.mockResolvedValueOnce([
      {
        id: CURSOR,
        createdAt: TIMESTAMP,
      },
    ]);

    await repository.findPage({
      userId: USER_ID,
      limit: 31,
      cursor: CURSOR,
    });

    const query = renderSql(where.mock.calls[1]?.[0]);

    expect(query.sql).toContain('"user_id" = $1');
    expect(query.sql).toContain('"created_at"');
    expect(query.sql).toContain('"id"');
    expect(query.sql).toContain("<");
    expect(query.sql).toContain("::timestamptz");
    expect(query.sql).toContain("::uuid");

    expect(query.params).toEqual([
      USER_ID,
      TIMESTAMP,
      CURSOR,
    ]);

    expect(limit).toHaveBeenNthCalledWith(1, 1);
    expect(limit).toHaveBeenNthCalledWith(2, 31);
  });

  it("returns null for an unknown or foreign cursor", async () => {
    const { repository, select } = setup();

    await expect(
      repository.findPage({
        userId: USER_ID,
        limit: 31,
        cursor: CURSOR,
      }),
    ).resolves.toBeNull();

    expect(select).toHaveBeenCalledTimes(1);
  });

  it("returns an empty array when history is empty", async () => {
    const { repository } = setup();

    await expect(
      repository.findPage({
        userId: USER_ID,
        limit: 31,
      }),
    ).resolves.toEqual([]);
  });

  it("propagates database errors", async () => {
    const { repository, limit } = setup();

    const error = new Error("Database unavailable");

    limit.mockRejectedValueOnce(error);

    await expect(
      repository.findPage({
        userId: USER_ID,
        limit: 31,
      }),
    ).rejects.toBe(error);
  });
});