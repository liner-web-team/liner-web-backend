/**
 * Прикладные ошибки модуля воспроизведения.
 */

// Ошибка отсутствия доступного источника воспроизведения.
export class PlaybackNotFoundError extends Error {
  constructor(trackId: string) {
    super(`Playback source not found for track: ${trackId}`);
    this.name = "PlaybackNotFoundError";
  }
}

// Ошибка неподдерживаемого источника воспроизведения.
export class PlaybackUnsupportedError extends Error {
  constructor(trackId: string) {
    super(`Playback is not supported for track: ${trackId}`);
    this.name = "PlaybackUnsupportedError";
  }
}

// Ошибка временной недоступности источника воспроизведения.
export class PlaybackUnavailableError extends Error {
  constructor() {
    super("Playback source is temporarily unavailable");
    this.name = "PlaybackUnavailableError";
  }
}

// Ошибка несоответствия идентификатора композиции её снимку.
export class PlaybackTrackMismatchError extends Error {
  constructor() {
    super("Track snapshot does not match the track ID");
    this.name = "PlaybackTrackMismatchError";
  }
}

// Ошибка некорректных параметров события воспроизведения.
export class InvalidPlaybackEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidPlaybackEventError";
  }
}

// Ошибка конфликта идентификатора события воспроизведения.
export class PlaybackEventConflictError extends Error {
  // Создаёт ошибку конфликта события воспроизведения.
  constructor() {
    super("Playback event identifier conflict");
    this.name = "PlaybackEventConflictError";
  }
}
export type PlaybackHistoryErrorCode =
  | "INVALID_HISTORY_QUERY"
  | "INVALID_HISTORY_CURSOR";

//Ошибка получения истории прослушивания.
export class PlaybackHistoryError extends Error {
  constructor(public readonly code: PlaybackHistoryErrorCode) {
    super(
      code === "INVALID_HISTORY_CURSOR"
        ? "Invalid history cursor"
        : "Invalid history limit",
    );

    this.name = "PlaybackHistoryError";
  }
}