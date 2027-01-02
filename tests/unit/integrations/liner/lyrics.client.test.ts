/**
 * Модульные тесты фабрики Axios-клиента Lyrics.
 *
 * Проверяют конфигурацию HTTP-клиента и обработку
 * отсутствующего API-ключа без сетевых запросов.
 */

import { describe, expect, it } from "vitest";

import { createLyricsClient } from "../../../../src/infrastructure/integrations/liner/lyrics.client.js";

describe("Lyrics Client", () => {
  it("creates Axios client with Lyrics URL and API key", () => {
    const client = createLyricsClient(
      "https://lyrics.example.test",
      "test-lyrics-key",
    );

    expect(client.defaults.baseURL).toBe("https://lyrics.example.test");
    expect(client.defaults.timeout).toBe(10_000);
    expect(client.defaults.headers.Authorization).toBe("Bearer test-lyrics-key");
  });

  it("rejects missing API key", () => {
    expect(() =>
      createLyricsClient(
        "https://lyrics.example.test",
        "",
      ),
    ).toThrow(
      "Lyrics Service URL and API key must be configured",
    );
  });
});