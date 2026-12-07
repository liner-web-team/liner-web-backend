/**
 * Middleware авторизации LINER.
 *
 * Извлекает JWT Access Token из HTTP-запроса,
 * передаёт его прикладному сервису для проверки
 * и сохраняет идентификатор авторизованного пользователя.
 *
 * Получает зависимости извне и не обращается
 * непосредственно к DI-контейнеру.
 */

import type { FastifyRequest } from "fastify";

import type { createAuthService } from "../../application/services/auth.service.js";

import { AppError } from "../errors/app-error.js";

// Расширяет HTTP-запрос идентификатором пользователя.
declare module "fastify" {
  interface FastifyRequest {
    authUserId?: string;
  }
}

// Контракт middleware авторизации.
export type RequireAuth = (
  request: FastifyRequest,
) => Promise<void>;

// Контракт функции получения прикладного сервиса.
type GetAuthService = (
  request: FastifyRequest,
) => Pick<
  ReturnType<typeof createAuthService>,
  "verifyAccessToken"
>;

// Создаёт middleware с внедрённой зависимостью.
export function createRequireAuth(
  getAuthService: GetAuthService,
): RequireAuth {
  return async (request) => {
    const authorization = request.headers.authorization;

    const match = /^Bearer ([^\s]+)$/i.exec(authorization ?? "");

    if (!match?.[1]) {
      throw new AppError(
        "Access token is required",
        401,
        "UNAUTHORIZED",
      );
    }

    const authService = getAuthService(request);

    const { userId } = await authService.verifyAccessToken(
      match[1],
    );

    request.authUserId = userId;
  };
}