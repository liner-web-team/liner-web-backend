/**
 * HTTP-контроллер регистрации и аутентификации LINER.
 *
 * Передаёт входные данные в прикладной сервис,
 * устанавливает refresh cookie и формирует HTTP-ответ.
 */

import type { FastifyRequest, FastifyReply } from "fastify";

import type {
  LoginInput,
  RegisterInput,
} from "../../application/dto/auth.dto.js";

import type { SessionResponse } from "../dto/auth.dto.js";

import type { createAuthService } from "../../application/services/auth.service.js";

// Зависимости, необходимые контроллеру авторизации.
interface AuthControllerDependencies {
  authService: Pick<
    ReturnType<typeof createAuthService>,
    "login" | "register"
  >;

  secureRefreshCookie: boolean;
}

export class AuthController {
  constructor(
    private readonly dependencies: AuthControllerDependencies,
  ) {}

  async login(
    request: FastifyRequest<{ Body: LoginInput }>,
    reply: FastifyReply,
  ) {
    const result = await this.dependencies.authService.login(
      request.body,
    );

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

    return reply.code(200).send(response);
  }

  async register(
    request: FastifyRequest<{ Body: RegisterInput }>,
    reply: FastifyReply,
  ) {
    const result = await this.dependencies.authService.register(
      request.body,
    );

    return reply.code(201).send(result);
  }
}