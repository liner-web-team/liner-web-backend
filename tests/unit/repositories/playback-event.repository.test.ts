import { describe, expect, it, vi } from "vitest";
import { createPlaybackEventRepository } from "../../../src/infrastructure/repositories/playback-event.repository.js";
import { history } from "../../../src/infrastructure/database/schema/history.schema.js";
import type { CreatePlaybackEventInput } from "../../../src/application/interfaces/repositories/playback-event-repository.interface.js";

const input: CreatePlaybackEventInput = {
  userId: "user-1",
  playbackSessionId: "playback-1",
  listeningSessionId: "listening-1",
  trackId: "dQw4w9WgXcQ",
  trackSnapshot: {
    id: "dQw4w9WgXcQ",
    title: "Track",
    artists: [{ id: null, name: "Artist" }],
  },
  playedDurationMs: 30000,
  completionRate: 0.25,
  completed: false,
  skipped: true,
  loopCount: 2,
  hasSeekBackward: true,
};

// Имитируем цепочки вставки и поиска владельца в Drizzle.
function setup() {
  const returning = vi.fn().mockResolvedValue([{ id: "event-1" }]);
  const onConflictDoNothing = vi.fn().mockReturnValue({ returning });
  const values = vi.fn().mockReturnValue({ onConflictDoNothing });
  const insert = vi.fn().mockReturnValue({ values });
  const limit = vi.fn().mockResolvedValue([{ userId: input.userId }]);
  const where = vi.fn().mockReturnValue({ limit });
  const from = vi.fn().mockReturnValue({ where });
  const select = vi.fn().mockReturnValue({ from });
  const db = { insert, select } as unknown as Parameters<typeof createPlaybackEventRepository>[0];
  return { repository: createPlaybackEventRepository(db), insert, values, onConflictDoNothing, returning, select, from, where, limit };
}

describe("PlaybackEventRepository", () => {
  it("maps all event fields to the existing history table", async () => {
    const { repository, insert, values } = setup();
    await repository.create({ ...input, trackDurationMs: 120000, context: { type: "playlist", id: "p1" } });
    expect(insert).toHaveBeenCalledExactlyOnceWith(history);
    expect(values).toHaveBeenCalledExactlyOnceWith({
      ...input,
      trackDurationMs: 120000,
      contextType: "playlist",
      contextId: "p1",
    });
  });

  it("maps absent optional fields to null", async () => {
    const { repository, values } = setup();
    await repository.create(input);
    expect(values).toHaveBeenCalledExactlyOnceWith({
      ...input,
      trackDurationMs: null,
      contextType: null,
      contextId: null,
    });
  });

  it("preserves context type without context ID", async () => {
    const { repository, values } = setup();
    await repository.create({ ...input, context: { type: "search" } });
    expect(values).toHaveBeenCalledExactlyOnceWith({
      ...input,
      trackDurationMs: null,
      contextType: "search",
      contextId: null,
    });
  });

  it("propagates database insertion errors", async () => {
    const { repository, values, returning } = setup();
    const error = new Error("Database unavailable");
    returning.mockRejectedValueOnce(error);
    await expect(repository.create(input)).rejects.toBe(error);
    expect(values).toHaveBeenCalledTimes(1);
  });

  it("returns created without looking up the owner", async () => {
    const { repository, onConflictDoNothing, returning, select } = setup();
    await expect(repository.create(input)).resolves.toBe("created");
    expect(onConflictDoNothing).toHaveBeenCalledExactlyOnceWith({ target: history.playbackSessionId });
    expect(returning).toHaveBeenCalledExactlyOnceWith({ id: history.id });
    expect(select).not.toHaveBeenCalled();
  });

  it("returns duplicate for the same owner", async () => {
    const { repository, returning, select, from, limit } = setup();
    returning.mockResolvedValueOnce([]);
    await expect(repository.create(input)).resolves.toBe("duplicate");
    expect(select).toHaveBeenCalledExactlyOnceWith({ userId: history.userId });
    expect(from).toHaveBeenCalledExactlyOnceWith(history);
    expect(limit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("returns conflict for a different owner", async () => {
    const { repository, returning, limit } = setup();
    returning.mockResolvedValueOnce([]);
    limit.mockResolvedValueOnce([{ userId: "user-2" }]);
    await expect(repository.create(input)).resolves.toBe("conflict");
  });

  it("rejects when the conflicting row disappears", async () => {
    const { repository, returning, limit } = setup();
    returning.mockResolvedValueOnce([]);
    limit.mockResolvedValueOnce([]);
    await expect(repository.create(input)).rejects.toThrow("Conflicting playback event was not found");
  });

  it("propagates owner lookup errors after a conflict", async () => {
    const { repository, returning, limit } = setup();
    const error = new Error("Lookup failed");
    returning.mockResolvedValueOnce([]);
    limit.mockRejectedValueOnce(error);
    await expect(repository.create(input)).rejects.toBe(error);
  });

  it("finds the owner without inserting an event", async () => {
    const { repository, insert, where } = setup();
    await expect(repository.findOwnerByPlaybackSessionId(input.playbackSessionId)).resolves.toBe(input.userId);
    expect(where).toHaveBeenCalledTimes(1);
    expect(insert).not.toHaveBeenCalled();
  });

  it("returns null when the event does not exist", async () => {
    const { repository, limit } = setup();
    limit.mockResolvedValueOnce([]);
    await expect(repository.findOwnerByPlaybackSessionId(input.playbackSessionId)).resolves.toBeNull();
  });
});
