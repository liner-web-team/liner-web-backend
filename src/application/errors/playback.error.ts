//Ошибка отсутствия доступного источника воспроизведения.
export class PlaybackNotFoundError extends Error {
  constructor(trackId: string) {
    super(`Playback source not found for track: ${trackId}`);
    this.name = "PlaybackNotFoundError";
  }
}

//Ошибка неподдерживаемого источника воспроизведения.
export class PlaybackUnsupportedError extends Error {
  constructor(trackId: string) {
    super(`Playback is not supported for track: ${trackId}`);
    this.name = "PlaybackUnsupportedError";
  }
}

//Ошибка временной недоступности источника воспроизведения.
export class PlaybackUnavailableError extends Error {
  constructor() {
    super("Playback source is temporarily unavailable");
    this.name = "PlaybackUnavailableError";
  }
}