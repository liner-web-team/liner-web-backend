import type { TimedFetchInit } from "../../../platform/shared/index.js";
/** InnerTube endpoints of youtube music the catalog reads; `player` is never asked (that is ingest). */
type InnertubeEndpoint = 'search' | 'browse' | 'next' | 'music/get_queue';

const ORIGIN = 'https://music.youtube.com';
const CLIENT_NAME = 'WEB_REMIX';
const CLIENT_VERSION = '1.20260911.08.00';
const CLIENT_ID_HEADER = '67';
const HL = 'en';
const GL = 'US';
const TIMEOUT_MS = 10_000;
// what youtube answers instead of data when it takes the egress for a bot
const BOT_CHECK = /not a bot|unusual traffic|\/sorry\//i;

/** Browser user agent of every youtube request (InnerTube and sw.js_data). */
export const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';

/** An InnerTube answer that is not data: `status` 0 for a network error, 404 for a missing entity. */
export class InnertubeError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = 'InnertubeError';
  }
}

/**
 * One egress as the InnerTube code sees it: its fetch, its visitor data (youtube ties it to the
 * ip) and where a failed request is reported, so the catalog can rest the egress.
 */
export interface Upstream {
  fetch(url: string, init?: TimedFetchInit): Promise<Response>;
  visitorData(): Promise<string>;
  resetVisitorData(): void;
  /** a request that failed on this egress; `bot` when youtube asked for a bot check */
  failed(status: number, reason: string, bot?: boolean): void;
}

/**
 * POSTs one InnerTube request as the WEB_REMIX client with the egress' visitor data.
 * @throws InnertubeError: 404 for a missing entity and 400 for a refused request (neither is
 * reported as a failure), anything else after reporting it to `upstream.failed`; a 401/403 also
 * drops the visitor data
 */
export async function postInnertube(
  upstream: Upstream,
  endpoint: InnertubeEndpoint,
  body: Record<string, unknown>,
): Promise<unknown> {
  // a request without visitor data still works, only less like a browser
  const visitorData = await upstream.visitorData().catch(() => '');
  const payload = {
    ...body,
    context: {
      client: { clientName: CLIENT_NAME, clientVersion: CLIENT_VERSION, hl: HL, gl: GL, ...opt(visitorData) },
      user: { lockedSafetyMode: false },
    },
  };

  let response: Response;
  try {
    response = await upstream.fetch(`${ORIGIN}/youtubei/v1/${endpoint}?prettyPrint=false`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'user-agent': BROWSER_USER_AGENT,
        origin: ORIGIN,
        referer: `${ORIGIN}/`,
        'x-youtube-client-name': CLIENT_ID_HEADER,
        'x-youtube-client-version': CLIENT_VERSION,
        'x-origin': ORIGIN,
        ...(visitorData ? { 'x-goog-visitor-id': visitorData } : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    upstream.failed(0, err instanceof Error ? err.message : String(err));
    throw new InnertubeError('YouTube Music is unreachable.', 0);
  }

  if (!response.ok) {
    // the body only tells a bot check from an ordinary refusal
    const text = await response.text().catch(() => '');
    if (response.status === 401 || response.status === 403) upstream.resetVisitorData();
    // 404 is a missing entity, 400 a request of ours youtube does not take: neither is the egress' fault
    if (response.status !== 404 && response.status !== 400) {
      upstream.failed(
        response.status,
        `${endpoint} HTTP ${response.status}`,
        response.status === 429 || BOT_CHECK.test(text),
      );
    }
    throw new InnertubeError(`YouTube Music ${endpoint} failed with HTTP ${response.status}.`, response.status);
  }

  try {
    return (await response.json()) as unknown;
  } catch {
    upstream.failed(502, `${endpoint} returned invalid JSON`);
    throw new InnertubeError(`YouTube Music ${endpoint} returned invalid JSON.`, 502);
  }
}

function opt(visitorData: string): { visitorData?: string } {
  return visitorData ? { visitorData } : {};
}
