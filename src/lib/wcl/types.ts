export interface WclReport {
  code: string;
  startTime: number;
  endTime: number;
  zone: string;
  fights: WclFight[];
  actors: WclActor[];
}

export interface WclActor {
  id: number;
  name: string;
  characterName: string;
  type: 'Player' | 'NPC' | 'Pet';
  subType?: string;
  role?: 'tank' | 'healer' | 'dps';
}

export interface WclFight {
  id: number;
  bossId: number | null;
  name: string;
  startTime: number;
  endTime: number;
  kill: boolean;
  participants: number[];
  parses: WclParse[];
  buffsAtPull: WclBuffSnapshot[];
  buffUptime: WclBuffUptime[];
  deaths: WclDeath[];
  damageTaken: WclDamageTaken[];
  adds: WclAdd[];
}

export interface WclParse {
  actorId: number;
  metric: 'dps' | 'hps' | 'survival';
  percentile: number;
}

export interface WclBuffSnapshot {
  actorId: number;
  abilityId: number;
  abilityName: string;
}

export interface WclBuffUptime {
  actorId: number;
  abilityId: number;
  abilityName: string;
  uptimeMs: number;
  fightDurationMs: number;
}

export interface WclDeath {
  actorId: number;
  timestamp: number;
  killingAbilityId: number | null;
  killingSourceActorId: number | null;
}

export interface WclDamageTaken {
  actorId: number;
  sourceActorId: number;
  amount: number;
}

export interface WclAdd {
  actorId: number;
  name: string;
}
