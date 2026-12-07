/**
 * Создаёт подключение к PostgreSQL и экземпляр Drizzle ORM.
 *
 * Получает строку подключения извне, не обращаясь
 * непосредственно к переменным окружения приложения.
 */

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

export function createDatabase(databaseUrl: string) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL must be configured");
  }

  const sql = postgres(databaseUrl, {
    max: 1,
    prepare: false,
  });

  const db = drizzle(sql);

  return { db, sql };
}