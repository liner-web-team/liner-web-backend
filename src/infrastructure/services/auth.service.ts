//Сервис регистрации, аутентификации
//и управления пользовательскими сессиями LINER.

import { randomUUID } from "node:crypto";

import type {
  LoginInput,
  RegisterInput,
} from "../../application/dto/auth.dto.js";

import type { AuthService } from "../../application/interfaces/services/auth-service.interface.js";
import type { SignupNetworkService } from "../../application/interfaces/security/signup-network-service.interface.js";

import type { AuthRepository } from "../../application/interfaces/repositories/auth-repository.interface.js";
import type { SessionRepository } from "../../application/interfaces/repositories/session-repository.interface.js";

import type { PasswordHasher } from "../../application/interfaces/security/password-hasher.interface.js";
import type { AccessTokenService } from "../../application/interfaces/security/access-token-service.interface.js";
import type { RefreshTokenService } from "../../application/interfaces/security/refresh-token-service.interface.js";

import { AccountAlreadyExistsError } from "../../application/errors/account-already-exists.error.js";
import { AuthError } from "../../application/errors/auth.error.js";

const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
//Допустимый формат имени пользователя согласно Desktop.
const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;

//Создаёт сервис авторизации и управления сессиями.
export function createAuthService(
  authRepository: AuthRepository,
  sessionRepository: SessionRepository,
  passwordHasher: PasswordHasher,
  accessTokenService: AccessTokenService,
  refreshTokenService: RefreshTokenService,
  getSignupNetworkService: () => SignupNetworkService,
): AuthService {
  return {
    //Проверяет учётные данные пользователя.
    async validateCredentials(input: LoginInput) {
      const user = await authRepository.findByEmail(input.email);

      const passwordValid = await passwordHasher.verify(
        user?.passwordHash ?? null,
        input.password,
      );

      if (!user || !user.passwordHash || !passwordValid) {
        throw new AuthError(
          "Invalid email or password",
          "INVALID_CREDENTIALS",
        );
      }

      return { userId: user.id };
    },

    //Создаёт refresh-токен и сохраняет пользовательскую сессию.
    async createRefreshSession(
      userId: string,
      sessionId: string,
    ) {
      const refreshToken = refreshTokenService.generate();

      const tokenHash = refreshTokenService.hash(refreshToken);

      const expiresAt = new Date(
        Date.now() + REFRESH_TOKEN_TTL_MS,
      );

      await sessionRepository.createSession({
        sessionId,
        userId,
        tokenHash,
        expiresAt,
      });

      return { refreshToken, expiresAt };
    },

    //Создаёт токен доступа с привязкой к сессии.
    async createAccessToken(
      userId: string,
      sessionId: string,
    ) {
      return accessTokenService.createAccessToken(
        userId,
        sessionId,
      );
    },

    //Проверяет JWT и активность пользовательской сессии.
    async verifyAccessToken(accessToken: string) {
      const { userId, sessionId } =
        await accessTokenService.verifyAccessToken(accessToken);

      const isActive = await sessionRepository.isActiveSession({
        userId,
        sessionId,
        now: new Date(),
      });

      if (!isActive) {
        throw new AuthError(
          "Invalid or expired access token",
          "INVALID_ACCESS_TOKEN",
        );
      }

      return { userId };
    },

    //Выполняет сценарий аутентификации пользователя.
    async login(input: LoginInput) {
      const { userId } = await this.validateCredentials(input);

      const sessionId = randomUUID();

      const { accessToken, accessTokenExpiresAt } =
        await this.createAccessToken(userId, sessionId);

      const { refreshToken, expiresAt } =
        await this.createRefreshSession(userId, sessionId);

      return {
        userId,
        accessToken,
        accessTokenExpiresAt,
        refreshToken,
        refreshTokenExpiresAt: expiresAt,
      };
    },

    //Обновляет токены и выполняет атомарную ротацию сессии.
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

      //Повторное предъявление ротированного токена отзывает всю его активную цепочку.
      if (session && session.replacedById !== null) {
        await sessionRepository.revokeReusedSessionByTokenHash(
          tokenHash,
          now,
        );
      }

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

      const replacementSessionId = randomUUID();

      const { accessToken, accessTokenExpiresAt } =
        await this.createAccessToken(
          session.userId,
          replacementSessionId,
        );

      const rotationTime = new Date();

      const refreshTokenExpiresAt = new Date(
        rotationTime.getTime() + REFRESH_TOKEN_TTL_MS,
      );

      const newSessionId =
        await sessionRepository.rotateSession({
          sessionId: session.id,
          newSessionId: replacementSessionId,
          tokenHash: newTokenHash,
          expiresAt: refreshTokenExpiresAt,
          now: rotationTime,
        });

      //Репозиторий уже обработал возможное повторное использование при конкурентной ротации.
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

    //Завершает пользовательскую сессию по Refresh Token.
    async logout(refreshToken: string | undefined) {
      if (!refreshToken?.trim()) {
        return;
      }

      const tokenHash = refreshTokenService.hash(refreshToken);

      await sessionRepository.revokeSessionByTokenHash(
        tokenHash,
        new Date(),
      );
    },

    //Выполняет сценарий регистрации пользователя.
    async register(input: RegisterInput, clientIp: string) {
      const username = input.username.trim().toLowerCase();
      const displayName = input.displayName.trim();

      //Проверяет допустимый формат имени пользователя.
      if (!USERNAME_PATTERN.test(username)) {
        throw new AuthError(
          "Username must contain 3 to 30 lowercase letters, digits or underscores",
          "INVALID_USERNAME",
        );
      }

      //Проверяет наличие отображаемого имени.
      if (!displayName) {
        throw new AuthError(
          "Display name is required",
          "INVALID_DISPLAY_NAME",
        );
      }

      //Проверяет длину пароля.
      if (
        input.password.length < 8 ||
        input.password.length > 256
      ) {
        throw new AuthError(
          "Password must be between 8 and 256 characters",
          "INVALID_PASSWORD",
        );
      }

      const signupNetwork = getSignupNetworkService().hashNetwork(clientIp);

      const passwordHash = await passwordHasher.hash(
        input.password,
      );

      try {
        const userId = await authRepository.createAccount({
          email: input.email,
          username,
          displayName,
          passwordHash,
          signupNetwork,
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
