/**
 * Фабрика Axios-клиента для микросервиса Lyrics LINER.
 *
 * Получает конфигурацию извне и создаёт HTTP-клиент
 * для взаимодействия с Lyrics API.
 */

import axios from "axios";
import type { AxiosInstance } from "axios";

export function createLyricsClient(
  baseUrl: string,
  apiKey: string,
): AxiosInstance {
  if (!baseUrl || !apiKey) {
    throw new Error("Lyrics Service URL and API key must be configured");
  }

  return axios.create({
    baseURL: baseUrl,
    timeout: 10_000,
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
  });
}