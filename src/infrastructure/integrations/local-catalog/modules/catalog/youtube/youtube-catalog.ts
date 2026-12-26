import type { Track } from '../../../platform/shared/index.js';
import type { AlbumDetails, ArtistDetails, PlaylistDetails, TrackDetails } from '../catalog.schemas.js';
import { getArtistTopSongsBrowse, mapInnertubeArtistDetails } from './artist-mapper.js';
import {
  continuationToken,
  mapInnertubeAlbumDetails,
  mapInnertubeBrowseTracks,
  mapInnertubePlaylistDetails,
} from './collection-mapper.js';
import { InnertubeError, postInnertube, type Upstream } from './innertube-client.js';
import { getBatchItems, mapQueueTrack, mapTrackDetails } from './queue-mapper.js';
import { searchYoutube } from './search.js';

// a playlist page holds 100 tracks; past 10 more pages the list is cut, a mix that long is not read whole
const MAX_CONTINUATION_PAGES = 10;
const ALBUM_PLAYLIST_PREFIX = 'OLAK5uy_';
const ALBUM_BROWSE_ID = /MPREb_[\w-]+/;

function browse(upstream: Upstream, browseId: string, params?: string): Promise<unknown> {
  return postInnertube(upstream, 'browse', { browseId, ...(params ? { params } : {}) });
}

function notFound(entity: string): InnertubeError {
  return new InnertubeError(`${entity} was not found.`, 404);
}

/**
 * An artist page with the artist's full songs list when the page links one.
 * @throws InnertubeError 404 when youtube music has no such artist
 */
export async function getArtist(upstream: Upstream, artistId: string): Promise<ArtistDetails> {
  const body = await browse(upstream, artistId);
  const artist = mapInnertubeArtistDetails(artistId, body);
  if (!artist) throw notFound('Artist');
  const topSongs = getArtistTopSongsBrowse(body);
  if (!topSongs) return artist;
  // the page's own five songs are enough when the full list fails
  const allTracks = await browse(upstream, topSongs.browseId, topSongs.params)
    .then((songs) => mapInnertubeBrowseTracks(songs, [{ id: artist.id, name: artist.name }]))
    .catch(() => []);
  return allTracks.length > 0 ? { ...artist, tracks: allTracks } : artist;
}

/**
 * An album by its `MPREb_…` browse id or its `OLAK5uy_…` playlist id (resolved to the browse id
 * through the playlist page; the answer carries the browse id).
 * @throws InnertubeError 404 when youtube music has no such album
 */
export async function getAlbum(upstream: Upstream, albumId: string): Promise<AlbumDetails> {
  let browseId = albumId;
  if (albumId.startsWith(ALBUM_PLAYLIST_PREFIX)) {
    const found = JSON.stringify(await browse(upstream, `VL${albumId}`)).match(ALBUM_BROWSE_ID)?.[0];
    if (!found) throw notFound('Album');
    browseId = found;
  }
  const album = mapInnertubeAlbumDetails(browseId, await browse(upstream, browseId));
  if (!album) throw notFound('Album');
  return album;
}

/**
 * A playlist with up to 10 continuation pages of tracks after the first; a failed page ends the
 * list there.
 * @throws InnertubeError 404 when youtube music has no such playlist
 */
export async function getPlaylist(upstream: Upstream, playlistId: string): Promise<PlaylistDetails> {
  const browseId = /^(VL|MPRE|UC|FE)/.test(playlistId) ? playlistId : `VL${playlistId}`;
  const body = await browse(upstream, browseId);
  const playlist = mapInnertubePlaylistDetails(playlistId, body);
  if (!playlist) throw notFound('Playlist');
  const seen = new Set(playlist.tracks.map((track) => track.id));
  let token = continuationToken(body);
  for (let page = 0; token && page < MAX_CONTINUATION_PAGES; page += 1) {
    // the egress already counted the failure, the first pages are still a playlist
    const next = await postInnertube(upstream, 'browse', { continuation: token }).catch(() => undefined);
    if (!next) break;
    const added = mapInnertubeBrowseTracks(next).filter((track) => !seen.has(track.id) && Boolean(seen.add(track.id)));
    playlist.tracks.push(...added);
    const nextToken = continuationToken(next);
    token = added.length > 0 && nextToken !== token ? nextToken : undefined;
  }
  return playlist;
}

/**
 * One track with its release year, from its `next` queue; when the queue does not hold it, from
 * a track search for its id.
 * @throws InnertubeError 404 when neither knows it
 */
export async function getTrack(upstream: Upstream, trackId: string): Promise<TrackDetails> {
  const fromNext = mapTrackDetails(await postInnertube(upstream, 'next', { videoId: trackId }), trackId);
  if (fromNext) return fromNext;
  const match = (await searchYoutube(upstream, trackId, 'track')).find((item) => item.id === trackId);
  if (match?.type !== 'track') throw notFound('Track');
  const { type, ...track } = match;
  void type;
  return track;
}

/**
 * Up to 50 tracks in one `music/get_queue` request, those youtube knows.
 * @throws InnertubeError 404 when any of the ids is not a video (youtube refuses the whole batch)
 */
export async function getTracks(upstream: Upstream, videoIds: string[]): Promise<Track[]> {
  const body = await postInnertube(upstream, 'music/get_queue', { videoIds });
  return getBatchItems(body).flatMap((item) => mapQueueTrack(item) ?? []);
}
