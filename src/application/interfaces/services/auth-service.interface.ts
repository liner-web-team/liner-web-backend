// Контракт сервиса регистрации, аутентификации
// и управления пользовательскими сессиями LINER.

import type {
  LoginInput,
  RegisterInput,
} from "../../dto/auth.dto.js";

export interface AuthService {
  // Проверяет учётные данные пользователя.
  validateCredentials(input: LoginInput): Promise<{
    userId: string;
  }>;

  //Создаёт refresh-токен и пользовательскую сессию.
  createRefreshSession(
    userId: string,
    sessionId: string,
  ): Promise<{
    refreshToken: string;
    expiresAt: Date;
  }>;

  //Создаёт токен доступа.
  createAccessToken(
    userId: string,
    sessionId: string,
  ): Promise<{
    accessToken: string;
    accessTokenExpiresAt: string;
  }>;

  // Проверяет токен доступа.
  verifyAccessToken(accessToken: string): Promise<{
    userId: string;
  }>;

  // Выполняет аутентификацию пользователя.
  login(input: LoginInput): Promise<{
    userId: string;
    accessToken: string;
    accessTokenExpiresAt: string;
    refreshToken: string;
    refreshTokenExpiresAt: Date;
  }>;

  // Обновляет токены и выполняет ротацию сессии.
  refresh(refreshToken: string): Promise<{
    userId: string;
    accessToken: string;
    accessTokenExpiresAt: string;
    refreshToken: string;
    refreshTokenExpiresAt: Date;
  }>;

  // Выполняет регистрацию пользователя.
  register(
    input: RegisterInput,
    clientIp: string,
  ): Promise<{
    userId: string;
  }>;
  //Завершает текущую пользовательскую сессию.
  logout(refreshToken: string | undefined): Promise<void>;
}