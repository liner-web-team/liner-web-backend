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

//Infrastructure — компоненты интеграции SoundCloud.
import { createSoundCloudTokenProvider } from "../infrastructure/integrations/playback/soundcloud/soundcloud-token.provider.js";
import { createSoundCloudClient } from "../infrastructure/integrations/playback/soundcloud/soundcloud.client.js";
import { createSoundCloudStreamResolver } from "../infrastructure/integrations/playback/soundcloud/soundcloud-stream.resolver.js";
import { createSoundCloudProvider } from "../infrastructure/integrations/playback/soundcloud/soundcloud.provider.js";

//Infrastructure — репозитории.
import { createAuthRepository } from "../infrastructure/repositories/auth.repository.js";
import { createSessionRepository } from "../infrastructure/repositories/session.repository.js";

//Infrastructure — сервисы безопасности.
import { Argon2PasswordHasher } from "../infrastructure/security/argon2-password-hasher.js";
import { JwtAccessTokenService } from "../infrastructure/security/jwt-access-token.service.js";
import { CryptoRefreshTokenService } from "../infrastructure/security/crypto-refresh-token.service.js";

//Infrastructure — реализации прикладных сервисов.
import { createAuthService } from "../infrastructure/services/auth.service.js";
import { createCatalogService } from "../infrastructure/services/catalog.service.js";
import { createLyricsService } from "../infrastructure/services/lyrics.service.js";
import { createPlaybackService } from "../infrastructure/services/playback.service.js";

//Presentation — HTTP-контроллеры.
import { AuthController } from "../presentation/controllers/auth.controller.js";
import { CatalogController } from "../presentation/controllers/catalog.controller.js";
import { LyricsController } from "../presentation/controllers/lyrics.controller.js";
import { PlaybackController } from "../presentation/controllers/playback.controller.js";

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

    //Infrastructure — шлюзы интеграций.

    catalogGateway: asFunction(
      ({ catalogClient }: AppDependencies) =>
        createCatalogGateway(catalogClient),
    ).scoped(),

    lyricsGateway: asFunction(
      ({ lyricsClient }: AppDependencies) =>
        createLyricsGateway(lyricsClient),
    ).scoped(),

    //Infrastructure — компоненты интеграции SoundCloud.

    soundCloudTokenProvider: asFunction(
      () =>
        createSoundCloudTokenProvider({
          clientId: env.soundCloudClientId,
          clientSecret: env.soundCloudClientSecret,
        }),
    ).singleton(),

    soundCloudClient: asFunction(
      ({ soundCloudTokenProvider }: AppDependencies) =>
        createSoundCloudClient(soundCloudTokenProvider),
    ).singleton(),

    soundCloudStreamResolver: asFunction(
      ({ soundCloudClient }: AppDependencies) =>
        createSoundCloudStreamResolver(soundCloudClient),
    ).singleton(),

    //Infrastructure — поставщики воспроизведения.

    playbackProviders: asFunction(
      (
        dependencies: AppDependencies,
      ): AppDependencies["playbackProviders"] => {
        switch (env.soundCloudPlaybackMode) {
          case "direct":
            return [
              createSoundCloudProvider(
                dependencies.soundCloudStreamResolver,
              ),
            ];

          case "embed":
            return [createSoundCloudProvider()];

          case "disabled":
            return [];

          default:
            throw new Error(
              "Invalid SoundCloud playback mode",
            );
        }
      },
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

    //Infrastructure — сервисы безопасности.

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
  } satisfies NameAndRegistrationPair<AppDependencies>;

  container.register(registrations);
}