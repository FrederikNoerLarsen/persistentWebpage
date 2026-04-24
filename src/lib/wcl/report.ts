import { wclGraphQL } from './client';
import type { WclReport, WclActor, WclFight, WclParse } from './types';

const REPORT_QUERY = /* GraphQL */ `
  query Report($code: String!) {
    reportData {
      report(code: $code) {
        code
        startTime
        endTime
        zone { name }
        masterData { actors { id name type subType } }
        fights(killType: Encounters) {
          id encounterID name startTime endTime kill friendlyPlayers
        }
        rankings
        buffs:       events(dataType: Buffs, limit: 10000) { data }
        damageTaken: table(dataType: DamageTaken)
        buffsUptime: table(dataType: Buffs)
        events(dataType: Deaths, limit: 10000) { data }
      }
    }
  }
`;

export async function fetchReport(code: string): Promise<WclReport> {
  const raw = await wclGraphQL<unknown>(REPORT_QUERY, { code });
  return normalizeReport({ data: raw });
}

type RawReport = {
  data: {
    reportData: {
      report: {
        code: string;
        startTime: number;
        endTime: number;
        zone?: { name?: string };
        masterData: { actors: Array<{ id: number; name: string; type: string; subType?: string }> };
        fights: Array<{
          id: number; encounterID: number; name: string;
          startTime: number; endTime: number;
          kill: boolean | null;
          friendlyPlayers: number[];
        }>;
        rankings?: {
          data?: Array<{
            fightID: number;
            roles?: {
              tanks?:   { characters?: Array<{ id: number; rankPercent: number }> };
              healers?: { characters?: Array<{ id: number; rankPercent: number }> };
              dps?:     { characters?: Array<{ id: number; rankPercent: number }> };
            };
          }>;
        };
        buffs?:       { data?: Array<{ timestamp: number; type: string; targetID: number; abilityGameID: number; sourceID?: number }> };
        buffsUptime?: { data?: Array<{ targetID: number; abilityGameID: number; totalUptime: number; totalTime: number }> };
        damageTaken?: { data?: Array<{ targetID: number; sourceID: number; total: number }> };
        events?:      { data?: Array<{ timestamp: number; targetID: number; abilityGameID?: number; sourceID?: number }> };
      };
    };
  };
};

export function normalizeReport(input: unknown): WclReport {
  const raw = input as RawReport;
  const r = raw.data.reportData.report;

  const actors: WclActor[] = r.masterData.actors.map(a => ({
    id: a.id,
    name: a.name,
    characterName: a.name,
    type: a.type === 'Player' ? 'Player' : a.type === 'Pet' ? 'Pet' : 'NPC',
    subType: a.subType,
  }));

  const rankingsByFight = new Map<number, NonNullable<RawReport['data']['reportData']['report']['rankings']>['data'] extends infer D ? (D extends Array<infer X> ? X : never) : never>();
  for (const row of r.rankings?.data ?? []) rankingsByFight.set(row.fightID, row);

  const fights: WclFight[] = r.fights.map(f => {
    const rk = rankingsByFight.get(f.id);
    const parses: WclParse[] = [];
    for (const t of rk?.roles?.tanks?.characters ?? [])   parses.push({ actorId: t.id, metric: 'survival', percentile: t.rankPercent });
    for (const h of rk?.roles?.healers?.characters ?? []) parses.push({ actorId: h.id, metric: 'hps',       percentile: h.rankPercent });
    for (const d of rk?.roles?.dps?.characters ?? [])     parses.push({ actorId: d.id, metric: 'dps',       percentile: d.rankPercent });

    const fightStartAbs = r.startTime + f.startTime;
    const fightEndAbs   = r.startTime + f.endTime;

    const deathEvents = (r.events?.data ?? []).filter(e => {
      const abs = r.startTime + e.timestamp;
      return abs >= fightStartAbs && abs <= fightEndAbs;
    });

    const buffsAtPull = (r.buffs?.data ?? [])
      .filter(e => {
        if (e.type !== 'applybuff') return false;
        const abs = r.startTime + e.timestamp;
        return abs >= fightStartAbs && abs <= fightStartAbs + 3_000;
      })
      .map(e => ({ actorId: e.targetID, abilityId: e.abilityGameID, abilityName: '' }));

    const buffUptime = (r.buffsUptime?.data ?? []).map(b => ({
      actorId: b.targetID,
      abilityId: b.abilityGameID,
      abilityName: '',
      uptimeMs: b.totalUptime,
      fightDurationMs: b.totalTime,
    }));

    const damageTaken = (r.damageTaken?.data ?? []).map(d => ({
      actorId: d.targetID,
      sourceActorId: d.sourceID,
      amount: d.total,
    }));

    const participantSet = new Set(f.friendlyPlayers);
    const bossId = f.encounterID > 0 ? f.encounterID : null;
    const adds = actors
      .filter(a => a.type === 'NPC' && !participantSet.has(a.id) && (bossId === null || a.id !== bossId))
      .map(a => ({ actorId: a.id, name: a.name }));

    return {
      id: f.id,
      bossId,
      name: f.name,
      startTime: f.startTime,
      endTime: f.endTime,
      kill: f.kill === true,
      participants: f.friendlyPlayers,
      parses,
      buffsAtPull,
      buffUptime,
      deaths: deathEvents.map(e => ({
        actorId: e.targetID,
        timestamp: e.timestamp,
        killingAbilityId: e.abilityGameID ?? null,
        killingSourceActorId: e.sourceID ?? null,
      })),
      damageTaken,
      adds,
    };
  });

  return {
    code: r.code,
    startTime: r.startTime,
    endTime: r.endTime,
    zone: r.zone?.name ?? '',
    fights,
    actors,
  };
}
