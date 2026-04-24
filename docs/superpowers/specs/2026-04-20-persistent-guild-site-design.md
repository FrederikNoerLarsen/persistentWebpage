# Persistent Guild Site — Design

**Status:** approved (brainstorming complete, pre-implementation)
**Date:** 2026-04-20
**Guild:** Persistent — Horde, EU, World of Warcraft Classic+ (anticipated)

## 1. Purpose

Build a self-hosted website serving two primary functions for the WoW guild **Persistent**:

1. **Recruitment** — public pages and an apply form for prospective members.
2. **EPGP loot system** — a web-based Effort Points / Gear Points score keeper, automated from WarcraftLogs (parses, attendance) and Raid-Helper (signups), kept in sync with the in-game EPGP addon.

The site is the **source of truth** for EPGP; the in-game addon is a client that imports the site's state.

## 2. Scope

### In scope
- Public pages: home, about/rules, progression, apply form, Discord invite.
- Discord OAuth for authentication; role-based access from the Persistent Discord server.
- Approved-members area: roster, EPGP standings, raid signups/history.
- Officers area: application review, member management, raid administration, EPGP manual adjustments, addon sync (import/export), site settings.
- Background automation: poll Raid-Helper for signups, poll WarcraftLogs for parses, weekly EPGP decay.
- Self-hosted deployment via Docker Compose on a Linux box.

### Out of scope
- Live in-raid loot bidding (the in-game EPGP addon handles this; site syncs post-raid).
- Native mobile app.
- Forum / comments / Discord chat mirror.
- Multi-guild support.
- Staging environment.

## 3. Architecture

### Deployment topology

```
Internet
   │
   ▼
┌──────────────┐   ┌─────────────────────────────────────┐
│   caddy      │──▶│   web  (Next.js, TypeScript)         │
│ reverse proxy│   │   - App Router pages                 │
│ auto HTTPS   │   │   - /api/* route handlers            │
└──────────────┘   │   - Auth.js (Discord OAuth)          │
                   │   - Prisma ORM                       │
                   └────────────────┬────────────────────┘
                                    │
                     ┌──────────────┼──────────────┐
                     ▼              ▼              ▼
              ┌──────────┐   ┌────────────┐   ┌──────────┐
              │  db      │   │ cron       │   │ backup   │
              │ Postgres │   │ (ofelia)   │   │ pg_dump  │
              │ volume   │   │ hits job   │   │ nightly  │
              │ mounted  │   │ endpoints  │   │ to volume│
              └──────────┘   └────────────┘   └──────────┘

External APIs (called from web service):
  - Discord OAuth + Guild Member API
  - WarcraftLogs v2 GraphQL API
  - Raid-Helper REST API
```

### Stack decisions

| Layer | Choice | Why |
|---|---|---|
| Language | TypeScript | Strong types across full stack; shared types web ↔ api. |
| Framework | Next.js (App Router) | One app serves pages + API; good Discord OAuth story. |
| Auth | Auth.js (NextAuth) + Discord provider | Handles sessions, CSRF, token refresh out of the box. |
| ORM | Prisma | Generates migrations and types from one schema. |
| DB | PostgreSQL | Robust, JSONB for flexible bits (application answers, audit diffs). |
| Reverse proxy | Caddy | Auto-managed Let's Encrypt certs with one config line. |
| Scheduler | ofelia sidecar container | Simple cron-in-Compose that curls `/api/jobs/*`. |
| Backups | pg_dump nightly into a mounted volume | Simple; offsite rsync is the operator's job. |
| Hosting | Self-hosted on user's Linux box | Per requirement. |

**Rationale for monolithic Next.js with scheduled API routes** (rather than a separate worker + queue): the job set is small (poll WCL, poll Raid-Helper, weekly decay, on-demand sync). Cron-triggered API routes keep the codebase unified, observable via HTTP logs, and cheap to debug. If background needs grow, migration to `pg-boss` (Postgres-backed queue) is the natural next step — no Redis.

## 4. Domain model

### Entities

- **User** — Discord identity. Fields: `discordId`, `displayName`, `avatarUrl`, `discordRoles[]`, `lastSeenAt`.
- **Character** — a raid-eligible WoW character. Fields: `name`, `class`, `spec`, `role`, `ownerUserId`, `isMain`, `active`.
- **Application** — apply-form submission. Fields: `applicantUserId`, `charName`, `class`, `spec`, `role`, `answers` (jsonb), `status` (`pending | accepted | rejected | trial`), `reviewerUserId`, `submittedAt`, `decidedAt`.
- **Raid** — a scheduled or completed raid. Fields: `date`, `zone`, `raidHelperEventId`, `wclReportCode`, `status` (`scheduled | locked | completed`).
- **RaidSignup** — a character's status for a raid. Fields: `raidId`, `characterId`, `status` (`signed | tentative | absent | bench_pugged | attended_end | no_show`), `source` (`raidhelper | wcl | manual`).
- **EpgpEntry** — the immutable ledger. Fields: `characterId`, `raidId?`, `type` (`attendance | performance | loot | decay | manual | reversal`), `epDelta`, `gpDelta`, `reason`, `createdByUserId?`, `sourceRef?`, `createdAt`.
- **WclReportCache** — raw WCL report JSON keyed by report code, with `fetchedAt`.
- **Setting** — key/value store for EP values, WCL guild id, Raid-Helper server id, Discord webhook URL, decay schedule, editable page content.
- **AuditLog** — actor, action, target type/id, diff (jsonb), timestamp.

### Why a ledger

Every EPGP change is an immutable `EpgpEntry`. Current standings are a view:

```sql
SELECT
  character_id,
  SUM(ep_delta) AS ep,
  SUM(gp_delta) AS gp,
  CASE WHEN SUM(gp_delta) > 0
       THEN SUM(ep_delta)::float / SUM(gp_delta)
       ELSE NULL END AS pr
FROM epgp_entry
GROUP BY character_id;
```

This gives free history, free audit trail, free reversals, and round-trips cleanly with the addon's export format.

**Corrections** use an offsetting "reversal" entry that references the original `sourceRef` — we never `UPDATE` or `DELETE` ledger rows.

**Minimum GP = 0** (per guild policy). When a character has `SUM(gp_delta) = 0`, PR is shown as `∞` (or `—`) in the UI rather than dividing by zero. This is handled in the standings view above.

## 5. Data flows

### Raid-Helper signups → attendance EP

```
ofelia (every 10 min) → POST /api/jobs/poll-raid-helper
  1. Fetch guild's Raid-Helper events.
  2. Upsert Raid + RaidSignup rows.
  3. If a Raid transitions to `completed` (time-based or officer action):
       For each RaidSignup in {signed, attended_end, bench_pugged}:
         Insert EpgpEntry(type=attendance, epDelta=+250, reason=...).
```

**Signup → character resolution:** Raid-Helper reports signups by Discord user. We resolve `User → Character` by selecting the user's `isMain = true` character for the EP award. An officer can override the character on the raid detail page (e.g., when a player raided on an alt). A user without a linked main character produces a warning in the admin dashboard — no silent drops.

Attendance rules (from guild policy):
- +250 EP for signing up (status `signed`)
- +250 EP additional for staying until the end of the raid (status `attended_end`)
- +250 EP if signed up but benched and the player pugged another raid instead (status `bench_pugged`)

### WCL reports → performance EP + end-of-raid attendance

```
ofelia (every 30 min) → POST /api/jobs/poll-wcl
  1. Fetch recent reports for the guild (WCL v2 GraphQL).
  2. For each new report:
       a. Link to a Raid (match by date/time; officer can re-link in /admin/raids).
       b. Cache raw JSON in WclReportCache.
       c. For each character present in the final boss fight:
            flip RaidSignup.status → `attended_end`
            (triggers the +250 EP attendance entry when raid completes).
       d. For each character on each boss kill:
            best parse percentile → EpgpEntry(type=performance, epDelta=<percentile>, reason=...).
```

Performance EP rule: **EP added = parse percentile** (e.g. a 95 parse = +95 EP).

### Weekly decay

```
ofelia (weekly, Sunday 04:00 local) → POST /api/jobs/weekly-decay
  Acquire advisory lock keyed on ISO week.
  For each active character:
    Insert EpgpEntry(type=decay,
                     epDelta = -FLOOR(current_ep * 0.10),
                     gpDelta = -FLOOR(current_gp * 0.10),
                     reason="Weekly decay 10%").
  Update Setting{key="last_decay_at"} = now.
```

Decay is idempotent — advisory lock + `last_decay_at` check prevents double-decay within a week.

### Loot (addon ↔ site)

- **In-raid:** officers use the in-game EPGP addon for bidding and loot awards (native UX, no network dependency).
- **Post-raid import:** officer pastes addon export into `/admin/sync/addon-import`. Parser computes the diff vs. current ledger state and produces `EpgpEntry(type=loot)` rows — **preview shown before apply**, officer confirms.
- **Pre-raid export:** `/admin/sync/addon-export` generates an addon-compatible import string from current standings. Officer pastes into the addon.

GP per item uses the **standard EPGP formula**:

```
GP = floor(ilvl_coefficient * 2^((ilvl - base_ilvl) / 26)) * slot_modifier
```

Kept addon-compatible so round-trips are numerically stable.

### Apply form

```
Visitor → /apply (Discord login required to submit)
  1. POST /api/applications with form payload (rate-limited: 1/24h per Discord id).
  2. Insert Application row (status=pending).
  3. Fire-and-forget: Discord webhook → officer channel with summary and link.
  4. Officers view /admin/applications, open detail, click Accept / Reject / Trial.
  5. Decision writes to AuditLog and updates Application.status.
  6. Applicant contact is manual via Discord by an officer after decision.
```

## 6. Site map & module layout

### Pages

**Public**
- `/` — home (identity, progression, recruitment status, recent highlights)
- `/apply` (Discord login required to submit)
- `/about` (rules, loot policy, raid schedule — Markdown, editable in admin)
- `/progression`
- `/login`, `/logout`

**Approved** (Discord role `Approved` or `Officer`)
- `/roster`
- `/epgp` (sortable standings with class/role filters)
- `/epgp/[characterId]` (character detail + ledger history)
- `/raids` (upcoming + past)
- `/raids/[id]` (signups, attendance, linked WCL report, loot awarded)

**Officer** (Discord role `Officer`)
- `/admin/applications`
- `/admin/members`
- `/admin/raids` (create/edit, force-link WCL, re-run attendance calc)
- `/admin/epgp` (manual adjustments with mandatory reason; audit log view)
- `/admin/sync/addon-import`, `/admin/sync/addon-export`
- `/admin/settings` (EP values, guild IDs, webhook URL, decay day/time, editable page content)

### Module layout

```
src/
├─ app/                       (Next.js App Router — thin pages)
├─ lib/
│  ├─ auth/                   (Auth.js config, role resolver, RBAC guards)
│  ├─ db/                     (Prisma client, typed query helpers)
│  ├─ epgp/
│  │   ├─ ledger.ts           (write entries, read standings — ALL EPGP writes go here)
│  │   ├─ decay.ts
│  │   ├─ attendance.ts
│  │   ├─ performance.ts
│  │   ├─ gp-formula.ts       (standard EPGP item GP calculation)
│  │   └─ addon-sync.ts       (parse & generate addon import/export strings)
│  ├─ wcl/                    (WCL GraphQL client + typed DTOs)
│  ├─ raidhelper/             (Raid-Helper REST client)
│  ├─ discord/                (webhook poster, guild role fetcher)
│  └─ jobs/                   (handlers for /api/jobs/* — orchestration only)
└─ components/                (React components)
```

Design intent:
- Each `lib/*` subdir has one purpose. `epgp/` is the loot-system brain; `wcl/` and `raidhelper/` are pure API clients with no domain knowledge; `jobs/` orchestrates them.
- External-API knowledge is contained to `wcl/`, `raidhelper/`, `discord/`; the rest of the code never calls fetch for those services directly.
- **All writes to EPGP go through `lib/epgp/ledger.ts`** — single chokepoint for audit logging and invariant enforcement (reason required, actor tracked).
- Pages are thin controllers — they call into `lib/*` and render. Heavy logic is testable without HTTP.

## 7. Security

### Authentication
- Auth.js with Discord provider. Scopes: `identify`, `guilds.members.read`.
- On login, fetch member's roles from the configured Persistent guild. Non-members are authenticated but role-less (can still apply).
- Roles refresh on every page load — revokes take effect immediately.

### Authorization
- Single `requireRole(roles)` helper used by every protected page and API route.
- App Router middleware enforces `/admin/*` → Officer, `/roster`, `/epgp`, `/raids` → Approved.
- API routes re-check server-side; never trust implicit client state.

### Secrets
- `.env` file (git-ignored), mounted into the `web` container.
- Required: `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_BOT_TOKEN`, `DISCORD_WEBHOOK_URL`, `WCL_CLIENT_ID`, `WCL_CLIENT_SECRET`, `RAID_HELPER_API_KEY`, `NEXTAUTH_SECRET`, `DATABASE_URL`.
- Secrets used only in server components / route handlers; never shipped to the client bundle.

### Apply-form abuse
- Discord login required to submit (largest filter).
- Per-user rate limit: 1 application / 24h / Discord id.
- Per-IP rate limit at Caddy on `/apply` (10 req/min).
- No captcha in v1; add Cloudflare Turnstile if abuse appears.

### Session hygiene
- Auth.js handles CSRF tokens.
- Cookies: `httpOnly`, `sameSite=lax`, `secure` in production.

## 8. External-API resilience

### WarcraftLogs (GraphQL v2)
- Rate limit ~300 req/hour. Track `rateLimitData` on every response; back off when remaining < 10%.
- Retry: 3 attempts with exponential backoff on 5xx and 429.
- `WclReportCache` table — never re-fetch a completed report.
- Poll job timeout 60s; partial progress is fine, next tick continues.
- WCL outage → poll job logs a warning and exits; site remains fully functional.

### Raid-Helper
- Unofficial API — assume shape may change.
- Fetch is best-effort; failure falls back to officer manual entry on the raid's admin page.
- Response cached with 5-min TTL.

### Discord
- Role-fetch wrapped in try/catch per request; failure degrades the session to "no roles" (public read-only) rather than failing the request.
- Webhook posts are fire-and-forget with one retry; failure is logged but does not block application submission.

## 9. Data integrity

- **Ledger invariants** (enforced in `lib/epgp/ledger.ts`): every entry requires a `reason` plus either `createdByUserId` (manual) or a `source` tag (job).
- **Idempotency**: attendance, performance, and decay jobs all check for existing entries keyed by `(raidId, characterId, type)` or by week-scoped keys before inserting. Re-running a job is safe.
- **Decay locking**: database advisory lock + `Setting{last_decay_at}` check prevents double-decay.
- **No mutations** on `EpgpEntry`. Corrections are `type=reversal` rows referencing the original via `sourceRef`.
- **Addon import preview** — officer sees exactly which ledger entries will be inserted and confirms before the write.
- **Audit log** — every officer-triggered change writes an `AuditLog` row.

## 10. Error UX

- 5xx pages show a generic error and a request id; the id is logged in the `web` container for correlation.
- 403 displays a "requires Officer/Approved role" message with a Discord invite link if the user has no roles.
- Form validation errors render inline, field-level.
- Long-running job endpoints return `{ queued: true }`; officers see last-run status on an `/admin` dashboard panel.

## 11. Testing strategy

### Unit tests (vitest)
- `epgp/gp-formula.ts` — item GP calculations across ilvls, slots, qualities.
- `epgp/addon-sync.ts` — round-trip parse/serialize equality on fixture strings.
- `epgp/performance.ts` — parse percentile → EP mapping.
- `epgp/decay.ts` — decay math and idempotency checks.
- `wcl/`, `raidhelper/` parsers — fixture JSON → typed DTO.

### Integration tests (vitest + testcontainers Postgres)
- Ledger reversal yields zero net EP/GP on the standings view.
- Attendance job is idempotent for a given raid.
- Weekly decay job is idempotent within an ISO week.
- Application lifecycle: submit → appears in admin list → accept → audit log rows correct.

### End-to-end tests (Playwright)
- Visitor: view `/`, submit `/apply` after mocked Discord login.
- Approved user: access `/roster`, `/epgp`; blocked from `/admin/*`.
- Officer: `/admin/applications` list → open → Accept.

### Not tested
- Real Discord / WCL / Raid-Helper calls (fixtures only — avoid flaky CI and rate-limit pain).
- Visual regression.

### Local dev ergonomics
- `npm run dev` spins up Postgres via Compose override, applies migrations, seeds test data (fake users per role, one pending application, ~10 characters with ledger history, a completed raid linked to a fixture WCL report).

## 12. Phased rollout

### Phase 1 — Foundation & apply form
1. Docker Compose stack (`web`, `db`, `caddy`, `cron`, `backup`) with HTTPS via Caddy.
2. Discord OAuth + role resolution + route guards.
3. Public pages `/`, `/about`, `/progression` (editable via `/admin/settings`).
4. Apply form + `/admin/applications` + Discord webhook notifications.
5. Basic roster: `/admin/members` CRUD + `/roster` display.

### Phase 2 — EPGP core (manual)
6. EPGP ledger, standings view, `/epgp`, `/epgp/[characterId]`.
7. Officer manual adjustment page + audit log view.
8. Addon import & export endpoints with preview-before-apply.
9. Weekly decay job.

### Phase 3 — Automation
10. Raid-Helper client + signup polling + attendance EP calc.
11. WCL client + report polling + performance EP calc + end-of-raid attendance flip.
12. `/raids` pages showing signups, attendance, linked reports.

### Phase 4 — Classic+ launch readiness
13. Zone/encounter ID configuration surface (easy to point at Classic+ when WCL adds support).
14. Content pass on `/` and `/about` for launch.
15. Backup verification drill (restore `pg_dump` to a test container and verify).

### Phase 4.5 — Polish (deferred, optional)
- Highlight kills feed on `/`.
- Loot-awarded history on `/raids/[id]`.
- Per-character mini PR chart over time.

## 13. Open items to confirm before / during implementation

- Domain name (not yet chosen).
- Final copy for `/` and `/about` (can be iterated post-launch).
- Exact WCL zone IDs for Classic+ (not known until WCL adds support; configurable per `settings`).
- Initial Discord webhook URL and Persistent Discord guild id (provided at deploy time).
