import type { Track } from '../../../platform/shared/index.js';
import { asRecord } from '../json.js';

const GREYED_OUT = 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT';

/**
 * What an album row plays when it is not the plain song: `premium-only` for a greyed out row,
 * `music-video` for an official music video in place of the audio track.
 */
export function audioVariantOf(raw: unknown): Track['audioVariant'] {
  const item = asRecord(raw);
  const renderer = asRecord(item?.musicResponsiveListItemRenderer) ?? item;
  if (!renderer) return undefined;
  if (renderer.musicItemRendererDisplayPolicy === GREYED_OUT) return 'premium-only';
  if (JSON.stringify(renderer).includes('"MUSIC_VIDEO_TYPE_OMV"')) return 'music-video';
  return undefined;
}
