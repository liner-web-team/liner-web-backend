// Модульные проверки обновления пользовательской сессии.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuthService } from "../../../src/infrastructure/services/auth.service.js";
import type { SessionRecord, SessionRepository } from "../../../src/application/interfaces/repositories/session-repository.interface.js";

const now = new Date("2026-12-20T10:00:00Z");
const userId = "a0000000-0000-4000-8000-000000000001";
const sessionId = "b0000000-0000-4000-8000-000000000001";
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const session: SessionRecord = {
  id: sessionId, userId, tokenHash: "hash:old", createdAt: now,
  expiresAt: new Date(now.getTime() + 60000), revokedAt: null,
  replacedById: null, userAgent: null, signedInAt: now,
};

// Создаёт сервис с независимыми типизированными заглушками.
function setup() {
  const repository = {
    createSession: vi.fn<SessionRepository["createSession"]>(async (input) => input.sessionId),
    findByTokenHash: vi.fn(async (_hash: string): Promise<SessionRecord | null> => ({ ...session })),
    rotateSession: vi.fn<SessionRepository["rotateSession"]>(async (input) => input.newSessionId),
    isActiveSession: vi.fn<SessionRepository["isActiveSession"]>(async () => true),
    revokeSessionByTokenHash: vi.fn<SessionRepository["revokeSessionByTokenHash"]>(async () => undefined),
    revokeReusedSessionByTokenHash: vi.fn<SessionRepository["revokeReusedSessionByTokenHash"]>(async () => undefined),
  };
  const access = {
    createAccessToken: vi.fn(async (_userId: string, _sessionId: string) => ({ accessToken: "access-new", accessTokenExpiresAt: "2026-12-20T10:15:00Z" })),
    verifyAccessToken: vi.fn(async (_token: string) => ({ userId, sessionId })),
  };
  const refresh = { generate: vi.fn(() => "new"), hash: vi.fn((token: string) => `hash:${token}`) };
  const service = createAuthService(
    { findByEmail: vi.fn(async () => ({ id: userId, passwordHash: "password-hash" })), createAccount: vi.fn(async () => userId) },
    repository,
    { hash: vi.fn(async () => "password-hash"), verify: vi.fn(async () => true) },
    access, refresh,
    () => ({ hashIp: vi.fn(), hashNetwork: () => "ab".repeat(32) }),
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
    const rotation = repository.rotateSession.mock.calls[0]![0];
    expect(rotation.newSessionId).toMatch(uuidPattern);
    expect(rotation.newSessionId).not.toBe(sessionId);
    expect(access.createAccessToken).toHaveBeenCalledExactlyOnceWith(userId, rotation.newSessionId);
    expect(repository.rotateSession).toHaveBeenCalledExactlyOnceWith({ sessionId: session.id, newSessionId: rotation.newSessionId, tokenHash: "hash:new", expiresAt, now });
    expect(access.createAccessToken.mock.invocationCallOrder[0])
      .toBeLessThan(repository.rotateSession.mock.invocationCallOrder[0]!);
    expect(repository.createSession).not.toHaveBeenCalled();
    expect(repository.revokeReusedSessionByTokenHash).not.toHaveBeenCalled();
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
  ])("rejects %s session", async (_label, record) => {
    const { service, repository, access, refresh } = setup();
    repository.findByTokenHash.mockResolvedValue(record);
    await expect(service.refresh("old")).rejects.toMatchObject({ code: "INVALID_REFRESH_TOKEN" });
    expect(repository.rotateSession).not.toHaveBeenCalled();
    expect(access.createAccessToken).not.toHaveBeenCalled();
    expect(refresh.generate).not.toHaveBeenCalled();
    expect(repository.revokeReusedSessionByTokenHash).not.toHaveBeenCalled();
  });

  it.each([false, true])("revokes the chain before rejecting a reused token (expired: %s)", async (expired) => {
    const { service, repository, access, refresh } = setup();
    repository.findByTokenHash.mockResolvedValue({
      ...session,
      expiresAt: expired ? new Date(now.getTime() - 1) : session.expiresAt,
      revokedAt: now,
      replacedById: "session-2",
    });

    await expect(service.refresh("old")).rejects.toMatchObject({
      code: "INVALID_REFRESH_TOKEN",
    });

    expect(repository.revokeReusedSessionByTokenHash).toHaveBeenCalledExactlyOnceWith("hash:old", now);
    expect(repository.rotateSession).not.toHaveBeenCalled();
    expect(access.createAccessToken).not.toHaveBeenCalled();
    expect(refresh.generate).not.toHaveBeenCalled();
  });

  it("propagates a reuse revocation failure without returning tokens", async () => {
    const { service, repository, access } = setup();
    repository.findByTokenHash.mockResolvedValue({
      ...session, revokedAt: now, replacedById: "session-2",
    });
    repository.revokeReusedSessionByTokenHash.mockRejectedValue(new Error("Database failure"));

    await expect(service.refresh("old")).rejects.toThrow("Database failure");
    expect(repository.rotateSession).not.toHaveBeenCalled();
    expect(access.createAccessToken).not.toHaveBeenCalled();
  });

  it("rejects a lost rotation race", async () => {
    const { service, repository } = setup();
    repository.rotateSession.mockResolvedValue(null);
    await expect(service.refresh("old")).rejects.toMatchObject({ code: "INVALID_REFRESH_TOKEN" });
    //Репозиторий обрабатывает конкурентное повторение в собственной транзакции.
    expect(repository.revokeReusedSessionByTokenHash).not.toHaveBeenCalled();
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

describe("AuthService session-bound access tokens", () => {
  const credentials = { email: "user@example.com", password: "Test12345" };

  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(now); });
  afterEach(() => { vi.useRealTimers(); });

  it("binds the login JWT to the persisted session ID", async () => {
    const { service, repository, access } = setup();

    expect(await service.login(credentials)).toMatchObject({
      userId, accessToken: "access-new", refreshToken: "new",
    });

    const input = repository.createSession.mock.calls[0]![0];
    expect(input.sessionId).toMatch(uuidPattern);
    expect(input.userId).toBe(userId);
    expect(input.tokenHash).toBe("hash:new");
    expect(access.createAccessToken).toHaveBeenCalledWith(userId, input.sessionId);
    expect(access.createAccessToken.mock.invocationCallOrder[0])
      .toBeLessThan(repository.createSession.mock.invocationCallOrder[0]!);
  });

  it("does not create a session when login JWT signing fails", async () => {
    const { service, repository, access } = setup();
    access.createAccessToken.mockRejectedValue(new Error("JWT failure"));

    await expect(service.login(credentials)).rejects.toThrow("JWT failure");
    expect(repository.createSession).not.toHaveBeenCalled();
  });

  it("does not return successful login when persistence fails", async () => {
    const { service, repository } = setup();
    repository.createSession.mockRejectedValue(new Error("Database failure"));

    await expect(service.login(credentials)).rejects.toThrow("Database failure");
  });

  it("checks the verified JWT session and owner", async () => {
    const { service, repository, access } = setup();

    expect(await service.verifyAccessToken("signed-token")).toEqual({ userId });
    expect(access.verifyAccessToken).toHaveBeenCalledWith("signed-token");
    expect(repository.isActiveSession).toHaveBeenCalledExactlyOnceWith({
      sessionId, userId, now,
    });
  });

  it("rejects a JWT whose session is not active", async () => {
    const { service, repository } = setup();
    repository.isActiveSession.mockResolvedValue(false);

    await expect(service.verifyAccessToken("signed-token"))
      .rejects.toMatchObject({ code: "INVALID_ACCESS_TOKEN" });
  });

  it("does not query sessions for an invalid JWT", async () => {
    const { service, repository, access } = setup();
    access.verifyAccessToken.mockRejectedValue(new Error("Invalid JWT"));

    await expect(service.verifyAccessToken("bad-token")).rejects.toThrow("Invalid JWT");
    expect(repository.isActiveSession).not.toHaveBeenCalled();
  });

  it("fails closed when the session repository is unavailable", async () => {
    const { service, repository } = setup();
    repository.isActiveSession.mockRejectedValue(new Error("Database failure"));

    await expect(service.verifyAccessToken("signed-token")).rejects.toThrow("Database failure");
  });
});
