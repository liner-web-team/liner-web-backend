const USER_ID = /^sc_user_(\d+)$/;
const PLAYLIST_ID = /^sc_playlist_(\d+)$/;
const TRACK_ID = /^sc:(\d+)$/;

/** The catalog id of a soundcloud track, the api's track id grammar (`sc:<n>`). */
export function soundCloudTrackId(id: number): string {
  return `sc:${id}`;
}

/** The catalog id of a soundcloud user (`sc_user_<n>`), an artist page. */
export function soundCloudUserId(id: number): string {
  return `sc_user_${id}`;
}

/** The catalog id of a soundcloud set (`sc_playlist_<n>`), an album or playlist page. */
export function soundCloudPlaylistId(id: number): string {
  return `sc_playlist_${id}`;
}

/** The numeric id of an `sc_user_<n>` id, null for any other id. */
export function parseSoundCloudUserId(id: string): string | null {
  return USER_ID.exec(id)?.[1] ?? null;
}

/** The numeric id of an `sc_playlist_<n>` id, null for any other id. */
export function parseSoundCloudPlaylistId(id: string): string | null {
  return PLAYLIST_ID.exec(id)?.[1] ?? null;
}

/** The numeric id of an `sc:<n>` track id, null for any other id. */
export function parseSoundCloudTrackId(id: string): string | null {
  return TRACK_ID.exec(id)?.[1] ?? null;
}
