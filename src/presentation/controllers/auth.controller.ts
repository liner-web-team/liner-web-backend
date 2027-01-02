// HTTP-контроллер регистрации, аутентификации
// и обновления пользовательских сессий LINER.

import type { FastifyRequest, FastifyReply } from "fastify";

import type {
  LoginInput,
  RegisterInput,
} from "../../application/dto/auth.dto.js";

import type { AuthService } from "../../application/interfaces/services/auth-service.interface.js";

import { AuthError } from "../../application/errors/auth.error.js";

import type { SessionResponse } from "../dto/auth.dto.js";

// Зависимости, необходимые контроллеру авторизации.
interface AuthControllerDependencies {
  authService: Pick<
  AuthService,
  "login" | "register" | "refresh" | "logout">;

  secureRefreshCookie: boolean;
}

export class AuthController {
  // Инициализирует контроллер авторизации.
  constructor(
    private readonly dependencies: AuthControllerDependencies,
  ) { }

  // Устанавливает refresh-cookie и возвращает данные Web-сессии.
  private sendSessionResponse(
    reply: FastifyReply,
    result: Awaited<ReturnType<AuthService["login"]>>,
  ) {
    reply.setCookie("refreshToken", result.refreshToken, {
      httpOnly: true,
      secure: this.dependencies.secureRefreshCookie,
      sameSite: "lax",
      path: "/auth",
      expires: result.refreshTokenExpiresAt,
    });

    const response: SessionResponse = {
      accessToken: result.accessToken,
      accessTokenExpiresAt: result.accessTokenExpiresAt,
      user: {
        id: result.userId,
      },
    };

    return reply
      .header("Cache-Control", "no-store")
      .code(200)
      .send(response);
  }

  // Выполняет аутентификацию пользователя.
  async login(
    request: FastifyRequest<{ Body: LoginInput }>,
    reply: FastifyReply,
  ) {
    const result = await this.dependencies.authService.login(
      request.body,
    );

    return this.sendSessionResponse(reply, result);
  }

  // Обновляет пользовательскую сессию через HttpOnly Cookie.
  async refresh(
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    const refreshToken = request.cookies.refreshToken;

    if (!refreshToken) {
      throw new AuthError(
        "Invalid refresh token",
        "INVALID_REFRESH_TOKEN",
      );
    }

    const result =
      await this.dependencies.authService.refresh(refreshToken);

    return this.sendSessionResponse(reply, result);
  }

  //Завершает сессию и удаляет Refresh Cookie.
  async logout(
    request: FastifyRequest,
    reply: FastifyReply,
  ) {
    await this.dependencies.authService.logout(
      request.cookies.refreshToken,
    );

    reply.clearCookie("refreshToken", {
      httpOnly: true,
      secure: this.dependencies.secureRefreshCookie,
      sameSite: "lax",
      path: "/auth",
    });

    return reply
      .header("Cache-Control", "no-store")
      .code(204)
      .send();
  }

  // Выполняет регистрацию пользователя.
  async register(
    request: FastifyRequest<{ Body: RegisterInput }>,
    reply: FastifyReply,
  ) {
    const result = await this.dependencies.authService.register(
      request.body,
      request.ip,
    );

    return reply.code(201).send(result);
  }
}