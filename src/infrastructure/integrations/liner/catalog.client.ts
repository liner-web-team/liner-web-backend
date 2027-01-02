/**
 * Фабрика Axios-клиента для микросервиса каталога LINER.
 *
 * Получает конфигурацию извне и создаёт HTTP-клиент
 * для взаимодействия с Catalog API.
 */

import axios from "axios";
import type { AxiosInstance } from "axios";

export function createCatalogClient(
  baseUrl: string,
  apiKey: string,
): AxiosInstance {
  if (!baseUrl || !apiKey) {
    throw new Error("Catalog Service URL and API key must be configured");
  }

  return axios.create({
    baseURL: baseUrl,
    timeout: 10_000,
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });
}