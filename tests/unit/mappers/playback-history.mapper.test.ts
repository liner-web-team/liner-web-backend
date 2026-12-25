import { describe, expect, it } from "vitest";

import { mapPlaybackHistoryItem } from "../../../src/infrastructure/mappers/playback-history.mapper.js";

type HistoryRow = Parameters<typeof mapPlaybackHistoryItem>[0];

//Тестовая запись истории из базы данных.
const row: HistoryRow = {
  id: "00000000-0000-4000-8000-000000000001",
  userId: "00000000-0000-4000-8000-000000000002",
  playbackSessionId: "playback-1",
  listeningSessionId: "listening-1",
  trackId: "sc:123",

  trackSnapshot: {
    id: "sc:123",
    title: "Test track",
    artists: [{ id: "artist-1", name: "Artist" }],
    album: {
      id: "album-1",
      title: "Album",
    },
    durationMs: 120000,
    cover: {
      url: "https://example.com/cover.jpg",
      width: 500,
      height: 500,
      fallbackUrl: "https://example.com/fallback.jpg",
    },
    explicit: false,
  },

  playedDurationMs: 60000,
  trackDurationMs: 120000,
  completionRate: 0.5,
  completed: false,
  skipped: true,
  loopCount: 2,
  hasSeekBackward: true,
  contextType: "playlist",
  contextId: "playlist-1",
  createdAt: new Date("2026-12-25T10:00:00.000Z"),
};

describe("PlaybackHistoryMapper", () => {
  it("maps all available history fields", () => {
    expect(mapPlaybackHistoryItem(row)).toEqual({
      id: row.id,
      playbackSessionId: row.playbackSessionId,
      listeningSessionId: row.listeningSessionId,
      track: row.trackSnapshot,
      playedDurationMs: 60000,
      completionRate: 0.5,
      completed: false,
      skipped: true,
      loopCount: 2,
      hasSeekBackward: true,
      context: {
        type: "playlist",
        id: "playlist-1",
      },
      listenedAt: "2026-12-25T10:00:00.000Z",
    });
  });

  it("does not expose the database user ID", () => {
    expect(mapPlaybackHistoryItem(row)).not.toHaveProperty(
      "userId",
    );
  });

  it("omits unavailable optional fields", () => {
    const result = mapPlaybackHistoryItem({
      ...row,
      trackSnapshot: {
        id: "sc:123",
        title: "Test track",
        artists: [{ id: null, name: "Artist" }],
        album: null,
        cover: null,
        durationMs: null,
      },
      trackDurationMs: null,
      contextType: null,
      contextId: null,
    });

    expect(result.track).toEqual({
      id: "sc:123",
      title: "Test track",
      artists: [{ name: "Artist" }],
    });

    expect(result).not.toHaveProperty("context");
  });

  it("uses stored track duration when the snapshot has no duration", () => {
    const result = mapPlaybackHistoryItem({
      ...row,
      trackSnapshot: {
        id: "sc:123",
        title: "Test track",
        artists: [{ name: "Artist" }],
      },
      trackDurationMs: 120000,
    });

    expect(result.track.durationMs).toBe(120000);
  });

  it("preserves context type without context ID", () => {
    const result = mapPlaybackHistoryItem({
      ...row,
      contextType: "search",
      contextId: null,
    });

    expect(result.context).toEqual({
      type: "search",
    });
  });

  it.each([
    null,
    {},
    {
      id: "sc:999",
      title: "Another track",
      artists: [{ name: "Artist" }],
    },
    {
      id: "sc:123",
      title: "Test track",
      artists: [],
    },
    {
      id: "sc:123",
      title: "Test track",
      artists: [{ name: "" }],
    },
  ])("rejects invalid stored snapshot %#", (trackSnapshot) => {
    expect(() =>
      mapPlaybackHistoryItem({
        ...row,
        trackSnapshot,
      }),
    ).toThrow();
  });
});