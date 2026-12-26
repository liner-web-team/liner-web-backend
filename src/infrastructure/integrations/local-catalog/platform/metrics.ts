import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { Logger } from './shared/index.js';

/** Per-instance counters, printed as one summary line a minute and reset. */
class Metrics {
  private counts = new Map<string, number>();
  private latencies: number[] = [];
  private status = { ok: 0, client: 0, server: 0 };

  /** Adds to a named counter (`lyrics.found`, `play.r2`, `catalog.bot`, `upstream.fail`, ...). */
  count(name: string, by = 1): void {
    this.counts.set(name, (this.counts.get(name) ?? 0) + by);
  }

  /** Records one answered request. */
  http(statusCode: number, ms: number): void {
    if (statusCode >= 500) this.status.server += 1;
    else if (statusCode >= 400) this.status.client += 1;
    else this.status.ok += 1;
    if (this.latencies.length < 50_000) this.latencies.push(ms);
  }

  private take() {
    const counts = this.counts;
    const latencies = this.latencies.sort((a, b) => a - b);
    const status = this.status;
    this.counts = new Map();
    this.latencies = [];
    this.status = { ok: 0, client: 0, server: 0 };
    const pct = (p: number) =>
      latencies.length ? Math.round(latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))]!) : 0;
    return { counts, status, p50: pct(0.5), p95: pct(0.95), p99: pct(0.99) };
  }

  /** Logs the summary every `intervalMs` (with event loop delay, cpu, memory, pool use); returns stop. */
  start(logger: Logger, pool?: { totalCount: number; idleCount: number; waitingCount: number }, intervalMs = 60_000): () => void {
    const loop = monitorEventLoopDelay({ resolution: 20 });
    loop.enable();
    let cpu = process.cpuUsage();
    let at = Date.now();

    const timer = setInterval(() => {
      const { counts, status, p50, p95, p99 } = this.take();
      const c = (name: string) => counts.get(name) ?? 0;
      const usage = process.cpuUsage(cpu);
      const elapsed = Date.now() - at;
      cpu = process.cpuUsage();
      at = Date.now();
      const mem = process.memoryUsage();
      const requests = status.ok + status.client + status.server;
      const lyrics = c('lyrics.found') + c('lyrics.missing');
      const plays = c('play.r2') + c('play.miss');

      logger.info(
        {
          tag: 'metrics',
          req: requests,
          '4xx': status.client,
          '5xx': status.server,
          p50: `${p50}ms`,
          p95: `${p95}ms`,
          p99: `${p99}ms`,
          lyrics_found: lyrics ? `${c('lyrics.found')}/${lyrics}` : undefined,
          lyrics_cached: c('lyrics.cached') || undefined,
          play_r2: plays ? `${c('play.r2')}/${plays} (${Math.round((100 * c('play.r2')) / plays)}%)` : undefined,
          ingest_sent: c('ingest.sent') || undefined,
          ingest_busy: c('ingest.busy') || undefined,
          play_limited: c('play.limited') || undefined,
          catalog_req: c('catalog.req') || undefined,
          catalog_err: c('catalog.err') || undefined,
          catalog_bot: c('catalog.bot') || undefined,
          upstream_fail: c('upstream.fail') || undefined,
          upstream_slow: c('upstream.slow') || undefined,
          loop_p99: `${Math.round(loop.percentile(99) / 1e6)}ms`,
          cpu: `${Math.round(((usage.user + usage.system) / 1000 / elapsed) * 100)}%`,
          rss: `${Math.round(mem.rss / 1e6)}MB`,
          pg: pool ? `${pool.totalCount - pool.idleCount}/${pool.totalCount} wait=${pool.waitingCount}` : undefined,
        },
        `${requests} req/min, ${status.server} errors, p95 ${p95}ms`,
      );
      loop.reset();
    }, intervalMs);
    timer.unref();

    return () => {
      clearInterval(timer);
      loop.disable();
    };
  }
}

/** The metrics of this process. */
export const metrics = new Metrics();
