import { describe, expect, it } from 'vitest';
import { normalizeReport } from '@/lib/wcl/report';
import raw from '../../fixtures/wcl/raw-minimal.json';

describe('normalizeReport', () => {
  it('maps a minimal WCL response into a WclReport', () => {
    const rep = normalizeReport(raw as unknown);
    expect(rep.code).toBe('TESTREPORT1');
    expect(rep.zone).toBe('Molten Core');
    expect(rep.fights).toHaveLength(1);
    expect(rep.fights[0].bossId).toBe(12056);
    expect(rep.fights[0].kill).toBe(true);
    expect(rep.fights[0].participants).toEqual([1, 2, 3]);
    expect(rep.actors).toHaveLength(4);
  });

  it('populates role-aware parses from the rankings tree', () => {
    const rep = normalizeReport(raw as unknown);
    const f = rep.fights[0];
    expect(f.parses).toContainEqual({ actorId: 1, metric: 'survival', percentile: 88 });
    expect(f.parses).toContainEqual({ actorId: 2, metric: 'hps', percentile: 92 });
    expect(f.parses).toContainEqual({ actorId: 3, metric: 'dps', percentile: 97 });
  });

  it('bossId is null when encounterID is 0', () => {
    const trashRaw = JSON.parse(JSON.stringify(raw));
    trashRaw.data.reportData.report.fights[0].encounterID = 0;
    const rep = normalizeReport(trashRaw);
    expect(rep.fights[0].bossId).toBeNull();
  });

  it('maps buffsAtPull from buffs events', () => {
    const rep = normalizeReport(raw as unknown);
    const f = rep.fights[0];
    expect(f.buffsAtPull).toContainEqual(expect.objectContaining({ actorId: 3, abilityId: 17628 }));
    expect(f.buffsAtPull).toContainEqual(expect.objectContaining({ actorId: 3, abilityId: 22730 }));
  });

  it('maps buffUptime entries scoped per fight', () => {
    const rep = normalizeReport(raw as unknown);
    const f = rep.fights[0];
    const flask = f.buffUptime.find(b => b.actorId === 3 && b.abilityId === 17628);
    expect(flask).toBeDefined();
    expect(flask!.uptimeMs).toBe(115_000);
    expect(flask!.fightDurationMs).toBe(120_000);
  });

  it('maps damageTaken entries per fight', () => {
    const rep = normalizeReport(raw as unknown);
    const f = rep.fights[0];
    expect(f.damageTaken).toContainEqual(expect.objectContaining({ actorId: 1, sourceActorId: 99, amount: 42000 }));
  });

  it('lists NPC actors in fight.adds', () => {
    const rep = normalizeReport(raw as unknown);
    const f = rep.fights[0];
    expect(f.adds.map(a => a.actorId)).toContain(99);
  });
});
