/**
 * Подключение PostgreSQL к приложению Fastify.
 *
 * Передаёт конфигурацию инфраструктурному компоненту,
 * предоставляет экземпляр Drizzle приложению
 * и закрывает соединение при остановке сервера.
 */

import fp from "fastify-plugin";
import type { FastifyPluginAsync } from "fastify";

import { env } from "../config/env.js";
import { createDatabase } from "../infrastructure/database/postgres.connection.js";

// Расширяет тип FastifyInstance экземпляром базы данных.
declare module "fastify" {
  interface FastifyInstance {
    db: ReturnType<typeof createDatabase>["db"];
  }
}

const databasePlugin: FastifyPluginAsync = async (app) => {
  const { db, sql } = createDatabase(env.databaseUrl);

  app.decorate("db", db);

  // Закрывает подключение при остановке приложения.
  app.addHook("onClose", async () => {
    await sql.end();
  });
};

export default fp(databasePlugin, {
  name: "database",
});