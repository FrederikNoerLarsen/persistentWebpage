import { PARSE_TIERS } from './types';

/**
 * Map a WCL parse percentile [0..100] to EP reward via the tier ladder.
 * Values outside the range are clamped.
 */
export function parseToEp(percentile: number): number {
  if (!Number.isFinite(percentile) || percentile < 0) return 0;
  const clamped = Math.min(percentile, 100);
  for (const [threshold, ep] of PARSE_TIERS) {
    if (clamped >= threshold) return ep;
  }
  return 0;
}
