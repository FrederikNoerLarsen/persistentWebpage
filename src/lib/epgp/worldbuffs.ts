import type { WclReport } from '@/lib/wcl/types';
import { EP_VALUES } from './types';

export interface WorldBuffGroup {
  name: string;
  abilityIds: number[];
}

// Classic / Classic+ world buff ability IDs. Extend as content is added.
export const WORLD_BUFF_GROUPS: readonly WorldBuffGroup[] = [
  { name: 'Rallying Cry',         abilityIds: [22888] },
  { name: 'Songflower',            abilityIds: [15366] },
  { name: 'Zandalar',              abilityIds: [24425] },
  { name: "Warchief's Blessing",   abilityIds: [16609] },
  { name: 'Dire Maul Tribute',     abilityIds: [22817, 22820, 22818] },
];

const WB_CAP = EP_VALUES.EFFORT_WB_CAP;
const PER_BUFF_EP = EP_VALUES.EFFORT_WORLDBUFF;

export function calculateWorldBuffEp(report: WclReport, actorId: number): number {
  const firstBoss = report.fights.find(
    f => f.bossId !== null && f.participants.includes(actorId),
  );
  if (!firstBoss) return 0;

  const actorBuffIds = new Set(
    firstBoss.buffsAtPull.filter(b => b.actorId === actorId).map(b => b.abilityId),
  );

  const hitGroups = new Set<string>();
  for (const group of WORLD_BUFF_GROUPS) {
    if (group.abilityIds.some(id => actorBuffIds.has(id))) {
      hitGroups.add(group.name);
    }
  }

  const counted = Math.min(hitGroups.size, WB_CAP);
  return counted * PER_BUFF_EP;
}
