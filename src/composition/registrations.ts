//Регистрация зависимостей приложения LINER Web Backend и управление их жизненными циклами.

import {
  asClass,
  asValue,
  asFunction,
  type NameAndRegistrationPair,
} from "awilix";

//Composition.
import type { AppDependencies } from "./app-dependencies.js";
import type { DependencyContainer } from "./container.js";

//Configuration.
import { env } from "../config/env.js";

//Infrastructure — HTTP-клиенты.
import { createCatalogClient } from "../infrastructure/integrations/liner/catalog.client.js";
import { createLyricsClient } from "../infrastructure/integrations/liner/lyrics.client.js";

//Infrastructure — шлюзы интеграций.
import { createCatalogGateway } from "../infrastructure/integrations/liner/catalog.gateway.js";
import { createLyricsGateway } from "../infrastructure/integrations/liner/lyrics.gateway.js";
import { RedisCache } from "../infrastructure/redis/redis-cache.js";
import {
  createLocalCatalogGateway,
} from "../infrastructure/integrations/local-catalog/local-catalog.gateway.js";
import { createCatalogRateLimit } from "../infrastructure/integrations/local-catalog/catalog-rate-limit.js";

//Infrastructure — поставщики воспроизведения.
import { createSoundCloudProvider } from "../infrastructure/integrations/playback/soundcloud/soundcloud.provider.js";

//Infrastructure — репозитории.
import { createAuthRepository } from "../infrastructure/repositories/auth.repository.js";
import { createSessionRepository } from "../infrastructure/repositories/session.repository.js";
import { createPlaybackEventRepository } from "../infrastructure/repositories/playback-event.repository.js";
import { createPlaybackHistoryRepository } from "../infrastructure/repositories/playback-history.repository.js";

//Infrastructure — сервисы безопасности.
import { Argon2PasswordHasher } from "../infrastructure/security/argon2-password-hasher.js";
import { JwtAccessTokenService } from "../infrastructure/security/jwt-access-token.service.js";
import { CryptoRefreshTokenService } from "../infrastructure/security/crypto-refresh-token.service.js";
import { CryptoSignupNetworkService } from "../infrastructure/security/crypto-signup-network.service.js";

//Infrastructure — реализации прикладных сервисов.
import { createAuthService } from "../infrastructure/services/auth.service.js";
import { createCatalogService } from "../infrastructure/services/catalog.service.js";
import { createLyricsService } from "../infrastructure/services/lyrics.service.js";
import { createPlaybackService } from "../infrastructure/services/playback.service.js";
import { createPlaybackEventService } from "../infrastructure/services/playback-event.service.js";
import { createPlaybackHistoryService } from "../infrastructure/services/playback-history.service.js";
import {
  CatalogService as LocalCatalogService,
} from "../infrastructure/integrations/local-catalog/modules/catalog/catalog.service.js";

//Presentation — HTTP-контроллеры.
import { AuthController } from "../presentation/controllers/auth.controller.js";
import { CatalogController } from "../presentation/controllers/catalog.controller.js";
import { LyricsController } from "../presentation/controllers/lyrics.controller.js";
import { PlaybackController } from "../presentation/controllers/playback.controller.js";
import { PlaybackEventController } from "../presentation/controllers/playback-event.controller.js";
import { PlaybackHistoryController } from "../presentation/controllers/playback-history.controller.js";

export function registerDependencies(
  container: DependencyContainer,
): void {
  const registrations = {
    //Настройки безопасности HTTP Cookie.
    secureRefreshCookie: asValue(
      process.env.NODE_ENV === "production",
    ),

    //Infrastructure — HTTP-клиенты.

    catalogClient: asFunction(
      () =>
        createCatalogClient(
          env.linerCatalogApiBaseUrl,
          env.linerCatalogApiKey,
        ),
    ).singleton(),

    lyricsClient: asFunction(
      () =>
        createLyricsClient(
          env.linerLyricsApiBaseUrl,
          env.linerLyricsApiKey,
        ),
    ).singleton(),

    //Infrastructure — кеш внутреннего каталога.

    catalogCache: asFunction(
      ({ redis }: AppDependencies) => {
        if (!redis) {
          throw new Error("Catalog Redis is not initialized");
        }

        return new RedisCache(redis, "catalog");
      },
    ).singleton(),

    //Infrastructure — внутренний музыкальный каталог.

    localCatalogService: asFunction(
      ({
        redis,
        catalogCache,
        logger,
      }: AppDependencies) => {
        if (!redis) {
          throw new Error("Catalog Redis is not initialized");
        }

        return new LocalCatalogService({
          redis,
          cache: catalogCache,
          log: logger,
        });
      },
    ).singleton(),

    //Infrastructure — шлюзы интеграций.
    //Infrastructure — ограничение запросов музыкального каталога.
    catalogRateLimit: asFunction(
      ({ redis }: AppDependencies) => {
        if (!redis) {
          throw new Error("Catalog Redis is not initialized");
        }

        return createCatalogRateLimit(
          redis,
          env.catalogRatePerMinute,
        );
      },
    ).singleton(),

    //Выбирает реализацию каталога согласно конфигурации.
    catalogGateway: asFunction(
      (dependencies: AppDependencies) => {
        if (env.catalogMode === "local") {
          return createLocalCatalogGateway(
            dependencies.localCatalogService,
            dependencies.catalogRateLimit,
          );
        }

        return createCatalogGateway(
          dependencies.catalogClient,
        );
      },
    ).scoped(),

    lyricsGateway: asFunction(
      ({ lyricsClient }: AppDependencies) =>
        createLyricsGateway(lyricsClient),
    ).scoped(),

    //Infrastructure — поставщики воспроизведения.

    playbackProviders: asFunction(
      () => [createSoundCloudProvider()],
    ).singleton(),

    //Infrastructure — репозитории.

    authRepository: asFunction(
      ({ db }: AppDependencies) => {
        if (!db) {
          throw new Error("Database is not initialized");
        }

        return createAuthRepository(db);
      },
    ).scoped(),

    sessionRepository: asFunction(
      ({ db }: AppDependencies) => {
        if (!db) {
          throw new Error("Database is not initialized");
        }

        return createSessionRepository(db);
      },
    ).scoped(),

    playbackEventRepository: asFunction(
      ({ db }: AppDependencies) => {
        if (!db) {
          throw new Error("Database is not initialized");
        }

        return createPlaybackEventRepository(db);
      },
    ).scoped(),

    playbackHistoryRepository: asFunction(
      ({ db }: AppDependencies) => {
        if (!db) {
          throw new Error("Database is not initialized");
        }

        return createPlaybackHistoryRepository(db);
      },
    ).scoped(),

    //Infrastructure — сервисы безопасности.

    signupNetworkService: asFunction(
      () => new CryptoSignupNetworkService(env.signupNetworkSecret),
    ).singleton(),

    passwordHasher: asClass(
      Argon2PasswordHasher,
    ).singleton(),

    accessTokenService: asFunction(
      () => new JwtAccessTokenService(env.jwtSecret),
    ).singleton(),

    refreshTokenService: asClass(
      CryptoRefreshTokenService,
    ).singleton(),

    //Infrastructure — прикладные сервисы.

    authService: asFunction(
      ({
        authRepository,
        sessionRepository,
        passwordHasher,
        accessTokenService,
        refreshTokenService,
      }: AppDependencies) =>
        createAuthService(
          authRepository,
          sessionRepository,
          passwordHasher,
          accessTokenService,
          refreshTokenService,
          () => container.resolve("signupNetworkService"),
        ),
    ).scoped(),

    catalogService: asFunction(
      ({ catalogGateway }: AppDependencies) =>
        createCatalogService(catalogGateway),
    ).scoped(),

    lyricsService: asFunction(
      ({ lyricsGateway }: AppDependencies) =>
        createLyricsService(lyricsGateway),
    ).scoped(),

    playbackService: asFunction(
      ({ playbackProviders }: AppDependencies) =>
        createPlaybackService(playbackProviders),
    ).scoped(),

    playbackEventService: asFunction(
      ({
        playbackEventRepository,
        catalogService,
      }: AppDependencies) =>
        createPlaybackEventService(
          playbackEventRepository,
          catalogService,
        ),
    ).scoped(),

    playbackHistoryService: asFunction(
      ({ playbackHistoryRepository }: AppDependencies) =>
        createPlaybackHistoryService(playbackHistoryRepository),
    ).scoped(),

    //Presentation — HTTP-контроллеры.

    authController: asClass(
      AuthController,
    ).scoped(),

    catalogController: asClass(
      CatalogController,
    ).scoped(),

    lyricsController: asClass(
      LyricsController,
    ).scoped(),

    playbackController: asClass(
      PlaybackController,
    ).scoped(),

    playbackEventController: asClass(
      PlaybackEventController,
    ).scoped(),

    playbackHistoryController: asClass(
      PlaybackHistoryController,
    ).scoped(),

  } satisfies NameAndRegistrationPair<AppDependencies>;

  container.register(registrations);
}