import { describe, it, expect, beforeEach, afterEach } from "vitest";

import { buildApp } from "../../src/app.js";
import { AppError } from "../../src/shared/errors/app-error.js";
import { Writable } from "node:stream";
import { AxiosError } from "axios";

let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  app = buildApp();
});

afterEach(async () => {
  await app.close();
});

describe("Error Handler", () => {
  it("returns 400 for AppError", async () => {
    app.get("/test/app-error", async () => {
      throw new AppError("Invalid request", 400, "INVALID_REQUEST");
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/app-error",
    });

    expect(response.statusCode).toBe(400);

    expect(response.json()).toEqual({
      statusCode: 400,
      code: "INVALID_REQUEST",
      message: "Invalid request",
    });
  });

  it("returns safe 500 for unexpected errors", async () => {
    app.get("/test/internal-error", async () => {
      throw new Error("Internal failure details");
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/internal-error",
    });

    expect(response.statusCode).toBe(500);

    expect(response.json()).toEqual({
      statusCode: 500,
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal Server Error",
    });
  });

  it("logs unexpected errors with Pino", async () => {
    const logLines: string[] = [];

    const stream = new Writable({
      write(chunk, _encoding, callback) {
        logLines.push(chunk.toString());
        callback();
      },
    });

    const loggingApp = buildApp({
      logger: {
        level: "info",
        stream,
      },
    });

    try {
      loggingApp.get("/test/logged-error", async () => {
        throw new Error("Private diagnostic details");
      });

      const response = await loggingApp.inject({
        method: "GET",
        url: "/test/logged-error",
      });

      expect(response.statusCode).toBe(500);

      const events = logLines
        .join("")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));


      expect(events).toContainEqual(
        expect.objectContaining({
          level: 50,
          msg: "Unhandled server error",
          errorType: "Error",
          statusCode: 500,
        }),
      );

      expect(JSON.stringify(events)).not.toContain(
        "Private diagnostic details",
      );

    } finally {
      await loggingApp.close();
    }
  });


  it("returns safe 504 for upstream timeout", async () => {
    // Имитирует превышение времени ожидания внешнего API.
    app.get("/test/upstream-timeout", async () => {
      throw new AxiosError(
        "timeout of 10000ms exceeded",
        "ECONNABORTED",
      );
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/upstream-timeout",
    });

    expect(response.statusCode).toBe(504);

    expect(response.json()).toEqual({
      statusCode: 504,
      code: "UPSTREAM_TIMEOUT",
      message: "Upstream service timed out",
    });

    expect(response.body).not.toContain("10000ms");
  });


  it("returns safe 429 for upstream rate limit", async () => {
    // Имитирует ограничение запросов со стороны микросервиса.
    app.get("/test/upstream-rate-limit", async () => {
      throw Object.assign(
        new AxiosError(
          "Sensitive upstream rate limit details",
          "ERR_BAD_RESPONSE",
        ),
        {
          response: {
            status: 429,
            data: {
              code: "RATE_LIMITED",
            },
            headers: {
              "retry-after": "15",
            },
          },
        },
      );
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/upstream-rate-limit",
    });

    expect(response.statusCode).toBe(429);

    expect(response.json()).toEqual({
      statusCode: 429,
      code: "RATE_LIMITED",
      message: "Upstream rate limit exceeded",
    });

    expect(response.headers["retry-after"]).toBe("15");

    expect(response.body).not.toContain(
      "Sensitive upstream rate limit details",
    );
  });


  it("returns safe 502 for upstream server errors", async () => {
    // Имитирует HTTP 503 от внешнего микросервиса.
    app.get("/test/upstream-server-error", async () => {
      throw Object.assign(
        new AxiosError(
          "Sensitive upstream server details",
          "ERR_BAD_RESPONSE",
        ),
        {
          response: {
            status: 503,
            data: {
              code: "SERVICE_UNAVAILABLE",
            },
          },
        },
      );
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/upstream-server-error",
    });

    expect(response.statusCode).toBe(502);

    expect(response.json()).toEqual({
      statusCode: 502,
      code: "UPSTREAM_ERROR",
      message: "Upstream service unavailable",
    });

    expect(response.body).not.toContain(
      "Sensitive upstream server details",
    );
  });


  it("returns safe 502 when upstream connection is refused", async () => {
    // Имитирует отказ соединения с внешним микросервисом.
    app.get("/test/upstream-connection-refused", async () => {
      throw new AxiosError(
        "connect ECONNREFUSED 127.0.0.1:3102",
        "ECONNREFUSED",
      );
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/upstream-connection-refused",
    });

    expect(response.statusCode).toBe(502);

    expect(response.json()).toEqual({
      statusCode: 502,
      code: "UPSTREAM_ERROR",
      message: "Upstream service unavailable",
    });

    expect(response.body).not.toContain("127.0.0.1:3102");
    expect(response.body).not.toContain("ECONNREFUSED");
  });


  it("returns safe 502 when upstream DNS lookup fails", async () => {
    // Имитирует ошибку определения адреса микросервиса.
    app.get("/test/upstream-dns-error", async () => {
      throw new AxiosError(
        "getaddrinfo ENOTFOUND internal-lyrics-service",
        "ENOTFOUND",
      );
    });

    const response = await app.inject({
      method: "GET",
      url: "/test/upstream-dns-error",
    });

    expect(response.statusCode).toBe(502);

    expect(response.json()).toEqual({
      statusCode: 502,
      code: "UPSTREAM_ERROR",
      message: "Upstream service unavailable",
    });

    expect(response.body).not.toContain(
      "internal-lyrics-service",
    );

    expect(response.body).not.toContain("ENOTFOUND");
  });


});
