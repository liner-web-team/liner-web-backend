// Прикладные ошибки получения текстов песен LINER.

export type LyricsErrorCode =
  | "LYRICS_NOT_FOUND"
  | "LYRICS_INSTRUMENTAL";

export class LyricsError extends Error {
  constructor(
    message: string,
    public readonly code: LyricsErrorCode,
  ) {
    super(message);
    this.name = "LyricsError";
  }
}