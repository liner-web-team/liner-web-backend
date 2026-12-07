/**
 * Создание контейнера зависимостей приложения LINER.
 *
 * Настраивает Awilix и предоставляет типизированный
 * контейнер для регистрации компонентов приложения.
 */

import { createContainer, InjectionMode } from "awilix";

import type { AppDependencies } from "./app-dependencies.js";

export function createDependencyContainer() {
  return createContainer<AppDependencies>({
    // Внедрение зависимостей по именам через объект.
    injectionMode: InjectionMode.PROXY,

    // Проверка корректности жизненных циклов зависимостей.
    strict: true,
  });
}

// Тип контейнера зависимостей приложения.
export type DependencyContainer =
  ReturnType<typeof createDependencyContainer>;

// Расширяет типизацию контейнера Fastify Awilix.
declare module "@fastify/awilix" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Cradle extends AppDependencies {}
}