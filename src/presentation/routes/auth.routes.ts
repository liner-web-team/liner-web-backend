/**
 * HTTP-маршруты регистрации, аутентификации
 * и обновления пользовательских сессий LINER.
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
import type { SignupNetworkService } from "../../application/interfaces/security/signup-network-service.interface.js";
import { AppError } from "../errors/app-error.js";
import { createHash } from "node:crypto";

// Зависимости, необходимые маршрутам авторизации.
interface AuthRoutesOptions {
  requireAuth: RequireAuth;
  allowedOrigins: readonly string[];
  getSignupNetworkService: () => SignupNetworkService;

  getAuthController: (
    request: FastifyRequest,
  ) => Pick<AuthController, "login" | "register" | "refresh" | "logout">;
}

// Регистрирует HTTP-маршруты авторизации.
export const authRoutes: FastifyPluginAsync<
  AuthRoutesOptions
> = async (app, options) => {
  const allowedOrigins = new Set(options.allowedOrigins);

  //Ограничиваем количество попыток входа по email.
  const checkLoginAccountLimit = app.createRateLimit({
    max: 10,
    timeWindow: "5 minutes",
    keyGenerator: (request) => {
      const { email } = request.body as LoginInput;

      const hash = createHash("sha256")
        .update(email.trim().toLowerCase())
        .digest("hex");

      return `login-account:${hash}`;
    },
  });

  //Отклоняет недоверенные браузерные источники до обработки POST-запроса.
  app.addHook("onRequest", async (request) => {
    if (request.method !== "POST") {
      return;
    }

    const origin = request.headers.origin;

    if (
      typeof origin !== "string" ||
      origin === "null" ||
      !allowedOrigins.has(origin)
    ) {
      throw new AppError(
        "Request origin is not allowed",
        403,
        "CSRF_ORIGIN_FORBIDDEN",
      );
    }
  });

  // Возвращает идентификатор авторизованного пользователя.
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

  // Аутентифицирует пользователя.
  app.post<{ Body: LoginInput }>(
    "/login",
    {
      config: {
        rateLimit: {
          max: 20,
          timeWindow: "1 minute",
          hook: "onRequest",
          continueExceeding: false,
        },
      },

      //Проверяет лимит попыток после валидации запроса.
      preHandler: async (request, reply) => {
        const limit = await checkLoginAccountLimit(request);

        if (!limit.isAllowed && limit.isExceeded) {
          reply.header(
            "Retry-After",
            String(Math.max(1, Math.ceil(limit.ttlInSeconds))),
          );

          throw new AppError(
            "Too many requests",
            429,
            "RATE_LIMITED",
          );
        }
      },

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

  // Обновляет сессию через HttpOnly Cookie.
  app.post(
    "/refresh",
    async (request, reply) => {
      const controller =
        options.getAuthController(request);

      return controller.refresh(request, reply);
    },
  );

  //Завершает текущую пользовательскую сессию.
  app.post(
    "/logout",
    async (request, reply) => {
      const controller =
        options.getAuthController(request);

      return controller.logout(request, reply);
    },
  );

  // Регистрирует нового пользователя.
  app.post<{ Body: RegisterInput }>(
    "/register",
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "10 minutes",
          hook: "onRequest",
          continueExceeding: false,
          keyGenerator: (request) =>
            `signup-ip:${options.getSignupNetworkService().hashIp(request.ip)}`,
        },
      },

      //Проверяет исходные типы полей до валидации JSON Schema.
      preValidation: async (request) => {
        const body: unknown = request.body;

        if (
          typeof body !== "object" ||
          body === null ||
          Array.isArray(body)
        ) {
          throw new AppError(
            "Invalid registration data",
            400,
            "INVALID_REGISTRATION_DATA",
          );
        }

        const fields = [
          "email",
          "password",
          "username",
          "displayName",
        ] as const;

        for (const field of fields) {
          if (
            field in body &&
            typeof (body as Record<string, unknown>)[field] !== "string"
          ) {
            throw new AppError(
              "Registration fields must be strings",
              400,
              "INVALID_REGISTRATION_DATA",
            );
          }
        }
      },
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