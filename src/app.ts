//Сборка приложения LINER Web Backend.
//Создаёт сервер Fastify, подключает DI-контейнер,
//регистрирует плагины, обработчики ошибок и HTTP-маршруты.

import Fastify from "fastify";
import type {
  FastifyInstance,
  FastifyServerOptions,
} from "fastify";

import { fastifyAwilixPlugin } from "@fastify/awilix";
import { asValue } from "awilix";
import cookie from "@fastify/cookie";

//Configuration.
import { env } from "./config/env.js";

//Composition Root.
import rateLimitPlugin from "./composition/rate-limit.plugin.js";
import { createDependencyContainer } from "./composition/container.js";
import { registerDependencies } from "./composition/registrations.js";
import databasePlugin from "./composition/database.plugin.js";

//Presentation — обработка ошибок и плагины.
import { errorHandler } from "./presentation/errors/error-handler.js";
import { registerCors } from "./presentation/plugins/cors.js";
import redisPlugin from "./composition/redis.plugin.js";

//Presentation — middleware.
import { createRequireAuth } from "./presentation/middleware/require-auth.js";

//Presentation — HTTP-маршруты.
import { healthRoutes } from "./presentation/routes/health.routes.js";
import { authRoutes } from "./presentation/routes/auth.routes.js";
import { catalogRoutes } from "./presentation/routes/catalog.routes.js";
import { lyricsRoutes } from "./presentation/routes/lyrics.routes.js";
import { playbackRoutes } from "./presentation/routes/playback.routes.js";
import { playbackEventRoutes } from "./presentation/routes/playback-event.routes.js";
import { playbackHistoryRoutes } from "./presentation/routes/playback-history.routes.js";

interface AppConfig {
  enableDatabase?: boolean;
  database?: FastifyInstance["db"];
}

export function buildApp(
  options: FastifyServerOptions = {},
  config: AppConfig = {},
): FastifyInstance {
  const app = Fastify(options);

  const container = createDependencyContainer();

  registerDependencies(container);

  app.setErrorHandler(errorHandler);

  registerCors(app, env.corsOrigins);

  app.register(cookie);

  app.register(redisPlugin);

  app.register(rateLimitPlugin);

  if (config.database) {
    app.decorate("db", config.database);
  } else if (config.enableDatabase) {
    app.register(databasePlugin);
  }

  app.register(fastifyAwilixPlugin, {
    container,
    disposeOnClose: true,
    disposeOnResponse: true,
  });

  //Регистрирует инфраструктурные зависимости после запуска плагинов.
  app.addHook("onReady", async () => {
    container.register({
      redis: asValue(app.redis),
      logger: asValue(app.log),
    });

    if (app.hasDecorator("db")) {
      container.register({
        db: asValue(app.db),
      });
    }
  });

  //Создаёт middleware авторизации.
  //AuthService разрешается в рамках текущего HTTP-запроса.
  const requireAuth = createRequireAuth(
    (request) => request.diScope.resolve("authService"),
  );

  //Регистрация HTTP-маршрутов.
  app.register(healthRoutes);

  app.register(authRoutes, {
    prefix: "/auth",

    requireAuth,
    allowedOrigins: env.corsOrigins,
    getSignupNetworkService: () =>
      container.resolve("signupNetworkService"),

    getAuthController: (request) =>
      request.diScope.resolve("authController"),
  });

  app.register(catalogRoutes, {
    prefix: "/catalog",

    requireAuth,

    getCatalogController: (request) =>
      request.diScope.resolve("catalogController"),
  });

  app.register(lyricsRoutes, {
    prefix: "/lyrics",

    requireAuth,

    getLyricsController: (request) =>
      request.diScope.resolve("lyricsController"),
  });

  app.register(playbackRoutes, {
    prefix: "/playback",

    requireAuth,

    getPlaybackController: (request) =>
      request.diScope.resolve("playbackController"),
  });

  // Регистрирует защищённый маршрут записи событий воспроизведения.
  app.register(playbackEventRoutes, {
    prefix: "/v1/me/playback",

    requireAuth,

    getPlaybackEventController: (request) =>
      request.diScope.resolve("playbackEventController"),
  });

  //Регистрирует защищённый маршрут получения истории прослушивания.
  app.register(playbackHistoryRoutes, {
    prefix: "/v1/me",

    requireAuth,

    getPlaybackHistoryController: (request) =>
      request.diScope.resolve("playbackHistoryController"),
  });

  return app;
}