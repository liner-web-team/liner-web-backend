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
const input = { sessionId: previous.id, tokenHash: "new-hash", expiresAt, now };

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
  const tx = { update, insert };
  const transaction = vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => callback(tx));
  const db = { transaction, insert, select };
  const repository = createSessionRepository(db as unknown as Database);
  return { repository, transaction, update, oldSet, oldWhere, oldReturning, linkSet, linkWhere, insert, values, returning, limit, where };
}

describe("SessionRepository", () => {
  it("creates a session", async () => {
    const m = setup();
    const data = { userId: previous.userId, tokenHash: "hash", expiresAt };
    expect(await m.repository.createSession(data)).toBe("new-session");
    expect(m.values).toHaveBeenCalledWith(data);
  });
  it("rejects an empty insert result", async () => {
    const m = setup();
    m.returning.mockResolvedValue([]);
    await expect(m.repository.createSession({ userId: previous.userId, tokenHash: "hash", expiresAt })).rejects.toThrow("Failed to create session");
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
    expect(m.values).toHaveBeenCalledWith({ userId: previous.userId, tokenHash: input.tokenHash, createdAt: now, expiresAt, userAgent: previous.userAgent, signedInAt: previous.signedInAt });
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
