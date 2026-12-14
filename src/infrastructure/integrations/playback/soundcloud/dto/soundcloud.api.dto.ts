//Контракты ответов внешнего SoundCloud API.

//Уровень доступности воспроизведения композиции.
export type SoundCloudTrackAccess =
  | "playable"
  | "preview"
  | "blocked";

//Информация о доступности композиции.
export interface SoundCloudTrackApiDto {
  urn: string;
  access: SoundCloudTrackAccess;
  stream_url?: string;
  permalink_url: string;
}

//Доступные форматы аудиопотока SoundCloud.
export interface SoundCloudStreamsApiDto {
  hls_aac_160_url?: string;
  hls_aac_96_url?: string;
  preview_mp3_128_url?: string;
}