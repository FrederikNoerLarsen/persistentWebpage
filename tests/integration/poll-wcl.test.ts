import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@/lib/db/prisma';
import { runPollWclForCode } from '@/lib/epgp/jobs/poll-wcl';
import * as reportModule from '@/lib/wcl/report';
import type { WclReport } from '@/lib/wcl/types';

function buildReport(): WclReport {
  return {
    code: 'FIXTURE1', startTime: 0, endTime: 1_000_000, zone: 'MC',
    actors: [
      { id: 1, name: 'Tankee',    characterName: 'Tankee',    type: 'Player', role: 'tank' },
      { id: 2, name: 'Healybaby', characterName: 'Healybaby', type: 'Player', role: 'healer' },
      { id: 3, name: 'Ragedps',   characterName: 'Ragedps',   type: 'Player', role: 'dps' },
    ],
    fights: [
      {
        id: 1, bossId: 12056, name: 'Garr',
        startTime: 60_000, endTime: 180_000, kill: true,
        participants: [1, 2, 3],
        parses: [
          { actorId: 1, metric: 'survival', percentile: 88 },
          { actorId: 2, metric: 'hps',       percentile: 92 },
          { actorId: 3, metric: 'dps',       percentile: 97 },
        ],
        buffsAtPull: [
          { actorId: 3, abilityId: 17628, abilityName: 'Flask' },
          { actorId: 3, abilityId: 22730, abilityName: 'Food' },
          { actorId: 3, abilityId: 22888, abilityName: 'Rallying' },
        ],
        buffUptime: [
          { actorId: 3, abilityId: 17628, abilityName: 'Flask', uptimeMs: 115_000, fightDurationMs: 120_000 },
          { actorId: 3, abilityId: 17528, abilityName: 'Mighty Rage', uptimeMs: 20_000, fightDurationMs: 120_000 },
        ],
        deaths: [{ actorId: 3, timestamp: 90_000, killingAbilityId: null, killingSourceActorId: null }],
        damageTaken: [],
        adds: [],
      },
    ],
  };
}

describe('runPollWclForCode', () => {
  beforeEach(async () => {
    await prisma.epgpEntry.deleteMany();
    await prisma.character.deleteMany();
    vi.restoreAllMocks();
  });

  it('writes parse, death, consumes, and worldbuff entries for matching characters', async () => {
    await prisma.character.createMany({
      data: [
        { name: 'Tankee',    class: 'Warrior', spec: 'Prot', role: 'tank' },
        { name: 'Healybaby', class: 'Priest',  spec: 'Holy', role: 'healer' },
        { name: 'Ragedps',   class: 'Warrior', spec: 'Fury', role: 'dps' },
      ],
    });
    vi.spyOn(reportModule, 'fetchReport').mockResolvedValue(buildReport());

    await runPollWclForCode('FIXTURE1');

    const entries = await prisma.epgpEntry.findMany({ orderBy: [{ type: 'asc' }] });
    const byType = entries.reduce<Record<string, number>>((acc, e) => {
      acc[e.type] = (acc[e.type] ?? 0) + 1; return acc;
    }, {});
    expect(byType.performance_parse).toBe(3);
    expect(byType.performance_death).toBe(1);
    expect(byType.effort_consumes).toBe(1);
    expect(byType.effort_worldbuff).toBe(1);
  });

  it('is idempotent: running twice produces the same ledger', async () => {
    await prisma.character.create({
      data: { name: 'Ragedps', class: 'Warrior', spec: 'Fury', role: 'dps' },
    });
    vi.spyOn(reportModule, 'fetchReport').mockResolvedValue(buildReport());

    await runPollWclForCode('FIXTURE1');
    await runPollWclForCode('FIXTURE1');

    const entries = await prisma.epgpEntry.findMany();
    const rageParseEntries = entries.filter(e => e.type === 'performance_parse');
    expect(rageParseEntries.length).toBe(1);
  });

  it('skips actors with no matching Character row', async () => {
    vi.spyOn(reportModule, 'fetchReport').mockResolvedValue(buildReport());
    await runPollWclForCode('FIXTURE1');
    const entries = await prisma.epgpEntry.findMany();
    expect(entries).toEqual([]);
  });
});
