//Контракт зависимостей приложения LINER Web Backend.

import type { AxiosInstance } from "axios";

//Infrastructure.
import type { createDatabase } from "../infrastructure/database/postgres.connection.js";
import type { RedisClient } from "../infrastructure/redis/redis-client.js";
import type { RedisCache } from "../infrastructure/redis/redis-cache.js";
import type {
  CatalogService as LocalCatalogService,
} from "../infrastructure/integrations/local-catalog/modules/catalog/catalog.service.js";
import type { FastifyBaseLogger } from "fastify";

//Application — интерфейсы репозиториев.
import type { AuthRepository } from "../application/interfaces/repositories/auth-repository.interface.js";
import type { SessionRepository } from "../application/interfaces/repositories/session-repository.interface.js";
import type { PlaybackEventRepository } from "../application/interfaces/repositories/playback-event-repository.interface.js";
import type { PlaybackHistoryRepository } from "../application/interfaces/repositories/playback-history-repository.interface.js";

//Application — интерфейсы интеграций.
import type { CatalogGateway } from "../application/interfaces/integrations/catalog-gateway.interface.js";
import type { LyricsGateway } from "../application/interfaces/integrations/lyrics-gateway.interface.js";
import type { PlaybackProvider } from "../application/interfaces/integrations/playback-provider.interface.js";

//Application — интерфейсы безопасности.
import type { PasswordHasher } from "../application/interfaces/security/password-hasher.interface.js";
import type { AccessTokenService } from "../application/interfaces/security/access-token-service.interface.js";
import type { RefreshTokenService } from "../application/interfaces/security/refresh-token-service.interface.js";
import type { SignupNetworkService } from "../application/interfaces/security/signup-network-service.interface.js";

//Application — интерфейсы прикладных сервисов.
import type { AuthService } from "../application/interfaces/services/auth-service.interface.js";
import type { CatalogService } from "../application/interfaces/services/catalog-service.interface.js";
import type { LyricsService } from "../application/interfaces/services/lyrics-service.interface.js";
import type { PlaybackService } from "../application/interfaces/services/playback-service.interface.js";
import type { PlaybackEventService } from "../application/interfaces/services/playback-event-service.interface.js";
import type { PlaybackHistoryService } from "../application/interfaces/services/playback-history-service.interface.js";

//Presentation — HTTP-контроллеры.
import type { AuthController } from "../presentation/controllers/auth.controller.js";
import type { CatalogController } from "../presentation/controllers/catalog.controller.js";
import type { LyricsController } from "../presentation/controllers/lyrics.controller.js";
import type { PlaybackController } from "../presentation/controllers/playback.controller.js";
import type { PlaybackEventController } from "../presentation/controllers/playback-event.controller.js";
import type { PlaybackHistoryController } from "../presentation/controllers/playback-history.controller.js";



export interface AppDependencies {
  //Настройки безопасности HTTP Cookie.
  secureRefreshCookie: boolean;

  //База данных.
  db?: ReturnType<typeof createDatabase>["db"];

  //Общий Redis-клиент приложения.
  redis: RedisClient | null;

  //Логирование приложения.
  logger: FastifyBaseLogger;

  //Внутренний музыкальный каталог.
  catalogCache: RedisCache;
  localCatalogService: LocalCatalogService;

  //Проверка пользовательского лимита запросов каталога.
  catalogRateLimit: (userId: string) => Promise<void>;

  //HTTP-клиенты внешних микросервисов.
  catalogClient: AxiosInstance;
  lyricsClient: AxiosInstance;

  //Шлюзы внешних интеграций.
  catalogGateway: CatalogGateway;
  lyricsGateway: LyricsGateway;

  //Поставщики источников воспроизведения.
  playbackProviders: readonly PlaybackProvider[];

  //Репозитории.
  authRepository: AuthRepository;
  sessionRepository: SessionRepository;
  playbackEventRepository: PlaybackEventRepository;
  playbackHistoryRepository: PlaybackHistoryRepository;

  //Сервисы безопасности.
  passwordHasher: PasswordHasher;
  accessTokenService: AccessTokenService;
  refreshTokenService: RefreshTokenService;
  signupNetworkService: SignupNetworkService;

  //Прикладные сервисы.
  authService: AuthService;
  catalogService: CatalogService;
  lyricsService: LyricsService;
  playbackService: PlaybackService;
  playbackEventService: PlaybackEventService;
  playbackHistoryService: PlaybackHistoryService;

  //HTTP-контроллеры.
  authController: AuthController;
  catalogController: CatalogController;
  lyricsController: LyricsController;
  playbackController: PlaybackController;
  playbackEventController: PlaybackEventController;
  playbackHistoryController: PlaybackHistoryController;
}