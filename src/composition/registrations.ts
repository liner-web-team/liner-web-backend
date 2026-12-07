/**
 * Регистрация зависимостей приложения LINER Web Backend.
 *
 * Связывает прикладные интерфейсы с инфраструктурными
 * реализациями и внедряет зависимости в сервисы и контроллеры.
 *
 * Управляет жизненными циклами компонентов через Awilix.
 */

import {
    asClass,
  asValue,
    asFunction,
    type NameAndRegistrationPair,
} from "awilix";

// Composition.
import type { AppDependencies } from "./app-dependencies.js";
import type { DependencyContainer } from "./container.js";

// Configuration.
import { env } from "../config/env.js";

// Infrastructure — HTTP-клиенты.
import { createCatalogClient } from "../infrastructure/integrations/liner/catalog.client.js";
import { createLyricsClient } from "../infrastructure/integrations/liner/lyrics.client.js";

// Infrastructure — шлюзы интеграций.
import { createCatalogGateway } from "../infrastructure/integrations/liner/catalog.gateway.js";
import { createLyricsGateway } from "../infrastructure/integrations/liner/lyrics.gateway.js";

// Infrastructure — репозитории.
import { createAuthRepository } from "../infrastructure/repositories/auth.repository.js";
import { createSessionRepository } from "../infrastructure/repositories/session.repository.js";

// Infrastructure — сервисы безопасности.
import { Argon2PasswordHasher } from "../infrastructure/security/argon2-password-hasher.js";
import { JwtAccessTokenService } from "../infrastructure/security/jwt-access-token.service.js";
import { CryptoRefreshTokenService } from "../infrastructure/security/crypto-refresh-token.service.js";

// Application — прикладные сервисы.
import { createAuthService } from "../application/services/auth.service.js";
import { createCatalogService } from "../application/services/catalog.service.js";
import { createLyricsService } from "../application/services/lyrics.service.js";

// Presentation — HTTP-контроллеры.
import { AuthController } from "../presentation/controllers/auth.controller.js";
import { CatalogController } from "../presentation/controllers/catalog.controller.js";
import { LyricsController } from "../presentation/controllers/lyrics.controller.js";

export function registerDependencies(
    container: DependencyContainer,
): void {
    const registrations = {
    // Настройки безопасности HTTP Cookie.
    secureRefreshCookie: asValue(process.env.NODE_ENV === "production"),

        // ==================================================
        // INFRASTRUCTURE — HTTP-клиенты
        // ==================================================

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

        // ==================================================
        // INFRASTRUCTURE — шлюзы интеграций
        // ==================================================

        catalogGateway: asFunction(
            ({ catalogClient }: AppDependencies) =>
                createCatalogGateway(catalogClient),
        ).scoped(),

        lyricsGateway: asFunction(
            ({ lyricsClient }: AppDependencies) =>
                createLyricsGateway(lyricsClient),
        ).scoped(),

        // ==================================================
        // INFRASTRUCTURE — репозитории
        // ==================================================

        authRepository: asFunction(({ db }: AppDependencies) => {
            if (!db) {
                throw new Error("Database is not initialized");
            }

            return createAuthRepository(db);
        }).scoped(),

        sessionRepository: asFunction(({ db }: AppDependencies) => {
            if (!db) {
                throw new Error("Database is not initialized");
            }

            return createSessionRepository(db);
        }).scoped(),

        // ==================================================
        // INFRASTRUCTURE — сервисы безопасности
        // ==================================================

        passwordHasher: asClass(
            Argon2PasswordHasher,
        ).singleton(),

        accessTokenService: asFunction(
            () => new JwtAccessTokenService(env.jwtSecret),
        ).singleton(),

        refreshTokenService: asClass(
            CryptoRefreshTokenService,
        ).singleton(),

        // ==================================================
        // APPLICATION — прикладные сервисы
        // ==================================================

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

        // ==================================================
        // PRESENTATION — HTTP-контроллеры
        // ==================================================

        authController: asClass(
            AuthController,
        ).scoped(),

        catalogController: asClass(
            CatalogController,
        ).scoped(),

        lyricsController: asClass(
            LyricsController,
        ).scoped(),
    } satisfies NameAndRegistrationPair<AppDependencies>;

    container.register(registrations);
}