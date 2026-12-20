// Сервис регистрации, аутентификации
// и управления пользовательскими сессиями LINER.

import type {
  LoginInput,
  RegisterInput,
} from "../../application/dto/auth.dto.js";

import type { AuthService } from "../../application/interfaces/services/auth-service.interface.js";

import type { AuthRepository } from "../../application/interfaces/repositories/auth-repository.interface.js";
import type { SessionRepository } from "../../application/interfaces/repositories/session-repository.interface.js";

import type { PasswordHasher } from "../../application/interfaces/security/password-hasher.interface.js";
import type { AccessTokenService } from "../../application/interfaces/security/access-token-service.interface.js";
import type { RefreshTokenService } from "../../application/interfaces/security/refresh-token-service.interface.js";

import { AccountAlreadyExistsError } from "../../application/errors/account-already-exists.error.js";
import { AuthError } from "../../application/errors/auth.error.js";

const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// Создаёт сервис авторизации и управления сессиями.
export function createAuthService(
  authRepository: AuthRepository,
  sessionRepository: SessionRepository,
  passwordHasher: PasswordHasher,
  accessTokenService: AccessTokenService,
  refreshTokenService: RefreshTokenService,
): AuthService {
  return {
    // Проверяет учётные данные пользователя.
    async validateCredentials(input: LoginInput) {
      const user = await authRepository.findByEmail(input.email);

      if (!user || !user.passwordHash) {
        throw new AuthError(
          "Invalid email or password",
          "INVALID_CREDENTIALS",
        );
      }

      const passwordValid = await passwordHasher.verify(
        user.passwordHash,
        input.password,
      );

      if (!passwordValid) {
        throw new AuthError(
          "Invalid email or password",
          "INVALID_CREDENTIALS",
        );
      }

      return { userId: user.id };
    },

    // Создаёт refresh-токен и сохраняет пользовательскую сессию.
    async createRefreshSession(userId: string) {
      const refreshToken = refreshTokenService.generate();

      const tokenHash = refreshTokenService.hash(refreshToken);

      const expiresAt = new Date(
        Date.now() + REFRESH_TOKEN_TTL_MS,
      );

      await sessionRepository.createSession({
        userId,
        tokenHash,
        expiresAt,
      });

      return { refreshToken, expiresAt };
    },

    // Создаёт токен доступа.
    async createAccessToken(userId: string) {
      return accessTokenService.createAccessToken(userId);
    },

    // Проверяет токен доступа.
    async verifyAccessToken(accessToken: string) {
      return accessTokenService.verifyAccessToken(accessToken);
    },

    // Выполняет сценарий аутентификации пользователя.
    async login(input: LoginInput) {
      const { userId } = await this.validateCredentials(input);

      const { accessToken, accessTokenExpiresAt } =
        await this.createAccessToken(userId);

      const { refreshToken, expiresAt } =
        await this.createRefreshSession(userId);

      return {
        userId,
        accessToken,
        accessTokenExpiresAt,
        refreshToken,
        refreshTokenExpiresAt: expiresAt,
      };
    },

    // Обновляет токены и выполняет атомарную ротацию сессии.
    async refresh(refreshToken: string) {
      if (!refreshToken.trim()) {
        throw new AuthError(
          "Invalid refresh token",
          "INVALID_REFRESH_TOKEN",
        );
      }

      const tokenHash = refreshTokenService.hash(refreshToken);

      const session =
        await sessionRepository.findByTokenHash(tokenHash);

      const now = new Date();

      if (
        !session ||
        session.revokedAt !== null ||
        session.replacedById !== null ||
        session.expiresAt.getTime() <= now.getTime()
      ) {
        throw new AuthError(
          "Invalid refresh token",
          "INVALID_REFRESH_TOKEN",
        );
      }

      const newRefreshToken = refreshTokenService.generate();

      const newTokenHash =
        refreshTokenService.hash(newRefreshToken);

      const { accessToken, accessTokenExpiresAt } =
        await this.createAccessToken(session.userId);

      const rotationTime = new Date();

      const refreshTokenExpiresAt = new Date(
        rotationTime.getTime() + REFRESH_TOKEN_TTL_MS,
      );

      const newSessionId =
        await sessionRepository.rotateSession({
          sessionId: session.id,
          tokenHash: newTokenHash,
          expiresAt: refreshTokenExpiresAt,
          now: rotationTime,
        });

      if (!newSessionId) {
        throw new AuthError(
          "Invalid refresh token",
          "INVALID_REFRESH_TOKEN",
        );
      }

      return {
        userId: session.userId,
        accessToken,
        accessTokenExpiresAt,
        refreshToken: newRefreshToken,
        refreshTokenExpiresAt,
      };
    },

    // Выполняет сценарий регистрации пользователя.
    async register(input: RegisterInput) {
      if (
        input.password.length < 8 ||
        input.password.length > 256
      ) {
        throw new AuthError(
          "Password must be between 8 and 256 characters",
          "INVALID_PASSWORD",
        );
      }

      const passwordHash = await passwordHasher.hash(
        input.password,
      );

      try {
        const userId = await authRepository.createAccount({
          email: input.email,
          username: input.username,
          displayName: input.displayName,
          passwordHash,
        });

        return { userId };
      } catch (error) {
        if (error instanceof AccountAlreadyExistsError) {
          throw new AuthError(
            "Email or username already exists",
            "ACCOUNT_ALREADY_EXISTS",
          );
        }

        throw error;
      }
    },
  };
}