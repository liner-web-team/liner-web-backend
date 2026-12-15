
//HTTP-контроллер регистрации и аутентификации LINER.

import type { FastifyRequest, FastifyReply } from "fastify";

import type {
  LoginInput,
  RegisterInput,
} from "../../application/dto/auth.dto.js";

import type { AuthService } from "../../application/interfaces/services/auth-service.interface.js";

import type { SessionResponse } from "../dto/auth.dto.js";

//Зависимости, необходимые контроллеру авторизации.
interface AuthControllerDependencies {
  authService: Pick<AuthService, "login" | "register">;

  secureRefreshCookie: boolean;
}

export class AuthController {
  constructor(
    private readonly dependencies: AuthControllerDependencies,
  ) {}

  //Выполняет аутентификацию пользователя.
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

  //Выполняет регистрацию пользователя.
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
