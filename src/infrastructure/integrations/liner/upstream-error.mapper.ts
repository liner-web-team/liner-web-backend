// Преобразует технические ошибки Axios
// в независимые прикладные ошибки внешних интеграций.

import { isAxiosError } from "axios";

import { UpstreamError } from "../../../application/errors/upstream.error.js";

export function mapUpstreamError(error: unknown): unknown {
  if (!isAxiosError(error)) {
    return error;
  }

  // Превышение времени ожидания.
  if (
    error.code === "ECONNABORTED" ||
    error.code === "ETIMEDOUT"
  ) {
    return new UpstreamError(
      "Upstream service timed out",
      "UPSTREAM_TIMEOUT",
    );
  }

  // Ограничение количества запросов.
  if (error.response?.status === 429) {
    const retryAfter =
      error.response.headers?.["retry-after"];

    return new UpstreamError(
      "Upstream rate limit exceeded",
      "RATE_LIMITED",
      typeof retryAfter === "string" &&
        /^\d+$/.test(retryAfter)
        ? retryAfter
        : undefined,
    );
  }

  // Серверные ошибки внешнего микросервиса.
  const status = error.response?.status;

  if (
    status !== undefined &&
    status >= 500 &&
    status <= 599
  ) {
    return new UpstreamError(
      "Upstream service unavailable",
      "UPSTREAM_ERROR",
    );
  }

  // Ошибки подключения и DNS.
  if (
    error.code === "ECONNREFUSED" ||
    error.code === "ENOTFOUND"
  ) {
    return new UpstreamError(
      "Upstream service unavailable",
      "UPSTREAM_ERROR",
    );
  }

  // Неизвестная ошибка Axios.
  return new Error("Upstream request failed");
}