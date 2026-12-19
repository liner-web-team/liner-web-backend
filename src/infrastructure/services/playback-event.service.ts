/**
 * Сервис записи событий воспроизведения.
 * Проверяет параметры события, получает метаданные композиции
 * и передаёт подготовленные данные в репозиторий.
 */

import type { RecordPlaybackEventRequest } from "../../application/dto/history.dto.js";
import type { PlaybackEventService } from "../../application/interfaces/services/playback-event-service.interface.js";
import type { PlaybackEventRepository } from "../../application/interfaces/repositories/playback-event-repository.interface.js";
import type { CatalogService } from "../../application/interfaces/services/catalog-service.interface.js";

import {
    PlaybackTrackMismatchError,
    InvalidPlaybackEventError,
    PlaybackEventConflictError,
} from "../../application/errors/playback.error.js";

// Максимальное значение PostgreSQL integer.
const MAX_INTEGER = 2_147_483_647;

// Допустимые идентификаторы YouTube Music и SoundCloud.
const TRACK_ID_PATTERN =
    /^(?:[A-Za-z0-9_-]{11}|sc:[1-9][0-9]{0,19})$/;

// Проверяет целочисленное значение в допустимом диапазоне.
function isValidInteger(value: number, min: number): boolean {
    return (
        Number.isInteger(value) &&
        value >= min &&
        value <= MAX_INTEGER
    );
}

// Проверяет основные параметры события воспроизведения.
function validatePlaybackEvent(
    input: RecordPlaybackEventRequest,
): void {
    if (!input.playbackSessionId.trim()) {
        throw new InvalidPlaybackEventError(
            "Playback session ID is required",
        );
    }

    if (!input.listeningSessionId.trim()) {
        throw new InvalidPlaybackEventError(
            "Listening session ID is required",
        );
    }

    if (!TRACK_ID_PATTERN.test(input.trackId)) {
        throw new InvalidPlaybackEventError(
            "Invalid track ID",
        );
    }

    if (!isValidInteger(input.playedDurationMs, 0)) {
        throw new InvalidPlaybackEventError(
            "Invalid played duration",
        );
    }

    if (
        input.trackDurationMs !== undefined &&
        !isValidInteger(input.trackDurationMs, 1)
    ) {
        throw new InvalidPlaybackEventError(
            "Invalid track duration",
        );
    }

    if (
        !Number.isFinite(input.completionRate) ||
        input.completionRate < 0 ||
        input.completionRate > 1
    ) {
        throw new InvalidPlaybackEventError(
            "Invalid completion rate",
        );
    }

    if (
        input.loopCount !== undefined &&
        !isValidInteger(input.loopCount, 0)
    ) {
        throw new InvalidPlaybackEventError(
            "Invalid loop count",
        );
    }
    // Проверяет контекст воспроизведения.
    if (input.context !== undefined) {
        if (!input.context.type.trim()) {
            throw new InvalidPlaybackEventError(
                "Playback context type is required",
            );
        }

        if (
            input.context.id !== undefined &&
            !input.context.id.trim()
        ) {
            throw new InvalidPlaybackEventError(
                "Invalid playback context ID",
            );
        }
    }
}

// Создаёт сервис записи событий воспроизведения.
export function createPlaybackEventService(
    playbackEventRepository: PlaybackEventRepository,
    catalogService: CatalogService,
): PlaybackEventService {
    return {
        async record(userId, input) {
            // Проверяем параметры события до обращения к каталогу и БД.
            validatePlaybackEvent(input);

            // Проверяем повторное событие перед обращением к Catalog API.
            if (input.trackSnapshot === undefined) {
                const ownerId =
                    await playbackEventRepository.findOwnerByPlaybackSessionId(
                        input.playbackSessionId,
                    );

                // Повторное событие пользователя не требует получения метаданных.
                if (ownerId === userId) {
                    return;
                }

                // Отклоняем использование идентификатора другого пользователя.
                if (ownerId !== null) {
                    throw new PlaybackEventConflictError();
                }
            }

            // Используем переданный снимок композиции
            // или получаем метаданные из музыкального каталога.
            const trackSnapshot =
                input.trackSnapshot ??
                (await catalogService.getTrackById(
                    input.trackId,
                    userId,
                ));

            // Проверяем соответствие снимка запрошенной композиции.
            if (trackSnapshot.id !== input.trackId) {
                throw new PlaybackTrackMismatchError();
            }

            // Проверяем основные метаданные композиции.
            if (
                !trackSnapshot.title.trim() ||
                !Array.isArray(trackSnapshot.artists) ||
                trackSnapshot.artists.length === 0 ||
                trackSnapshot.artists.some(
                    (artist) => !artist.name.trim(),
                )
            ) {
                throw new InvalidPlaybackEventError(
                    "Invalid track snapshot",
                );
            }

            // Определяем длительность композиции.
            const trackDurationMs =
                input.trackDurationMs ?? trackSnapshot.durationMs;

            // Проверяем итоговую длительность, включая данные каталога.
            if (
                trackDurationMs !== undefined &&
                !isValidInteger(trackDurationMs, 1)
            ) {
                throw new InvalidPlaybackEventError(
                    "Invalid track duration",
                );
            }

            // Передаём подготовленное событие в репозиторий.
            const result = await playbackEventRepository.create({
                userId,
                playbackSessionId: input.playbackSessionId,
                listeningSessionId: input.listeningSessionId,
                trackId: input.trackId,
                trackSnapshot,
                playedDurationMs: input.playedDurationMs,

                ...(trackDurationMs !== undefined && {
                    trackDurationMs,
                }),

                completionRate: input.completionRate,
                completed: input.completed ?? false,
                skipped: input.skipped ?? false,
                loopCount: input.loopCount ?? 0,
                hasSeekBackward: input.hasSeekBackward ?? false,

                ...(input.context !== undefined && {
                    context: input.context,
                }),
            });

            // Отклоняем событие, если его идентификатор принадлежит другому пользователю.
            if (result === "conflict") {
                throw new PlaybackEventConflictError();
            }

            // Новое событие и повторная отправка считаются успешными операциями.

        },
    };
}