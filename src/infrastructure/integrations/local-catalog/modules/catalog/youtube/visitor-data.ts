import type { RedisClient as Redis } from "../../../../../redis/redis-client.js";
import { asArray } from '../json.js';
import { BROWSER_USER_AGENT } from './innertube-client.js';
import type { Egress } from '../egress.js';

const TTL_MS = 5.5 * 3600_000;
const VISITOR_DATA_PATTERN = /Cg[s-v][A-Za-z0-9_-]{20,}(?:%3D|=){0,2}/;

function fromJson(text: string): string | null {
  try {
    const body = text.startsWith(")]}'") ? text.slice(text.indexOf('\n') + 1) : text;
    const value = asArray(asArray(asArray(asArray(asArray(JSON.parse(body) as unknown)[0])[2])[0])[0])[13];
    return typeof value === 'string' && VISITOR_DATA_PATTERN.test(value) ? value : null;
  } catch {
    // not the json shape of sw.js_data: the pattern search below still finds it
    return null;
  }
}

/** The visitor data in the text of `https://www.youtube.com/sw.js_data`, null when there is none. */
export function parseVisitorData(swJsData: string): string | null {
  return fromJson(swJsData) ?? swJsData.match(VISITOR_DATA_PATTERN)?.[0] ?? null;
}

/**
 * Visitor data per egress (youtube ties it to the ip): in memory and in redis under
 * `liner-web-cache:catalog:visitor:<egress>` for 5.5 hours, fetched from sw.js_data through the same
 * egress when missing. One fetch per egress at a time.
 */
export class VisitorStore {
  private readonly memory = new Map<string, { value: string; expiresAt: number }>();
  private readonly pending = new Map<string, Promise<string>>();

  constructor(private readonly redis: Redis) {}

  /** The visitor data of this egress. @throws when sw.js_data fails or has none */
  get(egress: Egress): Promise<string> {
    const cached = this.memory.get(egress.name);
    if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
    let pending = this.pending.get(egress.name);
    if (!pending) {
      pending = this.load(egress).finally(() => this.pending.delete(egress.name));
      this.pending.set(egress.name, pending);
    }
    return pending;
  }

  /** Forgets the visitor data of an egress youtube refused. */
  reset(name: string): void {
    this.memory.delete(name);
    // the next request reads sw.js_data again either way
    this.redis.del(key(name)).catch(() => undefined);
  }

  private async load(egress: Egress): Promise<string> {
    // redis down: fetch it from youtube instead
    const stored = await this.redis.get(key(egress.name)).catch(() => null);
    if (stored) {
      this.memory.set(egress.name, { value: stored, expiresAt: Date.now() + TTL_MS });
      return stored;
    }
    const res = await egress.fetch('https://www.youtube.com/sw.js_data', {
      headers: { 'user-agent': BROWSER_USER_AGENT },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) throw new Error(`sw.js_data returned ${res.status}`);
    const value = parseVisitorData(await res.text());
    if (!value) throw new Error('no visitor data in sw.js_data');
    this.memory.set(egress.name, { value, expiresAt: Date.now() + TTL_MS });
    // without redis the next replica only fetches it once more
    await this.redis.set(key(egress.name), value, 'PX', TTL_MS).catch(() => undefined);
    return value;
  }
}

function key(egress: string): string {
  return `liner-web-cache:catalog:visitor:${egress}`;
}
