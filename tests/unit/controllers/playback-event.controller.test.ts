// Проверяет передачу доверенного идентификатора пользователя в сервис.
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { FastifyRequest } from "fastify";
import type { RecordPlaybackEventRequest } from "../../../src/application/dto/history.dto.js";
import { PlaybackEventController } from "../../../src/presentation/controllers/playback-event.controller.js";

const body: RecordPlaybackEventRequest = {
  playbackSessionId: "playback-1",
  listeningSessionId: "listening-1",
  trackId: "dQw4w9WgXcQ",
  playedDurationMs: 30000,
  completionRate: 0.5,
};

// Создаёт минимальный HTTP-запрос для тестирования контроллера.
function makeRequest(authUserId?: string, payload = body) {
  return {
    body: payload,
    ...(authUserId !== undefined && { authUserId }),
  } as FastifyRequest<{ Body: RecordPlaybackEventRequest }>;
}

describe("PlaybackEventController", () => {
  const record = vi.fn<(userId: string, input: RecordPlaybackEventRequest) => Promise<void>>();
  const controller = new PlaybackEventController({ playbackEventService: { record } });

  beforeEach(() => {
    record.mockReset();
    record.mockResolvedValue(undefined);
  });

  it("passes the authenticated user and event to the service", async () => {
    await expect(controller.record(makeRequest("user-1"))).resolves.toBeUndefined();
    expect(record).toHaveBeenCalledExactlyOnceWith("user-1", body);
  });

  it.each([undefined, ""])("rejects missing authentication: %s", async (userId) => {
    await expect(controller.record(makeRequest(userId))).rejects.toMatchObject({
      statusCode: 401,
      code: "UNAUTHORIZED",
    });
    expect(record).not.toHaveBeenCalled();
  });

  it("does not use a user ID supplied in the body as the authenticated identity", async () => {
    const payload = { ...body, userId: "other-user" };
    await controller.record(makeRequest("user-1", payload));
    expect(record).toHaveBeenCalledExactlyOnceWith("user-1", payload);
  });

  it("propagates service errors", async () => {
    const error = new Error("Service failure");
    record.mockRejectedValueOnce(error);
    await expect(controller.record(makeRequest("user-1"))).rejects.toBe(error);
  });
});
