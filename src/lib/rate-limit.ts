// In-memory per-IP rate limiter for the public /api/grade endpoint.
//
// Scope and limits (documented per security review):
// - Per serverless instance only. Counters live in module memory, so they reset
//   on cold start and are not shared across instances or regions. This is a
//   basic abuse brake against naive scripted spam, not a distributed quota.
// - Fixed window: MAX_REQUESTS graded reports per WINDOW_MS per client IP.
// - The client IP is taken from x-forwarded-for / x-real-ip, which the Vercel
//   edge sets for every inbound request. On a self-host with no proxy those
//   headers may be absent, so such callers share one "unknown" bucket.

const WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_REQUESTS = 10; // grades per window per IP

const hits = new Map<string, number[]>();

// Opportunistic cleanup so the map cannot grow without bound.
function prune(now: number): void {
  if (hits.size < 1000) return;
  for (const [key, times] of hits) {
    const fresh = times.filter((t) => now - t < WINDOW_MS);
    if (fresh.length === 0) hits.delete(key);
    else hits.set(key, fresh);
  }
}

export function checkRateLimit(ip: string): { ok: boolean; retryAfterSec: number } {
  const now = Date.now();
  prune(now);
  const times = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (times.length >= MAX_REQUESTS) {
    hits.set(ip, times);
    const oldest = times[0]!;
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000)) };
  }
  times.push(now);
  hits.set(ip, times);
  return { ok: true, retryAfterSec: 0 };
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first) return first;
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}
