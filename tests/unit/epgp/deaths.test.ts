import { describe, expect, it } from 'vitest';
import { countBossFightDeaths, calculateDeathPenalty } from '@/lib/epgp/deaths';
import type { WclReport, WclFight } from '@/lib/wcl/types';

const fightWithDeaths = (id: number, bossId: number | null, deaths: number[]): WclFight => ({
  id, bossId, name: `F${id}`, startTime: 0, endTime: 100_000, kill: true,
  participants: [1, 2, 3],
  parses: [], buffsAtPull: [], buffUptime: [], damageTaken: [], adds: [],
  deaths: deaths.map(actorId => ({
    actorId, timestamp: 1000, killingAbilityId: null, killingSourceActorId: null,
  })),
});

const report = (fights: WclFight[]): WclReport => ({
  code: 'X', startTime: 0, endTime: 1, zone: 'MC', fights,
  actors: [{ id: 1, name: 'A', characterName: 'A', type: 'Player', role: 'dps' }],
});

describe('countBossFightDeaths', () => {
  it('counts all deaths of an actor across all boss fights', () => {
    const r = report([fightWithDeaths(1, 12056, [1, 1, 2]), fightWithDeaths(2, 12057, [1])]);
    expect(countBossFightDeaths(r, 1)).toBe(3);
  });

  it('ignores deaths in trash fights', () => {
    const r = report([fightWithDeaths(1, null, [1, 1]), fightWithDeaths(2, 12056, [1])]);
    expect(countBossFightDeaths(r, 1)).toBe(1);
  });

  it('returns 0 when actor never died', () => {
    const r = report([fightWithDeaths(1, 12056, [2, 3])]);
    expect(countBossFightDeaths(r, 1)).toBe(0);
  });
});

describe('calculateDeathPenalty', () => {
  it('returns -50 per death', () => {
    expect(calculateDeathPenalty(2)).toBe(-100);
    expect(calculateDeathPenalty(0)).toBe(0);
    expect(calculateDeathPenalty(1)).toBe(-50);
  });
});
