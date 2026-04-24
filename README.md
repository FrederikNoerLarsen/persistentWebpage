# persistentWebpage

Self-hosted website for the World of Warcraft guild **Persistent** (Horde, EU, Classic+).

Serves two purposes:

1. **Recruitment** — public pages (home, about, progression) and an application form.
2. **EPGP loot system** — web-based Effort Points / Gear Points tracker, automated from WarcraftLogs (parses, attendance), kept in sync with the in-game EPGP addon. The site is the source of truth; the addon is a client that imports state.

## Stack

- **Next.js 14** (App Router) + TypeScript
- **Auth.js v5** with Discord OAuth (roles mapped from the Persistent Discord server)
- **Prisma** + PostgreSQL
- **Caddy** for reverse proxy / auto-HTTPS
- **Ofelia** for scheduled jobs (WCL polling, EPGP decay)
- Deployed via Docker Compose on a single Linux host

## Status

- Phase 1 foundation (auth, apply form, admin review, roster) — shipped
- EPGP loot system core (WCL parse → point calculation) — shipped 2026-04-21
- Deferred: Raid-Helper sync, CEPGP addon import/export, admin UIs for ledger, weekly decay cron, `/epgp` page, alt handling

## Local development

```bash
cp .env.example .env            # fill in Discord OAuth + DB creds
npm install
docker compose -f compose.dev.yaml up -d   # Postgres only
npm run db:migrate
npm run seed
npm run dev                     # http://localhost:3000
```

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Next.js dev server |
| `npm run build` | Production build |
| `npm run test` | Vitest unit + integration |
| `npm run e2e` | Playwright end-to-end |
| `npm run db:migrate` | Apply Prisma migrations (dev) |
| `npm run db:deploy` | Apply migrations (prod) |
| `npm run db:studio` | Prisma Studio |
| `npm run seed` | Seed dev data |

## Deployment

`compose.yaml` brings up the full stack (web, Postgres, Caddy, Ofelia, backup). See `docs/superpowers/specs/` for architecture and design notes.

## License

ISC
