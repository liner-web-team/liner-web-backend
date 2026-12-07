/**
 * Настройка политики CORS для браузерных запросов
 * к HTTP-серверу LINER Web Backend.
 *
 * Получает список разрешённых origins извне,
 * не обращаясь непосредственно к конфигурации окружения.
 */

import cors from "@fastify/cors";
import type { FastifyInstance } from "fastify";

export function registerCors(
  app: FastifyInstance,
  corsOrigins: readonly string[],
): void {
  if (corsOrigins.length === 0) {
    return;
  }

  app.register(cors, {
    origin: [...corsOrigins],
    credentials: true,
  });
}