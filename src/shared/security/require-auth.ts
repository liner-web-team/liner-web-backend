/**
 * Проверяет JWT Access Token перед выполнением защищённого маршрута.
 * Извлекает идентификатор авторизованного пользователя из токена.
 * Возвращает HTTP 401 при отсутствии или недействительности токена.
 */

import type { FastifyRequest } from "fastify";

import { AppError } from "../errors/app-error.js";

declare module "fastify" {
  interface FastifyRequest {
    authUserId?: string;
  }
}

export async function requireAuth(
  request: FastifyRequest,
): Promise<void> {
  const authorization = request.headers.authorization;

  const match = /^Bearer ([^\s]+)$/i.exec(authorization ?? "");

  if (!match?.[1]) {
    throw new AppError(
      "Access token is required",
      401,
      "UNAUTHORIZED",
    );
  }

  const authService = request.diScope.resolve("authService");

  const { userId } = await authService.verifyAccessToken(match[1]);

  request.authUserId = userId;
}