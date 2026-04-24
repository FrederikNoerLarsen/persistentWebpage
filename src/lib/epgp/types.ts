export const EpgpEntryType = {
  AttendanceSignup:   'attendance_signup',
  AttendancePull:     'attendance_pull',
  AttendanceStayed:   'attendance_stayed',
  AttendanceStandby:  'attendance_standby',
  EffortConsumes:     'effort_consumes',
  EffortWorldbuff:    'effort_worldbuff',
  EffortUtility:      'effort_utility',
  PerformanceParse:   'performance_parse',
  PerformanceDeath:   'performance_death',
  Loot:               'loot',
  Decay:              'decay',
  Manual:             'manual',
  Reversal:           'reversal',
} as const;

export type EpgpEntryType = typeof EpgpEntryType[keyof typeof EpgpEntryType];

export const EP_VALUES = {
  ATTENDANCE_SIGNUP:   100,
  ATTENDANCE_PULL:     250,
  ATTENDANCE_STAYED:   250,
  ATTENDANCE_STANDBY:  250,
  EFFORT_CONSUMES:     250,
  EFFORT_WORLDBUFF:     75,
  EFFORT_WB_CAP:         3,
  EFFORT_UTILITY:      250,
  DEATH_PENALTY:       -50,
  BASE_GP:             100,
} as const;

export const PARSE_TIERS: readonly [number, number][] = [
  [95, 100],
  [90,  50],
  [85,  25],
  [75,  10],
  [ 0,   0],
];

export interface LedgerEntryInput {
  characterId: string;
  raidId?: string | null;
  type: EpgpEntryType;
  epDelta: number;
  gpDelta: number;
  reason: string;
  createdByUserId?: string | null;
  sourceRef?: string | null;
  metadata?: Record<string, unknown> | null;
  idempotencyKey?: string | null;
}

export interface CharacterStandings {
  characterId: string;
  ep: number;
  gp: number;
  pr: number | null;
}
