// Централизованный обработчик прикладных и HTTP-ошибок.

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
  PlaybackTrackMismatchError,
  InvalidPlaybackEventError,
  PlaybackEventConflictError,
  PlaybackHistoryError,
} from "../../application/errors/playback.error.js";

// Преобразование ошибок авторизации в HTTP-статусы.
const authErrorStatusCodes = {
  INVALID_CREDENTIALS: 401,
  INVALID_ACCESS_TOKEN: 401,
  INVALID_REFRESH_TOKEN: 401,
  INVALID_PASSWORD: 400,
  INVALID_USERNAME: 400,
  INVALID_DISPLAY_NAME: 400,
  ACCOUNT_ALREADY_EXISTS: 409,
  SIGNUP_NETWORK_LIMITED: 429,
} as const;

// Преобразование ошибок внешних интеграций в HTTP-статусы.
const upstreamErrorStatusCodes = {
  UPSTREAM_TIMEOUT: 504,
  RATE_LIMITED: 429,
  UPSTREAM_ERROR: 502,
  TRACK_NOT_FOUND: 404,
} as const;

// Преобразование ошибок получения текстов песен в HTTP-статусы.
const lyricsErrorStatusCodes = {
  LYRICS_NOT_FOUND: 404,
  LYRICS_INSTRUMENTAL: 404,
} as const;

// Преобразует прикладные и технические ошибки в HTTP-ответы.
export function errorHandler(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  // Обработка ошибок авторизации.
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

  // Обработка ошибок получения текстов песен.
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

  // Обработка прикладных ошибок воспроизведения.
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

  // Обработка ошибок записи событий воспроизведения.
  if (
    error instanceof PlaybackTrackMismatchError ||
    error instanceof InvalidPlaybackEventError ||
    error instanceof PlaybackEventConflictError
  ) {
    const { statusCode, code } =
      error instanceof PlaybackEventConflictError
        ? { statusCode: 409, code: "PLAYBACK_EVENT_CONFLICT" }
        : error instanceof PlaybackTrackMismatchError
          ? { statusCode: 400, code: "PLAYBACK_TRACK_MISMATCH" }
          : { statusCode: 400, code: "INVALID_PLAYBACK_EVENT" };

    request.log.warn(
      { code, statusCode },
      "Playback event error",
    );

    reply.code(statusCode).send({
      statusCode,
      code,
      message: error.message,
    } satisfies ErrorResponse);

    return;
  }

  //Обработка ошибок получения истории прослушивания.
  if (error instanceof PlaybackHistoryError) {
    const statusCode = 400;

    request.log.warn(
      { code: error.code, statusCode },
      "Playback history error",
    );

    reply.code(statusCode).send({
      statusCode,
      code: error.code,
      message: error.message,
    } satisfies ErrorResponse);

    return;
  }

  // Обработка ошибок внешних интеграций.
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
    } else if (error.code === "TRACK_NOT_FOUND") {
      request.log.warn(
        { code: error.code, statusCode },
        error.message,
      );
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

  // Обработка прикладных HTTP-ошибок клиента.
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

  // Обработка стандартных клиентских ошибок Fastify.
  if (
    error.statusCode !== undefined &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  ) {
    reply.send(error);
    return;
  }

  // Обработка непредвиденных серверных ошибок.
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
