import { fetch as undiciFetch, type Dispatcher, type RequestInit as UndiciRequestInit } from 'undici';
import { metrics } from '../../metrics.js';

/** Structured fields of a log line; `tag` names the subsystem in the pretty output. */
interface LogContext {
  tag?: string;
  err?: unknown;
  error?: unknown;
  reqId?: string;
  [key: string]: unknown;
}

/** The logger services take: the subset of pino (and of `app.log`) they use. */
export interface Logger {
  trace(context: LogContext, message?: string): void;
  trace(message: string): void;
  debug(context: LogContext, message?: string): void;
  debug(message: string): void;
  info(context: LogContext, message?: string): void;
  info(message: string): void;
  warn(context: LogContext, message?: string): void;
  warn(message: string): void;
  error(context: LogContext, message?: string): void;
  error(message: string): void;
  fatal(context: LogContext, message?: string): void;
  fatal(message: string): void;
  child(bindings: LogContext): Logger;
}

/** A logger that drops everything, the default where logging is optional. */
export const noopLogger: Logger = {
  trace: () => { },
  debug: () => { },
  info: () => { },
  warn: () => { },
  error: () => { },
  fatal: () => { },
  child: () => noopLogger,
};

/** `fetch` options plus an undici dispatcher (a socks proxy agent). */
export type TimedFetchInit = Omit<RequestInit, "dispatcher"> & {
  dispatcher?: Dispatcher;
};

/**
 * `fetch` to a third-party service that counts slow (> 2s) and failed calls in the metrics and
 * logs calls slower than 5s and failures. A request the caller aborted is not a failure.
 * Goes through undici's own fetch when a dispatcher is given (global fetch ignores it).
 */
export async function timedFetch(
  url: string | URL,
  init?: TimedFetchInit,
  context?: { tag?: string; logger?: Logger },
): Promise<Response> {
  const start = Date.now();
  try {
    const { dispatcher, ...requestInit } = init ?? {};

    const res = dispatcher
      ? ((await undiciFetch(url, {
        ...requestInit,
        dispatcher,
      } as UndiciRequestInit)) as unknown as Response)
      : await fetch(url, requestInit);
    const durationMs = Date.now() - start;
    if (durationMs > 2000) metrics.count('upstream.slow');
    if (durationMs > 5000) {
      context?.logger?.warn(
        { tag: context.tag ?? 'http', durationMs, status: res.status },
        'slow upstream fetch',
      );
    }
    return res;
  } catch (err) {
    if (!init?.signal?.aborted) {
      metrics.count('upstream.fail');
      context?.logger?.error(
        { tag: context.tag ?? 'http', durationMs: Date.now() - start, err },
        'fetch failed',
      );
    }
    throw err;
  }
}
