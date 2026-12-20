// Модульные проверки обновления пользовательской сессии.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuthService } from "../../../src/infrastructure/services/auth.service.js";
import type { SessionRecord } from "../../../src/application/interfaces/repositories/session-repository.interface.js";

const now = new Date("2026-12-20T10:00:00Z");
const userId = "user-1";
const session: SessionRecord = {
  id: "session-1", userId, tokenHash: "hash:old", createdAt: now,
  expiresAt: new Date(now.getTime() + 60000), revokedAt: null,
  replacedById: null, userAgent: null, signedInAt: now,
};

// Создаёт сервис с независимыми типизированными заглушками.
function setup() {
  const repository = {
    createSession: vi.fn(async () => "session-2"),
    findByTokenHash: vi.fn(async (_hash: string): Promise<SessionRecord | null> => ({ ...session })),
    rotateSession: vi.fn(async (): Promise<string | null> => "session-2"),
  };
  const access = {
    createAccessToken: vi.fn(async (_userId: string) => ({ accessToken: "access-new", accessTokenExpiresAt: "2026-12-20T10:15:00Z" })),
    verifyAccessToken: vi.fn(async () => ({ userId })),
  };
  const refresh = { generate: vi.fn(() => "new"), hash: vi.fn((token: string) => `hash:${token}`) };
  const service = createAuthService(
    { findByEmail: vi.fn(async () => null), createAccount: vi.fn(async () => userId) },
    repository,
    { hash: vi.fn(async () => "password-hash"), verify: vi.fn(async () => true) },
    access, refresh,
  );
  return { service, repository, access, refresh };
}

describe("AuthService refresh", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); });
  afterEach(() => { vi.useRealTimers(); });

  it("rotates a valid session and returns new tokens", async () => {
    const { service, repository, access, refresh } = setup();
    const expiresAt = new Date(now.getTime() + 7 * 86400000);
    expect(await service.refresh("old")).toEqual({ userId, accessToken: "access-new", accessTokenExpiresAt: "2026-12-20T10:15:00Z", refreshToken: "new", refreshTokenExpiresAt: expiresAt });
    expect(repository.findByTokenHash).toHaveBeenCalledWith("hash:old");
    expect(refresh.hash).toHaveBeenCalledWith("new");
    expect(access.createAccessToken).toHaveBeenCalledWith(userId);
    expect(repository.rotateSession).toHaveBeenCalledExactlyOnceWith({ sessionId: session.id, tokenHash: "hash:new", expiresAt, now });
    expect(repository.createSession).not.toHaveBeenCalled();
  });

  it.each(["", "   "])("rejects blank token %j", async (token) => {
    const { service, repository } = setup();
    await expect(service.refresh(token)).rejects.toMatchObject({ code: "INVALID_REFRESH_TOKEN" });
    expect(repository.findByTokenHash).not.toHaveBeenCalled();
  });

  it.each<[string, SessionRecord | null]>([
    ["unknown", null],
    ["expired", { ...session, expiresAt: new Date(now.getTime() - 1) }],
    ["expiry boundary", { ...session, expiresAt: now }],
    ["revoked", { ...session, revokedAt: now }],
    ["replaced", { ...session, replacedById: "session-2" }],
  ])("rejects %s session", async (_label, record) => {
    const { service, repository, access, refresh } = setup();
    repository.findByTokenHash.mockResolvedValue(record);
    await expect(service.refresh("old")).rejects.toMatchObject({ code: "INVALID_REFRESH_TOKEN" });
    expect(repository.rotateSession).not.toHaveBeenCalled();
    expect(access.createAccessToken).not.toHaveBeenCalled();
    expect(refresh.generate).not.toHaveBeenCalled();
  });

  it("rejects a lost rotation race", async () => {
    const { service, repository } = setup();
    repository.rotateSession.mockResolvedValue(null);
    await expect(service.refresh("old")).rejects.toMatchObject({ code: "INVALID_REFRESH_TOKEN" });
  });

  it("does not rotate when access token generation fails", async () => {
    const { service, repository, access } = setup();
    access.createAccessToken.mockRejectedValue(new Error("JWT failure"));
    await expect(service.refresh("old")).rejects.toThrow("JWT failure");
    expect(repository.rotateSession).not.toHaveBeenCalled();
  });

  it("propagates repository failure without returning tokens", async () => {
    const { service, repository } = setup();
    repository.rotateSession.mockRejectedValue(new Error("Database failure"));
    await expect(service.refresh("old")).rejects.toThrow("Database failure");
  });
});
