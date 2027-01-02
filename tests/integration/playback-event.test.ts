// Интеграционные тесты записи событий воспроизведения без внешних сервисов и БД.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { asValue } from "awilix";
import type { FastifyInstance } from "fastify";
import { SignJWT } from "jose";
import type { SessionRepository } from "../../src/application/interfaces/repositories/session-repository.interface.js";
import { buildApp } from "../../src/app.js";
import type { PlaybackEventRepository } from "../../src/application/interfaces/repositories/playback-event-repository.interface.js";
import type { RecordPlaybackEventRequest } from "../../src/application/dto/history.dto.js";
import { UpstreamError } from "../../src/application/errors/upstream.error.js";

// Задаёт тестовый секрет для реальной проверки JWT.
vi.mock("../../src/config/env.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/config/env.js")>();
  return { env: { ...original.env, jwtSecret: "liner-web-integration-test-secret-32-bytes" } };
});

const userId = "a0000000-0000-4000-8000-000000000001";
const sessionId = "b0000000-0000-4000-8000-000000000001";

describe("POST /v1/me/playback/events", () => {
  let app: FastifyInstance;
  let headers: { authorization: string };
  const endpoint = "/v1/me/playback/events";
  const track = { id: "sc:2080701555", title: "Test track", artists: [{ name: "Artist" }] };
  const payload: RecordPlaybackEventRequest = {
    playbackSessionId: "playback-a",
    listeningSessionId: "listening-a",
    trackId: track.id,
    trackSnapshot: track,
    playedDurationMs: 3000,
    completionRate: 0.1,
  };
  const create = vi.fn<PlaybackEventRepository["create"]>();
  const findOwnerByPlaybackSessionId = vi.fn<PlaybackEventRepository["findOwnerByPlaybackSessionId"]>();
  const getTrackById = vi.fn();
  const isActiveSession = vi.fn<SessionRepository["isActiveSession"]>();

  // Создаёт подписанный JWT с заданным сроком действия.
  async function token(expiration: number): Promise<string> {
    return new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime(expiration)
      .sign(new TextEncoder().encode("liner-web-integration-test-secret-32-bytes"));
  }

  // Отправляет событие через реальный HTTP-маршрут Fastify.
  function send(body: Record<string, unknown> = { ...payload }, auth = headers) {
    return app.inject({ method: "POST", url: endpoint, headers: auth, payload: body });
  }

  beforeEach(async () => {
    create.mockReset().mockResolvedValue("created");
    findOwnerByPlaybackSessionId.mockReset().mockResolvedValue(null);
    getTrackById.mockReset().mockResolvedValue(track);
    isActiveSession.mockReset().mockResolvedValue(true);
    app = buildApp({}, { database: {} as FastifyInstance["db"] });
    await app.ready();
    app.diContainer.register({
      playbackEventRepository: asValue({ create, findOwnerByPlaybackSessionId }),
      catalogService: asValue({ getTrackById }),
      sessionRepository: asValue({ isActiveSession }),
    });
    headers = { authorization: `Bearer ${await token(Math.floor(Date.now() / 1000) + 900)}` };
  });

  afterEach(async () => { await app.close(); });

  it("returns 204 and records the authenticated user", async () => {
    const response = await send();
    expect(response.statusCode).toBe(204);
    expect(response.body).toBe("");
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ ...payload, userId }));
  });

  it("rejects playback events from a revoked session", async () => {
    isActiveSession.mockResolvedValue(false);
    expect((await send()).statusCode).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });

  it("returns 204 for a duplicate", async () => {
    expect((await send()).statusCode).toBe(204);
    create.mockResolvedValue("duplicate");
    expect((await send()).statusCode).toBe(204);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("returns 401 without a token", async () => {
    const response = await app.inject({ method: "POST", url: endpoint, payload });
    expect(response.statusCode).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });

  it("returns 401 for an invalid token", async () => {
    expect((await send({ ...payload }, { authorization: "Bearer invalid-token" })).statusCode).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });

  it("returns 401 for an expired token", async () => {
    const expired = await token(Math.floor(Date.now() / 1000) - 60);
    expect((await send({ ...payload }, { authorization: `Bearer ${expired}` })).statusCode).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });

  it.each(["playbackSessionId", "listeningSessionId", "trackId", "playedDurationMs", "completionRate"])("rejects missing %s", async (field) => {
    const body: Record<string, unknown> = { ...payload };
    delete body[field];
    expect((await send(body)).statusCode).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    { trackId: "invalid" },
    { playedDurationMs: -1 },
    { completionRate: 1.1 },
    { trackSnapshot: { ...track, artists: [] } },
    { trackSnapshot: { ...track, artists: [{}] } },
    { trackSnapshot: { ...track, cover: { url: "https://example.com/cover" } } },
    { loopCount: 2147483648 },
    { context: {} },
  ])("rejects invalid body %j", async (patch) => {
    expect((await send({ ...payload, ...patch })).statusCode).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects a mismatched snapshot ID", async () => {
    const response = await send({ ...payload, trackSnapshot: { ...track, id: "sc:123" } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: "PLAYBACK_TRACK_MISMATCH" });
    expect(create).not.toHaveBeenCalled();
  });

  it("ignores a spoofed user ID", async () => {
    expect((await send({ ...payload, userId: "user-b" })).statusCode).toBe(204);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ userId }));
  });

  it("passes optional metadata and context", async () => {
    const body = { ...payload, trackDurationMs: 30000, completed: true, skipped: false, loopCount: 2, hasSeekBackward: true, context: { type: "custom", id: "source-a" } };
    expect((await send(body)).statusCode).toBe(204);
    expect(create).toHaveBeenCalledWith(expect.objectContaining(body));
  });

  it("coerces numeric strings under default AJV settings", async () => {
    expect((await send({ ...payload, playedDurationMs: "3000" })).statusCode).toBe(204);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ playedDurationMs: 3000 }));
  });

  it("returns 409 for a conflicting session", async () => {
    create.mockResolvedValue("conflict");
    const response = await send();
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ code: "PLAYBACK_EVENT_CONFLICT" });
  });

  // Формирует запрос без снимка трека для проверки Catalog fallback.
  function withoutSnapshot(): Record<string, unknown> {
    const body: Record<string, unknown> = { ...payload };
    delete body.trackSnapshot;
    return body;
  }

  it("resolves missing metadata through Catalog", async () => {
    expect((await send(withoutSnapshot())).statusCode).toBe(204);
    expect(getTrackById).toHaveBeenCalledWith(track.id, userId);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ trackSnapshot: track }));
  });

  it("returns 404 when Catalog cannot find the track", async () => {
    getTrackById.mockRejectedValue(new UpstreamError("Track not found", "TRACK_NOT_FOUND"));
    expect((await send(withoutSnapshot())).statusCode).toBe(404);
    expect(create).not.toHaveBeenCalled();
  });

  it("returns 502 when Catalog is unavailable", async () => {
    getTrackById.mockRejectedValue(new UpstreamError("Catalog unavailable", "UPSTREAM_ERROR"));
    expect((await send(withoutSnapshot())).statusCode).toBe(502);
    expect(create).not.toHaveBeenCalled();
  });

  it("returns a safe 500 for unexpected repository errors", async () => {
    create.mockRejectedValue(new Error("Sensitive database details"));
    const response = await send();
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain("Sensitive database details");
  });
});
