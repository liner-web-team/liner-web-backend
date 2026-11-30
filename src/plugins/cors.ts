// Настройка политики CORS для браузерных запросов к Backend.
import cors from "@fastify/cors";
import type { FastifyInstance } from "fastify";

import { env } from "../config/env.js";

export function registerCors(app: FastifyInstance): void {
  if (env.corsOrigins.length === 0) {
    return;
  }

  app.register(cors, {
    origin: [...env.corsOrigins],
    credentials: true,
  });
}