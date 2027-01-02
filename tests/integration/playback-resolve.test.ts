//Интеграционные тесты защищённого маршрута Playback API.
//Проверяют авторизацию, валидацию, DI и обработку ошибок.

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { asValue } from "awilix";
import type { FastifyInstance } from "fastify";

//Подменяет конфигурацию JWT для интеграционных тестов.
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

import { buildApp } from "../../src/app.js";

import type { PlaybackProvider } from "../../src/application/interfaces/integrations/playback-provider.interface.js";

import { PlaybackUnavailableError } from "../../src/application/errors/playback.error.js";

describe("GET /playback/tracks/:id/resolve", () => {
  let app: FastifyInstance;

  const trackId = "sc:2080701555";

  const endpoint = `/playback/tracks/${trackId}/resolve`;

  const headers = {
    authorization: "Bearer token-a",
  };

  const verifyAccessToken = vi.fn(async (token: string) => ({
    userId: token === "token-a" ? "user-a" : "user-b",
  }));

  const playback = {
    type: "embed",
    source: "soundcloud",
    url: "https://w.soundcloud.com/player/",
  } as const;

  beforeEach(async () => {
    vi.clearAllMocks();

    app = buildApp({}, {
      database: {} as FastifyInstance["db"],
    });

    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  //Подменяет сервис проверки токена.
  function mockAuthentication(): void {
    app.diContainer.register({
      authService: asValue({ verifyAccessToken }),
    });
  }

  //Подменяет зарегистрированных поставщиков воспроизведения.
  function mockProviders(
    providers: readonly PlaybackProvider[],
  ): void {
    app.diContainer.register({
      playbackProviders: asValue(providers),
    });
  }

  it("returns 200 for a supported SoundCloud track", async () => {
    mockAuthentication();

    const response = await app.inject({
      method: "GET",
      url: endpoint,
      headers,
    });

    expect(response.statusCode).toBe(200);

    expect(verifyAccessToken).toHaveBeenCalledWith("token-a");

    const body = response.json();

    expect(body).toMatchObject({
      trackId,
      playback: {
        type: "embed",
        source: "soundcloud",
        url: expect.any(String),
      },
    });

    const url = new URL(body.playback.url);

    expect(url.origin).toBe("https://w.soundcloud.com");

    expect(url.searchParams.get("url")).toBe(
      "https://api.soundcloud.com/tracks/2080701555",
    );
  });

  it("returns 401 without access token", async () => {
    mockAuthentication();

    const response = await app.inject({
      method: "GET",
      url: endpoint,
    });

    expect(response.statusCode).toBe(401);
    expect(verifyAccessToken).not.toHaveBeenCalled();
  });

  it("returns 401 for an invalid access token", async () => {
    const response = await app.inject({
      method: "GET",
      url: endpoint,
      headers: {
        authorization: "Bearer invalid-token",
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it("rejects invalid track identifiers", async () => {
    mockAuthentication();

    const resolve = vi.fn().mockResolvedValue(playback);

    mockProviders([
      {
        source: "soundcloud",
        supports: () => true,
        resolve,
      },
    ]);

    const response = await app.inject({
      method: "GET",
      url: "/playback/tracks/invalid/resolve",
      headers,
    });

    expect(response.statusCode).toBe(400);
    expect(resolve).not.toHaveBeenCalled();
  });

  it("passes track ID and authenticated user ID", async () => {
    mockAuthentication();

    const resolve = vi.fn().mockResolvedValue(playback);

    mockProviders([
      {
        source: "soundcloud",
        supports: () => true,
        resolve,
      },
    ]);

    const response = await app.inject({
      method: "GET",
      url: endpoint,
      headers,
    });

    expect(response.statusCode).toBe(200);

    expect(resolve).toHaveBeenCalledWith({
      trackId,
      userId: "user-a",
    });
  });

  it("returns 422 for an unsupported YouTube track", async () => {
    mockAuthentication();

    const response = await app.inject({
      method: "GET",
      url: "/playback/tracks/B_HSa1dEL9s/resolve",
      headers,
    });

    expect(response.statusCode).toBe(422);

    expect(response.json()).toMatchObject({
      statusCode: 422,
      code: "PLAYBACK_UNSUPPORTED",
    });
  });

  it("returns 404 when playback is not found", async () => {
    mockAuthentication();

    mockProviders([
      {
        source: "soundcloud",
        supports: () => true,
        resolve: vi.fn().mockResolvedValue(null),
      },
    ]);

    const response = await app.inject({
      method: "GET",
      url: endpoint,
      headers,
    });

    expect(response.statusCode).toBe(404);

    expect(response.json()).toMatchObject({
      statusCode: 404,
      code: "PLAYBACK_NOT_FOUND",
    });
  });

  it("returns 503 when playback is unavailable", async () => {
    mockAuthentication();

    mockProviders([
      {
        source: "soundcloud",
        supports: () => true,
        resolve: vi.fn().mockRejectedValue(
          new PlaybackUnavailableError(),
        ),
      },
    ]);

    const response = await app.inject({
      method: "GET",
      url: endpoint,
      headers,
    });

    expect(response.statusCode).toBe(503);

    expect(response.json()).toMatchObject({
      statusCode: 503,
      code: "PLAYBACK_UNAVAILABLE",
    });
  });

  it("returns safe 500 for unexpected provider errors", async () => {
    mockAuthentication();

    mockProviders([
      {
        source: "soundcloud",
        supports: () => true,
        resolve: vi.fn().mockRejectedValue(
          new Error("Sensitive provider error details"),
        ),
      },
    ]);

    const response = await app.inject({
      method: "GET",
      url: endpoint,
      headers,
    });

    expect(response.statusCode).toBe(500);

    expect(response.json()).toMatchObject({
      statusCode: 500,
      code: "INTERNAL_SERVER_ERROR",
    });

    expect(response.body).not.toContain(
      "Sensitive provider error details",
    );
  });
});