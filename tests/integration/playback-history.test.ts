import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asValue } from "awilix";
import type { FastifyInstance } from "fastify";
import { SignJWT } from "jose";

import { buildApp } from "../../src/app.js";
import type { SessionRepository } from "../../src/application/interfaces/repositories/session-repository.interface.js";
import type { PlaybackHistoryRepository } from "../../src/application/interfaces/repositories/playback-history-repository.interface.js";
import type { PlaybackHistoryItem } from "../../src/application/dto/history.dto.js";

//Подменяет JWT-секрет для интеграционных тестов.
vi.mock("../../src/config/env.js", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/config/env.js")>();

  return {
    env: {
      ...original.env,
      jwtSecret: "liner-web-integration-test-secret-32-bytes",
    },
  };
});

const USER_ID = "a0000000-0000-4000-8000-000000000001";
const OTHER_USER_ID = "a0000000-0000-4000-8000-000000000002";
const SESSION_ID = "b0000000-0000-4000-8000-000000000001";
const CURSOR = "c0000000-0000-4000-8000-000000000001";

const endpoint = "/v1/me/history";

const item: PlaybackHistoryItem = {
  id: CURSOR,
  playbackSessionId: "playback-1",
  listeningSessionId: "listening-1",
  track: {
    id: "sc:123",
    title: "Test track",
    artists: [{ name: "Artist" }],
    durationMs: 120000,
  },
  playedDurationMs: 60000,
  completionRate: 0.5,
  completed: false,
  skipped: false,
  loopCount: 0,
  hasSeekBackward: false,
  listenedAt: "2026-12-25T10:00:00.000Z",
};

//Создаёт подписанный тестовый JWT.
async function createToken(
  userId = USER_ID,
  expiration = Math.floor(Date.now() / 1000) + 900,
): Promise<string> {
  return new SignJWT({ sid: SESSION_ID })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(expiration)
    .sign(
      new TextEncoder().encode(
        "liner-web-integration-test-secret-32-bytes",
      ),
    );
}

describe("GET /v1/me/history", () => {
  let app: FastifyInstance;
  let authorization: string;

  const findPage = vi.fn<PlaybackHistoryRepository["findPage"]>();
  const isActiveSession = vi.fn<SessionRepository["isActiveSession"]>();

  beforeEach(async () => {
    findPage.mockReset().mockResolvedValue([]);
    isActiveSession.mockReset().mockResolvedValue(true);

    app = buildApp(
      {},
      { database: {} as FastifyInstance["db"] },
    );

    await app.ready();

    app.diContainer.register({
      playbackHistoryRepository: asValue({ findPage }),
      sessionRepository: asValue({ isActiveSession }),
    });

    authorization = `Bearer ${await createToken()}`;
  });

  afterEach(async () => {
    await app.close();
  });

  //Отправляет запрос через реальный HTTP-маршрут.
  function send(query = "", auth = authorization) {
    return app.inject({
      method: "GET",
      url: endpoint + query,
      headers: { authorization: auth },
    });
  }

  it("returns empty history for the authenticated user", async () => {
    const response = await send();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      items: [],
      nextCursor: null,
    });

    expect(findPage).toHaveBeenCalledExactlyOnceWith({
      userId: USER_ID,
      limit: 31,
    });
  });

  it("returns stored history and prevents caching", async () => {
    findPage.mockResolvedValue([item]);

    const response = await send();

    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(response.json()).toEqual({
      items: [item],
      nextCursor: null,
    });
  });

  it("returns a cursor when another page exists", async () => {
    findPage.mockResolvedValue([
      item,
      {
        ...item,
        id: "c0000000-0000-4000-8000-000000000002",
      },
    ]);

    const response = await send("?limit=1");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      items: [item],
      nextCursor: CURSOR,
    });
  });

  it("returns 401 without access token", async () => {
    const response = await app.inject({
      method: "GET",
      url: endpoint,
    });

    expect(response.statusCode).toBe(401);
    expect(findPage).not.toHaveBeenCalled();
  });

  it("returns 401 for an invalid access token", async () => {
    const response = await send("", "Bearer invalid-token");

    expect(response.statusCode).toBe(401);
    expect(findPage).not.toHaveBeenCalled();
  });

  it("returns 401 for an expired access token", async () => {
    const expired = await createToken(
      USER_ID,
      Math.floor(Date.now() / 1000) - 60,
    );

    const response = await send("", `Bearer ${expired}`);

    expect(response.statusCode).toBe(401);
    expect(findPage).not.toHaveBeenCalled();
  });

  it("rejects requests from a revoked session", async () => {
    isActiveSession.mockResolvedValue(false);

    expect((await send()).statusCode).toBe(401);
    expect(findPage).not.toHaveBeenCalled();
  });

  it("ignores a spoofed user ID", async () => {
    const response = await send(`?userId=${OTHER_USER_ID}`);

    expect(response.statusCode).toBe(200);

    expect(findPage).toHaveBeenCalledExactlyOnceWith({
      userId: USER_ID,
      limit: 31,
    });
  });

  it("isolates authenticated users between requests", async () => {
    const otherToken = await createToken(OTHER_USER_ID);

    expect((await send()).statusCode).toBe(200);

    expect(
      (await send("", `Bearer ${otherToken}`)).statusCode,
    ).toBe(200);

    expect(findPage).toHaveBeenNthCalledWith(1, {
      userId: USER_ID,
      limit: 31,
    });

    expect(findPage).toHaveBeenNthCalledWith(2, {
      userId: OTHER_USER_ID,
      limit: 31,
    });
  });

  it.each(["0", "101", "1.5", "invalid"])(
    "rejects invalid limit %s",
    async (limit) => {
      const response = await send(`?limit=${limit}`);

      expect(response.statusCode).toBe(400);
      expect(findPage).not.toHaveBeenCalled();
    },
  );

  it("passes valid pagination parameters", async () => {
    const response = await send(`?limit=10&cursor=${CURSOR}`);

    expect(response.statusCode).toBe(200);

    expect(findPage).toHaveBeenCalledExactlyOnceWith({
      userId: USER_ID,
      limit: 11,
      cursor: CURSOR,
    });
  });

  it("rejects malformed cursors", async () => {
    const response = await send("?cursor=invalid");

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: "INVALID_HISTORY_CURSOR",
    });

    expect(findPage).not.toHaveBeenCalled();
  });

  it("rejects unknown or foreign cursors", async () => {
    findPage.mockResolvedValue(null);

    const response = await send(`?cursor=${CURSOR}`);

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      code: "INVALID_HISTORY_CURSOR",
    });
  });

  it("returns a safe error when the repository fails", async () => {
    findPage.mockRejectedValue(
      new Error("Sensitive database details"),
    );

    const response = await send();

    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
    });

    expect(response.body).not.toContain(
      "Sensitive database details",
    );
  });
});