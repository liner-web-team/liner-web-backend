/**
 * HTTP-маршруты регистрации и аутентификации LINER.
 *
 * Валидируют входные данные, защищают маршрут /me
 * и передают запросы в AuthController.
 *
 * Получают контроллер и middleware авторизации извне.
 */

import type {
  FastifyPluginAsync,
  FastifyRequest,
} from "fastify";

import type {
  LoginInput,
  RegisterInput,
} from "../../application/dto/auth.dto.js";

import type { AuthController } from "../controllers/auth.controller.js";
import type { RequireAuth } from "../middleware/require-auth.js";

// Зависимости, необходимые маршрутам авторизации.
interface AuthRoutesOptions {
  requireAuth: RequireAuth;

  getAuthController: (
    request: FastifyRequest,
  ) => Pick<AuthController, "login" | "register">;
}

export const authRoutes: FastifyPluginAsync<
  AuthRoutesOptions
> = async (app, options) => {
  /**
   * Возвращает идентификатор авторизованного пользователя.
   * Доступ разрешён только после успешной проверки JWT.
   */
  app.get(
    "/me",
    { preHandler: options.requireAuth },
    async (request) => {
      return {
        user: {
          id: request.authUserId,
        },
      };
    },
  );

  // Аутентификация пользователя.
  app.post<{ Body: LoginInput }>(
    "/login",
    {
      schema: {
        body: {
          type: "object",
          required: ["email", "password"],
          additionalProperties: false,
          properties: {
            email: {
              type: "string",
              format: "email",
              minLength: 3,
              maxLength: 254,
            },
            password: {
              type: "string",
              minLength: 1,
              maxLength: 256,
            },
          },
        },
      },
    },
    async (request, reply) => {
      const controller =
        options.getAuthController(request);

      return controller.login(request, reply);
    },
  );

  // Регистрация нового пользователя.
  app.post<{ Body: RegisterInput }>(
    "/register",
    {
      schema: {
        body: {
          type: "object",
          required: [
            "email",
            "password",
            "username",
            "displayName",
          ],
          additionalProperties: false,
          properties: {
            email: {
              type: "string",
              format: "email",
              minLength: 3,
              maxLength: 254,
            },
            password: {
              type: "string",
              minLength: 8,
              maxLength: 256,
            },
            username: {
              type: "string",
              minLength: 1,
            },
            displayName: {
              type: "string",
              minLength: 1,
            },
          },
        },
      },
    },
    async (request, reply) => {
      const controller =
        options.getAuthController(request);

      return controller.register(request, reply);
    },
  );
};