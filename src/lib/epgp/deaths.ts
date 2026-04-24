import type { WclReport } from '@/lib/wcl/types';
import { EP_VALUES } from './types';

export function countBossFightDeaths(report: WclReport, actorId: number): number {
  let n = 0;
  for (const f of report.fights) {
    if (f.bossId === null) continue;
    for (const d of f.deaths) if (d.actorId === actorId) n += 1;
  }
  return n;
}

export function calculateDeathPenalty(deathCount: number): number {
  if (deathCount <= 0) return 0;
  return deathCount * EP_VALUES.DEATH_PENALTY;
}
