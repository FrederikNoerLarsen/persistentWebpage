import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '@/lib/db/prisma';
import { writeEntry, readStandings } from '@/lib/epgp/ledger';
import { EpgpEntryType } from '@/lib/epgp/types';

async function seedCharacter(name = 'Testchar') {
  return prisma.character.create({
    data: { name, class: 'Warrior', spec: 'Fury', role: 'dps' },
  });
}

describe('ledger writeEntry', () => {
  beforeEach(async () => {
    await prisma.epgpEntry.deleteMany();
    await prisma.character.deleteMany();
  });

  it('writes a valid automated entry with an idempotency key', async () => {
    const c = await seedCharacter();
    const entry = await writeEntry({
      characterId: c.id,
      type: EpgpEntryType.PerformanceParse,
      epDelta: 50,
      gpDelta: 0,
      reason: 'Parse tier @ 92 (dps)',
      idempotencyKey: `parse:${c.id}:report-x:fight-1`,
    });
    expect(entry.id).toBeDefined();
    expect(entry.epDelta).toBe(50);
  });

  it('rejects entries with empty reason', async () => {
    const c = await seedCharacter();
    await expect(
      writeEntry({
        characterId: c.id, type: EpgpEntryType.Manual,
        epDelta: 10, gpDelta: 0, reason: '',
        createdByUserId: 'u1',
      }),
    ).rejects.toThrow(/reason/i);
  });

  it('rejects automated entries lacking both idempotencyKey and createdByUserId', async () => {
    const c = await seedCharacter();
    await expect(
      writeEntry({
        characterId: c.id, type: EpgpEntryType.PerformanceParse,
        epDelta: 10, gpDelta: 0, reason: 'valid reason',
      }),
    ).rejects.toThrow(/idempotencyKey|createdByUserId/i);
  });

  it('is idempotent on duplicate idempotencyKey (returns existing row, no new insert)', async () => {
    const c = await seedCharacter();
    const k = `parse:${c.id}:dup`;
    const a = await writeEntry({
      characterId: c.id, type: EpgpEntryType.PerformanceParse,
      epDelta: 50, gpDelta: 0, reason: 'r', idempotencyKey: k,
    });
    const b = await writeEntry({
      characterId: c.id, type: EpgpEntryType.PerformanceParse,
      epDelta: 50, gpDelta: 0, reason: 'r', idempotencyKey: k,
    });
    expect(a.id).toBe(b.id);
    const all = await prisma.epgpEntry.findMany({ where: { characterId: c.id } });
    expect(all.length).toBe(1);
  });

  it('allows Manual entries with createdByUserId and no idempotencyKey', async () => {
    const c = await seedCharacter();
    const entry = await writeEntry({
      characterId: c.id, type: EpgpEntryType.Manual,
      epDelta: 25, gpDelta: 0, reason: 'pug save',
      createdByUserId: 'u1',
    });
    expect(entry.createdByUserId).toBe('u1');
  });
});

describe('readStandings', () => {
  beforeEach(async () => {
    await prisma.epgpEntry.deleteMany();
    await prisma.character.deleteMany();
  });

  it('sums EP and GP deltas per character and computes PR', async () => {
    const c = await seedCharacter('Sumtest');
    await writeEntry({ characterId: c.id, type: EpgpEntryType.Manual, epDelta: 300, gpDelta: 0, reason: 'seed ep', createdByUserId: 'u' });
    await writeEntry({ characterId: c.id, type: EpgpEntryType.Manual, epDelta:   0, gpDelta: 100, reason: 'base gp', createdByUserId: 'u' });
    await writeEntry({ characterId: c.id, type: EpgpEntryType.Loot,   epDelta: 0, gpDelta: 500, reason: 'chest', createdByUserId: 'u' });
    const s = await readStandings();
    const row = s.find(r => r.characterId === c.id)!;
    expect(row.ep).toBe(300);
    expect(row.gp).toBe(600);
    expect(row.pr).toBeCloseTo(300 / 600, 5);
  });

  it('returns pr=null when gp is 0', async () => {
    const c = await seedCharacter('Zeroed');
    await writeEntry({ characterId: c.id, type: EpgpEntryType.Manual, epDelta: 100, gpDelta: 0, reason: 'r', createdByUserId: 'u' });
    const s = await readStandings();
    const row = s.find(r => r.characterId === c.id)!;
    expect(row.gp).toBe(0);
    expect(row.pr).toBeNull();
  });

  it('omits characters with no entries', async () => {
    await seedCharacter('Never');
    const s = await readStandings();
    expect(s).toEqual([]);
  });
});
