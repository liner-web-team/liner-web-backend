/**
 * Формирует HTTP-конфигурацию для обращения к микросервисам LINER.
 * Передаёт идентификатор авторизованного пользователя отдельно
 * для каждого запроса, не изменяя общие настройки Axios-клиента.
 */

import type { AxiosRequestConfig } from "axios";

export function createLinerRequestConfig(
  authUserId: string,
): AxiosRequestConfig {
  if (!authUserId.trim()) {
    throw new Error("Authenticated user ID is required");
  }

  return {
    headers: {
      "x-liner-user-id": authUserId,
    },
  };
}