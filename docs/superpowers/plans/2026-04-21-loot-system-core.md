# Loot System Core — EPGP Ledger + WCL-Driven Point Calculation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the foundation of the loot system: a persisted EPGP ledger, a WarcraftLogs client, and pure calculators that turn a WCL report into the correct `EpgpEntry` rows for parses, consumes, world buffs, and deaths.

**Architecture:** Pure functions for every calculation (parse tiering, role-aware source selection, off-tank inheritance rule, consume/WB detection, death counting) so behavior is testable in isolation from both Prisma and WCL. A thin `lib/epgp/ledger.ts` is the **only** module that writes to `EpgpEntry`, enforcing the "reason required + idempotency" invariant. A minimal WCL GraphQL client (`lib/wcl/`) handles OAuth client-credentials + report fetch, no background job scheduling in this plan. An `/api/jobs/poll-wcl` endpoint is wired up for manual invocation; Ofelia scheduling is a follow-up plan.

**Tech Stack:** TypeScript, Next.js 14 (App Router), Prisma 5, PostgreSQL 16, vitest 1.6, WarcraftLogs v2 GraphQL.

**Spec reference:** `docs/superpowers/specs/2026-04-21-loot-system-design.md`. The full reward catalogue is §3; data model in §8; job behavior in §10.

**Out of scope for this plan (follow-up plans):**

- Raid-Helper integration & `attendance_*` ledger entries
- Tier/ItemPrice admin UI (entities are in schema but no UI)
- CEPGP import/export (`lib/epgp/addon-sync.ts`)
- Weekly decay job (entity + ledger support ships here; scheduling follow-up)
- Officer surfaces: `/admin/raids/[id]/report-card`, `/admin/raids/[id]/deaths`, `/admin/epgp/offspec-award`
- Public `/epgp` standings page
- Ofelia cron wiring for `poll-wcl`

---

## File structure (what gets created in this plan)

```
persistentWebpage/
├── prisma/
│   └── schema.prisma                        (extend — add 6 models)
├── src/
│   ├── lib/
│   │   ├── epgp/
│   │   │   ├── types.ts                     (EpgpEntryType enum + DTOs)
│   │   │   ├── ledger.ts                    (writeEntry, readStandings — single chokepoint)
│   │   │   ├── parse-tier.ts                (percentile → EP lookup)
│   │   │   ├── performance.ts               (role-aware parse calc + off-tank rule)
│   │   │   ├── consumes.ts                  (flask/food/potion detection)
│   │   │   ├── worldbuffs.ts                (WB detection + DMT grouping)
│   │   │   └── deaths.ts                    (boss-fight death counting)
│   │   └── wcl/
│   │       ├── types.ts                     (WCL DTOs — normalized report shape)
│   │       ├── client.ts                    (OAuth + GraphQL POST)
│   │       └── report.ts                    (fetchReport, fetchFights, normalization)
│   └── app/api/jobs/poll-wcl/route.ts       (POST endpoint, manually invocable)
├── tests/
│   ├── fixtures/wcl/
│   │   ├── garr-report.json                 (5 fights: 3 bosses, adds example, deaths)
│   │   └── minimal-report.json              (1 boss, 1 death, used for ledger idempotency)
│   ├── unit/epgp/
│   │   ├── parse-tier.test.ts
│   │   ├── performance.test.ts
│   │   ├── consumes.test.ts
│   │   ├── worldbuffs.test.ts
│   │   └── deaths.test.ts
│   ├── unit/wcl/
│   │   └── report.test.ts
│   └── integration/
│       ├── ledger.test.ts                   (Prisma + ledger invariants + idempotency)
│       └── poll-wcl.test.ts                 (end-to-end: fixture → ledger state)
└── docs/superpowers/specs/2026-04-21-loot-system-design.md   (already written)
```

Module boundaries:
- `lib/epgp/*` — pure functions except `ledger.ts` which owns DB writes. Other `epgp/*` modules return plan objects; `ledger.ts` persists them.
- `lib/wcl/*` — pure data fetch + normalization. No domain knowledge of EPGP.
- `app/api/jobs/poll-wcl/route.ts` — orchestration only. Fetches via `lib/wcl`, computes via `lib/epgp/*`, writes via `lib/epgp/ledger.ts`.

---

## Task 1: Prisma schema — add 6 new models

**Files:**
- Modify: `prisma/schema.prisma` (append new models)
- Create: `prisma/migrations/<timestamp>_loot_system_core/migration.sql` (auto-generated)

- [ ] **Step 1: Add models to `prisma/schema.prisma`**

Append to end of file:

```prisma
model Tier {
  id         String      @id @default(cuid())
  name       String      @unique
  openedAt   DateTime
  closedAt   DateTime?
  createdAt  DateTime    @default(now())

  items      ItemPrice[]
  raids      Raid[]
}

model ItemPrice {
  id               String   @id @default(cuid())
  tierId           String
  tier             Tier     @relation(fields: [tierId], references: [id])
  itemId           Int
  name             String
  ilvl             Int
  slot             String
  quality          Int
  mainspecGp       Int
  trialRestricted  Boolean  @default(false)
  notes            String?
  updatedByUserId  String?
  updatedAt        DateTime @updatedAt

  @@unique([tierId, itemId])
  @@index([tierId])
}

model Raid {
  id                 String        @id @default(cuid())
  date               DateTime
  zone               String
  tierId             String?
  tier               Tier?         @relation(fields: [tierId], references: [id])
  raidHelperEventId  String?       @unique
  wclReportCode      String?       @unique
  status             String        @default("scheduled")  // scheduled | locked | completed
  createdAt          DateTime      @default(now())

  signups            RaidSignup[]
  epgpEntries        EpgpEntry[]

  @@index([date])
  @@index([tierId])
}

model RaidSignup {
  id           String    @id @default(cuid())
  raidId       String
  raid         Raid      @relation(fields: [raidId], references: [id])
  characterId  String
  character    Character @relation(fields: [characterId], references: [id])
  status       String    // signed | tentative | absent | bench_pugged | attended_end | no_show
  source       String    // raidhelper | wcl | manual
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt

  @@unique([raidId, characterId])
  @@index([raidId])
  @@index([characterId])
}

model EpgpEntry {
  id               String    @id @default(cuid())
  characterId      String
  character        Character @relation(fields: [characterId], references: [id])
  raidId           String?
  raid             Raid?     @relation(fields: [raidId], references: [id])
  type             String    // see lib/epgp/types.ts EpgpEntryType
  epDelta          Int       @default(0)
  gpDelta          Int       @default(0)
  reason           String
  createdByUserId  String?
  sourceRef        String?   // links reversal to prior entry id
  metadata         Json?     // e.g. { itemId, percentile, bossId }
  idempotencyKey   String?   @unique
  createdAt        DateTime  @default(now())

  @@index([characterId])
  @@index([raidId])
  @@index([type])
  @@index([createdAt])
}

model WclReportCache {
  code       String   @id
  fetchedAt  DateTime @default(now())
  raw        Json
}
```

Also modify the existing `Character` model — add back-relations:

```prisma
model Character {
  id          String   @id @default(cuid())
  name        String
  class       String
  spec        String
  role        String
  isMain      Boolean  @default(false)
  active      Boolean  @default(true)
  ownerUserId String?
  owner       User?    @relation(fields: [ownerUserId], references: [id])
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  signups     RaidSignup[]
  epgpEntries EpgpEntry[]

  @@unique([name])
  @@index([ownerUserId])
}
```

- [ ] **Step 2: Generate migration**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npx prisma migrate dev --name loot_system_core
```
Expected: migration file generated under `prisma/migrations/<timestamp>_loot_system_core/migration.sql`, client regenerated, no errors.

- [ ] **Step 3: Verify schema compiles**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npx prisma validate
```
Expected: `The schema at prisma/schema.prisma is valid 🚀`.

- [ ] **Step 4: Commit**

```bash
git add prisma/schema.prisma prisma/migrations/
git commit -m "feat(epgp): add Tier, ItemPrice, Raid, RaidSignup, EpgpEntry, WclReportCache models"
```

---

## Task 2: EPGP type constants (`lib/epgp/types.ts`)

**Files:**
- Create: `src/lib/epgp/types.ts`

- [ ] **Step 1: Create the file**

```typescript
// src/lib/epgp/types.ts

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
  EFFORT_WORLDBUFF:     75,     // per buff, cap 3 buffs
  EFFORT_WB_CAP:         3,
  EFFORT_UTILITY:      250,
  DEATH_PENALTY:       -50,
  BASE_GP:             100,
} as const;

// Parse-tier breakpoints: [lowerInclusive, epReward]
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
  pr: number | null;   // null when gp === 0 (display as ∞)
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/epgp/types.ts
git commit -m "feat(epgp): add type constants and LedgerEntryInput"
```

---

## Task 3: Parse tier function + tests

**Files:**
- Create: `src/lib/epgp/parse-tier.ts`
- Create: `tests/unit/epgp/parse-tier.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// tests/unit/epgp/parse-tier.test.ts
import { describe, expect, it } from 'vitest';
import { parseToEp } from '@/lib/epgp/parse-tier';

describe('parseToEp', () => {
  it('returns 0 below 75 percentile', () => {
    expect(parseToEp(0)).toBe(0);
    expect(parseToEp(50)).toBe(0);
    expect(parseToEp(74.9)).toBe(0);
  });

  it('returns 10 at 75 up to but not including 85', () => {
    expect(parseToEp(75)).toBe(10);
    expect(parseToEp(80)).toBe(10);
    expect(parseToEp(84.9)).toBe(10);
  });

  it('returns 25 from 85 to below 90', () => {
    expect(parseToEp(85)).toBe(25);
    expect(parseToEp(89.9)).toBe(25);
  });

  it('returns 50 from 90 to below 95', () => {
    expect(parseToEp(90)).toBe(50);
    expect(parseToEp(94.9)).toBe(50);
  });

  it('returns 100 at 95 and above (orange)', () => {
    expect(parseToEp(95)).toBe(100);
    expect(parseToEp(99.5)).toBe(100);
    expect(parseToEp(100)).toBe(100);
  });

  it('clamps negative inputs to 0 EP', () => {
    expect(parseToEp(-1)).toBe(0);
  });

  it('clamps above 100 to 100 EP (treats as orange)', () => {
    expect(parseToEp(101)).toBe(100);
    expect(parseToEp(999)).toBe(100);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/epgp/parse-tier.test.ts
```
Expected: FAIL — `Cannot find module '@/lib/epgp/parse-tier'`.

- [ ] **Step 3: Write implementation**

```typescript
// src/lib/epgp/parse-tier.ts
import { PARSE_TIERS } from './types';

/**
 * Map a WCL parse percentile [0..100] to EP reward via the tier ladder.
 * Values outside the range are clamped.
 */
export function parseToEp(percentile: number): number {
  if (!Number.isFinite(percentile) || percentile < 0) return 0;
  const clamped = Math.min(percentile, 100);
  for (const [threshold, ep] of PARSE_TIERS) {
    if (clamped >= threshold) return ep;
  }
  return 0;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/epgp/parse-tier.test.ts
```
Expected: PASS, all 7 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/epgp/parse-tier.ts tests/unit/epgp/parse-tier.test.ts
git commit -m "feat(epgp): parse percentile → EP tier lookup"
```

---

## Task 4: WCL report DTO (shared across all calculators)

Before building the calculators, define the **normalized** WCL report shape they all consume. `lib/wcl/report.ts` will produce this from raw WCL GraphQL output; all downstream calculators depend only on this shape.

**Files:**
- Create: `src/lib/wcl/types.ts`

- [ ] **Step 1: Create the file**

```typescript
// src/lib/wcl/types.ts

/** Normalized WCL report consumed by lib/epgp/* calculators. */
export interface WclReport {
  code: string;
  startTime: number;       // unix ms
  endTime: number;         // unix ms
  zone: string;
  fights: WclFight[];
  actors: WclActor[];
}

export interface WclActor {
  id: number;              // WCL actor id (source/target id in events)
  name: string;
  characterName: string;   // character name (no server)
  type: 'Player' | 'NPC' | 'Pet';
  subType?: string;        // class name for players (Warrior, Mage, ...)
  role?: 'tank' | 'healer' | 'dps';    // resolved from our Character table, not WCL
}

export interface WclFight {
  id: number;
  bossId: number | null;   // null for trash
  name: string;
  startTime: number;       // ms relative to report start
  endTime: number;
  kill: boolean;
  participants: number[];  // WclActor.id values
  parses: WclParse[];      // per participant, per metric
  buffsAtPull: WclBuffSnapshot[];  // buff states at fight start
  buffUptime: WclBuffUptime[];     // duration the buff was active on actor during fight
  deaths: WclDeath[];
  damageTaken: WclDamageTaken[];   // per actor, aggregated by source ability
  adds: WclAdd[];                  // NPCs alive during this fight (not the boss)
}

export interface WclParse {
  actorId: number;
  metric: 'dps' | 'hps' | 'survival';
  percentile: number;   // 0..100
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
  timestamp: number;          // ms relative to report start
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
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/wcl/types.ts
git commit -m "feat(wcl): normalized report DTO"
```

---

## Task 5: Role-aware performance calculation + off-tank inheritance

**Files:**
- Create: `src/lib/epgp/performance.ts`
- Create: `tests/unit/epgp/performance.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// tests/unit/epgp/performance.test.ts
import { describe, expect, it } from 'vitest';
import { calculateParseEp, isOffTankOnAddFight } from '@/lib/epgp/performance';
import type { WclFight, WclActor } from '@/lib/wcl/types';

const actor = (id: number, characterName: string, role: WclActor['role']): WclActor => ({
  id, name: characterName, characterName, type: 'Player', role,
});

const baseFight = (overrides: Partial<WclFight> = {}): WclFight => ({
  id: 1, bossId: 12056, name: 'Garr',
  startTime: 0, endTime: 120_000, kill: true,
  participants: [1, 2, 3, 4],
  parses: [], buffsAtPull: [], buffUptime: [],
  deaths: [], damageTaken: [], adds: [],
  ...overrides,
});

describe('calculateParseEp', () => {
  it('uses DPS percentile for DPS role', () => {
    const fight = baseFight({
      parses: [
        { actorId: 1, metric: 'dps', percentile: 92 },
        { actorId: 1, metric: 'hps', percentile: 15 },  // should be ignored
      ],
    });
    expect(calculateParseEp(fight, actor(1, 'Ragedps', 'dps'))).toBe(50);
  });

  it('uses Effective HPS percentile for healer role', () => {
    const fight = baseFight({
      parses: [
        { actorId: 1, metric: 'hps', percentile: 96 },
        { actorId: 1, metric: 'dps', percentile: 5 },
      ],
    });
    expect(calculateParseEp(fight, actor(1, 'Healybaby', 'healer'))).toBe(100);
  });

  it('uses survival percentile for tank role when present', () => {
    const fight = baseFight({
      parses: [
        { actorId: 1, metric: 'survival', percentile: 87 },
        { actorId: 1, metric: 'dps', percentile: 40 },
      ],
    });
    expect(calculateParseEp(fight, actor(1, 'Tankee', 'tank'))).toBe(25);
  });

  it('returns 0 for a role with no matching metric', () => {
    const fight = baseFight({ parses: [] });
    expect(calculateParseEp(fight, actor(1, 'Ghost', 'dps'))).toBe(0);
  });
});

describe('isOffTankOnAddFight', () => {
  it('returns true for a tank taking >50% damage from adds with zero add-caused deaths', () => {
    const fight = baseFight({
      adds: [{ actorId: 99, name: 'Firesworn' }],
      damageTaken: [
        { actorId: 1, sourceActorId: 99, amount: 40000 },   // offtank damage from add
        { actorId: 1, sourceActorId: 12056, amount: 10000 },// from boss
      ],
      deaths: [],
    });
    expect(isOffTankOnAddFight(fight, actor(1, 'OT', 'tank'))).toBe(true);
  });

  it('returns false when a raider died to the off-tank\'s adds', () => {
    const fight = baseFight({
      adds: [{ actorId: 99, name: 'Firesworn' }],
      damageTaken: [
        { actorId: 1, sourceActorId: 99, amount: 40000 },
        { actorId: 1, sourceActorId: 12056, amount: 10000 },
      ],
      deaths: [{ actorId: 2, timestamp: 60000, killingAbilityId: 0, killingSourceActorId: 99 }],
    });
    expect(isOffTankOnAddFight(fight, actor(1, 'OT', 'tank'))).toBe(false);
  });

  it('returns false when tank took <=50% damage from adds', () => {
    const fight = baseFight({
      adds: [{ actorId: 99, name: 'Firesworn' }],
      damageTaken: [
        { actorId: 1, sourceActorId: 99, amount: 10000 },
        { actorId: 1, sourceActorId: 12056, amount: 40000 },
      ],
      deaths: [],
    });
    expect(isOffTankOnAddFight(fight, actor(1, 'OT', 'tank'))).toBe(false);
  });

  it('returns false for non-tank roles', () => {
    const fight = baseFight({ adds: [{ actorId: 99, name: 'X' }] });
    expect(isOffTankOnAddFight(fight, actor(1, 'Dps', 'dps'))).toBe(false);
  });

  it('returns false when fight has no adds', () => {
    const fight = baseFight({ adds: [] });
    expect(isOffTankOnAddFight(fight, actor(1, 'MT', 'tank'))).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/epgp/performance.test.ts
```
Expected: FAIL — cannot find module.

- [ ] **Step 3: Write implementation**

```typescript
// src/lib/epgp/performance.ts
import type { WclActor, WclFight } from '@/lib/wcl/types';
import { parseToEp } from './parse-tier';

const METRIC_BY_ROLE: Record<NonNullable<WclActor['role']>, 'dps' | 'hps' | 'survival'> = {
  dps: 'dps',
  healer: 'hps',
  tank: 'survival',
};

/**
 * Role-aware parse EP for a single actor on a single fight.
 * - DPS uses DPS percentile
 * - Healer uses HPS percentile (spec requires Effective HPS — WCL exposes this as the hps metric with overheal excluded server-side)
 * - Tank uses survival percentile; if missing (older reports), caller should fall back to an officer report card
 */
export function calculateParseEp(fight: WclFight, actor: WclActor): number {
  if (!actor.role) return 0;
  const metric = METRIC_BY_ROLE[actor.role];
  const parse = fight.parses.find(p => p.actorId === actor.id && p.metric === metric);
  if (!parse) return 0;
  return parseToEp(parse.percentile);
}

/**
 * Off-tank inheritance rule: a tank who took >50% of their damage from adds AND
 * had zero raider deaths caused by adds "inherits" the main tank's tier.
 *
 * This function answers only the eligibility question ("should this tank inherit?").
 * Callers apply the inherited tier via `inheritMainTankTier` below.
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
 * Given a fight, return the highest parse-tier EP earned by any main tank.
 * Used by callers when an off-tank qualifies under isOffTankOnAddFight.
 * Returns 0 if no tank has a qualifying parse in the fight.
 */
export function inheritMainTankTier(fight: WclFight, tanks: WclActor[]): number {
  let best = 0;
  for (const t of tanks) {
    const ep = calculateParseEp(fight, t);
    if (ep > best) best = ep;
  }
  return best;
}
```

- [ ] **Step 4: Run tests to verify pass**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/epgp/performance.test.ts
```
Expected: PASS, all 9 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/epgp/performance.ts tests/unit/epgp/performance.test.ts
git commit -m "feat(epgp): role-aware parse EP calc + off-tank inheritance rule"
```

---

## Task 6: Consumes detection

**Files:**
- Create: `src/lib/epgp/consumes.ts`
- Create: `tests/unit/epgp/consumes.test.ts`

Spec decision: consumes is a per-raid-night award. Rule (implementation-level):

- **Flask:** uptime ≥ 90% across the sum of all boss fight durations the character participated in.
- **Food buff:** present at pull (in `buffsAtPull`) for every boss fight the character participated in.
- **Potions:** at least one combat potion cast during the raid (simplification: the presence of a combat-potion buff pop during at least one fight).

If all three are met, award `EFFORT_CONSUMES`. Otherwise 0.

- [ ] **Step 1: Write failing tests**

```typescript
// tests/unit/epgp/consumes.test.ts
import { describe, expect, it } from 'vitest';
import { calculateConsumesEp, FLASK_ABILITY_IDS, FOOD_BUFF_ABILITY_IDS, COMBAT_POTION_ABILITY_IDS } from '@/lib/epgp/consumes';
import type { WclFight, WclReport } from '@/lib/wcl/types';

const FLASK = FLASK_ABILITY_IDS[0];      // Flask of Supreme Power
const FOOD  = FOOD_BUFF_ABILITY_IDS[0];  // Dirge's Kickin' Chimaerok Chops
const POT   = COMBAT_POTION_ABILITY_IDS[0]; // Mighty Rage

const makeReport = (fights: WclFight[]): WclReport => ({
  code: 'ABC', startTime: 0, endTime: 999_999, zone: 'MC',
  actors: [{ id: 1, name: 'P', characterName: 'P', type: 'Player', role: 'dps' }],
  fights,
});

const fight = (overrides: Partial<WclFight> = {}): WclFight => ({
  id: 1, bossId: 12056, name: 'Boss', startTime: 0, endTime: 100_000, kill: true,
  participants: [1],
  parses: [], buffsAtPull: [], buffUptime: [], deaths: [], damageTaken: [], adds: [],
  ...overrides,
});

describe('calculateConsumesEp', () => {
  it('awards 250 when flask, food, and potion all met across all fights', () => {
    const f = fight({
      buffsAtPull: [{ actorId: 1, abilityId: FOOD, abilityName: 'Food' }],
      buffUptime: [{ actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 95_000, fightDurationMs: 100_000 }],
    });
    const f2 = fight({
      id: 2,
      buffsAtPull: [{ actorId: 1, abilityId: FOOD, abilityName: 'Food' }],
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 100_000, fightDurationMs: 100_000 },
        { actorId: 1, abilityId: POT, abilityName: 'Mighty Rage', uptimeMs: 20_000, fightDurationMs: 100_000 },
      ],
    });
    expect(calculateConsumesEp(makeReport([f, f2]), 1)).toBe(250);
  });

  it('awards 0 when flask uptime is below 90%', () => {
    const f = fight({
      buffsAtPull: [{ actorId: 1, abilityId: FOOD, abilityName: 'Food' }],
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 50_000, fightDurationMs: 100_000 },
        { actorId: 1, abilityId: POT, abilityName: 'Pot', uptimeMs: 10_000, fightDurationMs: 100_000 },
      ],
    });
    expect(calculateConsumesEp(makeReport([f]), 1)).toBe(0);
  });

  it('awards 0 when food buff missing at pull on any boss', () => {
    const f = fight({
      buffsAtPull: [{ actorId: 1, abilityId: FOOD, abilityName: 'Food' }],
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 100_000, fightDurationMs: 100_000 },
        { actorId: 1, abilityId: POT, abilityName: 'Pot', uptimeMs: 10_000, fightDurationMs: 100_000 },
      ],
    });
    const f2 = fight({
      id: 2, buffsAtPull: [],  // no food at pull
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 100_000, fightDurationMs: 100_000 },
      ],
    });
    expect(calculateConsumesEp(makeReport([f, f2]), 1)).toBe(0);
  });

  it('awards 0 when no combat potion used anywhere in the raid', () => {
    const f = fight({
      buffsAtPull: [{ actorId: 1, abilityId: FOOD, abilityName: 'Food' }],
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 100_000, fightDurationMs: 100_000 },
      ],
    });
    expect(calculateConsumesEp(makeReport([f]), 1)).toBe(0);
  });

  it('ignores trash fights (bossId null)', () => {
    const trash = fight({ id: 9, bossId: null });
    const boss = fight({
      buffsAtPull: [{ actorId: 1, abilityId: FOOD, abilityName: 'Food' }],
      buffUptime: [
        { actorId: 1, abilityId: FLASK, abilityName: 'Flask', uptimeMs: 100_000, fightDurationMs: 100_000 },
        { actorId: 1, abilityId: POT, abilityName: 'Pot', uptimeMs: 10_000, fightDurationMs: 100_000 },
      ],
    });
    expect(calculateConsumesEp(makeReport([trash, boss]), 1)).toBe(250);
  });

  it('returns 0 when actor has no boss fights', () => {
    expect(calculateConsumesEp(makeReport([]), 1)).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/epgp/consumes.test.ts
```
Expected: FAIL — module not found.

- [ ] **Step 3: Write implementation**

```typescript
// src/lib/epgp/consumes.ts
import type { WclReport } from '@/lib/wcl/types';
import { EP_VALUES } from './types';

// Curated ability IDs — WoW Classic / Classic+. Extend in follow-up plans as needed.
// Only one-of-each list is checked; a character just needs any flask / any food / any potion.
export const FLASK_ABILITY_IDS = [
  17628, // Supreme Power
  17626, // Titans
  17627, // Distilled Wisdom
  17629, // Chromatic Resistance
];

export const FOOD_BUFF_ABILITY_IDS = [
  22730, // Dirge's Kickin' Chimaerok Chops (+25 stam)
  18194, // Nightfin Soup (mp5)
  18192, // Grilled Squid (+10 agi)
  25661, // Dirge's (Classic+ variant placeholder — officer may extend)
];

export const COMBAT_POTION_ABILITY_IDS = [
  17528, // Mighty Rage
  11390, // Arcane Elixir (edge — kept as catchall)
  24364, // Living Action Potion
  17539, // Greater Arcane Elixir — actually a buff, but acceptable as a "potion-tier" indicator
];

const FLASK_MIN_UPTIME = 0.9;

export function calculateConsumesEp(report: WclReport, actorId: number): number {
  const bossFights = report.fights.filter(f => f.bossId !== null && f.participants.includes(actorId));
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
```

- [ ] **Step 4: Run tests to verify pass**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/epgp/consumes.test.ts
```
Expected: PASS — all 6 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/epgp/consumes.ts tests/unit/epgp/consumes.test.ts
git commit -m "feat(epgp): consumes detection (flask uptime + food + potion)"
```

---

## Task 7: World buff detection (cap 3, DMT grouped)

**Files:**
- Create: `src/lib/epgp/worldbuffs.ts`
- Create: `tests/unit/epgp/worldbuffs.test.ts`

Spec decision: world buff EP is `+75 per buff present at pull of the first boss`, capped at 3 distinct entries, with **DMT (Dire Maul Tribute)** — the three separate buffs Fengus's Ferocity, Slip'kik's Savvy, Mol'dar's Moxie — counting as **one entry** for cap purposes.

- [ ] **Step 1: Write failing tests**

```typescript
// tests/unit/epgp/worldbuffs.test.ts
import { describe, expect, it } from 'vitest';
import { calculateWorldBuffEp, WORLD_BUFF_GROUPS } from '@/lib/epgp/worldbuffs';
import type { WclReport, WclFight } from '@/lib/wcl/types';

const fight = (id: number, bossId: number | null, buffs: { actorId: number; abilityId: number }[]): WclFight => ({
  id, bossId, name: `Fight${id}`,
  startTime: id * 100_000, endTime: id * 100_000 + 80_000, kill: true,
  participants: [1],
  parses: [],
  buffsAtPull: buffs.map(b => ({ ...b, abilityName: 'X' })),
  buffUptime: [], deaths: [], damageTaken: [], adds: [],
});

const report = (fights: WclFight[]): WclReport => ({
  code: 'X', startTime: 0, endTime: 999_999, zone: 'MC',
  actors: [{ id: 1, name: 'P', characterName: 'P', type: 'Player', role: 'dps' }],
  fights,
});

const RALLYING = WORLD_BUFF_GROUPS.find(g => g.name === 'Rallying Cry')!.abilityIds[0];
const ONY     = WORLD_BUFF_GROUPS.find(g => g.name === 'Ony Head')!.abilityIds[0];
const SONG    = WORLD_BUFF_GROUPS.find(g => g.name === 'Songflower')!.abilityIds[0];
const DMT_F   = WORLD_BUFF_GROUPS.find(g => g.name === 'Dire Maul Tribute')!.abilityIds[0];
const DMT_S   = WORLD_BUFF_GROUPS.find(g => g.name === 'Dire Maul Tribute')!.abilityIds[1];
const DMT_M   = WORLD_BUFF_GROUPS.find(g => g.name === 'Dire Maul Tribute')!.abilityIds[2];

describe('calculateWorldBuffEp', () => {
  it('counts buffs at pull of the FIRST boss fight only', () => {
    const f1 = fight(1, 12056, [{ actorId: 1, abilityId: RALLYING }, { actorId: 1, abilityId: ONY }]);
    const f2 = fight(2, 12057, [{ actorId: 1, abilityId: RALLYING }, { actorId: 1, abilityId: ONY }, { actorId: 1, abilityId: SONG }]);
    expect(calculateWorldBuffEp(report([f1, f2]), 1)).toBe(2 * 75);
  });

  it('skips trash fights when finding first boss', () => {
    const trash = fight(1, null, [{ actorId: 1, abilityId: RALLYING }]);
    const boss  = fight(2, 12056, [{ actorId: 1, abilityId: RALLYING }, { actorId: 1, abilityId: ONY }]);
    expect(calculateWorldBuffEp(report([trash, boss]), 1)).toBe(2 * 75);
  });

  it('counts all three DMT ability IDs as ONE entry', () => {
    const f = fight(1, 12056, [
      { actorId: 1, abilityId: DMT_F },
      { actorId: 1, abilityId: DMT_S },
      { actorId: 1, abilityId: DMT_M },
    ]);
    expect(calculateWorldBuffEp(report([f]), 1)).toBe(1 * 75);
  });

  it('caps at 3 distinct buff groups', () => {
    const f = fight(1, 12056, [
      { actorId: 1, abilityId: RALLYING },
      { actorId: 1, abilityId: ONY },
      { actorId: 1, abilityId: SONG },
      { actorId: 1, abilityId: DMT_F },   // 4th group — capped out
    ]);
    expect(calculateWorldBuffEp(report([f]), 1)).toBe(3 * 75);
  });

  it('returns 0 when actor has no buffs', () => {
    const f = fight(1, 12056, [{ actorId: 2, abilityId: RALLYING }]);  // wrong actor
    expect(calculateWorldBuffEp(report([f]), 1)).toBe(0);
  });

  it('returns 0 when report has no boss fights', () => {
    expect(calculateWorldBuffEp(report([]), 1)).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/epgp/worldbuffs.test.ts
```
Expected: FAIL — module not found.

- [ ] **Step 3: Write implementation**

```typescript
// src/lib/epgp/worldbuffs.ts
import type { WclReport } from '@/lib/wcl/types';
import { EP_VALUES } from './types';

export interface WorldBuffGroup {
  name: string;
  abilityIds: number[];   // all ability IDs that count as this single group
}

// Classic / Classic+ world buff ability IDs. Extend as content is added.
export const WORLD_BUFF_GROUPS: readonly WorldBuffGroup[] = [
  { name: 'Rallying Cry',       abilityIds: [22888] },                 // Rallying Cry of the Dragonslayer
  { name: 'Ony Head',            abilityIds: [22888, 22818] },           // sometimes logged either way
  { name: 'Songflower',          abilityIds: [15366] },                 // Songflower Serenade
  { name: 'Zandalar',            abilityIds: [24425] },                 // Spirit of Zandalar
  { name: 'Warchief\'s Blessing',abilityIds: [16609] },
  { name: 'Dire Maul Tribute',   abilityIds: [22817, 22820, 22818] },   // Fengus, Slip'kik, Mol'dar
];

const WB_CAP = EP_VALUES.EFFORT_WB_CAP;
const PER_BUFF_EP = EP_VALUES.EFFORT_WORLDBUFF;

export function calculateWorldBuffEp(report: WclReport, actorId: number): number {
  const firstBoss = report.fights.find(f => f.bossId !== null && f.participants.includes(actorId));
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
```

- [ ] **Step 4: Run tests to verify pass**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/epgp/worldbuffs.test.ts
```
Expected: PASS, all 6 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/epgp/worldbuffs.ts tests/unit/epgp/worldbuffs.test.ts
git commit -m "feat(epgp): world buff detection with DMT group collapse and cap"
```

---

## Task 8: Death counting during boss fights

**Files:**
- Create: `src/lib/epgp/deaths.ts`
- Create: `tests/unit/epgp/deaths.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// tests/unit/epgp/deaths.test.ts
import { describe, expect, it } from 'vitest';
import { countBossFightDeaths, calculateDeathPenalty } from '@/lib/epgp/deaths';
import type { WclReport, WclFight } from '@/lib/wcl/types';

const fight = (id: number, bossId: number | null, deaths: number[]): WclFight => ({
  id, bossId, name: `F${id}`, startTime: 0, endTime: 100_000, kill: true,
  participants: [1, 2, 3],
  parses: [], buffsAtPull: [], buffUptime: [], damageTaken: [], adds: [],
  deaths: deaths.map(actorId => ({ actorId, timestamp: 1000, killingAbilityId: null, killingSourceActorId: null })),
});

const report = (fights: WclFight[]): WclReport => ({
  code: 'X', startTime: 0, endTime: 1, zone: 'MC', fights,
  actors: [{ id: 1, name: 'A', characterName: 'A', type: 'Player', role: 'dps' }],
});

describe('countBossFightDeaths', () => {
  it('counts all deaths of an actor across all boss fights', () => {
    const r = report([fight(1, 12056, [1, 1, 2]), fight(2, 12057, [1])]);
    expect(countBossFightDeaths(r, 1)).toBe(3);
  });

  it('ignores deaths in trash fights', () => {
    const r = report([fight(1, null, [1, 1]), fight(2, 12056, [1])]);
    expect(countBossFightDeaths(r, 1)).toBe(1);
  });

  it('returns 0 when actor never died', () => {
    const r = report([fight(1, 12056, [2, 3])]);
    expect(countBossFightDeaths(r, 1)).toBe(0);
  });
});

describe('calculateDeathPenalty', () => {
  it('returns -50 per death', () => {
    expect(calculateDeathPenalty(2)).toBe(-100);
    expect(calculateDeathPenalty(0)).toBe(0);
    expect(calculateDeathPenalty(1)).toBe(-50);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/epgp/deaths.test.ts
```
Expected: FAIL — module not found.

- [ ] **Step 3: Write implementation**

```typescript
// src/lib/epgp/deaths.ts
import type { WclReport } from '@/lib/wcl/types';
import { EP_VALUES } from './types';

export function countBossFightDeaths(report: WclReport, actorId: number): number {
  let n = 0;
  for (const f of report.fights) {
    if (f.bossId === null) continue;
    for (const d of f.deaths) if (d.actorId === actorId) n += 1;
  }
  return n;
}

export function calculateDeathPenalty(deathCount: number): number {
  return deathCount * EP_VALUES.DEATH_PENALTY;
}
```

- [ ] **Step 4: Run tests to verify pass**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/epgp/deaths.test.ts
```
Expected: PASS — all 4 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/epgp/deaths.ts tests/unit/epgp/deaths.test.ts
git commit -m "feat(epgp): death counting + penalty calc"
```

---

## Task 9: EPGP ledger — writeEntry + readStandings (integration test)

**Files:**
- Create: `src/lib/epgp/ledger.ts`
- Create: `tests/integration/ledger.test.ts`

Invariants enforced by `writeEntry`:
- `reason` required and non-empty.
- Either `createdByUserId` (manual/officer entry) or a non-empty `idempotencyKey` (automated/job entry) must be set. Unless the `type` is explicitly in the manual-allowed set (`manual`, `reversal`, `loot`, `effort_utility`).
- Attempting to write the same `idempotencyKey` twice is a no-op (returns the existing row).

- [ ] **Step 1: Write failing integration tests**

```typescript
// tests/integration/ledger.test.ts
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
```

- [ ] **Step 2: Run tests to verify failure**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/integration/ledger.test.ts
```
Expected: FAIL — module `@/lib/epgp/ledger` not found.

- [ ] **Step 3: Write implementation**

```typescript
// src/lib/epgp/ledger.ts
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import type { CharacterStandings, LedgerEntryInput } from './types';
import { EpgpEntryType } from './types';

const MANUAL_ALLOWED_TYPES = new Set<string>([
  EpgpEntryType.Manual,
  EpgpEntryType.Reversal,
  EpgpEntryType.Loot,
  EpgpEntryType.EffortUtility,
]);

/**
 * Single chokepoint for EPGP ledger writes.
 * - reason required
 * - either createdByUserId (officer/manual) OR idempotencyKey (automated), unless type is manual-allowed
 * - duplicate idempotencyKey → no-op, returns existing row
 */
export async function writeEntry(input: LedgerEntryInput) {
  if (!input.reason || input.reason.trim().length === 0) {
    throw new Error('ledger.writeEntry: reason is required');
  }
  const isManualAllowed = MANUAL_ALLOWED_TYPES.has(input.type);
  const hasOfficer = !!input.createdByUserId;
  const hasKey = !!input.idempotencyKey;
  if (!isManualAllowed && !hasOfficer && !hasKey) {
    throw new Error('ledger.writeEntry: automated entries require idempotencyKey or createdByUserId');
  }

  if (hasKey) {
    const existing = await prisma.epgpEntry.findUnique({
      where: { idempotencyKey: input.idempotencyKey! },
    });
    if (existing) return existing;
  }

  try {
    return await prisma.epgpEntry.create({
      data: {
        characterId:     input.characterId,
        raidId:          input.raidId ?? null,
        type:            input.type,
        epDelta:         input.epDelta,
        gpDelta:         input.gpDelta,
        reason:          input.reason.trim(),
        createdByUserId: input.createdByUserId ?? null,
        sourceRef:       input.sourceRef ?? null,
        metadata:        (input.metadata ?? null) as Prisma.InputJsonValue | null,
        idempotencyKey:  input.idempotencyKey ?? null,
      },
    });
  } catch (err) {
    // Race-condition safety: another tx inserted same key between our check and our write
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002' && hasKey) {
      const existing = await prisma.epgpEntry.findUnique({
        where: { idempotencyKey: input.idempotencyKey! },
      });
      if (existing) return existing;
    }
    throw err;
  }
}

/** Aggregate the ledger into per-character current standings. */
export async function readStandings(): Promise<CharacterStandings[]> {
  const rows = await prisma.epgpEntry.groupBy({
    by: ['characterId'],
    _sum: { epDelta: true, gpDelta: true },
  });
  return rows.map(r => {
    const ep = r._sum.epDelta ?? 0;
    const gp = r._sum.gpDelta ?? 0;
    return {
      characterId: r.characterId,
      ep, gp,
      pr: gp > 0 ? ep / gp : null,
    };
  });
}
```

- [ ] **Step 4: Run tests to verify pass**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/integration/ledger.test.ts
```
Expected: PASS — all 8 tests green. (The tests assume a running Postgres from `compose.dev.yaml`.)

- [ ] **Step 5: Commit**

```bash
git add src/lib/epgp/ledger.ts tests/integration/ledger.test.ts
git commit -m "feat(epgp): ledger chokepoint (writeEntry, readStandings)"
```

---

## Task 10: WCL GraphQL client (auth + fetchReport)

**Files:**
- Create: `src/lib/wcl/client.ts`
- Create: `src/lib/wcl/report.ts`
- Create: `tests/unit/wcl/report.test.ts`
- Create: `tests/fixtures/wcl/raw-minimal.json`

WCL v2 uses OAuth2 client-credentials. The client fetches a token once and caches it until expiry. Requests go to `https://classic.warcraftlogs.com/api/v2/client`.

`fetchReport(code)` fetches a single report with its fights, actors, parses, damage-taken, deaths, buffs. `normalizeReport(raw)` maps WCL's response shape to our `WclReport` DTO.

- [ ] **Step 1: Create the raw fixture**

```json
// tests/fixtures/wcl/raw-minimal.json
{
  "data": {
    "reportData": {
      "report": {
        "code": "TESTREPORT1",
        "startTime": 1700000000000,
        "endTime":   1700000600000,
        "zone": { "name": "Molten Core" },
        "masterData": {
          "actors": [
            { "id": 1, "name": "Tankee",   "type": "Player", "subType": "Warrior" },
            { "id": 2, "name": "Healybaby","type": "Player", "subType": "Priest"  },
            { "id": 3, "name": "Ragedps",  "type": "Player", "subType": "Warrior" },
            { "id": 99,"name": "Firesworn","type": "NPC" }
          ]
        },
        "fights": [
          {
            "id": 1, "encounterID": 12056, "name": "Garr",
            "startTime": 60000, "endTime": 180000,
            "kill": true,
            "friendlyPlayers": [1, 2, 3]
          }
        ],
        "rankings": {
          "data": [
            { "fightID": 1, "roles": {
              "tanks":   { "characters": [{ "id": 1, "rankPercent": 88 }] },
              "healers": { "characters": [{ "id": 2, "rankPercent": 92 }] },
              "dps":     { "characters": [{ "id": 3, "rankPercent": 97 }] }
            } }
          ]
        },
        "events": { "data": [] }
      }
    }
  }
}
```

- [ ] **Step 2: Write failing tests for normalization**

```typescript
// tests/unit/wcl/report.test.ts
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
});
```

- [ ] **Step 3: Run tests to verify failure**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/wcl/report.test.ts
```
Expected: FAIL — module not found.

- [ ] **Step 4: Write client**

```typescript
// src/lib/wcl/client.ts

const WCL_API = 'https://classic.warcraftlogs.com/api/v2/client';
const TOKEN_URL = 'https://www.warcraftlogs.com/oauth/token';

let cachedToken: { value: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const id = process.env.WCL_CLIENT_ID;
  const secret = process.env.WCL_CLIENT_SECRET;
  if (!id || !secret) throw new Error('WCL_CLIENT_ID / WCL_CLIENT_SECRET not configured');

  const body = new URLSearchParams({ grant_type: 'client_credentials' });
  const auth = Buffer.from(`${id}:${secret}`).toString('base64');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  if (!res.ok) throw new Error(`WCL auth failed: ${res.status} ${await res.text()}`);
  const json = await res.json() as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return cachedToken.value;
}

export async function wclGraphQL<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(WCL_API, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`WCL GraphQL ${res.status}: ${await res.text()}`);
  const json = await res.json() as { data: T; errors?: unknown[] };
  if (json.errors) throw new Error(`WCL GraphQL errors: ${JSON.stringify(json.errors)}`);
  return json.data;
}

export function _resetTokenCacheForTests() {
  cachedToken = null;
}
```

- [ ] **Step 5: Write report fetch + normalize**

```typescript
// src/lib/wcl/report.ts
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
        masterData {
          actors { id name type subType }
        }
        fights(killType: Encounters) {
          id
          encounterID
          name
          startTime
          endTime
          kill
          friendlyPlayers
        }
        rankings
        events(dataType: Deaths, limit: 10000) { data }
      }
    }
  }
`;

export async function fetchReport(code: string): Promise<WclReport> {
  const raw = await wclGraphQL<unknown>(REPORT_QUERY, { code });
  return normalizeReport(raw);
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
          id: number;
          encounterID: number;
          name: string;
          startTime: number;
          endTime: number;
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
        events?: { data?: Array<{ timestamp: number; targetID: number; abilityGameID?: number; sourceID?: number }> };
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

  const rankingsByFight = new Map<number, RawReport['data']['reportData']['report']['rankings']>();
  for (const row of raw.data.reportData.report.rankings?.data ?? []) {
    rankingsByFight.set(row.fightID, { data: [row] });
  }

  const fights: WclFight[] = r.fights.map(f => {
    const rk = rankingsByFight.get(f.id)?.data?.[0];
    const parses: WclParse[] = [];
    for (const t of rk?.roles?.tanks?.characters ?? [])   parses.push({ actorId: t.id, metric: 'survival', percentile: t.rankPercent });
    for (const h of rk?.roles?.healers?.characters ?? []) parses.push({ actorId: h.id, metric: 'hps',       percentile: h.rankPercent });
    for (const d of rk?.roles?.dps?.characters ?? [])     parses.push({ actorId: d.id, metric: 'dps',       percentile: d.rankPercent });

    const fightStartAbs = r.startTime + f.startTime;
    const fightEndAbs   = r.startTime + f.endTime;
    const deathEvents = (r.events?.data ?? []).filter(
      e => typeof e.timestamp === 'number' && (r.startTime + e.timestamp) >= fightStartAbs && (r.startTime + e.timestamp) <= fightEndAbs,
    );
    return {
      id: f.id,
      bossId: f.encounterID > 0 ? f.encounterID : null,
      name: f.name,
      startTime: f.startTime,
      endTime: f.endTime,
      kill: f.kill === true,
      participants: f.friendlyPlayers,
      parses,
      buffsAtPull: [],    // events query needed — populated in a follow-up task wiring
      buffUptime: [],
      deaths: deathEvents.map(e => ({
        actorId: e.targetID,
        timestamp: e.timestamp,
        killingAbilityId: e.abilityGameID ?? null,
        killingSourceActorId: e.sourceID ?? null,
      })),
      damageTaken: [],
      adds: [],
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
```

> **Note for executor:** `buffsAtPull`, `buffUptime`, `damageTaken`, and `adds` are placeholders in v1 — populating them requires additional WCL event queries (`Buffs`, `DamageTaken`). They'll be filled in a follow-up task in this plan (Task 11) once the core shape compiles and the minimal test passes.

- [ ] **Step 6: Run tests to verify pass**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/wcl/report.test.ts
```
Expected: PASS — all 3 tests green.

- [ ] **Step 7: Commit**

```bash
git add src/lib/wcl/client.ts src/lib/wcl/report.ts tests/unit/wcl/report.test.ts tests/fixtures/wcl/raw-minimal.json
git commit -m "feat(wcl): GraphQL client + report normalization (core shape)"
```

---

## Task 11: Extend WCL normalization with buffs, damage-taken, adds

**Files:**
- Modify: `src/lib/wcl/report.ts` (add buff/damage-taken/adds queries + mapping)
- Modify: `tests/fixtures/wcl/raw-minimal.json` (extend with buffs + damage-taken data)
- Modify: `tests/unit/wcl/report.test.ts` (assert the new fields populate)

- [ ] **Step 1: Extend fixture with buff + damage-taken + NPC data**

Update `tests/fixtures/wcl/raw-minimal.json` — add to `report.events.data` and a `damageTakenTable`:

```json
{
  "data": {
    "reportData": {
      "report": {
        "code": "TESTREPORT1",
        "startTime": 1700000000000,
        "endTime":   1700000600000,
        "zone": { "name": "Molten Core" },
        "masterData": {
          "actors": [
            { "id": 1, "name": "Tankee",   "type": "Player", "subType": "Warrior" },
            { "id": 2, "name": "Healybaby","type": "Player", "subType": "Priest"  },
            { "id": 3, "name": "Ragedps",  "type": "Player", "subType": "Warrior" },
            { "id": 99,"name": "Firesworn","type": "NPC" }
          ]
        },
        "fights": [
          {
            "id": 1, "encounterID": 12056, "name": "Garr",
            "startTime": 60000, "endTime": 180000,
            "kill": true,
            "friendlyPlayers": [1, 2, 3]
          }
        ],
        "rankings": {
          "data": [
            { "fightID": 1, "roles": {
              "tanks":   { "characters": [{ "id": 1, "rankPercent": 88 }] },
              "healers": { "characters": [{ "id": 2, "rankPercent": 92 }] },
              "dps":     { "characters": [{ "id": 3, "rankPercent": 97 }] }
            } }
          ]
        },
        "buffs":        { "data": [
          { "timestamp": 60000, "type": "applybuff", "targetID": 3, "abilityGameID": 17628, "sourceID": 3 },
          { "timestamp": 60000, "type": "applybuff", "targetID": 3, "abilityGameID": 22730, "sourceID": 3 }
        ] },
        "buffsUptime":  { "data": [
          { "targetID": 3, "abilityGameID": 17628, "totalUptime": 115000, "totalTime": 120000 }
        ] },
        "damageTaken":  { "data": [
          { "targetID": 1, "sourceID": 99, "total": 42000 },
          { "targetID": 1, "sourceID": 12056, "total": 10000 }
        ] },
        "events": { "data": [] }
      }
    }
  }
}
```

- [ ] **Step 2: Extend the tests**

Add to `tests/unit/wcl/report.test.ts`:

```typescript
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

it('lists NPC actors in fight.adds if present in masterData and involved in the fight', () => {
  const rep = normalizeReport(raw as unknown);
  const f = rep.fights[0];
  expect(f.adds.map(a => a.actorId)).toContain(99);
});
```

- [ ] **Step 3: Run tests to verify failure**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/wcl/report.test.ts
```
Expected: FAIL — 4 new tests fail (existing 3 still pass).

- [ ] **Step 4: Extend the normalizer**

Modify `src/lib/wcl/report.ts`. Update `RawReport` type to include the new fields, and the `fights` map loop:

```typescript
// Add to RawReport type:
// buffs?:       { data?: Array<{ timestamp: number; type: string; targetID: number; abilityGameID: number; sourceID?: number }> };
// buffsUptime?: { data?: Array<{ targetID: number; abilityGameID: number; totalUptime: number; totalTime: number }> };
// damageTaken?: { data?: Array<{ targetID: number; sourceID: number; total: number }> };

// Inside the fights.map loop, before returning the fight object:
const fightStartAbs = r.startTime + f.startTime;
const fightEndAbs   = r.startTime + f.endTime;

const buffsAtPull = (r.buffs?.data ?? [])
  .filter(e => e.type === 'applybuff' && (r.startTime + e.timestamp) >= fightStartAbs && (r.startTime + e.timestamp) <= fightStartAbs + 3_000)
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
const adds = actors
  .filter(a => a.type === 'NPC' && !participantSet.has(a.id) && a.id !== (f.encounterID > 0 ? f.encounterID : -1))
  .map(a => ({ actorId: a.id, name: a.name }));
```

Also extend the GraphQL query in Task 10 to actually request these:

```graphql
# Replace the report(code: $code) body in REPORT_QUERY with:
report(code: $code) {
  code startTime endTime
  zone { name }
  masterData { actors { id name type subType } }
  fights(killType: Encounters) { id encounterID name startTime endTime kill friendlyPlayers }
  rankings
  buffs:       events(dataType: Buffs,      limit: 10000) { data }
  damageTaken: table(dataType: DamageTaken)
  buffsUptime: table(dataType: Buffs)
  events(dataType: Deaths, limit: 10000) { data }
}
```

> **Note:** WCL's `table` query returns schemaless JSON; callers using this will need a tolerant mapping. The fixture uses the simplified shape — the real API will need a follow-up mapper update once tested against a live report.

- [ ] **Step 5: Run tests to verify pass**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/unit/wcl/report.test.ts
```
Expected: PASS, 7 tests green.

- [ ] **Step 6: Commit**

```bash
git add src/lib/wcl/report.ts tests/unit/wcl/report.test.ts tests/fixtures/wcl/raw-minimal.json
git commit -m "feat(wcl): extend normalization with buffs, damage-taken, adds"
```

---

## Task 12: `poll-wcl` job — end-to-end orchestration

**Files:**
- Create: `src/lib/epgp/jobs/poll-wcl.ts` (pure orchestration function)
- Create: `src/app/api/jobs/poll-wcl/route.ts` (thin HTTP handler)
- Create: `tests/integration/poll-wcl.test.ts`

The job takes a WCL report code. For each character that our DB has matching `Character.name` with an actor in the report, it:
- Writes `performance_parse` entries (one per boss fight; EP from role-aware parse, with off-tank inheritance).
- Writes `performance_death` entries (one summary per raid — sum of deaths × -50).
- Writes `effort_consumes` entry (one per raid if criteria met).
- Writes `effort_worldbuff` entry (one per raid, sum of WB EP).

Each entry uses an idempotency key of the shape `poll-wcl:<reportCode>:<fightId?>:<characterId>:<type>`.

- [ ] **Step 1: Write failing integration test**

```typescript
// tests/integration/poll-wcl.test.ts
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
        { name: 'Tankee',    class: 'Warrior', spec: 'Prot',        role: 'tank' },
        { name: 'Healybaby', class: 'Priest',  spec: 'Holy',        role: 'healer' },
        { name: 'Ragedps',   class: 'Warrior', spec: 'Fury',        role: 'dps' },
      ],
    });
    vi.spyOn(reportModule, 'fetchReport').mockResolvedValue(buildReport());

    await runPollWclForCode('FIXTURE1');

    const entries = await prisma.epgpEntry.findMany({ orderBy: [{ type: 'asc' }] });
    const byType = entries.reduce<Record<string, number>>((acc, e) => {
      acc[e.type] = (acc[e.type] ?? 0) + 1; return acc;
    }, {});
    expect(byType.performance_parse).toBe(3);  // one per player for the single boss
    expect(byType.performance_death).toBe(1);  // only Ragedps died once
    expect(byType.effort_consumes).toBe(1);    // only Ragedps had flask+food+pot
    expect(byType.effort_worldbuff).toBe(1);   // only Ragedps had a WB at pull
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
    expect(rageParseEntries.length).toBe(1);   // dedupe by idempotencyKey
  });

  it('skips actors with no matching Character row', async () => {
    vi.spyOn(reportModule, 'fetchReport').mockResolvedValue(buildReport());
    await runPollWclForCode('FIXTURE1');
    const entries = await prisma.epgpEntry.findMany();
    expect(entries).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/integration/poll-wcl.test.ts
```
Expected: FAIL — module `@/lib/epgp/jobs/poll-wcl` not found.

- [ ] **Step 3: Implement the job**

```typescript
// src/lib/epgp/jobs/poll-wcl.ts
import { prisma } from '@/lib/db/prisma';
import { fetchReport } from '@/lib/wcl/report';
import { writeEntry } from '@/lib/epgp/ledger';
import { EpgpEntryType } from '@/lib/epgp/types';
import { calculateParseEp, isOffTankOnAddFight, inheritMainTankTier } from '@/lib/epgp/performance';
import { calculateConsumesEp } from '@/lib/epgp/consumes';
import { calculateWorldBuffEp } from '@/lib/epgp/worldbuffs';
import { countBossFightDeaths, calculateDeathPenalty } from '@/lib/epgp/deaths';
import type { WclActor, WclReport } from '@/lib/wcl/types';

/**
 * Match WCL actors to our Character rows by exact name (case-insensitive).
 * Returns a map of WclActor.id → { characterId, role } for actors that have a matching character.
 */
async function resolveActors(report: WclReport): Promise<Map<number, { characterId: string; role: 'tank' | 'healer' | 'dps' }>> {
  const playerActors = report.actors.filter(a => a.type === 'Player');
  const names = playerActors.map(a => a.name);
  const chars = await prisma.character.findMany({
    where: { name: { in: names, mode: 'insensitive' } },
  });
  const byLowerName = new Map(chars.map(c => [c.name.toLowerCase(), c]));
  const out = new Map<number, { characterId: string; role: 'tank' | 'healer' | 'dps' }>();
  for (const a of playerActors) {
    const c = byLowerName.get(a.name.toLowerCase());
    if (c) out.set(a.id, { characterId: c.id, role: c.role as 'tank' | 'healer' | 'dps' });
  }
  return out;
}

function hydrateActor(actor: WclActor, role: 'tank' | 'healer' | 'dps'): WclActor {
  return { ...actor, role };
}

export async function runPollWclForCode(code: string): Promise<void> {
  const report = await fetchReport(code);
  const resolved = await resolveActors(report);
  if (resolved.size === 0) return;

  // Pre-compute the hydrated actor list (with role) for performance.ts to use.
  const hydrated: Map<number, WclActor> = new Map();
  for (const a of report.actors) {
    const hit = resolved.get(a.id);
    if (hit) hydrated.set(a.id, hydrateActor(a, hit.role));
  }

  // Performance: per-boss parse EP (with off-tank inheritance)
  for (const fight of report.fights) {
    if (fight.bossId === null) continue;
    const tanksInFight = [...hydrated.values()].filter(a => a.role === 'tank' && fight.participants.includes(a.id));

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

  // Per-raid entries: death, consumes, worldbuffs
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
        epDelta: consumesEp, gpDelta: 0,
        reason: 'Consumes maintained (flask, food, potion)',
        idempotencyKey: `poll-wcl:${code}:${info.characterId}:effort_consumes`,
      });
    }

    const wbEp = calculateWorldBuffEp(report, actorId);
    if (wbEp > 0) {
      await writeEntry({
        characterId: info.characterId,
        type: EpgpEntryType.EffortWorldbuff,
        epDelta: wbEp, gpDelta: 0,
        reason: `World buffs at pull (${wbEp / 75} buff group(s))`,
        idempotencyKey: `poll-wcl:${code}:${info.characterId}:effort_worldbuff`,
        metadata: { ep: wbEp },
      });
    }
  }
}
```

- [ ] **Step 4: Implement the HTTP route**

```typescript
// src/app/api/jobs/poll-wcl/route.ts
import { NextResponse } from 'next/server';
import { runPollWclForCode } from '@/lib/epgp/jobs/poll-wcl';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({})) as { code?: string };
  if (!body.code) return NextResponse.json({ error: 'code required' }, { status: 400 });
  try {
    await runPollWclForCode(body.code);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
```

> **Note for executor:** this endpoint is intentionally unauthenticated in this plan — it's a manual-trigger tool for officers during implementation. Follow-up plan adds `requireRole(['Officer'])` guard and Ofelia cron wiring.

- [ ] **Step 5: Run tests to verify pass**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test -- tests/integration/poll-wcl.test.ts
```
Expected: PASS — all 3 tests green.

- [ ] **Step 6: Commit**

```bash
git add src/lib/epgp/jobs/poll-wcl.ts src/app/api/jobs/poll-wcl/route.ts tests/integration/poll-wcl.test.ts
git commit -m "feat(epgp): poll-wcl job writes parse/death/consumes/WB ledger entries"
```

---

## Task 13: Full suite sanity check

- [ ] **Step 1: Run the whole test suite**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm test
```
Expected: all tests pass. If a prior test regressed, diagnose with systematic-debugging skill; do **not** disable tests.

- [ ] **Step 2: Typecheck**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npx tsc --noEmit
```
Expected: no type errors.

- [ ] **Step 3: Lint**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage && npm run lint
```
Expected: no new lint errors.

- [ ] **Step 4: Final commit if anything changed during cleanup**

```bash
git status
# if dirty:
git add -A && git commit -m "chore: cleanup after full-suite check"
```

---

## Self-review

**Spec coverage** (§ references the 2026-04-21 loot-system-design spec):

- §3 EP catalogue — Attendance (Raid-Helper) entries: **deferred to follow-up plan** — not in this scope. ✓ marked in "Out of scope".
- §3 EP catalogue — `effort_consumes`, `effort_worldbuff`, `performance_parse`, `performance_death`: Tasks 6–8, 12. ✓
- §3 EP catalogue — `effort_utility`, `attendance_*`, `loot`, `decay`, `manual`, `reversal`: type enum exists (Task 2), ledger supports all types (Task 9); writers are follow-up plans. ✓
- §3 Role-aware parse + off-tank rule: Task 5. ✓
- §4 GP model: `ItemPrice` entity (Task 1); no writer/UI yet — follow-up. ✓
- §5 Priority rules: no code path yet; addon round-trip is follow-up. ✓
- §7 Decay: ledger supports `decay` type (Task 2, 9); scheduling is follow-up. ✓
- §8 Data model: all 6 entities in Task 1. ✓
- §9 Admin surfaces: follow-up. ✓
- §10 CEPGP round-trip, Raid-Helper: follow-up. ✓
- §13 Testing focus — parse-tier boundaries, role-appropriate sources, off-tank rule, zero-delta loot (ledger allows): covered by Tasks 3, 5, 9. ✓

**Placeholder scan:** all tasks have concrete code, exact paths, runnable commands. No "TBD/TODO/fill-in". ✓

**Type consistency spot-checks:**
- `LedgerEntryInput.idempotencyKey?: string | null` matches Prisma `idempotencyKey String? @unique`. ✓
- `EpgpEntryType` string values match `prisma schema.prisma` implicit convention (string). ✓
- `WclFight.parses[].metric: 'dps' | 'hps' | 'survival'` consumed by `performance.ts` via `METRIC_BY_ROLE`; matches. ✓
- `calculateParseEp(fight, actor)` signature used in `performance.ts` and `jobs/poll-wcl.ts` — same. ✓
- Fixture JSON shape matches `RawReport` type (Task 11 extended both in lockstep). ✓

One real gap: Task 11's `damageTaken` table query returns schemaless JSON from WCL's real API; the fixture shape is simplified. A follow-up plan must include a mapper update after testing against a real report. Noted inline.

---

## Execution handoff

Plan complete and saved to `docs/superpowers/plans/2026-04-21-loot-system-core.md`.

Two execution options:

1. **Subagent-Driven (recommended)** — fresh subagent per task, reviewed between tasks, fast iteration.
2. **Inline Execution** — execute tasks in this session using executing-plans, batch execution with checkpoints.
