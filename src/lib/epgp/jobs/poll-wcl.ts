import { prisma } from '@/lib/db/prisma';
import { fetchReport } from '@/lib/wcl/report';
import { writeEntry } from '@/lib/epgp/ledger';
import { EpgpEntryType } from '@/lib/epgp/types';
import {
  calculateParseEp,
  isOffTankOnAddFight,
  inheritMainTankTier,
} from '@/lib/epgp/performance';
import { calculateConsumesEp } from '@/lib/epgp/consumes';
import { calculateWorldBuffEp } from '@/lib/epgp/worldbuffs';
import { countBossFightDeaths, calculateDeathPenalty } from '@/lib/epgp/deaths';
import type { WclActor, WclReport } from '@/lib/wcl/types';

type Role = 'tank' | 'healer' | 'dps';

async function resolveActors(
  report: WclReport,
): Promise<Map<number, { characterId: string; role: Role }>> {
  const playerActors = report.actors.filter(a => a.type === 'Player');
  if (playerActors.length === 0) return new Map();
  const names = playerActors.map(a => a.name);
  const chars = await prisma.character.findMany({
    where: { name: { in: names, mode: 'insensitive' } },
  });
  const byLowerName = new Map(chars.map(c => [c.name.toLowerCase(), c]));
  const out = new Map<number, { characterId: string; role: Role }>();
  for (const a of playerActors) {
    const c = byLowerName.get(a.name.toLowerCase());
    if (c) out.set(a.id, { characterId: c.id, role: c.role as Role });
  }
  return out;
}

function hydrateActor(actor: WclActor, role: Role): WclActor {
  return { ...actor, role };
}

/**
 * Pull a WCL report, match actors to our Character roster, and write
 * idempotent ledger entries for: parses (per boss), deaths (per raid),
 * consumes (per raid), world buffs (per raid).
 */
export async function runPollWclForCode(code: string): Promise<void> {
  const report = await fetchReport(code);
  const resolved = await resolveActors(report);
  if (resolved.size === 0) return;

  const hydrated = new Map<number, WclActor>();
  for (const a of report.actors) {
    const hit = resolved.get(a.id);
    if (hit) hydrated.set(a.id, hydrateActor(a, hit.role));
  }

  for (const fight of report.fights) {
    if (fight.bossId === null) continue;

    const tanksInFight = [...hydrated.values()].filter(
      a => a.role === 'tank' && fight.participants.includes(a.id),
    );

    for (const [actorId, info] of resolved) {
      if (!fight.participants.includes(actorId)) continue;
      const actor = hydrated.get(actorId)!;
      let ep = calculateParseEp(fight, actor);
      if (actor.role === 'tank' && isOffTankOnAddFight(fight, actor)) {
        const mainTanks = tanksInFight.filter(t => !isOffTankOnAddFight(fight, t));
        const inherited = inheritMainTankTier(fight, mainTanks);
        if (inherited > ep) ep = inherited;
      }
      if (ep === 0) continue;
      await writeEntry({
        characterId: info.characterId,
        type: EpgpEntryType.PerformanceParse,
        epDelta: ep,
        gpDelta: 0,
        reason: `Parse tier on ${fight.name}`,
        idempotencyKey: `poll-wcl:${code}:fight${fight.id}:${info.characterId}:performance_parse`,
        metadata: { bossId: fight.bossId, fightId: fight.id },
      });
    }
  }

  for (const [actorId, info] of resolved) {
    const deaths = countBossFightDeaths(report, actorId);
    if (deaths > 0) {
      await writeEntry({
        characterId: info.characterId,
        type: EpgpEntryType.PerformanceDeath,
        epDelta: calculateDeathPenalty(deaths),
        gpDelta: 0,
        reason: `${deaths} death(s) during boss fights`,
        idempotencyKey: `poll-wcl:${code}:${info.characterId}:performance_death`,
        metadata: { deaths },
      });
    }

    const consumesEp = calculateConsumesEp(report, actorId);
    if (consumesEp > 0) {
      await writeEntry({
        characterId: info.characterId,
        type: EpgpEntryType.EffortConsumes,
        epDelta: consumesEp,
        gpDelta: 0,
        reason: 'Consumes maintained (flask, food, potion)',
        idempotencyKey: `poll-wcl:${code}:${info.characterId}:effort_consumes`,
      });
    }

    const wbEp = calculateWorldBuffEp(report, actorId);
    if (wbEp > 0) {
      await writeEntry({
        characterId: info.characterId,
        type: EpgpEntryType.EffortWorldbuff,
        epDelta: wbEp,
        gpDelta: 0,
        reason: `World buffs at pull (${wbEp / 75} buff group(s))`,
        idempotencyKey: `poll-wcl:${code}:${info.characterId}:effort_worldbuff`,
        metadata: { ep: wbEp },
      });
    }
  }
}
