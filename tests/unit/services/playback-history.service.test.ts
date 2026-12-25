import { describe, expect, it, vi } from "vitest";

import { createPlaybackHistoryService } from "../../../src/infrastructure/services/playback-history.service.js";
import type { PlaybackHistoryRepository } from "../../../src/application/interfaces/repositories/playback-history-repository.interface.js";
import type { PlaybackHistoryItem } from "../../../src/application/dto/history.dto.js";

const USER_ID = "user-1";
const CURSOR = "00000000-0000-4000-8000-000000000001";

//Создаёт тестовую запись истории.
function createItem(index: number): PlaybackHistoryItem {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    playbackSessionId: `playback-${index}`,
    listeningSessionId: `listening-${index}`,
    track: {
      id: "sc:123",
      title: "Test track",
      artists: [{ name: "Artist" }],
      durationMs: 120000,
    },
    playedDurationMs: 60000,
    completionRate: 0.5,
    completed: false,
    skipped: false,
    loopCount: 0,
    hasSeekBackward: false,
    listenedAt: "2026-12-25T10:00:00.000Z",
  };
}

//Создаёт сервис с изолированным репозиторием.
function setup() {
  const findPage = vi
    .fn<PlaybackHistoryRepository["findPage"]>()
    .mockResolvedValue([]);

  const service = createPlaybackHistoryService({ findPage });

  return { service, findPage };
}

describe("PlaybackHistoryService", () => {
  it("uses the current user and default page size", async () => {
    const { service, findPage } = setup();

    await service.getHistory(USER_ID, {});

    expect(findPage).toHaveBeenCalledExactlyOnceWith({
      userId: USER_ID,
      limit: 31,
    });
  });

  it("returns empty history", async () => {
    const { service } = setup();

    await expect(
      service.getHistory(USER_ID, {}),
    ).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
  });

  it("returns history without cursor when no further page exists", async () => {
    const { service, findPage } = setup();
    const items = [createItem(1), createItem(2)];

    findPage.mockResolvedValue(items);

    await expect(
      service.getHistory(USER_ID, {}),
    ).resolves.toEqual({
      items,
      nextCursor: null,
    });
  });

  it("does not return a cursor when the page is exactly full", async () => {
    const { service, findPage } = setup();

    const items = Array.from(
      { length: 30 },
      (_, index) => createItem(index + 1),
    );

    findPage.mockResolvedValue(items);

    await expect(
      service.getHistory(USER_ID, {}),
    ).resolves.toEqual({
      items,
      nextCursor: null,
    });
  });

  it("returns a cursor when another page exists", async () => {
    const { service, findPage } = setup();

    const items = Array.from(
      { length: 31 },
      (_, index) => createItem(index + 1),
    );

    findPage.mockResolvedValue(items);

    const result = await service.getHistory(USER_ID, {});

    expect(result.items).toEqual(items.slice(0, 30));
    expect(result.nextCursor).toBe(createItem(30).id);
  });

  it("passes the supplied cursor and limit to the repository", async () => {
    const { service, findPage } = setup();

    await service.getHistory(USER_ID, {
      limit: 10,
      cursor: CURSOR,
    });

    expect(findPage).toHaveBeenCalledExactlyOnceWith({
      userId: USER_ID,
      limit: 11,
      cursor: CURSOR,
    });
  });

  it.each([1, 100])("accepts page size %i", async (limit) => {
    const { service, findPage } = setup();

    await service.getHistory(USER_ID, { limit });

    expect(findPage).toHaveBeenCalledExactlyOnceWith({
      userId: USER_ID,
      limit: limit + 1,
    });
  });

  it.each([0, -1, 101, 1.5, NaN, Infinity])(
    "rejects invalid page size %s",
    async (limit) => {
      const { service, findPage } = setup();

      await expect(
        service.getHistory(USER_ID, { limit }),
      ).rejects.toMatchObject({
        code: "INVALID_HISTORY_QUERY",
      });

      expect(findPage).not.toHaveBeenCalled();
    },
  );

  it.each(["", "invalid-cursor", " "])(
    "rejects invalid cursor %j",
    async (cursor) => {
      const { service, findPage } = setup();

      await expect(
        service.getHistory(USER_ID, { cursor }),
      ).rejects.toMatchObject({
        code: "INVALID_HISTORY_CURSOR",
      });

      expect(findPage).not.toHaveBeenCalled();
    },
  );

  it("rejects an unknown or foreign cursor", async () => {
    const { service, findPage } = setup();

    findPage.mockResolvedValue(null);

    await expect(
      service.getHistory(USER_ID, { cursor: CURSOR }),
    ).rejects.toMatchObject({
      code: "INVALID_HISTORY_CURSOR",
    });
  });

  it("propagates repository failure", async () => {
    const { service, findPage } = setup();
    const error = new Error("Database unavailable");

    findPage.mockRejectedValue(error);

    await expect(
      service.getHistory(USER_ID, {}),
    ).rejects.toBe(error);
  });
});