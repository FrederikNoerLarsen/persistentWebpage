import type { WclActor, WclFight } from '@/lib/wcl/types';
import { parseToEp } from './parse-tier';

const METRIC_BY_ROLE: Record<NonNullable<WclActor['role']>, 'dps' | 'hps' | 'survival'> = {
  dps: 'dps',
  healer: 'hps',
  tank: 'survival',
};

/**
 * Role-aware parse EP for a single actor on a single fight.
 */
export function calculateParseEp(fight: WclFight, actor: WclActor): number {
  if (!actor.role) return 0;
  const metric = METRIC_BY_ROLE[actor.role];
  const parse = fight.parses.find(p => p.actorId === actor.id && p.metric === metric);
  if (!parse) return 0;
  return parseToEp(parse.percentile);
}

/**
 * Off-tank eligible for inheritance if: took >50% damage from adds AND
 * no raider was killed by an add on this fight.
 */
export function isOffTankOnAddFight(fight: WclFight, actor: WclActor): boolean {
  if (actor.role !== 'tank') return false;
  if (fight.adds.length === 0) return false;

  const addActorIds = new Set(fight.adds.map(a => a.actorId));

  const actorDamageEntries = fight.damageTaken.filter(d => d.actorId === actor.id);
  const totalDamage = actorDamageEntries.reduce((s, d) => s + d.amount, 0);
  if (totalDamage === 0) return false;

  const damageFromAdds = actorDamageEntries
    .filter(d => addActorIds.has(d.sourceActorId))
    .reduce((s, d) => s + d.amount, 0);

  if (damageFromAdds / totalDamage <= 0.5) return false;

  const raiderDiedToAdds = fight.deaths.some(
    d => d.killingSourceActorId !== null && addActorIds.has(d.killingSourceActorId),
  );
  return !raiderDiedToAdds;
}

/**
 * Highest parse-tier EP among the supplied tanks on the given fight.
 */
export function inheritMainTankTier(fight: WclFight, tanks: WclActor[]): number {
  let best = 0;
  for (const t of tanks) {
    const ep = calculateParseEp(fight, t);
    if (ep > best) best = ep;
  }
  return best;
}
