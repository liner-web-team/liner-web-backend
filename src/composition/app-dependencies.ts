/**
 * Контракт зависимостей приложения LINER Web Backend.
 *
 * Описывает имена и типы компонентов, регистрируемых
 * в контейнере Dependency Injection.
 *
 * Используется исключительно на уровне Composition Root.
 */

// Внешние библиотеки.
import type { AxiosInstance } from "axios";

// Infrastructure.
import type { createDatabase } from "../infrastructure/database/postgres.connection.js";

// Application — интерфейсы репозиториев.
import type { AuthRepository } from "../application/interfaces/repositories/auth-repository.interface.js";
import type { SessionRepository } from "../application/interfaces/repositories/session-repository.interface.js";

// Application — интерфейсы интеграций.
import type { CatalogGateway } from "../application/interfaces/integrations/catalog-gateway.interface.js";
import type { LyricsGateway } from "../application/interfaces/integrations/lyrics-gateway.interface.js";

// Application — интерфейсы безопасности.
import type { PasswordHasher } from "../application/interfaces/security/password-hasher.interface.js";
import type { AccessTokenService } from "../application/interfaces/security/access-token-service.interface.js";
import type { RefreshTokenService } from "../application/interfaces/security/refresh-token-service.interface.js";

// Application — прикладные сервисы.
import type { createAuthService } from "../application/services/auth.service.js";
import type { createCatalogService } from "../application/services/catalog.service.js";
import type { createLyricsService } from "../application/services/lyrics.service.js";

// Presentation — HTTP-контроллеры.
import type { AuthController } from "../presentation/controllers/auth.controller.js";
import type { CatalogController } from "../presentation/controllers/catalog.controller.js";
import type { LyricsController } from "../presentation/controllers/lyrics.controller.js";

export interface AppDependencies {
  // Настройки безопасности HTTP Cookie.
  secureRefreshCookie: boolean;

  // База данных.
  db?: ReturnType<typeof createDatabase>["db"];

  // HTTP-клиенты внешних микросервисов.
  catalogClient: AxiosInstance;
  lyricsClient: AxiosInstance;

  // Шлюзы внешних интеграций.
  catalogGateway: CatalogGateway;
  lyricsGateway: LyricsGateway;

  // Репозитории.
  authRepository: AuthRepository;
  sessionRepository: SessionRepository;

  // Сервисы безопасности.
  passwordHasher: PasswordHasher;
  accessTokenService: AccessTokenService;
  refreshTokenService: RefreshTokenService;

  // Прикладные сервисы.
  authService: ReturnType<typeof createAuthService>;
  catalogService: ReturnType<typeof createCatalogService>;
  lyricsService: ReturnType<typeof createLyricsService>;

  // HTTP-контроллеры.
  authController: AuthController;
  catalogController: CatalogController;
  lyricsController: LyricsController;
}