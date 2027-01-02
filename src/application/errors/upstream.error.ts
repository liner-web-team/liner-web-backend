// Прикладные ошибки взаимодействия
// с внешними микросервисами LINER.

export type UpstreamErrorCode =
  | "UPSTREAM_TIMEOUT"
  | "RATE_LIMITED"
  | "UPSTREAM_ERROR"
  | "TRACK_NOT_FOUND";

export class UpstreamError extends Error {
  constructor(
    message: string,
    public readonly code: UpstreamErrorCode,
    public readonly retryAfter?: string,
  ) {
    super(message);
    this.name = "UpstreamError";
  }
}