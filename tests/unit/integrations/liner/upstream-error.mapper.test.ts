// Проверяет преобразование технических ошибок Axios
// в независимые прикладные ошибки.

import { describe, it, expect } from "vitest";
import { AxiosError } from "axios";

import { mapUpstreamError } from "../../../../src/infrastructure/integrations/liner/upstream-error.mapper.js";
import { UpstreamError } from "../../../../src/application/errors/upstream.error.js";

describe("Upstream Error Mapper", () => {
  it.each(["ECONNABORTED", "ETIMEDOUT"])(
    "maps %s to UPSTREAM_TIMEOUT",
    (code) => {
      const error = new AxiosError("Timeout details", code);

      const result = mapUpstreamError(error);

      expect(result).toBeInstanceOf(UpstreamError);
      expect(result).toMatchObject({
        code: "UPSTREAM_TIMEOUT",
        message: "Upstream service timed out",
      });
    },
  );

  it("maps HTTP 429 and preserves valid retryAfter", () => {
    const error = Object.assign(new AxiosError(), {
      response: {
        status: 429,
        headers: {
          "retry-after": "15",
        },
      },
    });

    const result = mapUpstreamError(error);

    expect(result).toBeInstanceOf(UpstreamError);
    expect(result).toMatchObject({
      code: "RATE_LIMITED",
      message: "Upstream rate limit exceeded",
      retryAfter: "15",
    });
  });

  it.each(["invalid", "-10", "1.5", ""])(
    "rejects invalid retryAfter: %s",
    (retryAfter) => {
      const error = Object.assign(new AxiosError(), {
        response: {
          status: 429,
          headers: {
            "retry-after": retryAfter,
          },
        },
      });

      expect(mapUpstreamError(error)).toMatchObject({
        code: "RATE_LIMITED",
        retryAfter: undefined,
      });
    },
  );

  it.each([500, 502, 503, 599])(
    "maps HTTP %i to UPSTREAM_ERROR",
    (status) => {
      const error = Object.assign(new AxiosError(), {
        response: {
          status,
        },
      });

      const result = mapUpstreamError(error);

      expect(result).toBeInstanceOf(UpstreamError);
      expect(result).toMatchObject({
        code: "UPSTREAM_ERROR",
        message: "Upstream service unavailable",
      });
    },
  );

  it.each(["ECONNREFUSED", "ENOTFOUND"])(
    "maps %s to UPSTREAM_ERROR",
    (code) => {
      const error = new AxiosError(
        "Private connection details",
        code,
      );

      const result = mapUpstreamError(error);

      expect(result).toBeInstanceOf(UpstreamError);
      expect(result).toMatchObject({
        code: "UPSTREAM_ERROR",
        message: "Upstream service unavailable",
      });
    },
  );

  it("sanitizes unknown Axios errors", () => {
    const error = new AxiosError(
      "Sensitive upstream details",
      "UNKNOWN_ERROR",
    );

    const result = mapUpstreamError(error);

    expect(result).toBeInstanceOf(Error);
    expect(result).not.toBeInstanceOf(AxiosError);
    expect(result).toMatchObject({
      message: "Upstream request failed",
    });
  });

  it("preserves non-Axios errors", () => {
    const error = new Error("Unexpected error");

    expect(mapUpstreamError(error)).toBe(error);
  });
});