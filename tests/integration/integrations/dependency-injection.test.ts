/**
 * Интеграционные тесты контейнера зависимостей LINER.
 *
 * Проверяют создание контейнера, независимость приложений,
 * подключение базы данных и жизненный цикл Scoped
 * в рамках HTTP-запросов.
 */

import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";

import { buildApp } from "../../../src/app.js";

describe("Dependency Injection", () => {
  const apps: FastifyInstance[] = [];

  afterEach(async () => {
    await Promise.all(apps.map((app) => app.close()));
    apps.length = 0;
  });

  it("provides Awilix container to Fastify", async () => {
    const app = buildApp({}, { enableDatabase: false });
    apps.push(app);

    await app.ready();

    expect(app.diContainer).toBeDefined();
  });

  it("creates an independent container for each application", async () => {
    const firstApp = buildApp({}, { enableDatabase: false });
    const secondApp = buildApp({}, { enableDatabase: false });

    apps.push(firstApp, secondApp);

    await Promise.all([
      firstApp.ready(),
      secondApp.ready(),
    ]);

    expect(firstApp.diContainer).not.toBe(secondApp.diContainer);
  });

  it("works without a database connection", async () => {
    const app = buildApp({}, { enableDatabase: false });
    apps.push(app);

    const response = await app.inject({
      method: "GET",
      url: "/health",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });

  it("injects the existing database instance into Awilix", async () => {
    const mockDb = {} as FastifyInstance["db"];

    const app = buildApp({}, { database: mockDb });
    apps.push(app);

    await app.ready();

    expect(app.hasDecorator("db")).toBe(true);
    expect(app.db).toBe(mockDb);

    const resolvedDb =
      app.diContainer.resolve<FastifyInstance["db"]>("db");

    expect(resolvedDb).toBe(mockDb);
  });

  // Проверяет жизненный цикл контроллера в Request Scope.
  it("reuses scoped controllers within a request and isolates them between requests", async () => {
    const app = buildApp({}, { enableDatabase: false });
    apps.push(app);

    const instances: unknown[] = [];

    // Временный маршрут, существующий только в этом тесте.
    app.get("/__test/di-scope", async (request) => {
      const firstController =
        request.diScope.resolve("catalogController");

      const secondController =
        request.diScope.resolve("catalogController");

      instances.push(firstController);

      return {
        sameInstance: firstController === secondController,
      };
    });

    const firstResponse = await app.inject({
      method: "GET",
      url: "/__test/di-scope",
    });

    const secondResponse = await app.inject({
      method: "GET",
      url: "/__test/di-scope",
    });

    expect(firstResponse.statusCode).toBe(200);
    expect(secondResponse.statusCode).toBe(200);

    // Внутри каждого запроса используется один экземпляр.
    expect(firstResponse.json()).toEqual({
      sameInstance: true,
    });

    expect(secondResponse.json()).toEqual({
      sameInstance: true,
    });

    // Разные запросы получают разные экземпляры.
    expect(instances).toHaveLength(2);
    expect(instances[0] === instances[1]).toBe(false);
  });
});