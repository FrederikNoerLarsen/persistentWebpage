export interface RateLimiterOptions { windowMs: number; max: number; clock?: () => number; }
export interface RateLimiter { check: (key: string) => boolean; }

export function createRateLimiter(opts: RateLimiterOptions): RateLimiter {
  const clock = opts.clock ?? (() => Date.now());
  const buckets = new Map<string, number[]>();
  return {
    check(key) {
      const now = clock();
      const cutoff = now - opts.windowMs;
      const prev = (buckets.get(key) ?? []).filter((t) => t > cutoff);
      if (prev.length >= opts.max) { buckets.set(key, prev); return false; }
      prev.push(now);
      buckets.set(key, prev);
      return true;
    },
  };
}

// Shared limiter for applications (1 per 24h per Discord id)
export const applicationLimiter = createRateLimiter({ windowMs: 24 * 60 * 60 * 1000, max: 1 });
