import type { FastifyError, FastifyRequest, FastifyReply } from "fastify";
import { isAxiosError } from "axios";
import { AppError } from "./app-error.js";
import type { ErrorResponse } from "../contracts/error.js";


export function errorHandler(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  if (error instanceof AppError && error.statusCode >= 400 && error.statusCode < 500) {
    request.log.warn({ code: error.code, statusCode: error.statusCode }, "Application error");

    reply.code(error.statusCode).send({
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
    } satisfies ErrorResponse);

    return;
  }

  if (error.statusCode !== undefined && error.statusCode >= 400 && error.statusCode < 500) {
    reply.send(error);
    return;
  }


  // Обрабатывает превышение времени ожидания внешнего API.
  if (
    isAxiosError(error) &&
    (error.code === "ECONNABORTED" ||
      error.code === "ETIMEDOUT")
  ) {
    request.log.error(
      {
        errorType: error.name,
        errorCode: error.code,
        statusCode: 504,
      },
      "Upstream service timeout",
    );

    reply.code(504).send({
      statusCode: 504,
      code: "UPSTREAM_TIMEOUT",
      message: "Upstream service timed out",
    } satisfies ErrorResponse);

    return;
  }


  // Обрабатывает ограничение запросов внешнего API.
  if (
    isAxiosError(error) &&
    error.response?.status === 429
  ) {
    const retryAfter =
      error.response.headers?.["retry-after"];

    request.log.warn(
      {
        errorType: error.name,
        statusCode: 429,
      },
      "Upstream rate limit exceeded",
    );

    // Передаёт безопасное значение Retry-After клиенту.
    if (
      typeof retryAfter === "string" &&
      /^\d+$/.test(retryAfter)
    ) {
      reply.header("Retry-After", retryAfter);
    }

    reply.code(429).send({
      statusCode: 429,
      code: "RATE_LIMITED",
      message: "Upstream rate limit exceeded",
    } satisfies ErrorResponse);

    return;
  }


  // Обрабатывает серверные ошибки внешних микросервисов.
  if (
    isAxiosError(error) &&
    error.response?.status !== undefined &&
    error.response.status >= 500 &&
    error.response.status <= 599
  ) {
    request.log.error(
      {
        errorType: error.name,
        upstreamStatusCode: error.response.status,
        statusCode: 502,
      },
      "Upstream service error",
    );

    reply.code(502).send({
      statusCode: 502,
      code: "UPSTREAM_ERROR",
      message: "Upstream service unavailable",
    } satisfies ErrorResponse);

    return;
  }


  // Обрабатывает отказ соединения с внешним микросервисом.
  if (
    isAxiosError(error) &&
    error.code === "ECONNREFUSED"
  ) {
    request.log.error(
      {
        errorType: error.name,
        errorCode: error.code,
        statusCode: 502,
      },
      "Upstream connection refused",
    );

    reply.code(502).send({
      statusCode: 502,
      code: "UPSTREAM_ERROR",
      message: "Upstream service unavailable",
    } satisfies ErrorResponse);

    return;
  }


  // Обрабатывает ошибки подключения и DNS внешних микросервисов.
  if (
    isAxiosError(error) &&
    (error.code === "ECONNREFUSED" ||
      error.code === "ENOTFOUND")
  ) {
    request.log.error(
      {
        errorType: error.name,
        errorCode: error.code,
        statusCode: 502,
      },
      "Upstream connection failed",
    );

    reply.code(502).send({
      statusCode: 502,
      code: "UPSTREAM_ERROR",
      message: "Upstream service unavailable",
    } satisfies ErrorResponse);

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
