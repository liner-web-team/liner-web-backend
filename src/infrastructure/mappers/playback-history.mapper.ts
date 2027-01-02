//Преобразует сохранённое событие в элемент истории прослушивания.

import type { Track } from "../../domain/entities/track.entity.js";
import type { PlaybackHistoryItem } from "../../application/dto/history.dto.js";
import type { history } from "../database/schema/history.schema.js";

type HistoryRow = typeof history.$inferSelect;

//Проверяет, что значение является объектом.
function isRecord(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

//Преобразует сохранённый снимок композиции.
function mapTrackSnapshot(
  snapshot: unknown,
  trackId: string,
  trackDurationMs: number | null,
): Track {
  if (
    !isRecord(snapshot) ||
    snapshot.id !== trackId ||
    typeof snapshot.title !== "string" ||
    !snapshot.title.trim() ||
    !Array.isArray(snapshot.artists) ||
    snapshot.artists.length === 0
  ) {
    throw new Error("Invalid stored track snapshot");
  }

  const artists = snapshot.artists.map((artist: unknown) => {
    if (
      !isRecord(artist) ||
      typeof artist.name !== "string" ||
      !artist.name.trim()
    ) {
      throw new Error("Invalid stored track artist");
    }

    return {
      name: artist.name,
      ...(typeof artist.id === "string" &&
        artist.id.trim() && {
          id: artist.id,
        }),
    };
  });

  const track: Track = {
    id: trackId,
    title: snapshot.title,
    artists,
  };

  const durationMs = snapshot.durationMs ?? trackDurationMs;

  if (
    typeof durationMs === "number" &&
    Number.isInteger(durationMs) &&
    durationMs > 0
  ) {
    track.durationMs = durationMs;
  }

  if (
    isRecord(snapshot.album) &&
    typeof snapshot.album.id === "string" &&
    typeof snapshot.album.title === "string"
  ) {
    track.album = {
      id: snapshot.album.id,
      title: snapshot.album.title,
    };
  }

  if (
    isRecord(snapshot.cover) &&
    typeof snapshot.cover.url === "string" &&
    typeof snapshot.cover.width === "number" &&
    typeof snapshot.cover.height === "number"
  ) {
    track.cover = {
      url: snapshot.cover.url,
      width: snapshot.cover.width,
      height: snapshot.cover.height,
      ...(typeof snapshot.cover.fallbackUrl === "string" && {
        fallbackUrl: snapshot.cover.fallbackUrl,
      }),
    };
  }

  if (typeof snapshot.explicit === "boolean") {
    track.explicit = snapshot.explicit;
  }

  return track;
}

//Формирует элемент истории из записи PostgreSQL.
export function mapPlaybackHistoryItem(
  row: HistoryRow,
): PlaybackHistoryItem {
  return {
    id: row.id,
    playbackSessionId: row.playbackSessionId,
    listeningSessionId: row.listeningSessionId,

    track: mapTrackSnapshot(
      row.trackSnapshot,
      row.trackId,
      row.trackDurationMs,
    ),

    playedDurationMs: row.playedDurationMs,
    completionRate: row.completionRate,
    completed: row.completed,
    skipped: row.skipped,
    loopCount: row.loopCount,
    hasSeekBackward: row.hasSeekBackward,

    ...(row.contextType !== null && {
      context: {
        type: row.contextType,
        ...(row.contextId !== null && {
          id: row.contextId,
        }),
      },
    }),

    listenedAt: row.createdAt.toISOString(),
  };
}