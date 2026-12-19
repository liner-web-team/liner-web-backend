import { describe, expect, it, vi } from "vitest";
import { createPlaybackEventService } from "../../../src/infrastructure/services/playback-event.service.js";
import { InvalidPlaybackEventError, PlaybackTrackMismatchError } from "../../../src/application/errors/playback.error.js";
import type { RecordPlaybackEventRequest } from "../../../src/application/dto/history.dto.js";
import type { Track } from "../../../src/domain/entities/track.entity.js";
import type { CatalogService } from "../../../src/application/interfaces/services/catalog-service.interface.js";
import type { PlaybackEventRepository } from "../../../src/application/interfaces/repositories/playback-event-repository.interface.js";

const track: Track = { id: "dQw4w9WgXcQ", title: "Track", artists: [{ id: null, name: "Artist" }], durationMs: 120000 };
const input: RecordPlaybackEventRequest = { playbackSessionId: "playback-1", listeningSessionId: "listening-1", trackId: track.id, playedDurationMs: 30000, completionRate: 0.25 };

function setup() {
  const create = vi.fn<PlaybackEventRepository["create"]>().mockResolvedValue(undefined);
  const getTrackById = vi.fn<CatalogService["getTrackById"]>().mockResolvedValue(track);
  const search = vi.fn<CatalogService["search"]>();
  const service = createPlaybackEventService({ create }, { search, getTrackById });
  return { service, create, getTrackById };
}

describe("PlaybackEventService", () => {
  it("stores supplied snapshot and default flags without catalog lookup", async () => {
    const { service, create, getTrackById } = setup();
    await service.record("user-1", { ...input, trackSnapshot: track });
    expect(getTrackById).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledExactlyOnceWith({ ...input, userId: "user-1", trackSnapshot: track, trackDurationMs: 120000, completed: false, skipped: false, loopCount: 0, hasSeekBackward: false });
  });
  it("resolves missing snapshot through catalog", async () => {
    const { service, create, getTrackById } = setup();
    await service.record("user-1", input);
    expect(getTrackById).toHaveBeenCalledExactlyOnceWith(track.id, "user-1");
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ trackSnapshot: track }));
  });
  it("preserves explicit duration, flags and context", async () => {
    const { service, create } = setup();
    const event = { ...input, trackSnapshot: track, trackDurationMs: 100000, completed: true, skipped: false, loopCount: 2, hasSeekBackward: true, context: { type: "playlist", id: "p1" } };
    await service.record("user-1", event);
    expect(create).toHaveBeenCalledExactlyOnceWith({ ...event, userId: "user-1" });
  });
  it("omits unknown duration and context", async () => {
    const { service, create } = setup();
    const snapshot: Track = { id: track.id, title: track.title, artists: track.artists };
    await service.record("user-1", { ...input, trackSnapshot: snapshot });
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty("trackDurationMs");
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty("context");
  });
  it("propagates catalog failure without saving", async () => {
    const { service, create, getTrackById } = setup();
    const error = new Error("Catalog unavailable");
    getTrackById.mockRejectedValueOnce(error);
    await expect(service.record("user-1", input)).rejects.toBe(error);
    expect(create).not.toHaveBeenCalled();
  });
  it("rejects mismatched snapshot", async () => {
    const { service, create } = setup();
    await expect(service.record("user-1", { ...input, trackSnapshot: { ...track, id: "sc:123" } })).rejects.toBeInstanceOf(PlaybackTrackMismatchError);
    expect(create).not.toHaveBeenCalled();
  });
  const invalid: [string, Partial<RecordPlaybackEventRequest>][] = [
    ["empty playback session", { playbackSessionId: " " }],
    ["empty listening session", { listeningSessionId: "" }],
    ["invalid track ID", { trackId: "bad" }],
    ["negative played duration", { playedDurationMs: -1 }],
    ["fractional played duration", { playedDurationMs: 1.5 }],
    ["overflowing played duration", { playedDurationMs: 2147483648 }],
    ["zero track duration", { trackDurationMs: 0 }],
    ["negative completion", { completionRate: -0.1 }],
    ["excessive completion", { completionRate: 1.1 }],
    ["nonfinite completion", { completionRate: NaN }],
    ["negative loop count", { loopCount: -1 }],
    ["empty context type", { context: { type: " " } }],
    ["empty context ID", { context: { type: "playlist", id: "" } }],
  ];
  it.each(invalid)("rejects %s before I/O", async (_name, patch) => {
    const { service, create, getTrackById } = setup();
    await expect(service.record("user-1", { ...input, ...patch })).rejects.toBeInstanceOf(InvalidPlaybackEventError);
    expect(create).not.toHaveBeenCalled();
    expect(getTrackById).not.toHaveBeenCalled();
  });
  it.each([{ ...track, title: " " }, { ...track, artists: [] }, { ...track, artists: [{ id: null, name: " " }] }, { ...track, durationMs: 0 }])("rejects invalid snapshot %#", async (snapshot) => {
    const { service, create } = setup();
    await expect(service.record("user-1", { ...input, trackSnapshot: snapshot })).rejects.toBeInstanceOf(InvalidPlaybackEventError);
    expect(create).not.toHaveBeenCalled();
  });
});
