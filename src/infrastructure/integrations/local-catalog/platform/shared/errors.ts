import { STATUS_CODES } from 'node:http';

/**
 * `details` of a 403 `PLAN_LIMIT_REACHED`: which limit, its value on the caller's plan, how many
 * the caller has, and the value on Plus.
 */
interface PlanLimitDetails {
  resource: string;
  limit: number;
  count: number;
  plusLimit: number;
}

/** `details` of a 403 `PLUS_REQUIRED`: the Plus feature the action needs. */
interface PlusRequiredDetails {
  feature: string;
}

/** The machine-readable part of an error beyond its code; only the codes above carry one. */
type ErrorDetails = PlanLimitDetails | PlusRequiredDetails;

/**
 * The one error body every 4xx / 5xx answer carries.
 *
 * `error` is the standard status phrase (`Not Found`), `code` a stable UPPER_SNAKE value the
 * client branches on, `message` text for people. 429 answers also carry `retryAfterSeconds`;
 * `PLAN_LIMIT_REACHED` and `PLUS_REQUIRED` carry `details` ({@link ErrorDetails}).
 */
export interface ErrorBody {
  statusCode: number;
  error: string;
  code: string;
  message: string;
  retryAfterSeconds?: number;
  details?: ErrorDetails;
}

/** The standard phrase for a status code (`404` -> `Not Found`). */
export function statusPhrase(statusCode: number): string {
  return STATUS_CODES[statusCode] ?? 'Error';
}

/** Builds the error body for a status, a stable code and a message. */
export function errorBody(statusCode: number, code: string, message: string): ErrorBody {
  return { statusCode, error: statusPhrase(statusCode), code, message };
}

/**
 * An error that is the client's answer: the global error handler sends it as {@link ErrorBody}
 * with its own status and code. Services throw this (or a subclass), routes never build error
 * bodies by hand.
 */
export class HttpError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }

  /** The body the global error handler sends for this error. */
  toBody(): ErrorBody {
    return errorBody(this.statusCode, this.code, this.message);
  }
}

/** 400: the request is well formed but its values break a rule of the service. */
export class BadRequestError extends HttpError {
  constructor(message: string, code: string) {
    super(message, 400, code);
    this.name = 'BadRequestError';
  }
}

/** 401: no valid credentials. */
export class UnauthorizedError extends HttpError {
  constructor(message: string, code: string) {
    super(message, 401, code);
    this.name = 'UnauthorizedError';
  }
}

/** 403: the caller is known but not allowed to do this. */
export class ForbiddenError extends HttpError {
  constructor(message: string, code: string) {
    super(message, 403, code);
    this.name = 'ForbiddenError';
  }
}

/** 404: the resource does not exist (or is not visible to the caller). */
export class NotFoundError extends HttpError {
  constructor(message: string, code: string) {
    super(message, 404, code);
    this.name = 'NotFoundError';
  }
}

/** 409: the request conflicts with the current state (duplicate, stale revision). */
export class ConflictError extends HttpError {
  constructor(message: string, code: string) {
    super(message, 409, code);
    this.name = 'ConflictError';
  }
}

/** Which limit refused a request, for the blocked request metrics; never part of the body. */
interface RefusedLimit {
  /** the env name of the limit (`ACCOUNT_REQUESTS_PER_MINUTE`) */
  limitKey?: string;
  /** true for the request that crossed the limit */
  first?: boolean;
}

/** 429: a rate limit was hit; the handler also sets `Retry-After`. */
export class TooManyRequestsError extends HttpError {
  constructor(
    message: string,
    code: string,
    public readonly retryAfterSeconds: number,
    public readonly refused: RefusedLimit = {},
  ) {
    super(message, 429, code);
    this.name = 'TooManyRequestsError';
  }

  override toBody(): ErrorBody {
    return { ...super.toBody(), retryAfterSeconds: this.retryAfterSeconds };
  }
}

/** 503: a feature this instance is not configured for (no R2, no admin token). */
export class ServiceUnavailableError extends HttpError {
  constructor(message: string, code: string) {
    super(message, 503, code);
    this.name = 'ServiceUnavailableError';
  }
}

/** 401 for a route that needs a signed-in user and got none; the one place this answer is built. */
export function authRequired(): UnauthorizedError {
  return new UnauthorizedError('Authentication is required.', 'UNAUTHORIZED');
}
