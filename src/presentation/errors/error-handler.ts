//Централизованный обработчик прикладных и HTTP-ошибок.

import type {
  FastifyError,
  FastifyRequest,
  FastifyReply,
} from "fastify";

import type { ErrorResponse } from "../dto/error.dto.js";

import { AppError } from "./app-error.js";

import { AuthError } from "../../application/errors/auth.error.js";
import { UpstreamError } from "../../application/errors/upstream.error.js";
import { LyricsError } from "../../application/errors/lyrics.error.js";

import {
  PlaybackNotFoundError,
  PlaybackUnsupportedError,
  PlaybackUnavailableError,
} from "../../application/errors/playback.error.js";

//Преобразование ошибок авторизации в HTTP-статусы.
const authErrorStatusCodes = {
  INVALID_CREDENTIALS: 401,
  INVALID_ACCESS_TOKEN: 401,
  INVALID_PASSWORD: 400,
  ACCOUNT_ALREADY_EXISTS: 409,
} as const;

//Преобразование ошибок внешних интеграций в HTTP-статусы.
const upstreamErrorStatusCodes = {
  UPSTREAM_TIMEOUT: 504,
  RATE_LIMITED: 429,
  UPSTREAM_ERROR: 502,
} as const;

//Преобразование ошибок получения текстов песен в HTTP-статусы.
const lyricsErrorStatusCodes = {
  LYRICS_NOT_FOUND: 404,
  LYRICS_INSTRUMENTAL: 404,
} as const;

export function errorHandler(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  if (error instanceof AuthError) {
    const statusCode = authErrorStatusCodes[error.code];

    request.log.warn(
      { code: error.code, statusCode },
      "Application error",
    );

    reply.code(statusCode).send({
      statusCode,
      code: error.code,
      message: error.message,
    } satisfies ErrorResponse);

    return;
  }

  if (error instanceof LyricsError) {
    const statusCode = lyricsErrorStatusCodes[error.code];

    request.log.warn(
      { code: error.code, statusCode },
      "Application error",
    );

    reply.code(statusCode).send({
      statusCode,
      code: error.code,
      message: error.message,
    } satisfies ErrorResponse);

    return;
  }

  //Обработка прикладных ошибок воспроизведения.
  if (
    error instanceof PlaybackNotFoundError ||
    error instanceof PlaybackUnsupportedError ||
    error instanceof PlaybackUnavailableError
  ) {
    const { statusCode, code } =
      error instanceof PlaybackNotFoundError
        ? { statusCode: 404, code: "PLAYBACK_NOT_FOUND" }
        : error instanceof PlaybackUnsupportedError
          ? { statusCode: 422, code: "PLAYBACK_UNSUPPORTED" }
          : { statusCode: 503, code: "PLAYBACK_UNAVAILABLE" };

    request.log.warn(
      { code, statusCode },
      "Playback error",
    );

    reply.code(statusCode).send({
      statusCode,
      code,
      message: error.message,
    } satisfies ErrorResponse);

    return;
  }

  if (error instanceof UpstreamError) {
    const statusCode = upstreamErrorStatusCodes[error.code];

    if (error.code === "RATE_LIMITED") {
      request.log.warn(
        { code: error.code, statusCode },
        "Upstream rate limit exceeded",
      );

      if (
        typeof error.retryAfter === "string" &&
        /^\d+$/.test(error.retryAfter)
      ) {
        reply.header("Retry-After", error.retryAfter);
      }
    } else {
      request.log.error(
        { code: error.code, statusCode },
        error.message,
      );
    }

    reply.code(statusCode).send({
      statusCode,
      code: error.code,
      message: error.message,
    } satisfies ErrorResponse);

    return;
  }

  if (
    error instanceof AppError &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  ) {
    request.log.warn(
      {
        code: error.code,
        statusCode: error.statusCode,
      },
      "Application error",
    );

    reply.code(error.statusCode).send({
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
    } satisfies ErrorResponse);

    return;
  }

  if (
    error.statusCode !== undefined &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  ) {
    reply.send(error);
    return;
  }

  request.log.error(
    {
      errorType: error.name,
      errorCode: error.code,
      statusCode: 500,
    },
    "Unhandled server error",
  );

  reply.code(500).send({
    statusCode: 500,
    code: "INTERNAL_SERVER_ERROR",
    message: "Internal Server Error",
  } satisfies ErrorResponse);
}