/**
 * Прикладные контракты регистрации,
 * аутентификации и управления сессиями LINER.
 */

import type { PublicUser } from "./user.dto.js";

// Входные данные сценария регистрации.
export interface RegisterInput {
  email: string;
  password: string;
  username: string;
  displayName: string;
}

// Входные данные сценария аутентификации.
export interface LoginInput {
  email: string;
  password: string;
}

// Представление аутентифицированного пользователя.
export type AuthUser = PublicUser;

// Прикладной контракт токенов авторизации.
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: string;
  user: PublicUser;
  expiresAt?: number;
}