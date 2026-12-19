//Интеграционные тесты контейнера зависимостей LINER.
//Проверяют регистрацию компонентов, независимость контейнеров
//и жизненные циклы зависимостей приложения.

import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { asValue } from "awilix";

import { buildApp } from "../../../src/app.js";

import type { AppDependencies } from "../../../src/composition/app-dependencies.js";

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

    expect(firstApp.diContainer).not.toBe(
      secondApp.diContainer,
    );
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

  //Проверяет жизненный цикл контроллера в Request Scope.
  it("reuses scoped controllers within a request and isolates them between requests", async () => {
    const app = buildApp({}, { enableDatabase: false });
    apps.push(app);

    const instances: unknown[] = [];

    //Временный маршрут для проверки Request Scope.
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

    expect(firstResponse.json()).toEqual({
      sameInstance: true,
    });

    expect(secondResponse.json()).toEqual({
      sameInstance: true,
    });

    expect(instances).toHaveLength(2);
    expect(instances[0] === instances[1]).toBe(false);
  });

  //Проверяет регистрацию SoundCloud и жизненный цикл Singleton.
  it("registers singleton playback providers independently for each application", async () => {
    const firstApp = buildApp({}, { enableDatabase: false });
    const secondApp = buildApp({}, { enableDatabase: false });

    apps.push(firstApp, secondApp);

    await Promise.all([
      firstApp.ready(),
      secondApp.ready(),
    ]);

    const firstProviders =
      firstApp.diContainer.resolve<
        AppDependencies["playbackProviders"]
      >("playbackProviders");

    const repeatedProviders =
      firstApp.diContainer.resolve<
        AppDependencies["playbackProviders"]
      >("playbackProviders");

    const secondProviders =
      secondApp.diContainer.resolve<
        AppDependencies["playbackProviders"]
      >("playbackProviders");

    const soundCloudProvider = firstProviders.find(
      (provider) => provider.source === "soundcloud",
    );

    expect(soundCloudProvider).toBeDefined();

    expect(
      soundCloudProvider?.supports("sc:2080701555"),
    ).toBe(true);

    //Один контейнер использует общий набор поставщиков.
    expect(firstProviders === repeatedProviders).toBe(true);

    //Разные приложения имеют независимые наборы поставщиков.
    expect(firstProviders === secondProviders).toBe(false);
  });

  //Проверяет жизненные циклы компонентов Playback в HTTP-запросах.
  it("shares playback providers and isolates scoped playback components between requests", async () => {
    const app = buildApp({}, { enableDatabase: false });
    apps.push(app);

    const instances: Pick<
      AppDependencies,
      "playbackProviders" | "playbackService" | "playbackController"
    >[] = [];

    app.get("/__test/playback-di-scope", async (request) => {
      const playbackProviders =
        request.diScope.resolve<
          AppDependencies["playbackProviders"]
        >("playbackProviders");

      const playbackService =
        request.diScope.resolve<
          AppDependencies["playbackService"]
        >("playbackService");

      const playbackController =
        request.diScope.resolve<
          AppDependencies["playbackController"]
        >("playbackController");

      instances.push({
        playbackProviders,
        playbackService,
        playbackController,
      });

      return {
        sameProviders:
          playbackProviders ===
          request.diScope.resolve("playbackProviders"),

        sameService:
          playbackService ===
          request.diScope.resolve("playbackService"),

        sameController:
          playbackController ===
          request.diScope.resolve("playbackController"),
      };
    });

    const firstResponse = await app.inject({
      method: "GET",
      url: "/__test/playback-di-scope",
    });

    const secondResponse = await app.inject({
      method: "GET",
      url: "/__test/playback-di-scope",
    });

    expect(firstResponse.statusCode).toBe(200);
    expect(secondResponse.statusCode).toBe(200);

    const expectedResponse = {
      sameProviders: true,
      sameService: true,
      sameController: true,
    };

    expect(firstResponse.json()).toEqual(expectedResponse);
    expect(secondResponse.json()).toEqual(expectedResponse);

    expect(instances).toHaveLength(2);

    const [first, second] = instances;

    if (!first || !second) {
      throw new Error("Playback instances are missing");
    }

    //Singleton используется во всех запросах приложения.
    expect(
      first.playbackProviders === second.playbackProviders,
    ).toBe(true);

    //Scoped создаётся отдельно для каждого запроса.
    expect(
      first.playbackService === second.playbackService,
    ).toBe(false);

    expect(
      first.playbackController === second.playbackController,
    ).toBe(false);
  });

  // Проверяет изоляцию компонентов записи событий между HTTP-запросами.
  it("reuses playback event components within a request and isolates them between requests", async () => {
    const app = buildApp({}, {
      database: {} as FastifyInstance["db"],
    });
    apps.push(app);

    const instances: Pick<
      AppDependencies,
      "playbackEventController" | "playbackEventService" | "playbackEventRepository"
    >[] = [];

    // Разрешает компоненты в текущем Request Scope.
    app.get("/__test/playback-event-di-scope", async (request) => {
      const playbackEventController = request.diScope.resolve<
        AppDependencies["playbackEventController"]
      >("playbackEventController");
      const playbackEventService = request.diScope.resolve<
        AppDependencies["playbackEventService"]
      >("playbackEventService");
      const playbackEventRepository = request.diScope.resolve<
        AppDependencies["playbackEventRepository"]
      >("playbackEventRepository");

      instances.push({
        playbackEventController,
        playbackEventService,
        playbackEventRepository,
      });

      return {
        sameController: playbackEventController ===
          request.diScope.resolve("playbackEventController"),
        sameService: playbackEventService ===
          request.diScope.resolve("playbackEventService"),
        sameRepository: playbackEventRepository ===
          request.diScope.resolve("playbackEventRepository"),
      };
    });

    // Изолирует внешний Catalog от проверки жизненных циклов Playback Event.
    await app.ready();
    const catalogService: AppDependencies["catalogService"] = {
      // Запрещает непредусмотренный поиск в Catalog.
      async search() {
        throw new Error("Unexpected Catalog search in DI test");
      },
      // Запрещает непредусмотренное получение трека из Catalog.
      async getTrackById() {
        throw new Error("Unexpected Catalog track lookup in DI test");
      },
    };
    app.diContainer.register({
      catalogService: asValue(catalogService),
    });

    const firstResponse = await app.inject({
      method: "GET",
      url: "/__test/playback-event-di-scope",
    });
    const secondResponse = await app.inject({
      method: "GET",
      url: "/__test/playback-event-di-scope",
    });

    expect(
      firstResponse.statusCode,
      firstResponse.body,
    ).toBe(200);

    expect(
      secondResponse.statusCode,
      secondResponse.body,
    ).toBe(200);

    const expectedResponse = {
      sameController: true,
      sameService: true,
      sameRepository: true,
    };

    expect(firstResponse.json()).toEqual(expectedResponse);
    expect(secondResponse.json()).toEqual(expectedResponse);
    expect(instances).toHaveLength(2);

    const [first, second] = instances;
    if (!first || !second) {
      throw new Error("Playback event instances are missing");
    }

    // Проверяет изоляцию контроллеров между запросами.
    expect(
      first.playbackEventController === second.playbackEventController,
    ).toBe(false);

    // Проверяет изоляцию сервисов между запросами.
    expect(
      first.playbackEventService === second.playbackEventService,
    ).toBe(false);

    // Проверяет изоляцию репозиториев между запросами.
    expect(
      first.playbackEventRepository === second.playbackEventRepository,
    ).toBe(false);
  });
});
