import { describe, expect, it } from 'vitest';
import { calculateParseEp, isOffTankOnAddFight, inheritMainTankTier } from '@/lib/epgp/performance';
import type { WclFight, WclActor } from '@/lib/wcl/types';

const actor = (id: number, characterName: string, role: WclActor['role']): WclActor => ({
  id, name: characterName, characterName, type: 'Player', role,
});

const baseFight = (overrides: Partial<WclFight> = {}): WclFight => ({
  id: 1, bossId: 12056, name: 'Garr',
  startTime: 0, endTime: 120_000, kill: true,
  participants: [1, 2, 3, 4],
  parses: [], buffsAtPull: [], buffUptime: [],
  deaths: [], damageTaken: [], adds: [],
  ...overrides,
});

describe('calculateParseEp', () => {
  it('uses DPS percentile for DPS role', () => {
    const fight = baseFight({
      parses: [
        { actorId: 1, metric: 'dps', percentile: 92 },
        { actorId: 1, metric: 'hps', percentile: 15 },
      ],
    });
    expect(calculateParseEp(fight, actor(1, 'Ragedps', 'dps'))).toBe(50);
  });

  it('uses HPS percentile for healer role', () => {
    const fight = baseFight({
      parses: [
        { actorId: 1, metric: 'hps', percentile: 96 },
        { actorId: 1, metric: 'dps', percentile: 5 },
      ],
    });
    expect(calculateParseEp(fight, actor(1, 'Healybaby', 'healer'))).toBe(100);
  });

  it('uses survival percentile for tank role when present', () => {
    const fight = baseFight({
      parses: [
        { actorId: 1, metric: 'survival', percentile: 87 },
        { actorId: 1, metric: 'dps', percentile: 40 },
      ],
    });
    expect(calculateParseEp(fight, actor(1, 'Tankee', 'tank'))).toBe(25);
  });

  it('returns 0 for a role with no matching metric', () => {
    const fight = baseFight({ parses: [] });
    expect(calculateParseEp(fight, actor(1, 'Ghost', 'dps'))).toBe(0);
  });
});

describe('isOffTankOnAddFight', () => {
  it('true when tank took >50% damage from adds and no raid death from adds', () => {
    const fight = baseFight({
      adds: [{ actorId: 99, name: 'Firesworn' }],
      damageTaken: [
        { actorId: 1, sourceActorId: 99, amount: 40000 },
        { actorId: 1, sourceActorId: 12056, amount: 10000 },
      ],
      deaths: [],
    });
    expect(isOffTankOnAddFight(fight, actor(1, 'OT', 'tank'))).toBe(true);
  });

  it('false when a raider died to the off-tank adds', () => {
    const fight = baseFight({
      adds: [{ actorId: 99, name: 'Firesworn' }],
      damageTaken: [
        { actorId: 1, sourceActorId: 99, amount: 40000 },
        { actorId: 1, sourceActorId: 12056, amount: 10000 },
      ],
      deaths: [{ actorId: 2, timestamp: 60000, killingAbilityId: 0, killingSourceActorId: 99 }],
    });
    expect(isOffTankOnAddFight(fight, actor(1, 'OT', 'tank'))).toBe(false);
  });

  it('false when tank took <=50% damage from adds', () => {
    const fight = baseFight({
      adds: [{ actorId: 99, name: 'Firesworn' }],
      damageTaken: [
        { actorId: 1, sourceActorId: 99, amount: 10000 },
        { actorId: 1, sourceActorId: 12056, amount: 40000 },
      ],
      deaths: [],
    });
    expect(isOffTankOnAddFight(fight, actor(1, 'OT', 'tank'))).toBe(false);
  });

  it('false for non-tank roles', () => {
    const fight = baseFight({ adds: [{ actorId: 99, name: 'X' }] });
    expect(isOffTankOnAddFight(fight, actor(1, 'Dps', 'dps'))).toBe(false);
  });

  it('false when fight has no adds', () => {
    const fight = baseFight({ adds: [] });
    expect(isOffTankOnAddFight(fight, actor(1, 'MT', 'tank'))).toBe(false);
  });
});

describe('inheritMainTankTier', () => {
  it('returns highest parse EP among the given tanks', () => {
    const fight = baseFight({
      parses: [
        { actorId: 1, metric: 'survival', percentile: 76 },
        { actorId: 2, metric: 'survival', percentile: 96 },
      ],
    });
    const mt1 = actor(1, 'MT1', 'tank');
    const mt2 = actor(2, 'MT2', 'tank');
    expect(inheritMainTankTier(fight, [mt1, mt2])).toBe(100);
  });

  it('returns 0 when no tank has a qualifying parse', () => {
    const fight = baseFight({ parses: [] });
    expect(inheritMainTankTier(fight, [actor(1, 'T', 'tank')])).toBe(0);
  });
});
