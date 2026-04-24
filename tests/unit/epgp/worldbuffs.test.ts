import { describe, expect, it } from 'vitest';
import { calculateWorldBuffEp, WORLD_BUFF_GROUPS } from '@/lib/epgp/worldbuffs';
import type { WclReport, WclFight } from '@/lib/wcl/types';

const fightWithBuffs = (
  id: number, bossId: number | null,
  buffs: { actorId: number; abilityId: number }[],
): WclFight => ({
  id, bossId, name: `Fight${id}`,
  startTime: id * 100_000, endTime: id * 100_000 + 80_000, kill: true,
  participants: [1],
  parses: [],
  buffsAtPull: buffs.map(b => ({ ...b, abilityName: 'X' })),
  buffUptime: [], deaths: [], damageTaken: [], adds: [],
});

const report = (fights: WclFight[]): WclReport => ({
  code: 'X', startTime: 0, endTime: 999_999, zone: 'MC',
  actors: [{ id: 1, name: 'P', characterName: 'P', type: 'Player', role: 'dps' }],
  fights,
});

const abilityFor = (name: string, idx = 0) =>
  WORLD_BUFF_GROUPS.find(g => g.name === name)!.abilityIds[idx];

describe('calculateWorldBuffEp', () => {
  it('counts buffs at pull of the FIRST boss fight only', () => {
    const f1 = fightWithBuffs(1, 12056, [
      { actorId: 1, abilityId: abilityFor('Rallying Cry') },
      { actorId: 1, abilityId: abilityFor('Songflower') },
    ]);
    const f2 = fightWithBuffs(2, 12057, [
      { actorId: 1, abilityId: abilityFor('Rallying Cry') },
      { actorId: 1, abilityId: abilityFor('Songflower') },
      { actorId: 1, abilityId: abilityFor('Zandalar') },
    ]);
    expect(calculateWorldBuffEp(report([f1, f2]), 1)).toBe(2 * 75);
  });

  it('skips trash fights when finding first boss', () => {
    const trash = fightWithBuffs(1, null, [{ actorId: 1, abilityId: abilityFor('Rallying Cry') }]);
    const boss  = fightWithBuffs(2, 12056, [
      { actorId: 1, abilityId: abilityFor('Rallying Cry') },
      { actorId: 1, abilityId: abilityFor('Songflower') },
    ]);
    expect(calculateWorldBuffEp(report([trash, boss]), 1)).toBe(2 * 75);
  });

  it('counts all three DMT ability IDs as ONE entry', () => {
    const f = fightWithBuffs(1, 12056, [
      { actorId: 1, abilityId: abilityFor('Dire Maul Tribute', 0) },
      { actorId: 1, abilityId: abilityFor('Dire Maul Tribute', 1) },
      { actorId: 1, abilityId: abilityFor('Dire Maul Tribute', 2) },
    ]);
    expect(calculateWorldBuffEp(report([f]), 1)).toBe(1 * 75);
  });

  it('caps at 3 distinct buff groups', () => {
    const f = fightWithBuffs(1, 12056, [
      { actorId: 1, abilityId: abilityFor('Rallying Cry') },
      { actorId: 1, abilityId: abilityFor('Songflower') },
      { actorId: 1, abilityId: abilityFor('Zandalar') },
      { actorId: 1, abilityId: abilityFor('Dire Maul Tribute', 0) },
    ]);
    expect(calculateWorldBuffEp(report([f]), 1)).toBe(3 * 75);
  });

  it('returns 0 when actor has no buffs', () => {
    const f = fightWithBuffs(1, 12056, [{ actorId: 2, abilityId: abilityFor('Rallying Cry') }]);
    expect(calculateWorldBuffEp(report([f]), 1)).toBe(0);
  });

  it('returns 0 when report has no boss fights', () => {
    expect(calculateWorldBuffEp(report([]), 1)).toBe(0);
  });
});
