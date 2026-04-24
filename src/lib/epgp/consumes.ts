import type { WclReport } from '@/lib/wcl/types';
import { EP_VALUES } from './types';

export const FLASK_ABILITY_IDS = [
  17628, // Supreme Power
  17626, // Titans
  17627, // Distilled Wisdom
  17629, // Chromatic Resistance
];

export const FOOD_BUFF_ABILITY_IDS = [
  22730, // Dirge's Kickin' Chimaerok Chops
  18194, // Nightfin Soup
  18192, // Grilled Squid
  25661, // Classic+ placeholder
];

export const COMBAT_POTION_ABILITY_IDS = [
  17528, // Mighty Rage
  11390, // Arcane Elixir
  24364, // Living Action Potion
  17539, // Greater Arcane Elixir
];

const FLASK_MIN_UPTIME = 0.9;

export function calculateConsumesEp(report: WclReport, actorId: number): number {
  const bossFights = report.fights.filter(
    f => f.bossId !== null && f.participants.includes(actorId),
  );
  if (bossFights.length === 0) return 0;

  let flaskUptimeMs = 0;
  let totalFightMs = 0;
  let anyPotion = false;
  let foodMissing = false;

  for (const f of bossFights) {
    totalFightMs += (f.endTime - f.startTime);

    const flaskRow = f.buffUptime.find(
      u => u.actorId === actorId && FLASK_ABILITY_IDS.includes(u.abilityId),
    );
    if (flaskRow) flaskUptimeMs += flaskRow.uptimeMs;

    const foodAtPull = f.buffsAtPull.some(
      b => b.actorId === actorId && FOOD_BUFF_ABILITY_IDS.includes(b.abilityId),
    );
    if (!foodAtPull) foodMissing = true;

    const potionInFight = f.buffUptime.some(
      u => u.actorId === actorId && COMBAT_POTION_ABILITY_IDS.includes(u.abilityId) && u.uptimeMs > 0,
    );
    if (potionInFight) anyPotion = true;
  }

  const flaskRatio = totalFightMs > 0 ? flaskUptimeMs / totalFightMs : 0;
  const flaskOk = flaskRatio >= FLASK_MIN_UPTIME;

  return flaskOk && !foodMissing && anyPotion ? EP_VALUES.EFFORT_CONSUMES : 0;
}
