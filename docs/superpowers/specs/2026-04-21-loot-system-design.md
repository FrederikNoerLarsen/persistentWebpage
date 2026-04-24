# Loot System — Design

**Status:** approved (brainstorming complete, user waived review gate — implementation proceeding)
**Date:** 2026-04-21
**Guild:** Persistent — Horde, EU, WoW Classic+ (anticipated)
**Supersedes:** sections of `2026-04-20-persistent-guild-site-design.md` relating to EP values, GP formula, decay schedule, and EPGP entry types (see §11 for the delta).

## 1. Purpose

Define the exact EPGP reward structure, item pricing model, priority rules, and CEPGP round-trip behavior for Persistent. The v1 site calculates EP automatically from WarcraftLogs and Raid-Helper data, with officer-in-the-loop for interpretive calls.

## 2. Guiding principles

1. **Balanced three-column reward.** Attendance, performance, and effort contribute comparable EP over a typical raid week. No single column dominates.
2. **Penalties only for hurting the group, not yourself.** Dying to avoidable mechanics and dropping core class utility are penalized. Forgetting consumes or world buffs is silent — the missed bonus is its own cost.
3. **Automation with officers in the loop.** Raid-Helper and WCL drive the ledger; any interpretive call (death legitimacy, class utility gaps, off-spec discretion) is officer-reviewable.
4. **Full transparency.** Every EP/GP change is a ledger entry with a reason. Officer actions are audit-logged. Standings are visible to all approved members.

## 3. EP catalogue

| Category | Event | EP | Source |
|---|---|---|---|
| Attendance | Signed up before roster lock | `+100` | Raid-Helper |
| Attendance | Attended pull (invited at raid start) | `+250` | Raid-Helper / WCL |
| Attendance | Stayed to end of raid | `+250` | WCL (presence at final boss) |
| Attendance | Standby — online, ready to swap | `+250` | Officer / Raid-Helper |
| Effort | Consumes maintained through raid (flask up + food buff + potions used) | `+250` | WCL buff uptime |
| Effort | World buff present at pull of first boss | `+75` each (cap 3; DMT counts as 1) | WCL buff state |
| Effort | Class utility met baseline | `+250` | Officer (report card) |
| Performance | Parse tier reward, per boss | `0 / 10 / 25 / 50 / 100` at `<75 / 75 / 85 / 90 / 95+` percentile | WCL — role-aware |
| Penalty | Died during a boss fight | `-50` | WCL, officer-reversible |
| Penalty | Class utility egregiously missed | `-25` to `-75` | Officer (report card) |
| Discretionary | Officer award with mandatory reason | any | Officer |

### Forfeitures (no award instead of a subtraction)

- No-show after signup → forfeit attendance and stayed EP; flagged for officer review.
- Leave before raid end → forfeit stayed-to-end EP only.

### Role-aware parse sourcing

| Role | Percentile source |
|---|---|
| DPS | WCL DPS percentile |
| Healer | WCL **Effective HPS** percentile (overhealing excluded) |
| Tank | WCL survival percentile, else officer-set tier via report card |
| Off-tank on add fights | Inherits main tank's tier if no raider died to the adds they tanked (add deaths = 0) |

Off-tank detection rule (implemented in `lib/epgp/performance.ts`): character in tank role + took >50% of their damage from add X + no raider died to add X → inherit main tank tier. Officer can override per fight.

## 4. GP model

### Pricing workflow

- Officers price every item for a raid tier **before the tier opens**.
- Item list seeded from an offline dataset (Wowhead export for Classic; curated JSON for Classic+ as data becomes available).
- Prices are **locked for the duration of the tier** once the tier is opened.
- Mid-tier price edits are technically possible but gated behind a confirm dialog + mandatory reason + high-visibility audit entry.
- Same item in a future tier can have a different price (keyed by `(tierId, itemId)`).

### GP rules

- Every character starts with a **base GP of 100** so PR is defined from day one.
- **Mainspec loot:** charged the item's posted `mainspecGp`.
- **Off-spec loot:** always `0 GP`. Writes a zero-delta `type=loot` ledger entry for audit.
- **Tier tokens:** priced individually during the pre-tier pass. A Rogue's and a Warrior's T2.5 chest token can have different prices.
- **BoEs:** officer chooses per-drop — bid out at the posted price, or sent to the guild bank (no ledger entry; logged in raid history).

## 5. Priority rules

- **Mainspec always beats off-spec**, regardless of PR.
- Among mainspec bidders, highest `EP / GP` wins. Ties broken by officer call.
- Among off-spec bidders: default is **random /roll**. PR does not apply to off-spec — free gear shouldn't advantage the already-geared.
- **Officer override for off-role contributors:** if a player is regularly asked to fill an off-spec role (e.g. DPS warrior used as 3rd tank), officers can direct relevant off-spec gear to them without the roll. Logged to audit trail with reason.

## 6. Trials

- Trials earn full EP and GP from day one.
- Officers can flag specific items as `trialRestricted = true` on the tier pricing page.
- Restriction enforced both in the in-game addon (via exported CEPGP config) and re-checked server-side on award import.

## 7. Weekly decay

- **Schedule:** Wednesday 06:00 local (aligns with WoW reset day).
- **Rate:** 10% of current EP and GP.
- Applied as a `type=decay` ledger entry per character, not as destructive mutation.
- Idempotent: advisory lock keyed on ISO week + `Setting{last_decay_at}` check.

## 8. Data model

### New entities

```
Tier
  id
  name                       e.g. "Molten Core", "BWL", "Classic+ T1"
  openedAt
  closedAt?                  null while current tier is active
  createdAt

ItemPrice
  id
  tierId                     FK → Tier
  itemId                     Blizzard item ID (int)
  name                       cached for display
  ilvl, slot, quality        cached from dataset
  mainspecGp                 officer-set
  trialRestricted            bool
  notes?                     officer rationale
  updatedByUserId
  updatedAt

  @@unique(tierId, itemId)

Raid
  id
  date
  zone
  tierId?                    FK → Tier (which tier this raid belongs to)
  raidHelperEventId?
  wclReportCode?
  status                     scheduled | locked | completed
  createdAt

RaidSignup
  id
  raidId                     FK → Raid
  characterId                FK → Character
  status                     signed | tentative | absent | bench_pugged | attended_end | no_show
  source                     raidhelper | wcl | manual
  createdAt, updatedAt

  @@unique(raidId, characterId)

EpgpEntry
  id
  characterId                FK → Character
  raidId?                    FK → Raid (null for decay, manual awards, etc.)
  type                       (expanded enum — see below)
  epDelta, gpDelta
  reason                     required
  createdByUserId?           set for officer/manual entries
  sourceRef?                 links reversal to prior entry id
  createdAt
  metadata?                  Json (e.g. itemId for loot, percentile for parse)

  @@index(characterId)
  @@index(raidId)
  @@index(createdAt)

WclReportCache
  code                       @id (WCL report code)
  fetchedAt
  raw                        Json
```

### Expanded `EpgpEntry.type` enum

```
attendance_signup
attendance_pull
attendance_stayed
attendance_standby
effort_consumes
effort_worldbuff
effort_utility
performance_parse
performance_death
loot
decay
manual
reversal
```

This granularity lets the standings view group weekly EP by category for the `/epgp` page.

### Unchanged

`User`, `Character`, `Application`, `Setting`, `AuditLog` — as in the 2026-04-20 spec. `Character.isMain` stays on the schema but is not used by the reward system in v1 (alts deferred).

## 9. Admin surfaces (new)

- **`/admin/tiers`** — list tiers, create new tier, close tier.
- **`/admin/tiers/[id]/items`** — bulk pricing page. Keyboard-first: tab through items, type GP, toggle trial-restricted, save. Seeded from boss-loot dataset.
- **`/admin/raids/[id]/report-card`** — per-raid class utility report card. WCL-derived signals (shout uptime, Hunter's Mark uptime, curse latency, decurse counts, etc.) shown per character per boss. Officer applies effort_utility awards or penalties via one-click buttons.
- **`/admin/raids/[id]/deaths`** — list of auto-applied death penalties. Officer reverses with mandatory reason (writes `type=reversal` entry).
- **`/admin/epgp/offspec-award`** — officer-override off-spec flow for recognized off-role contributors. Bypasses /roll, writes zero-delta loot entry + audit log.

## 10. Integration with existing jobs

- **`poll-raid-helper`** writes `attendance_signup` on new signups; on raid completion, writes `attendance_pull`, `attendance_stayed`, and `attendance_standby` entries per-character, idempotently keyed on `(raidId, characterId, type)`.
- **`poll-wcl`** extracts per-raid and per-boss signals: flask/food/potion uptime, world buff state at first pull, role-aware parse percentile, death events per boss. Writes `effort_consumes`, `effort_worldbuff`, `performance_parse`, `performance_death` ledger entries idempotently.
- **`weekly-decay`** schedule: **Wednesday 06:00 local**. Rate 10%. Idempotent per ISO week.

### CEPGP round-trip

- **`/admin/sync/addon-export`** generates a CEPGP import string including: current EP/GP per character, per-item `mainspecGp` overrides for the active tier, `OSMultiplier = 0` (for free off-spec), and trial-restricted flags.
- **`/admin/sync/addon-import`** parses a CEPGP export, computes the diff vs. the ledger, and shows a preview. Officer confirms → `type=loot` entries written, including zero-delta entries for off-spec awards.

## 11. Revisions to the 2026-04-20 spec

This spec supersedes the following elements of the 2026-04-20 overall-site design:

- **Attendance EP values** — was `+250 / +250 / +250` (signup / attended_end / bench_pugged); now `+100 / +250 / +250 / +250` (signup / pull / stayed / standby).
- **GP formula** — was "standard EPGP ilvl formula" (`floor(ilvl_coefficient * 2^((ilvl - base_ilvl) / 26)) * slot_modifier`); now "officer-curated per-tier item prices" (no ilvl formula).
- **Decay schedule** — was Sunday 04:00 local; now Wednesday 06:00 local.
- **EpgpEntry.type enum** — expanded from `attendance | performance | loot | decay | manual | reversal` to the 13-value enum in §8.
- **Off-spec pricing** — previously 25% of mainspec; now 0 GP (free).

All other elements of the 2026-04-20 spec remain in force (stack, auth, deployment, security, testing strategy, Raid-Helper handling, WCL rate-limiting, etc.).

## 12. Out of scope for v1

- **Alts / multi-character pooling.** Each character stands alone. `Character.isMain` unused by reward system. Revisit after launch.
- **Automated class utility rubric per fight.** Report card is officer-curated from WCL raw data. No per-fight "expected class duty" config.
- **Historical re-pricing.** Once a tier closes, its item prices are frozen.
- **Mid-raid pricing changes.** Allowed but gated behind confirm + reason + audit.

## 13. Testing focus

On top of what the 2026-04-20 spec covers:

- Parse-tier boundary correctness (74 → 0, 75 → 10, 84 → 10, 85 → 25, 94 → 50, 95 → 100).
- Role-appropriate percentile source selection (DPS % for dps, Effective HPS % for healers, Survival % for tanks).
- Off-tank inheritance rule on add fights — fixture WCL data from a Garr-like encounter.
- Zero-delta ledger integrity for off-spec awards (history preserved, PR unchanged).
- CEPGP export string parses cleanly in a real CEPGP install with per-item overrides + trial flags + `OSMultiplier=0`.
- Idempotency of `performance_parse`, `effort_consumes`, `effort_worldbuff`, `performance_death` entries under re-run.

## 14. Typical weekly EP (illustrative)

A raider doing 2 nights × 6 bosses, all consumes, 2 WBs, class utility met, average 80 parse:

- Attendance: `(100 + 250 + 250) × 2 = 1200` (≈ 46%)
- Effort (consumes + WBs + utility): `(250 + 150 + 250) × 2 = 1300` (≈ 50%)
- Performance (parse tier @ 80 avg): `10 × 12 = 120` (≈ 5%)
- **Total: ~2620 EP/week**

Elite parse-chaser (95+ avg, otherwise identical): `Performance = 100 × 12 = 1200 EP`, total ≈ `3700 EP/week`. Parses become ≈ 32% of total.
