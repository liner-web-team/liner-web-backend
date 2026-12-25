//Настраивает политику CORS для браузерных запросов.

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
    exposedHeaders: ["Retry-After"],
  });
}