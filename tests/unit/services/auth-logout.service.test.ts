//Модульные проверки завершения пользовательской сессии.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SessionRepository } from "../../../src/application/interfaces/repositories/session-repository.interface.js";
import { createAuthService } from "../../../src/infrastructure/services/auth.service.js";

const now = new Date("2026-12-20T10:00:00Z");
const userId = "a0000000-0000-4000-8000-000000000001";
const sessionId = "b0000000-0000-4000-8000-000000000001";

//Создаёт сервис с изолированными зависимостями.
function setup() {
  const repository = {
    createSession: vi.fn<SessionRepository["createSession"]>(),
    findByTokenHash: vi.fn<SessionRepository["findByTokenHash"]>(),
    rotateSession: vi.fn<SessionRepository["rotateSession"]>(),
    isActiveSession: vi.fn<SessionRepository["isActiveSession"]>(),
    revokeReusedSessionByTokenHash: vi.fn<SessionRepository["revokeReusedSessionByTokenHash"]>(),
    revokeSessionByTokenHash:
      vi.fn<SessionRepository["revokeSessionByTokenHash"]>()
        .mockResolvedValue(undefined),
  };

  const refresh = {
    generate: vi.fn(() => "new-token"),
    hash: vi.fn((token: string) => `hash:${token}`),
  };

  const service = createAuthService(
    {
      findByEmail: vi.fn(async () => null),
      createAccount: vi.fn(async () => userId),
    },
    repository,
    {
      hash: vi.fn(async () => "password-hash"),
      verify: vi.fn(async () => true),
    },
    {
      createAccessToken: vi.fn(async () => ({
        accessToken: "access",
        accessTokenExpiresAt: "2026-12-20T10:15:00Z",
      })),
      verifyAccessToken: vi.fn(async () => ({ userId, sessionId })),
    },
    refresh,
    () => ({ hashIp: vi.fn(), hashNetwork: () => "ab".repeat(32) }),
  );

  return { service, repository, refresh };
}

describe("AuthService logout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("revokes the session by the hash of the refresh token", async () => {
    const { service, repository, refresh } = setup();

    await expect(service.logout("refresh-token")).resolves.toBeUndefined();

    expect(refresh.hash).toHaveBeenCalledExactlyOnceWith("refresh-token");
    expect(repository.revokeSessionByTokenHash)
      .toHaveBeenCalledExactlyOnceWith("hash:refresh-token", now);
    expect(repository.findByTokenHash).not.toHaveBeenCalled();
    expect(repository.rotateSession).not.toHaveBeenCalled();
    expect(repository.createSession).not.toHaveBeenCalled();
    expect(refresh.generate).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "   "])(
    "does not access the database for an absent or blank token: %j",
    async (token) => {
      const { service, repository, refresh } = setup();

      await expect(service.logout(token)).resolves.toBeUndefined();

      expect(refresh.hash).not.toHaveBeenCalled();
      expect(repository.revokeSessionByTokenHash).not.toHaveBeenCalled();
    },
  );

  it("does not report success when session revocation fails", async () => {
    const { service, repository } = setup();
    repository.revokeSessionByTokenHash.mockRejectedValue(
      new Error("Database unavailable"),
    );

    await expect(service.logout("refresh-token"))
      .rejects.toThrow("Database unavailable");
  });
});
