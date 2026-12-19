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

// Имитируем только используемую цепочку Drizzle insert().values().
function setup() {
  const values = vi.fn().mockResolvedValue(undefined);
  const insert = vi.fn().mockReturnValue({ values });
  const db = { insert } as unknown as Parameters<typeof createPlaybackEventRepository>[0];
  return { repository: createPlaybackEventRepository(db), insert, values };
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
    const { repository, values } = setup();
    const error = new Error("Database unavailable");
    values.mockRejectedValueOnce(error);
    await expect(repository.create(input)).rejects.toBe(error);
    expect(values).toHaveBeenCalledTimes(1);
  });
});
