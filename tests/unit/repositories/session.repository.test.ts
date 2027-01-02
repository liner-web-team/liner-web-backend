import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { createSessionRepository } from "../../../src/infrastructure/repositories/session.repository.js";
import type { createDatabase } from "../../../src/infrastructure/database/postgres.connection.js";

type Database = ReturnType<typeof createDatabase>["db"];
const now = new Date("2026-12-20T10:00:00Z");
const expiresAt = new Date("2026-12-27T10:00:00Z");
const previous = {
  id: "old-session", userId: "user-1", tokenHash: "old-hash",
  createdAt: new Date("2026-12-19T10:00:00Z"), expiresAt,
  revokedAt: null, replacedById: null, userAgent: "browser",
  signedInAt: new Date("2026-12-18T10:00:00Z"),
};
const input = { sessionId: previous.id, newSessionId: "new-session", tokenHash: "new-hash", expiresAt, now };

// Создаёт изолированные заглушки цепочек Drizzle и транзакции.
function setup() {
  const oldReturning = vi.fn().mockResolvedValue([previous]);
  const oldWhere = vi.fn().mockReturnValue({ returning: oldReturning });
  const oldSet = vi.fn().mockReturnValue({ where: oldWhere });
  const linkWhere = vi.fn().mockResolvedValue(undefined);
  const linkSet = vi.fn().mockReturnValue({ where: linkWhere });
  const update = vi.fn().mockReturnValueOnce({ set: oldSet }).mockReturnValueOnce({ set: linkSet });
  const returning = vi.fn().mockResolvedValue([{ id: "new-session" }]);
  const values = vi.fn().mockReturnValue({ returning });
  const insert = vi.fn().mockReturnValue({ values });
  const limit = vi.fn().mockResolvedValue([previous]);
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });
  const select = vi.fn().mockReturnValue({ from });
  const raceLock = vi.fn().mockResolvedValue([]);
  const raceLimit = vi.fn().mockReturnValue({ for: raceLock });
  const raceWhere = vi.fn().mockReturnValue({ limit: raceLimit });
  const raceFrom = vi.fn().mockReturnValue({ where: raceWhere });
  const raceSelect = vi.fn().mockReturnValue({ from: raceFrom });
  const tx = { update, insert, select: raceSelect };
  const transaction = vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx));
  const db = { transaction, insert, select };
  const repository = createSessionRepository(db as unknown as Database);
  return { repository, transaction, update, oldSet, oldWhere, oldReturning, linkSet, linkWhere, insert, values, returning, limit, where, select, raceLock, raceWhere, raceSelect };
}

describe("SessionRepository", () => {
  it("creates a session", async () => {
    const m = setup();
    const data = { sessionId: "new-session", userId: previous.userId, tokenHash: "hash", expiresAt };
    expect(await m.repository.createSession(data)).toBe("new-session");
    expect(m.values).toHaveBeenCalledWith({ id: data.sessionId, userId: data.userId, tokenHash: data.tokenHash, expiresAt: data.expiresAt });
  });
  it("rejects an empty insert result", async () => {
    const m = setup();
    m.returning.mockResolvedValue([]);
    await expect(m.repository.createSession({ sessionId: "new-session", userId: previous.userId, tokenHash: "hash", expiresAt })).rejects.toThrow("Failed to create session");
  });
  it("finds a session by token hash", async () => {
    const m = setup();
    expect(await m.repository.findByTokenHash("old-hash")).toEqual(previous);
    const query = new PgDialect().sqlToQuery(m.where.mock.calls[0]![0]);
    expect(query.sql).toContain('"token_hash"');
    expect(query.params).toEqual(["old-hash"]);
    expect(m.limit).toHaveBeenCalledWith(1);
  });
  it("returns null for an unknown token", async () => {
    const m = setup();
    m.limit.mockResolvedValue([]);
    expect(await m.repository.findByTokenHash("unknown")).toBeNull();
  });
  it("rotates a session in one transaction and links the replacement", async () => {
    const m = setup();
    expect(await m.repository.rotateSession(input)).toBe("new-session");
    expect(m.transaction).toHaveBeenCalledTimes(1);
    expect(m.oldSet).toHaveBeenCalledWith({ revokedAt: now });
    expect(m.values).toHaveBeenCalledWith({ id: input.newSessionId, userId: previous.userId, tokenHash: input.tokenHash, createdAt: now, expiresAt, userAgent: previous.userAgent, signedInAt: previous.signedInAt });
    expect(m.linkSet).toHaveBeenCalledWith({ replacedById: "new-session" });
    expect(m.oldReturning.mock.invocationCallOrder[0]).toBeLessThan(m.insert.mock.invocationCallOrder[0]!);
    expect(m.returning.mock.invocationCallOrder[0]).toBeLessThan(m.linkSet.mock.invocationCallOrder[0]!);
  });
  it("guards the update against expired, revoked or replaced sessions", async () => {
    const m = setup();
    await m.repository.rotateSession(input);
    const query = new PgDialect().sqlToQuery(m.oldWhere.mock.calls[0]![0]);
    expect(query.sql).toMatch(/"revoked_at" is null/);
    expect(query.sql).toMatch(/"replaced_by_id" is null/);
    expect(query.sql).toMatch(/"expires_at" > /);
    expect(query.params).toContain(previous.id);
  });
  it("does not insert when the guarded update matches no session", async () => {
    const m = setup();
    m.oldReturning.mockResolvedValue([]);
    expect(await m.repository.rotateSession(input)).toBeNull();
    expect(m.insert).not.toHaveBeenCalled();
    expect(m.linkSet).not.toHaveBeenCalled();
  });
  it("revokes the winning replacement in the same transaction after a lost rotation race", async () => {
    const m = setup();
    const replacement = { ...previous, id: "winner-session", tokenHash: "winner-hash" };

    m.oldReturning.mockResolvedValue([]);
    m.raceLock
      .mockResolvedValueOnce([{ ...previous, revokedAt: now, replacedById: replacement.id }])
      .mockResolvedValueOnce([replacement]);

    expect(await m.repository.rotateSession(input)).toBeNull();

    expect(m.transaction).toHaveBeenCalledTimes(1);
    expect(m.insert).not.toHaveBeenCalled();
    expect(m.raceLock).toHaveBeenCalledTimes(2);
    expect(m.raceLock).toHaveBeenNthCalledWith(1, "update");
    expect(m.raceLock).toHaveBeenNthCalledWith(2, "update");
    expect(m.linkSet).toHaveBeenCalledExactlyOnceWith({ revokedAt: now });
    const guard = new PgDialect().sqlToQuery(m.linkWhere.mock.calls[0]![0]);
    expect(guard.params).toContain(replacement.id);
    expect(guard.params).toContain(previous.userId);
    expect(guard.params).not.toContain(input.newSessionId);
    expect(guard.params).not.toContain(previous.id);
    expect(m.raceLock.mock.invocationCallOrder[1])
      .toBeLessThan(m.linkSet.mock.invocationCallOrder[0]!);
  });

  it("does not revoke another session when the old session was logged out during rotation", async () => {
    const m = setup();
    m.oldReturning.mockResolvedValue([]);
    m.raceLock.mockResolvedValue([{ ...previous, revokedAt: now }]);

    expect(await m.repository.rotateSession(input)).toBeNull();
    expect(m.raceLock).toHaveBeenCalledTimes(1);
    expect(m.linkSet).not.toHaveBeenCalled();
    expect(m.insert).not.toHaveBeenCalled();
  });

  it("propagates failure to revoke a concurrently created successor", async () => {
    const m = setup();
    const replacement = { ...previous, id: "winner-session" };
    m.oldReturning.mockResolvedValue([]);
    m.raceLock
      .mockResolvedValueOnce([{ ...previous, revokedAt: now, replacedById: replacement.id }])
      .mockResolvedValueOnce([replacement]);
    m.linkWhere.mockRejectedValue(new Error("Database unavailable"));

    await expect(m.repository.rotateSession(input)).rejects.toThrow("Database unavailable");
    expect(m.insert).not.toHaveBeenCalled();
  });

  it("uses original creation time when signedInAt is null", async () => {
    const m = setup();
    m.oldReturning.mockResolvedValue([{ ...previous, signedInAt: null }]);
    await m.repository.rotateSession(input);
    expect(m.values).toHaveBeenCalledWith(expect.objectContaining({ signedInAt: previous.createdAt }));
  });
  it("throws when replacement insert returns no row", async () => {
    const m = setup();
    m.returning.mockResolvedValue([]);
    await expect(m.repository.rotateSession(input)).rejects.toThrow("Failed to rotate session");
    expect(m.linkSet).not.toHaveBeenCalled();
  });
  it("propagates a replacement link failure to the transaction", async () => {
    const m = setup();
    m.linkWhere.mockRejectedValue(new Error("database failure"));
    await expect(m.repository.rotateSession(input)).rejects.toThrow("database failure");
  });
});


describe("SessionRepository active session", () => {
  const criteria = {
    sessionId: previous.id,
    userId: previous.userId,
    now,
  };

  it("checks the session ID, owner, expiration, revocation and replacement", async () => {
    const m = setup();
    m.limit.mockResolvedValue([{ id: previous.id }]);

    expect(await m.repository.isActiveSession(criteria)).toBe(true);

    const query = new PgDialect().sqlToQuery(m.where.mock.calls[0]![0]);

    expect(query.sql).toMatch(/"id" = /);
    expect(query.sql).toMatch(/"user_id" = /);
    expect(query.sql).toMatch(/"revoked_at" is null/);
    expect(query.sql).toMatch(/"replaced_by_id" is null/);
    expect(query.sql).toMatch(/"expires_at" > /);
    expect(query.params).toContain(previous.id);
    expect(query.params).toContain(previous.userId);
    expect(m.limit).toHaveBeenCalledWith(1);
    expect(m.select).toHaveBeenCalledWith({
      id: expect.anything(),
    });
  });

  it("returns false when no active session matches", async () => {
    const m = setup();
    m.limit.mockResolvedValue([]);

    expect(await m.repository.isActiveSession(criteria)).toBe(false);
  });

  it("propagates database failures", async () => {
    const m = setup();
    m.limit.mockRejectedValue(new Error("Database unavailable"));

    await expect(m.repository.isActiveSession(criteria))
      .rejects.toThrow("Database unavailable");
  });
});

//Создаёт заглушки транзакции отзыва с блокировкой строк.
function setupRevocation() {
  const lock = vi.fn().mockResolvedValue([previous]);
  const limit = vi.fn().mockReturnValue({ for: lock });
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });
  const select = vi.fn().mockReturnValue({ from });
  const updateWhere = vi.fn().mockResolvedValue(undefined);
  const set = vi.fn().mockReturnValue({ where: updateWhere });
  const update = vi.fn().mockReturnValue({ set });
  const tx = { select, update };
  const transaction = vi.fn(
    async (callback: (client: typeof tx) => Promise<unknown>) =>
      callback(tx),
  );

  const repository = createSessionRepository({
    transaction,
  } as unknown as Database);

  return { repository, transaction, lock, where, update, set, updateWhere };
}

describe("SessionRepository logout", () => {
  const replacement = {
    ...previous,
    id: "new-session",
    tokenHash: "new-hash",
  };

  it("locks and revokes an active session in a transaction", async () => {
    const m = setupRevocation();

    await m.repository.revokeSessionByTokenHash("old-hash", now);

    expect(m.transaction).toHaveBeenCalledTimes(1);
    expect(m.lock).toHaveBeenCalledWith("update");
    const lookup = new PgDialect().sqlToQuery(m.where.mock.calls[0]![0]);
    expect(lookup.sql).toContain('"token_hash"');
    expect(lookup.params).toEqual(["old-hash"]);
    expect(m.set).toHaveBeenCalledExactlyOnceWith({ revokedAt: now });
    const guard = new PgDialect().sqlToQuery(m.updateWhere.mock.calls[0]![0]);
    expect(guard.params).toContain(previous.id);
    expect(guard.params).toContain(previous.userId);
    expect(guard.sql).toMatch(/"revoked_at" is null/);
    expect(guard.sql).toMatch(/"replaced_by_id" is null/);
    expect(m.lock.mock.invocationCallOrder[0])
      .toBeLessThan(m.update.mock.invocationCallOrder[0]!);
  });

  it("does nothing when the refresh token is unknown", async () => {
    const m = setupRevocation();
    m.lock.mockResolvedValue([]);

    await m.repository.revokeSessionByTokenHash("unknown", now);

    expect(m.update).not.toHaveBeenCalled();
  });

  it("does not revoke an already revoked session again", async () => {
    const m = setupRevocation();
    m.lock.mockResolvedValue([{ ...previous, revokedAt: now }]);

    await m.repository.revokeSessionByTokenHash("old-hash", now);

    expect(m.update).not.toHaveBeenCalled();
  });

  it("does not use an expired token to revoke a replacement", async () => {
    const m = setupRevocation();
    m.lock.mockResolvedValue([{
      ...previous,
      expiresAt: now,
      revokedAt: now,
      replacedById: replacement.id,
    }]);

    await m.repository.revokeSessionByTokenHash("old-hash", now);

    expect(m.lock).toHaveBeenCalledTimes(1);
    expect(m.update).not.toHaveBeenCalled();
  });

  it("follows a replacement created by a concurrent refresh", async () => {
    const m = setupRevocation();
    m.lock.mockResolvedValueOnce([{
      ...previous,
      revokedAt: now,
      replacedById: replacement.id,
    }]).mockResolvedValueOnce([replacement]);

    await m.repository.revokeSessionByTokenHash("old-hash", now);

    expect(m.lock).toHaveBeenCalledTimes(2);
    expect(m.lock).toHaveBeenNthCalledWith(2, "update");

    const next = new PgDialect().sqlToQuery(m.where.mock.calls[1]![0]);
    expect(next.params).toContain(replacement.id);
    expect(next.params).toContain(previous.userId);
    const guard = new PgDialect().sqlToQuery(m.updateWhere.mock.calls[0]![0]);
    expect(guard.params).toContain(replacement.id);
    expect(guard.params).not.toContain(previous.id);
    expect(m.update).toHaveBeenCalledTimes(1);
  });

  it("follows multiple replacements and revokes only the last session", async () => {
    const m = setupRevocation();
    const last = { ...replacement, id: "last-session" };

    m.lock
      .mockResolvedValueOnce([{
        ...previous, revokedAt: now, replacedById: replacement.id,
      }])
      .mockResolvedValueOnce([{
        ...replacement, revokedAt: now, replacedById: last.id,
      }])
      .mockResolvedValueOnce([last]);

    await m.repository.revokeSessionByTokenHash("old-hash", now);

    expect(m.lock).toHaveBeenCalledTimes(3);
    const guard = new PgDialect().sqlToQuery(m.updateWhere.mock.calls[0]![0]);
    expect(guard.params).toContain(last.id);
    expect(m.update).toHaveBeenCalledTimes(1);
  });

  it("rejects a broken replacement chain instead of reporting success", async () => {
    const m = setupRevocation();
    m.lock
      .mockResolvedValueOnce([{
        ...previous, revokedAt: now, replacedById: replacement.id,
      }])
      .mockResolvedValueOnce([]);

    await expect(m.repository.revokeSessionByTokenHash("old-hash", now))
      .rejects.toThrow("Invalid session replacement chain");

    expect(m.update).not.toHaveBeenCalled();
  });

  it("rejects a replacement belonging to a different user", async () => {
    const m = setupRevocation();
    m.lock
      .mockResolvedValueOnce([{
        ...previous, revokedAt: now, replacedById: replacement.id,
      }])
      .mockResolvedValueOnce([{ ...replacement, userId: "another-user" }]);

    await expect(m.repository.revokeSessionByTokenHash("old-hash", now))
      .rejects.toThrow("Invalid session replacement chain");

    expect(m.update).not.toHaveBeenCalled();
  });

  it("detects a cycle in a corrupted replacement chain", async () => {
    const m = setupRevocation();
    m.lock.mockResolvedValue([{
      ...previous,
      revokedAt: now,
      replacedById: previous.id,
    }]);

    await expect(m.repository.revokeSessionByTokenHash("old-hash", now))
      .rejects.toThrow("Invalid session replacement chain");

    expect(m.update).not.toHaveBeenCalled();
  });

  it("propagates an update failure from the transaction", async () => {
    const m = setupRevocation();
    m.updateWhere.mockRejectedValue(new Error("Database unavailable"));

    await expect(m.repository.revokeSessionByTokenHash("old-hash", now))
      .rejects.toThrow("Database unavailable");
  });
});


//Проверяет отзыв цепочки исключительно при повторном использовании Refresh Token.
describe("SessionRepository refresh token reuse", () => {
  const replacement = { ...previous, id: "new-session", tokenHash: "new-hash" };
  const last = { ...replacement, id: "last-session" };

  it.each([false, true])("revokes only the active successor, even if the reused token expired: %s", async (expired) => {
    const m = setupRevocation();
    m.lock
      .mockResolvedValueOnce([{
        ...previous, revokedAt: now, replacedById: replacement.id,
        expiresAt: expired ? new Date(now.getTime() - 1) : expiresAt,
      }])
      .mockResolvedValueOnce([{ ...replacement, revokedAt: now, replacedById: last.id }])
      .mockResolvedValueOnce([last]);

    await m.repository.revokeReusedSessionByTokenHash("old-hash", now);

    expect(m.transaction).toHaveBeenCalledTimes(1);
    expect(m.lock).toHaveBeenCalledTimes(3);
    const lookup = new PgDialect().sqlToQuery(m.where.mock.calls[0]![0]);
    expect(lookup.sql).toContain('"token_hash"');
    expect(lookup.params).toEqual(["old-hash"]);
    const guard = new PgDialect().sqlToQuery(m.updateWhere.mock.calls[0]![0]);
    expect(guard.params).toContain(last.id);
    expect(guard.params).toContain(previous.userId);
    expect(guard.params).not.toContain(previous.id);
    expect(guard.params).not.toContain(replacement.id);
    expect(m.set).toHaveBeenCalledExactlyOnceWith({ revokedAt: now });
  });

  it.each([
    { label: "unknown token", records: [] },
    { label: "active non-rotated token", records: [previous] },
    { label: "logged-out token", records: [{ ...previous, revokedAt: now }] },
    { label: "expired non-rotated token", records: [{ ...previous, expiresAt: now }] },
  ])("does not revoke a chain without confirmed replacement: $label", async ({ records }) => {
    const m = setupRevocation();
    m.lock.mockResolvedValue(records);

    await m.repository.revokeReusedSessionByTokenHash("old-hash", now);
    expect(m.lock).toHaveBeenCalledTimes(1);
    expect(m.update).not.toHaveBeenCalled();
  });

  it("does not change an already revoked successor", async () => {
    const m = setupRevocation();
    m.lock
      .mockResolvedValueOnce([{ ...previous, revokedAt: now, replacedById: replacement.id }])
      .mockResolvedValueOnce([{ ...replacement, revokedAt: now }]);

    await m.repository.revokeReusedSessionByTokenHash("old-hash", now);
    expect(m.update).not.toHaveBeenCalled();
  });

  it("does not revoke an expired successor", async () => {
    const m = setupRevocation();
    m.lock
      .mockResolvedValueOnce([{ ...previous, revokedAt: now, replacedById: replacement.id }])
      .mockResolvedValueOnce([{ ...replacement, expiresAt: now }]);

    await m.repository.revokeReusedSessionByTokenHash("old-hash", now);
    expect(m.update).not.toHaveBeenCalled();
  });

  it("fails safely if a successor belongs to a different user", async () => {
    const m = setupRevocation();
    m.lock
      .mockResolvedValueOnce([{ ...previous, revokedAt: now, replacedById: replacement.id }])
      .mockResolvedValueOnce([{ ...replacement, userId: "another-user" }]);

    await expect(m.repository.revokeReusedSessionByTokenHash("old-hash", now))
      .rejects.toThrow("Invalid session replacement chain");
    expect(m.update).not.toHaveBeenCalled();
  });
});
