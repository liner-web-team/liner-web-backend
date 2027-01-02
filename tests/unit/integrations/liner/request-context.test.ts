
/**
 * Проверяет формирование пользовательского контекста
 * для запросов к микросервисам Catalog и Lyrics.
 * Гарантирует изоляцию заголовков разных пользователей.
 */

import { describe, expect, it } from "vitest";

import { createLinerRequestConfig } from "../../../../src/infrastructure/integrations/liner/request-context.js";

describe("Liner Request Context", () => {
  it("adds authenticated user ID to request headers", () => {
    const config = createLinerRequestConfig("user-123");

    expect(config.headers).toEqual({
      "x-liner-user-id": "user-123",
    });
  });

  it("creates independent configurations for different users", () => {
    const first = createLinerRequestConfig("user-123");
    const second = createLinerRequestConfig("user-456");

    expect(first).not.toBe(second);
    expect(first.headers).toEqual({
      "x-liner-user-id": "user-123",
    });
    expect(second.headers).toEqual({
      "x-liner-user-id": "user-456",
    });
  });

  it("rejects empty user ID", () => {
    expect(() => createLinerRequestConfig("")).toThrow(
      "Authenticated user ID is required",
    );

    expect(() => createLinerRequestConfig("   ")).toThrow(
      "Authenticated user ID is required",
    );
  });
});
