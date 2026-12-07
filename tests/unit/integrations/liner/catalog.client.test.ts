/**
 * Модульный тест фабрики Axios-клиента каталога.
 *
 * Проверяет конфигурацию HTTP-клиента
 * без сетевых запросов и переменных окружения.
 */

import { describe, expect, it } from "vitest";

import { createCatalogClient } from "../../../../src/infrastructure/integrations/liner/catalog.client.js";

describe("Catalog Client", () => {
  it("creates Axios client with Catalog URL and API key", () => {
    const client = createCatalogClient(
      "https://catalog.example.test",
      "test-api-key",
    );

    expect(client.defaults.baseURL).toBe("https://catalog.example.test");
    expect(client.defaults.timeout).toBe(10_000);
    expect(client.defaults.headers.Authorization).toBe("Bearer test-api-key");
  });
});