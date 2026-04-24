import { describe, expect, it } from 'vitest';
import {
  calculateConsumesEp,
  FLASK_ABILITY_IDS,
  FOOD_BUFF_ABILITY_IDS,
  COMBAT_POTION_ABILITY_IDS,
} from '@/lib/epgp/consumes';
import type { WclFight, WclReport } from '@/lib/wcl/types';

const FLASK = FLASK_ABILITY_IDS[0];
const FOOD  = FOOD_BUFF_ABILITY_IDS[0];
const POT   = COMBAT_POTION_ABILITY_IDS[0];

const makeReport = (fights: WclFight[]): WclReport => ({
  code: 'ABC', startTime: 0, endTime: 999_999, zone: 'MC',
  actors: [{ id: 1, name: 'P', characterName: 'P', type: 'Player', role: 'dps' }],
  fights,
});

const fight = (overrides: Partial<WclFight> = {}): WclFight => ({
  id: 1, bossId: 12056, name: 'Boss', startTime: 0, endTime: 100_000, kill: true,
  participants: [1],
  parses: [], buffsAtPull: [], buffUptime: [],
  deaths: [], damageTaken: [], adds: [],
  ...overrides,
});

describe('calculateConsumesEp', () => {
  it('awards 250 when flask, food, and potion all met across fights', () => {
    const f = fight({
      buffsAtPull: [{ actorId: 1, abilityId: FOOD, abilityName: 'Food' }],
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 95_000, fightDurationMs: 100_000 },
      ],
    });
    const f2 = fight({
      id: 2,
      buffsAtPull: [{ actorId: 1, abilityId: FOOD, abilityName: 'Food' }],
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 100_000, fightDurationMs: 100_000 },
        { actorId: 1, abilityId: POT, abilityName: 'Pot', uptimeMs: 20_000, fightDurationMs: 100_000 },
      ],
    });
    expect(calculateConsumesEp(makeReport([f, f2]), 1)).toBe(250);
  });

  it('awards 0 when flask uptime is below 90%', () => {
    const f = fight({
      buffsAtPull: [{ actorId: 1, abilityId: FOOD, abilityName: 'Food' }],
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 50_000, fightDurationMs: 100_000 },
        { actorId: 1, abilityId: POT, abilityName: 'Pot', uptimeMs: 10_000, fightDurationMs: 100_000 },
      ],
    });
    expect(calculateConsumesEp(makeReport([f]), 1)).toBe(0);
  });

  it('awards 0 when food buff missing at pull on any boss', () => {
    const f = fight({
      buffsAtPull: [{ actorId: 1, abilityId: FOOD, abilityName: 'Food' }],
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 100_000, fightDurationMs: 100_000 },
        { actorId: 1, abilityId: POT, abilityName: 'Pot', uptimeMs: 10_000, fightDurationMs: 100_000 },
      ],
    });
    const f2 = fight({
      id: 2, buffsAtPull: [],
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 100_000, fightDurationMs: 100_000 },
      ],
    });
    expect(calculateConsumesEp(makeReport([f, f2]), 1)).toBe(0);
  });

  it('awards 0 when no combat potion used anywhere', () => {
    const f = fight({
      buffsAtPull: [{ actorId: 1, abilityId: FOOD, abilityName: 'Food' }],
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 100_000, fightDurationMs: 100_000 },
      ],
    });
    expect(calculateConsumesEp(makeReport([f]), 1)).toBe(0);
  });

  it('ignores trash fights (bossId null)', () => {
    const trash = fight({ id: 9, bossId: null });
    const boss = fight({
      buffsAtPull: [{ actorId: 1, abilityId: FOOD, abilityName: 'Food' }],
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 100_000, fightDurationMs: 100_000 },
        { actorId: 1, abilityId: POT, abilityName: 'Pot', uptimeMs: 10_000, fightDurationMs: 100_000 },
      ],
    });
    expect(calculateConsumesEp(makeReport([trash, boss]), 1)).toBe(250);
  });

  it('returns 0 when actor has no boss fights', () => {
    expect(calculateConsumesEp(makeReport([]), 1)).toBe(0);
  });
});
