//настройка политики CORS для браузерных запросов к Backend.
import cors from "@fastify/cors";
import type { FastifyInstance } from "fastify";

import { env } from "../config/env.js";

export function registerCors(app: FastifyInstance): void {
  if (env.corsOrigin === "") {
    return;
  }

  // Поддержка нескольких origins через запятую: "https://web.notliner.lol,http://localhost:5173"
  const origins = env.corsOrigin.split(",").map((o) => o.trim());
  const origin = origins.length === 1 ? origins[0] : origins;

  app.register(cors, {
    origin,
    credentials: true,
  });
}
