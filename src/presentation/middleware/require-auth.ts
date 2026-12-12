
//Middleware проверки JWT и определения авторизованного пользователя LINER.

import type { FastifyRequest } from "fastify";

import type { AuthService } from "../../application/interfaces/services/auth-service.interface.js";

import { AppError } from "../errors/app-error.js";

//Расширяет HTTP-запрос идентификатором пользователя.
declare module "fastify" {
  interface FastifyRequest {
    authUserId?: string;
  }
}

//Контракт middleware авторизации.
export type RequireAuth = (
  request: FastifyRequest,
) => Promise<void>;

//Контракт функции получения сервиса авторизации.
type GetAuthService = (
  request: FastifyRequest,
) => Pick<AuthService, "verifyAccessToken">;

//Создаёт middleware с внедрённой зависимостью.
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
