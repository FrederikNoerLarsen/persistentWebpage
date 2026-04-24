# Phase 1 — Foundation & Apply Form — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a working, self-hosted recruitment site for Persistent: Discord-authenticated, role-gated, with a public apply form feeding an officer review queue.

**Architecture:** Monolithic Next.js (App Router, TypeScript) app on a self-hosted Docker Compose stack (`web` + `db` + `caddy` + `ofelia` + `backup`). Auth.js handles Discord OAuth; Discord guild roles drive RBAC. Prisma + PostgreSQL for persistence. No background jobs used yet in Phase 1 — `ofelia` sidecar is installed but idle (wired up in Phase 3).

**Tech Stack:** TypeScript, Next.js 14+ (App Router), Auth.js (NextAuth) with Discord provider, Prisma, PostgreSQL 16, Caddy 2 (TLS), ofelia (cron), vitest (unit/integration), Playwright (E2E), Docker Compose.

**Spec reference:** `docs/superpowers/specs/2026-04-20-persistent-guild-site-design.md` — see §12 for the full four-phase rollout. Phases 2–4 (EPGP core, automation, Classic+ launch readiness) are documented in that spec and will get their own plans after Phase 1 ships.

---

## Phase 1 scope (from spec §12)

1. Docker Compose stack (`web`, `db`, `caddy`, `cron`, `backup`) with HTTPS.
2. Discord OAuth + role resolution + route guards.
3. Public pages: `/`, `/about`, `/progression` (editable via `/admin/settings`).
4. Apply form + `/admin/applications` + Discord webhook notifications.
5. Basic roster: `/admin/members` CRUD + `/roster` display.

## Out of scope for Phase 1

EPGP ledger, standings, addon sync, Raid-Helper integration, WarcraftLogs integration, weekly decay, raid pages. All covered by later phases — do **not** implement them here.

---

## File structure (what gets created in this phase)

```
persistentWebpage/
├── package.json
├── tsconfig.json
├── next.config.mjs
├── vitest.config.ts
├── playwright.config.ts
├── .env.example
├── .dockerignore
├── Dockerfile
├── compose.yaml              (production)
├── compose.dev.yaml          (dev override — db only)
├── Caddyfile
├── ofelia/
│   └── config.ini            (empty schedule list for Phase 1)
├── prisma/
│   └── schema.prisma
├── src/
│   ├── middleware.ts         (route-level RBAC)
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── globals.css
│   │   ├── page.tsx                        (home)
│   │   ├── about/page.tsx
│   │   ├── progression/page.tsx
│   │   ├── apply/page.tsx
│   │   ├── login/page.tsx
│   │   ├── logout/page.tsx
│   │   ├── roster/page.tsx                 (Approved-only)
│   │   ├── api/
│   │   │   ├── auth/[...nextauth]/route.ts
│   │   │   └── applications/route.ts
│   │   └── admin/
│   │       ├── layout.tsx                  (Officer guard)
│   │       ├── page.tsx                    (admin dashboard)
│   │       ├── applications/page.tsx
│   │       ├── applications/[id]/page.tsx
│   │       ├── members/page.tsx
│   │       └── settings/page.tsx
│   ├── lib/
│   │   ├── auth/
│   │   │   ├── config.ts                   (Auth.js + Discord)
│   │   │   ├── roles.ts                    (fetch Discord guild roles)
│   │   │   └── guards.ts                   (requireRole helper)
│   │   ├── db/
│   │   │   └── prisma.ts
│   │   ├── discord/
│   │   │   └── webhook.ts
│   │   ├── settings/
│   │   │   └── store.ts
│   │   ├── applications/
│   │   │   └── service.ts
│   │   ├── characters/
│   │   │   └── service.ts
│   │   ├── audit/
│   │   │   └── log.ts
│   │   └── ratelimit/
│   │       └── index.ts
│   └── components/
│       ├── site/
│       │   ├── Header.tsx
│       │   ├── Footer.tsx
│       │   └── Nav.tsx
│       ├── ui/
│       │   ├── Button.tsx
│       │   ├── Input.tsx
│       │   └── Textarea.tsx
│       └── admin/
│           └── AdminShell.tsx
├── tests/
│   ├── unit/
│   │   └── ratelimit.test.ts
│   ├── integration/
│   │   ├── applications.test.ts
│   │   └── roles.test.ts
│   └── e2e/
│       └── smoke.spec.ts
└── scripts/
    └── seed.ts
```

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.mjs`, `vitest.config.ts`, `playwright.config.ts`, `.env.example`, `.dockerignore`
- Modify: `.gitignore` (add `tsconfig.tsbuildinfo`, `playwright-report/`, `test-results/`)

- [ ] **Step 1: Initialize npm project and install runtime deps**

Run:
```bash
cd /home/fred/dev/git/persistentWebpage
npm init -y
npm install next@^14 react react-dom @auth/core next-auth@beta @prisma/client zod
```

Expected: `package.json` + `node_modules/` created, no install errors.

- [ ] **Step 2: Install dev deps**

Run:
```bash
npm install -D typescript @types/node @types/react @types/react-dom prisma vitest @vitest/coverage-v8 @playwright/test eslint eslint-config-next tsx
```

Expected: dev dependencies added to `package.json`.

- [ ] **Step 3: Write `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": false,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["next-env.d.ts", "src/**/*.ts", "src/**/*.tsx", ".next/types/**/*.ts", "tests/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 4: Write `next.config.mjs`**

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  experimental: { serverActions: { allowedOrigins: ['localhost:3000'] } },
};
export default nextConfig;
```

- [ ] **Step 5: Write `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    globals: true,
  },
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
});
```

- [ ] **Step 6: Write `playwright.config.ts`**

```ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  retries: 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000', trace: 'on-first-retry' },
  webServer: process.env.CI
    ? undefined
    : { command: 'npm run dev', url: 'http://localhost:3000', reuseExistingServer: true, timeout: 60000 },
});
```

- [ ] **Step 7: Add npm scripts to `package.json`**

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start -p 3000",
    "lint": "next lint",
    "test": "vitest run",
    "test:watch": "vitest",
    "e2e": "playwright test",
    "db:migrate": "prisma migrate dev",
    "db:deploy": "prisma migrate deploy",
    "db:studio": "prisma studio",
    "seed": "tsx scripts/seed.ts"
  }
}
```

- [ ] **Step 8: Write `.env.example`**

```
# Auth
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=change-me-generate-with-openssl-rand-base64-32

# Discord OAuth
DISCORD_CLIENT_ID=
DISCORD_CLIENT_SECRET=
DISCORD_BOT_TOKEN=
DISCORD_GUILD_ID=
DISCORD_ROLE_APPROVED_ID=
DISCORD_ROLE_OFFICER_ID=
DISCORD_WEBHOOK_APPLICATIONS_URL=

# Database
DATABASE_URL=postgresql://persistent:persistent@localhost:5432/persistent
```

- [ ] **Step 9: Append to `.gitignore`**

```
node_modules
.next
.env
.env.local
.env.*.local
!.env.example
tsconfig.tsbuildinfo
playwright-report/
test-results/
```

- [ ] **Step 10: Verify scaffold**

Run: `npx tsc --noEmit`
Expected: no errors (no source files yet, exits cleanly).

- [ ] **Step 11: Commit**

```bash
git add -A
git commit -m "chore: project scaffold (next.js, typescript, prisma, vitest, playwright)"
```

(Run `git init` first if not already done. Confirm with user which git identity to use — do not default to global work identity.)

---

## Task 2: Prisma schema for Phase 1

**Files:**
- Create: `prisma/schema.prisma`, `src/lib/db/prisma.ts`

- [ ] **Step 1: Write `prisma/schema.prisma`**

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id            String      @id @default(cuid())
  discordId     String      @unique
  displayName   String
  avatarUrl     String?
  discordRoles  String[]    @default([])
  lastSeenAt    DateTime    @default(now())
  createdAt     DateTime    @default(now())

  characters    Character[]
  applications  Application[] @relation("Applicant")
  reviewed      Application[] @relation("Reviewer")
  auditLogs     AuditLog[]
}

model Character {
  id          String   @id @default(cuid())
  name        String
  class       String
  spec        String
  role        String   // tank | healer | dps
  isMain      Boolean  @default(false)
  active      Boolean  @default(true)
  ownerUserId String?
  owner       User?    @relation(fields: [ownerUserId], references: [id])
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@unique([name])
  @@index([ownerUserId])
}

model Application {
  id              String   @id @default(cuid())
  applicantUserId String
  applicant       User     @relation("Applicant", fields: [applicantUserId], references: [id])
  charName        String
  class           String
  spec            String
  role            String
  answers         Json     // free-form question answers
  status          String   @default("pending") // pending | accepted | rejected | trial
  reviewerUserId  String?
  reviewer        User?    @relation("Reviewer", fields: [reviewerUserId], references: [id])
  submittedAt     DateTime @default(now())
  decidedAt       DateTime?

  @@index([status])
  @@index([applicantUserId])
}

model Setting {
  key       String   @id
  value     Json
  updatedAt DateTime @updatedAt
}

model AuditLog {
  id           String   @id @default(cuid())
  actorUserId  String
  actor        User     @relation(fields: [actorUserId], references: [id])
  action       String
  targetType   String
  targetId     String
  diff         Json?
  createdAt    DateTime @default(now())

  @@index([targetType, targetId])
  @@index([createdAt])
}
```

- [ ] **Step 2: Write `src/lib/db/prisma.ts`**

```ts
import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'warn', 'error'] : ['warn', 'error'],
});

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
```

- [ ] **Step 3: Generate the Prisma client**

Run: `npx prisma generate`
Expected: `node_modules/.prisma/client` populated, "Generated Prisma Client" message.

- [ ] **Step 4: Commit**

```bash
git add prisma src/lib/db
git commit -m "feat(db): prisma schema for phase 1 (users, characters, applications, settings, audit)"
```

---

## Task 3: Dev database via Docker Compose

**Files:**
- Create: `compose.dev.yaml`

- [ ] **Step 1: Write `compose.dev.yaml`**

```yaml
services:
  db:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: persistent
      POSTGRES_PASSWORD: persistent
      POSTGRES_DB: persistent
    ports:
      - "5432:5432"
    volumes:
      - db-data-dev:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U persistent -d persistent"]
      interval: 5s
      timeout: 3s
      retries: 10

volumes:
  db-data-dev:
```

- [ ] **Step 2: Start the database**

Run: `docker compose -f compose.dev.yaml up -d`
Expected: container `persistentwebpage-db-1` running, healthcheck passing within 30s.

- [ ] **Step 3: Copy `.env.example` to `.env` and fill DATABASE_URL**

Run: `cp .env.example .env`
Edit `.env` — confirm `DATABASE_URL=postgresql://persistent:persistent@localhost:5432/persistent`.

- [ ] **Step 4: Create initial migration**

Run: `npx prisma migrate dev --name init`
Expected: migration SQL under `prisma/migrations/<timestamp>_init/migration.sql`, client regenerated, `_prisma_migrations` table seen in db.

- [ ] **Step 5: Verify schema in Postgres**

Run: `docker compose -f compose.dev.yaml exec db psql -U persistent -d persistent -c "\dt"`
Expected: tables `User`, `Character`, `Application`, `Setting`, `AuditLog`, `_prisma_migrations` listed.

- [ ] **Step 6: Commit**

```bash
git add compose.dev.yaml prisma/migrations
git commit -m "feat(infra): postgres via docker compose for local dev + initial migration"
```

---

## Task 4: Discord OAuth with Auth.js

**Files:**
- Create: `src/lib/auth/config.ts`, `src/app/api/auth/[...nextauth]/route.ts`

- [ ] **Step 1: Write `src/lib/auth/config.ts`**

```ts
import type { NextAuthConfig } from 'next-auth';
import Discord from 'next-auth/providers/discord';

export const authConfig: NextAuthConfig = {
  providers: [
    Discord({
      clientId: process.env.DISCORD_CLIENT_ID!,
      clientSecret: process.env.DISCORD_CLIENT_SECRET!,
      authorization: { params: { scope: 'identify guilds.members.read' } },
    }),
  ],
  session: { strategy: 'jwt', maxAge: 60 * 60 * 24 },
  callbacks: {
    async jwt({ token, account, profile }) {
      if (account && profile) {
        token.discordId = (profile as any).id;
        token.accessToken = account.access_token;
        token.displayName = (profile as any).global_name ?? (profile as any).username;
        token.avatarUrl = (profile as any).avatar
          ? `https://cdn.discordapp.com/avatars/${(profile as any).id}/${(profile as any).avatar}.png`
          : null;
      }
      return token;
    },
    async session({ session, token }) {
      (session as any).discordId = token.discordId;
      (session as any).accessToken = token.accessToken;
      (session as any).displayName = token.displayName;
      (session as any).avatarUrl = token.avatarUrl;
      return session;
    },
  },
  pages: { signIn: '/login' },
  trustHost: true,
};
```

- [ ] **Step 2: Write `src/app/api/auth/[...nextauth]/route.ts`**

```ts
import NextAuth from 'next-auth';
import { authConfig } from '@/lib/auth/config';

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);
export const { GET, POST } = handlers;
```

- [ ] **Step 3: Install Discord provider types**

Run: `npm install next-auth@beta`
Expected: provider already available via `next-auth/providers/discord`. `npx tsc --noEmit` reports no errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/auth src/app/api/auth
git commit -m "feat(auth): discord oauth via auth.js"
```

---

## Task 5: Discord guild role resolver

**Files:**
- Create: `src/lib/auth/roles.ts`
- Test: `tests/integration/roles.test.ts`

- [ ] **Step 1: Write failing test `tests/integration/roles.test.ts`**

```ts
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { resolveRoles } from '@/lib/auth/roles';

describe('resolveRoles', () => {
  beforeEach(() => {
    process.env.DISCORD_BOT_TOKEN = 'bot-token';
    process.env.DISCORD_GUILD_ID = 'guild-1';
    process.env.DISCORD_ROLE_APPROVED_ID = 'role-approved';
    process.env.DISCORD_ROLE_OFFICER_ID = 'role-officer';
    vi.restoreAllMocks();
  });

  it('returns ["officer", "approved"] when Discord returns both role ids', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ roles: ['role-officer', 'role-approved', 'role-other'] }),
    }));
    const roles = await resolveRoles('user-1');
    expect(roles).toContain('officer');
    expect(roles).toContain('approved');
  });

  it('returns [] when the user is not a guild member (404)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    const roles = await resolveRoles('user-2');
    expect(roles).toEqual([]);
  });

  it('returns [] and does not throw when Discord API errors (500)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    const roles = await resolveRoles('user-3');
    expect(roles).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration/roles.test.ts`
Expected: FAIL with "Cannot find module '@/lib/auth/roles'".

- [ ] **Step 3: Implement `src/lib/auth/roles.ts`**

```ts
export type AppRole = 'officer' | 'approved';

export async function resolveRoles(discordUserId: string): Promise<AppRole[]> {
  const { DISCORD_BOT_TOKEN, DISCORD_GUILD_ID, DISCORD_ROLE_APPROVED_ID, DISCORD_ROLE_OFFICER_ID } = process.env;
  if (!DISCORD_BOT_TOKEN || !DISCORD_GUILD_ID) return [];

  try {
    const res = await fetch(
      `https://discord.com/api/v10/guilds/${DISCORD_GUILD_ID}/members/${discordUserId}`,
      { headers: { Authorization: `Bot ${DISCORD_BOT_TOKEN}` }, cache: 'no-store' },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { roles: string[] };
    const roles: AppRole[] = [];
    if (DISCORD_ROLE_OFFICER_ID && data.roles.includes(DISCORD_ROLE_OFFICER_ID)) roles.push('officer');
    if (DISCORD_ROLE_APPROVED_ID && data.roles.includes(DISCORD_ROLE_APPROVED_ID)) roles.push('approved');
    return roles;
  } catch {
    return [];
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration/roles.test.ts`
Expected: 3 tests passing.

- [ ] **Step 5: Wire role resolution into the Auth.js session callback**

Edit `src/lib/auth/config.ts` — extend the `session` callback:

```ts
    async session({ session, token }) {
      (session as any).discordId = token.discordId;
      (session as any).accessToken = token.accessToken;
      (session as any).displayName = token.displayName;
      (session as any).avatarUrl = token.avatarUrl;
      const { resolveRoles } = await import('@/lib/auth/roles');
      (session as any).roles = token.discordId ? await resolveRoles(token.discordId as string) : [];
      return session;
    },
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/auth tests/integration/roles.test.ts
git commit -m "feat(auth): resolve discord guild roles into app roles"
```

---

## Task 6: RBAC guards and middleware

**Files:**
- Create: `src/lib/auth/guards.ts`, `src/middleware.ts`

- [ ] **Step 1: Write `src/lib/auth/guards.ts`**

```ts
import { auth } from '@/app/api/auth/[...nextauth]/route';
import { redirect } from 'next/navigation';
import type { AppRole } from './roles';

export async function requireRole(required: AppRole[]) {
  const session = await auth();
  const roles = ((session as any)?.roles ?? []) as AppRole[];
  if (!session) redirect('/login');
  const ok = required.some((r) => roles.includes(r));
  if (!ok) redirect('/403');
  return { session, roles };
}

export async function getSessionRoles(): Promise<AppRole[]> {
  const session = await auth();
  return ((session as any)?.roles ?? []) as AppRole[];
}
```

- [ ] **Step 2: Write `src/middleware.ts`**

```ts
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { auth } from '@/app/api/auth/[...nextauth]/route';

const PROTECTED: Array<{ prefix: string; roles: string[] }> = [
  { prefix: '/admin', roles: ['officer'] },
  { prefix: '/roster', roles: ['approved', 'officer'] },
];

export async function middleware(req: NextRequest) {
  const match = PROTECTED.find((p) => req.nextUrl.pathname.startsWith(p.prefix));
  if (!match) return NextResponse.next();
  const session = await auth();
  const roles = ((session as any)?.roles ?? []) as string[];
  if (!session) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('next', req.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  const ok = match.roles.some((r) => roles.includes(r));
  if (!ok) {
    const url = req.nextUrl.clone();
    url.pathname = '/403';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/admin/:path*', '/roster/:path*'] };
```

- [ ] **Step 3: Create `src/app/403/page.tsx`**

```tsx
export default function Forbidden() {
  return (
    <main style={{ padding: '4rem 2rem', textAlign: 'center' }}>
      <h1>403 — Insufficient role</h1>
      <p>This page requires the Approved or Officer role on the Persistent Discord.</p>
      <p><a href={process.env.NEXT_PUBLIC_DISCORD_INVITE ?? '#'}>Join the Discord</a></p>
    </main>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add src/lib/auth/guards.ts src/middleware.ts src/app/403
git commit -m "feat(auth): rbac guards + route middleware + 403 page"
```

---

## Task 7: Theme + site shell (hybrid: modern layout, fantasy serif headings, Horde-red accents)

**Files:**
- Create: `src/app/globals.css`, `src/app/layout.tsx`, `src/components/site/Header.tsx`, `src/components/site/Footer.tsx`, `src/components/site/Nav.tsx`

- [ ] **Step 1: Write `src/app/globals.css`**

```css
:root {
  --bg: #13100d;
  --bg-elev: #1c1712;
  --fg: #f0e4c8;
  --fg-muted: #a58a5a;
  --accent: #c8322c;
  --border: #3a2e22;
  --radius: 4px;
  --font-serif: 'Cinzel', Georgia, 'Times New Roman', serif;
  --font-sans: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: var(--bg); color: var(--fg); font-family: var(--font-sans); }
h1, h2, h3 { font-family: var(--font-serif); letter-spacing: 0.05em; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
.container { max-width: 1100px; margin: 0 auto; padding: 0 1.25rem; }
.card { background: var(--bg-elev); border: 1px solid var(--border); border-radius: var(--radius); padding: 1rem 1.25rem; }
.btn { background: var(--accent); color: var(--fg); border: 0; padding: 0.6rem 1rem; border-radius: var(--radius); font-weight: 600; cursor: pointer; }
.btn.secondary { background: var(--bg-elev); border: 1px solid var(--border); color: var(--fg); }
.label { font-size: 0.75rem; color: var(--fg-muted); text-transform: uppercase; letter-spacing: 0.1em; }
```

- [ ] **Step 2: Write `src/app/layout.tsx`**

```tsx
import './globals.css';
import Header from '@/components/site/Header';
import Footer from '@/components/site/Footer';

export const metadata = { title: 'Persistent — Horde EU — Classic+', description: 'Persistent guild — Horde, EU, Classic+' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Header />
        <main className="container" style={{ minHeight: 'calc(100vh - 160px)', padding: '1.5rem 1.25rem' }}>
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
```

- [ ] **Step 3: Write `src/components/site/Nav.tsx`**

```tsx
import Link from 'next/link';
import { auth } from '@/app/api/auth/[...nextauth]/route';

export default async function Nav() {
  const session = await auth();
  const roles = ((session as any)?.roles ?? []) as string[];
  return (
    <nav style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
      <Link href="/">Home</Link>
      <Link href="/progression">Progression</Link>
      <Link href="/about">About</Link>
      <Link href="/apply">Apply</Link>
      {(roles.includes('approved') || roles.includes('officer')) && <Link href="/roster">Roster</Link>}
      {roles.includes('officer') && <Link href="/admin">Admin</Link>}
      {session ? <Link href="/logout">Sign out</Link> : <Link href="/login">Sign in</Link>}
    </nav>
  );
}
```

- [ ] **Step 4: Write `src/components/site/Header.tsx`**

```tsx
import Link from 'next/link';
import Nav from './Nav';

export default function Header() {
  return (
    <header style={{ borderTop: '3px solid var(--accent)', borderBottom: '1px solid var(--border)', background: 'var(--bg)' }}>
      <div className="container" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.9rem 1.25rem' }}>
        <Link href="/" style={{ color: 'var(--fg)', textDecoration: 'none' }}>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.5rem', letterSpacing: '0.15em' }}>PERSISTENT</div>
          <div className="label">HORDE · EU · CLASSIC+</div>
        </Link>
        <Nav />
      </div>
    </header>
  );
}
```

- [ ] **Step 5: Write `src/components/site/Footer.tsx`**

```tsx
export default function Footer() {
  return (
    <footer style={{ borderTop: '1px solid var(--border)', padding: '1rem 0', color: 'var(--fg-muted)', fontSize: '0.85rem' }}>
      <div className="container" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Persistent — a World of Warcraft Classic+ guild</span>
        <span>Horde · EU</span>
      </div>
    </footer>
  );
}
```

- [ ] **Step 6: Commit**

```bash
git add src/app/globals.css src/app/layout.tsx src/components/site
git commit -m "feat(ui): hybrid theme + site shell (header, nav, footer)"
```

---

## Task 8: Settings key/value store

**Files:**
- Create: `src/lib/settings/store.ts`
- Test: `tests/integration/settings.test.ts`

- [ ] **Step 1: Write failing test `tests/integration/settings.test.ts`**

```ts
import { describe, expect, it, beforeEach } from 'vitest';
import { prisma } from '@/lib/db/prisma';
import { getSetting, setSetting } from '@/lib/settings/store';

describe('settings store', () => {
  beforeEach(async () => { await prisma.setting.deleteMany(); });

  it('returns default when key missing', async () => {
    const value = await getSetting('home.heroText', 'default hero');
    expect(value).toBe('default hero');
  });

  it('round-trips string values', async () => {
    await setSetting('home.heroText', 'Welcome to Persistent');
    expect(await getSetting('home.heroText', 'x')).toBe('Welcome to Persistent');
  });

  it('round-trips object values', async () => {
    const obj = { days: ['Wed', 'Sun'], start: '20:00' };
    await setSetting('raidSchedule', obj);
    expect(await getSetting('raidSchedule', {})).toEqual(obj);
  });
});
```

- [ ] **Step 2: Run test — expect fail**

Run: `npx vitest run tests/integration/settings.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/lib/settings/store.ts`**

```ts
import { prisma } from '@/lib/db/prisma';

export async function getSetting<T>(key: string, defaultValue: T): Promise<T> {
  const row = await prisma.setting.findUnique({ where: { key } });
  return (row?.value as T) ?? defaultValue;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  await prisma.setting.upsert({
    where: { key },
    update: { value: value as any },
    create: { key, value: value as any },
  });
}
```

- [ ] **Step 4: Run test — expect pass**

Run: `npx vitest run tests/integration/settings.test.ts`
Expected: 3 tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/lib/settings tests/integration/settings.test.ts
git commit -m "feat(settings): key/value store backed by prisma Setting model"
```

---

## Task 9: Public pages — home, about, progression (settings-driven content)

**Files:**
- Create: `src/app/page.tsx`, `src/app/about/page.tsx`, `src/app/progression/page.tsx`

- [ ] **Step 1: Write `src/app/page.tsx`**

```tsx
import { getSetting } from '@/lib/settings/store';

export default async function HomePage() {
  const heroText = await getSetting<string>('home.heroText', 'Persistent — recruiting for Classic+');
  const recruitmentStatus = await getSetting<string>('home.recruitmentStatus', 'Open: Healers, Tanks, DPS');
  const progression = await getSetting<string>('progression.summary', 'Classic+ launch pending');
  return (
    <>
      <section style={{ padding: '2rem 0' }}>
        <h1 style={{ fontSize: '2.5rem', margin: 0 }}>{heroText}</h1>
        <p style={{ color: 'var(--fg-muted)', marginTop: '0.5rem' }}>Horde · EU · Classic+</p>
      </section>
      <section className="card" style={{ marginBottom: '1rem' }}>
        <div className="label">Progression</div>
        <div style={{ fontSize: '1.1rem', marginTop: '0.25rem' }}>{progression}</div>
      </section>
      <section className="card">
        <div className="label">Recruitment</div>
        <div style={{ fontSize: '1.1rem', marginTop: '0.25rem' }}>{recruitmentStatus}</div>
        <p style={{ marginTop: '0.75rem' }}><a className="btn" href="/apply">Apply to Persistent</a></p>
      </section>
    </>
  );
}
```

- [ ] **Step 2: Write `src/app/about/page.tsx`**

```tsx
import { getSetting } from '@/lib/settings/store';

export default async function AboutPage() {
  const rules = await getSetting<string>('about.rulesMarkdown', '# Guild rules\n\nTBD — edit in /admin/settings.');
  const loot = await getSetting<string>('about.lootMarkdown', '# Loot policy\n\nEPGP. See /epgp for standings.');
  const schedule = await getSetting<string>('about.scheduleMarkdown', '# Raid schedule\n\nTBD.');
  return (
    <>
      <h1>About Persistent</h1>
      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{rules}</pre>
      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{loot}</pre>
      <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }}>{schedule}</pre>
    </>
  );
}
```

(Note: a real Markdown renderer is deferred to Phase 4.5 polish. `<pre>` with `whiteSpace: pre-wrap` is acceptable for Phase 1.)

- [ ] **Step 3: Write `src/app/progression/page.tsx`**

```tsx
import { getSetting } from '@/lib/settings/store';

type Boss = { name: string; killed: boolean; killedAt?: string };

export default async function ProgressionPage() {
  const tierName = await getSetting<string>('progression.tierName', 'Classic+ Tier 1');
  const bosses = await getSetting<Boss[]>('progression.bosses', []);
  return (
    <>
      <h1>Progression — {tierName}</h1>
      {bosses.length === 0 ? (
        <p>No bosses configured yet. Officers can edit in /admin/settings.</p>
      ) : (
        <ul>
          {bosses.map((b) => (
            <li key={b.name} style={{ padding: '0.3rem 0' }}>
              <span>{b.killed ? '✔' : '·'} {b.name}</span>
              {b.killedAt && <span style={{ color: 'var(--fg-muted)' }}> — {b.killedAt}</span>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
```

- [ ] **Step 4: Smoke-test pages load**

Run: `npm run dev` (in a separate terminal), then visit `http://localhost:3000/`, `/about`, `/progression`.
Expected: pages render with default content (settings empty).

- [ ] **Step 5: Commit**

```bash
git add src/app/page.tsx src/app/about src/app/progression
git commit -m "feat(pages): public home, about, progression (settings-driven)"
```

---

## Task 10: Login, logout, 404 pages

**Files:**
- Create: `src/app/login/page.tsx`, `src/app/logout/page.tsx`

- [ ] **Step 1: Write `src/app/login/page.tsx`**

```tsx
import { signIn } from '@/app/api/auth/[...nextauth]/route';

export default function LoginPage({ searchParams }: { searchParams: { next?: string } }) {
  async function doLogin() {
    'use server';
    await signIn('discord', { redirectTo: searchParams?.next ?? '/' });
  }
  return (
    <div style={{ padding: '3rem 0', maxWidth: 420 }}>
      <h1>Sign in</h1>
      <p>Persistent uses Discord for authentication. Role-based access is derived from your roles on the guild's Discord.</p>
      <form action={doLogin}><button className="btn" type="submit">Sign in with Discord</button></form>
    </div>
  );
}
```

- [ ] **Step 2: Write `src/app/logout/page.tsx`**

```tsx
import { signOut } from '@/app/api/auth/[...nextauth]/route';

export default function LogoutPage() {
  async function doLogout() { 'use server'; await signOut({ redirectTo: '/' }); }
  return (
    <div style={{ padding: '3rem 0', maxWidth: 420 }}>
      <h1>Sign out</h1>
      <form action={doLogout}><button className="btn secondary" type="submit">Confirm sign out</button></form>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/app/login src/app/logout
git commit -m "feat(auth): login + logout pages using auth.js server actions"
```

---

## Task 11: Rate limit helper

**Files:**
- Create: `src/lib/ratelimit/index.ts`
- Test: `tests/unit/ratelimit.test.ts`

- [ ] **Step 1: Write failing test `tests/unit/ratelimit.test.ts`**

```ts
import { describe, expect, it, beforeEach } from 'vitest';
import { createRateLimiter } from '@/lib/ratelimit';

describe('rate limiter', () => {
  let now = 0;
  const clock = () => now;

  beforeEach(() => { now = 1_000_000; });

  it('permits up to the limit within the window', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 3, clock });
    expect(limiter.check('u1')).toBe(true);
    expect(limiter.check('u1')).toBe(true);
    expect(limiter.check('u1')).toBe(true);
    expect(limiter.check('u1')).toBe(false);
  });

  it('resets after the window elapses', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1, clock });
    expect(limiter.check('u1')).toBe(true);
    expect(limiter.check('u1')).toBe(false);
    now += 60_001;
    expect(limiter.check('u1')).toBe(true);
  });

  it('tracks different keys independently', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 1, clock });
    expect(limiter.check('u1')).toBe(true);
    expect(limiter.check('u2')).toBe(true);
    expect(limiter.check('u1')).toBe(false);
  });
});
```

- [ ] **Step 2: Run test — expect fail**

Run: `npx vitest run tests/unit/ratelimit.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/lib/ratelimit/index.ts`**

```ts
export interface RateLimiterOptions { windowMs: number; max: number; clock?: () => number; }
export interface RateLimiter { check: (key: string) => boolean; }

export function createRateLimiter(opts: RateLimiterOptions): RateLimiter {
  const clock = opts.clock ?? (() => Date.now());
  const buckets = new Map<string, number[]>();
  return {
    check(key) {
      const now = clock();
      const cutoff = now - opts.windowMs;
      const prev = (buckets.get(key) ?? []).filter((t) => t > cutoff);
      if (prev.length >= opts.max) { buckets.set(key, prev); return false; }
      prev.push(now);
      buckets.set(key, prev);
      return true;
    },
  };
}

// Shared limiter for applications (1 per 24h per Discord id)
export const applicationLimiter = createRateLimiter({ windowMs: 24 * 60 * 60 * 1000, max: 1 });
```

- [ ] **Step 4: Run test — expect pass**

Run: `npx vitest run tests/unit/ratelimit.test.ts`
Expected: 3 tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ratelimit tests/unit/ratelimit.test.ts
git commit -m "feat(ratelimit): in-process sliding-window limiter"
```

---

## Task 12: Discord webhook notifier

**Files:**
- Create: `src/lib/discord/webhook.ts`
- Test: `tests/integration/webhook.test.ts`

- [ ] **Step 1: Write failing test `tests/integration/webhook.test.ts`**

```ts
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { postApplicationNotification } from '@/lib/discord/webhook';

describe('postApplicationNotification', () => {
  beforeEach(() => {
    process.env.DISCORD_WEBHOOK_APPLICATIONS_URL = 'https://discord.com/api/webhooks/fake';
    vi.restoreAllMocks();
  });

  it('POSTs a JSON body with the applicant summary', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    await postApplicationNotification({
      applicationId: 'app-1',
      charName: 'Thrallina',
      className: 'Shaman',
      spec: 'Enhancement',
      role: 'dps',
      siteUrl: 'https://persistent.example/admin/applications/app-1',
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const call = fetchMock.mock.calls[0];
    expect(call[0]).toBe('https://discord.com/api/webhooks/fake');
    expect(call[1].method).toBe('POST');
    const body = JSON.parse(call[1].body);
    expect(body.content).toContain('Thrallina');
    expect(body.content).toContain('persistent.example/admin/applications/app-1');
  });

  it('does not throw when the webhook URL is missing', async () => {
    delete process.env.DISCORD_WEBHOOK_APPLICATIONS_URL;
    vi.stubGlobal('fetch', vi.fn());
    await expect(postApplicationNotification({
      applicationId: 'x', charName: 'x', className: 'x', spec: 'x', role: 'x', siteUrl: 'x',
    })).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test — expect fail**

Run: `npx vitest run tests/integration/webhook.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/lib/discord/webhook.ts`**

```ts
export interface ApplicationNotification {
  applicationId: string;
  charName: string;
  className: string;
  spec: string;
  role: string;
  siteUrl: string;
}

export async function postApplicationNotification(n: ApplicationNotification): Promise<void> {
  const url = process.env.DISCORD_WEBHOOK_APPLICATIONS_URL;
  if (!url) return;
  const body = {
    content: `New application: **${n.charName}** — ${n.className} (${n.spec}) — ${n.role}\n${n.siteUrl}`,
  };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      // one retry
      await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    }
  } catch {
    // Fire-and-forget: webhook failures must not block application submission.
  }
}
```

- [ ] **Step 4: Run test — expect pass**

Run: `npx vitest run tests/integration/webhook.test.ts`
Expected: 2 tests passing.

- [ ] **Step 5: Commit**

```bash
git add src/lib/discord tests/integration/webhook.test.ts
git commit -m "feat(discord): webhook notifier for new applications"
```

---

## Task 13: Audit log writer

**Files:**
- Create: `src/lib/audit/log.ts`

- [ ] **Step 1: Write `src/lib/audit/log.ts`**

```ts
import { prisma } from '@/lib/db/prisma';

export interface AuditInput {
  actorUserId: string;
  action: string;                // e.g. 'application.accept'
  targetType: string;             // e.g. 'application'
  targetId: string;
  diff?: Record<string, unknown>;
}

export async function writeAudit(a: AuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorUserId: a.actorUserId,
      action: a.action,
      targetType: a.targetType,
      targetId: a.targetId,
      diff: (a.diff ?? {}) as any,
    },
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/lib/audit
git commit -m "feat(audit): audit log writer"
```

---

## Task 14: Applications service + API + upsertUser helper

**Files:**
- Create: `src/lib/applications/service.ts`, `src/app/api/applications/route.ts`
- Test: `tests/integration/applications.test.ts`

- [ ] **Step 1: Write failing test `tests/integration/applications.test.ts`**

```ts
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { prisma } from '@/lib/db/prisma';
import { submitApplication, upsertUser } from '@/lib/applications/service';

describe('applications service', () => {
  beforeEach(async () => {
    await prisma.application.deleteMany();
    await prisma.user.deleteMany();
    vi.restoreAllMocks();
  });

  it('upsertUser creates or returns existing', async () => {
    const a = await upsertUser({ discordId: 'd1', displayName: 'Alice', avatarUrl: null });
    const b = await upsertUser({ discordId: 'd1', displayName: 'Alice2', avatarUrl: null });
    expect(a.id).toBe(b.id);
    expect(b.displayName).toBe('Alice2');
  });

  it('submitApplication inserts a pending row', async () => {
    const user = await upsertUser({ discordId: 'd1', displayName: 'Alice', avatarUrl: null });
    const app = await submitApplication({
      applicantUserId: user.id,
      charName: 'Thrallina',
      className: 'Shaman',
      spec: 'Enhancement',
      role: 'dps',
      answers: { why: 'vibes' },
    });
    expect(app.status).toBe('pending');
    expect(app.charName).toBe('Thrallina');
  });
});
```

- [ ] **Step 2: Run test — expect fail**

Run: `npx vitest run tests/integration/applications.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/lib/applications/service.ts`**

```ts
import { prisma } from '@/lib/db/prisma';

export interface UpsertUserInput { discordId: string; displayName: string; avatarUrl: string | null; }
export async function upsertUser(i: UpsertUserInput) {
  return prisma.user.upsert({
    where: { discordId: i.discordId },
    update: { displayName: i.displayName, avatarUrl: i.avatarUrl, lastSeenAt: new Date() },
    create: { discordId: i.discordId, displayName: i.displayName, avatarUrl: i.avatarUrl },
  });
}

export interface SubmitAppInput {
  applicantUserId: string;
  charName: string;
  className: string;
  spec: string;
  role: string;
  answers: Record<string, unknown>;
}
export async function submitApplication(i: SubmitAppInput) {
  return prisma.application.create({
    data: {
      applicantUserId: i.applicantUserId,
      charName: i.charName,
      class: i.className,
      spec: i.spec,
      role: i.role,
      answers: i.answers as any,
      status: 'pending',
    },
  });
}

export async function listApplications(status?: string) {
  return prisma.application.findMany({
    where: status ? { status } : undefined,
    orderBy: { submittedAt: 'desc' },
    include: { applicant: true, reviewer: true },
  });
}

export async function getApplication(id: string) {
  return prisma.application.findUnique({
    where: { id },
    include: { applicant: true, reviewer: true },
  });
}

export async function decideApplication(id: string, status: 'accepted' | 'rejected' | 'trial', reviewerUserId: string) {
  return prisma.application.update({
    where: { id },
    data: { status, reviewerUserId, decidedAt: new Date() },
  });
}
```

- [ ] **Step 4: Run test — expect pass**

Run: `npx vitest run tests/integration/applications.test.ts`
Expected: 2 tests passing.

- [ ] **Step 5: Write `src/app/api/applications/route.ts`**

```ts
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/app/api/auth/[...nextauth]/route';
import { submitApplication, upsertUser } from '@/lib/applications/service';
import { applicationLimiter } from '@/lib/ratelimit';
import { postApplicationNotification } from '@/lib/discord/webhook';

const schema = z.object({
  charName: z.string().min(2).max(24),
  className: z.string().min(1),
  spec: z.string().min(1),
  role: z.enum(['tank', 'healer', 'dps']),
  answers: z.record(z.string(), z.string().max(5000)),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  const discordId = (session as any)?.discordId as string | undefined;
  if (!discordId) return NextResponse.json({ error: 'auth_required' }, { status: 401 });

  if (!applicationLimiter.check(discordId)) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }

  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: 'invalid', issues: parsed.error.issues }, { status: 400 });

  const user = await upsertUser({
    discordId,
    displayName: (session as any).displayName ?? 'Unknown',
    avatarUrl: (session as any).avatarUrl ?? null,
  });
  const app = await submitApplication({
    applicantUserId: user.id,
    charName: parsed.data.charName,
    className: parsed.data.className,
    spec: parsed.data.spec,
    role: parsed.data.role,
    answers: parsed.data.answers,
  });

  const origin = req.nextUrl.origin;
  await postApplicationNotification({
    applicationId: app.id,
    charName: app.charName,
    className: app.class,
    spec: app.spec,
    role: app.role,
    siteUrl: `${origin}/admin/applications/${app.id}`,
  });

  return NextResponse.json({ id: app.id }, { status: 201 });
}
```

- [ ] **Step 6: Commit**

```bash
git add src/lib/applications src/app/api/applications tests/integration/applications.test.ts
git commit -m "feat(applications): service + api route + discord webhook"
```

---

## Task 15: Apply form page

**Files:**
- Create: `src/app/apply/page.tsx`, `src/components/ui/Input.tsx`, `src/components/ui/Textarea.tsx`

- [ ] **Step 1: Write `src/components/ui/Input.tsx`**

```tsx
import type { InputHTMLAttributes } from 'react';

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      style={{
        display: 'block', width: '100%', padding: '0.55rem 0.75rem',
        background: 'var(--bg-elev)', color: 'var(--fg)', border: '1px solid var(--border)',
        borderRadius: 'var(--radius)',
        ...(props.style ?? {}),
      }}
    />
  );
}
```

- [ ] **Step 2: Write `src/components/ui/Textarea.tsx`**

```tsx
import type { TextareaHTMLAttributes } from 'react';

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      rows={5}
      {...props}
      style={{
        display: 'block', width: '100%', padding: '0.55rem 0.75rem',
        background: 'var(--bg-elev)', color: 'var(--fg)', border: '1px solid var(--border)',
        borderRadius: 'var(--radius)', fontFamily: 'inherit',
        ...(props.style ?? {}),
      }}
    />
  );
}
```

- [ ] **Step 3: Write `src/app/apply/page.tsx`**

```tsx
'use client';
import { useState } from 'react';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';

export default function ApplyPage() {
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<null | { ok: boolean; message: string }>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setResult(null);
    const form = new FormData(e.currentTarget);
    const answers: Record<string, string> = {};
    ['experience', 'availability', 'computer', 'why', 'other'].forEach((k) => {
      const v = form.get(k); if (typeof v === 'string') answers[k] = v;
    });
    const payload = {
      charName: form.get('charName'),
      className: form.get('className'),
      spec: form.get('spec'),
      role: form.get('role'),
      answers,
    };
    const res = await fetch('/api/applications', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.status === 401) { setResult({ ok: false, message: 'Please sign in with Discord first.' }); setSubmitting(false); return; }
    if (res.status === 429) { setResult({ ok: false, message: 'You have already applied recently. Try again in 24 hours.' }); setSubmitting(false); return; }
    if (!res.ok) { setResult({ ok: false, message: 'Application failed. Please check your answers and try again.' }); setSubmitting(false); return; }
    setResult({ ok: true, message: 'Application received. An officer will reach out on Discord.' });
    setSubmitting(false);
  }

  return (
    <>
      <h1>Apply to Persistent</h1>
      <p>All fields required except "Anything else". You must be signed in with Discord.</p>
      <form onSubmit={onSubmit} style={{ display: 'grid', gap: '0.75rem', maxWidth: 640 }}>
        <label>Character name<Input name="charName" required minLength={2} maxLength={24} /></label>
        <label>Class<Input name="className" required /></label>
        <label>Spec<Input name="spec" required /></label>
        <label>Role
          <select name="role" required style={{ display: 'block', width: '100%', padding: '0.55rem 0.75rem', background: 'var(--bg-elev)', color: 'var(--fg)', border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
            <option value="">Pick one</option>
            <option value="tank">Tank</option>
            <option value="healer">Healer</option>
            <option value="dps">DPS</option>
          </select>
        </label>
        <label>Raiding experience<Textarea name="experience" required /></label>
        <label>Raid availability<Textarea name="availability" required /></label>
        <label>Computer / connection<Textarea name="computer" required /></label>
        <label>Why Persistent?<Textarea name="why" required /></label>
        <label>Anything else?<Textarea name="other" /></label>
        <button className="btn" type="submit" disabled={submitting}>{submitting ? 'Submitting…' : 'Submit application'}</button>
        {result && <p style={{ color: result.ok ? 'var(--fg)' : 'var(--accent)' }}>{result.message}</p>}
      </form>
    </>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add src/app/apply src/components/ui
git commit -m "feat(apply): apply form page + UI inputs"
```

---

## Task 16: Admin shell + guard + dashboard

**Files:**
- Create: `src/app/admin/layout.tsx`, `src/app/admin/page.tsx`, `src/components/admin/AdminShell.tsx`

- [ ] **Step 1: Write `src/components/admin/AdminShell.tsx`**

```tsx
import Link from 'next/link';

export default function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: '1.25rem' }}>
      <aside className="card" style={{ height: 'fit-content' }}>
        <div className="label" style={{ marginBottom: '0.5rem' }}>Admin</div>
        <nav style={{ display: 'grid', gap: '0.4rem' }}>
          <Link href="/admin">Dashboard</Link>
          <Link href="/admin/applications">Applications</Link>
          <Link href="/admin/members">Members</Link>
          <Link href="/admin/settings">Settings</Link>
        </nav>
      </aside>
      <section>{children}</section>
    </div>
  );
}
```

- [ ] **Step 2: Write `src/app/admin/layout.tsx`**

```tsx
import { requireRole } from '@/lib/auth/guards';
import AdminShell from '@/components/admin/AdminShell';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireRole(['officer']);
  return <AdminShell>{children}</AdminShell>;
}
```

- [ ] **Step 3: Write `src/app/admin/page.tsx`**

```tsx
import { prisma } from '@/lib/db/prisma';

export default async function AdminDashboard() {
  const [pending, total, members] = await Promise.all([
    prisma.application.count({ where: { status: 'pending' } }),
    prisma.application.count(),
    prisma.character.count({ where: { active: true } }),
  ]);
  return (
    <>
      <h1>Officer dashboard</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
        <div className="card"><div className="label">Pending applications</div><div style={{ fontSize: '1.6rem' }}>{pending}</div></div>
        <div className="card"><div className="label">Total applications</div><div style={{ fontSize: '1.6rem' }}>{total}</div></div>
        <div className="card"><div className="label">Active characters</div><div style={{ fontSize: '1.6rem' }}>{members}</div></div>
      </div>
    </>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add src/app/admin/layout.tsx src/app/admin/page.tsx src/components/admin
git commit -m "feat(admin): admin shell, guard, and dashboard"
```

---

## Task 17: Admin applications list + detail + decision

**Files:**
- Create: `src/app/admin/applications/page.tsx`, `src/app/admin/applications/[id]/page.tsx`, `src/app/admin/applications/[id]/actions.ts`

- [ ] **Step 1: Write `src/app/admin/applications/page.tsx`**

```tsx
import Link from 'next/link';
import { listApplications } from '@/lib/applications/service';

export default async function AdminApplications() {
  const apps = await listApplications();
  return (
    <>
      <h1>Applications</h1>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
            <th style={{ padding: '0.5rem' }}>When</th>
            <th style={{ padding: '0.5rem' }}>Character</th>
            <th style={{ padding: '0.5rem' }}>Class / Spec</th>
            <th style={{ padding: '0.5rem' }}>Role</th>
            <th style={{ padding: '0.5rem' }}>Status</th>
          </tr>
        </thead>
        <tbody>
          {apps.map((a) => (
            <tr key={a.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '0.5rem' }}>{a.submittedAt.toISOString().slice(0, 10)}</td>
              <td style={{ padding: '0.5rem' }}><Link href={`/admin/applications/${a.id}`}>{a.charName}</Link></td>
              <td style={{ padding: '0.5rem' }}>{a.class} / {a.spec}</td>
              <td style={{ padding: '0.5rem' }}>{a.role}</td>
              <td style={{ padding: '0.5rem' }}>{a.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
```

- [ ] **Step 2: Write `src/app/admin/applications/[id]/actions.ts`**

```ts
'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth } from '@/app/api/auth/[...nextauth]/route';
import { decideApplication } from '@/lib/applications/service';
import { writeAudit } from '@/lib/audit/log';
import { prisma } from '@/lib/db/prisma';

export async function decide(id: string, status: 'accepted' | 'rejected' | 'trial') {
  const session = await auth();
  const discordId = (session as any)?.discordId as string | undefined;
  if (!discordId) redirect('/login');
  const roles = ((session as any)?.roles ?? []) as string[];
  if (!roles.includes('officer')) redirect('/403');

  const actor = await prisma.user.findUnique({ where: { discordId } });
  if (!actor) redirect('/login');

  const before = await prisma.application.findUnique({ where: { id } });
  await decideApplication(id, status, actor.id);
  await writeAudit({
    actorUserId: actor.id,
    action: `application.${status}`,
    targetType: 'application',
    targetId: id,
    diff: { before: { status: before?.status }, after: { status } },
  });
  revalidatePath('/admin/applications');
  revalidatePath(`/admin/applications/${id}`);
}
```

- [ ] **Step 3: Write `src/app/admin/applications/[id]/page.tsx`**

```tsx
import { notFound } from 'next/navigation';
import { getApplication } from '@/lib/applications/service';
import { decide } from './actions';

export default async function AdminAppDetail({ params }: { params: { id: string } }) {
  const app = await getApplication(params.id);
  if (!app) notFound();
  const answers = app.answers as Record<string, string>;
  return (
    <>
      <h1>{app.charName}</h1>
      <p><strong>Applicant:</strong> {app.applicant.displayName} (Discord: {app.applicant.discordId})</p>
      <p><strong>Class / Spec / Role:</strong> {app.class} / {app.spec} / {app.role}</p>
      <p><strong>Status:</strong> {app.status}{app.reviewer ? ` — by ${app.reviewer.displayName}` : ''}</p>
      <h2>Answers</h2>
      {Object.entries(answers).map(([k, v]) => (
        <section key={k} style={{ marginBottom: '0.75rem' }}>
          <div className="label">{k}</div>
          <div style={{ whiteSpace: 'pre-wrap' }}>{v}</div>
        </section>
      ))}
      <form style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
        <button className="btn" formAction={async () => { 'use server'; await decide(app.id, 'accepted'); }}>Accept</button>
        <button className="btn secondary" formAction={async () => { 'use server'; await decide(app.id, 'trial'); }}>Trial</button>
        <button className="btn secondary" formAction={async () => { 'use server'; await decide(app.id, 'rejected'); }}>Reject</button>
      </form>
    </>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add src/app/admin/applications
git commit -m "feat(admin): applications list + detail + accept/trial/reject"
```

---

## Task 18: Characters service + admin CRUD + public roster

**Files:**
- Create: `src/lib/characters/service.ts`, `src/app/admin/members/page.tsx`, `src/app/admin/members/actions.ts`, `src/app/roster/page.tsx`

- [ ] **Step 1: Write `src/lib/characters/service.ts`**

```ts
import { prisma } from '@/lib/db/prisma';

export async function listActiveCharacters() {
  return prisma.character.findMany({
    where: { active: true },
    orderBy: [{ name: 'asc' }],
    include: { owner: true },
  });
}

export async function listAllCharacters() {
  return prisma.character.findMany({ orderBy: [{ active: 'desc' }, { name: 'asc' }], include: { owner: true } });
}

export interface CharInput {
  name: string; className: string; spec: string; role: string;
  isMain?: boolean; active?: boolean; ownerUserId?: string | null;
}
export async function createCharacter(i: CharInput) {
  return prisma.character.create({
    data: {
      name: i.name, class: i.className, spec: i.spec, role: i.role,
      isMain: i.isMain ?? false, active: i.active ?? true, ownerUserId: i.ownerUserId ?? null,
    },
  });
}
export async function updateCharacter(id: string, i: Partial<CharInput>) {
  return prisma.character.update({
    where: { id },
    data: {
      ...(i.name !== undefined && { name: i.name }),
      ...(i.className !== undefined && { class: i.className }),
      ...(i.spec !== undefined && { spec: i.spec }),
      ...(i.role !== undefined && { role: i.role }),
      ...(i.isMain !== undefined && { isMain: i.isMain }),
      ...(i.active !== undefined && { active: i.active }),
      ...(i.ownerUserId !== undefined && { ownerUserId: i.ownerUserId }),
    },
  });
}
export async function deactivateCharacter(id: string) {
  return prisma.character.update({ where: { id }, data: { active: false } });
}
```

- [ ] **Step 2: Write `src/app/admin/members/actions.ts`**

```ts
'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth } from '@/app/api/auth/[...nextauth]/route';
import { createCharacter, deactivateCharacter, updateCharacter } from '@/lib/characters/service';
import { writeAudit } from '@/lib/audit/log';
import { prisma } from '@/lib/db/prisma';

async function officer() {
  const session = await auth();
  const discordId = (session as any)?.discordId as string | undefined;
  if (!discordId) redirect('/login');
  const roles = ((session as any)?.roles ?? []) as string[];
  if (!roles.includes('officer')) redirect('/403');
  const actor = await prisma.user.findUnique({ where: { discordId } });
  if (!actor) redirect('/login');
  return actor;
}

export async function createCharacterAction(data: FormData) {
  const actor = await officer();
  const name = String(data.get('name') ?? '').trim();
  const className = String(data.get('className') ?? '').trim();
  const spec = String(data.get('spec') ?? '').trim();
  const role = String(data.get('role') ?? 'dps');
  const isMain = data.get('isMain') === 'on';
  if (!name || !className || !spec) return;
  const ch = await createCharacter({ name, className, spec, role, isMain });
  await writeAudit({ actorUserId: actor.id, action: 'character.create', targetType: 'character', targetId: ch.id, diff: { after: ch } });
  revalidatePath('/admin/members');
  revalidatePath('/roster');
}

export async function deactivateAction(id: string) {
  const actor = await officer();
  await deactivateCharacter(id);
  await writeAudit({ actorUserId: actor.id, action: 'character.deactivate', targetType: 'character', targetId: id });
  revalidatePath('/admin/members');
  revalidatePath('/roster');
}
```

- [ ] **Step 3: Write `src/app/admin/members/page.tsx`**

```tsx
import { listAllCharacters } from '@/lib/characters/service';
import { createCharacterAction, deactivateAction } from './actions';
import { Input } from '@/components/ui/Input';

export default async function AdminMembers() {
  const chars = await listAllCharacters();
  return (
    <>
      <h1>Members</h1>
      <section className="card" style={{ marginBottom: '1rem' }}>
        <div className="label">Create character</div>
        <form action={createCharacterAction} style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr) auto', gap: '0.5rem', marginTop: '0.5rem' }}>
          <Input name="name" placeholder="Name" required />
          <Input name="className" placeholder="Class" required />
          <Input name="spec" placeholder="Spec" required />
          <select name="role" defaultValue="dps" style={{ background: 'var(--bg-elev)', color: 'var(--fg)', border: '1px solid var(--border)', padding: '0.55rem 0.75rem', borderRadius: 'var(--radius)' }}>
            <option value="tank">Tank</option><option value="healer">Healer</option><option value="dps">DPS</option>
          </select>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}><input type="checkbox" name="isMain" /> Main</label>
          <button className="btn" type="submit">Add</button>
        </form>
      </section>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
            <th style={{ padding: '0.5rem' }}>Name</th>
            <th style={{ padding: '0.5rem' }}>Class</th>
            <th style={{ padding: '0.5rem' }}>Spec</th>
            <th style={{ padding: '0.5rem' }}>Role</th>
            <th style={{ padding: '0.5rem' }}>Main</th>
            <th style={{ padding: '0.5rem' }}>Active</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {chars.map((c) => (
            <tr key={c.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '0.5rem' }}>{c.name}</td>
              <td style={{ padding: '0.5rem' }}>{c.class}</td>
              <td style={{ padding: '0.5rem' }}>{c.spec}</td>
              <td style={{ padding: '0.5rem' }}>{c.role}</td>
              <td style={{ padding: '0.5rem' }}>{c.isMain ? '✔' : ''}</td>
              <td style={{ padding: '0.5rem' }}>{c.active ? '✔' : ''}</td>
              <td style={{ padding: '0.5rem', textAlign: 'right' }}>
                {c.active && (
                  <form action={async () => { 'use server'; await deactivateAction(c.id); }}>
                    <button className="btn secondary" type="submit">Deactivate</button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
```

- [ ] **Step 4: Write `src/app/roster/page.tsx`**

```tsx
import { listActiveCharacters } from '@/lib/characters/service';

export default async function RosterPage() {
  const chars = await listActiveCharacters();
  return (
    <>
      <h1>Roster</h1>
      <p>Active characters on Persistent's roster.</p>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
            <th style={{ padding: '0.5rem' }}>Name</th>
            <th style={{ padding: '0.5rem' }}>Class</th>
            <th style={{ padding: '0.5rem' }}>Spec</th>
            <th style={{ padding: '0.5rem' }}>Role</th>
            <th style={{ padding: '0.5rem' }}>Main</th>
          </tr>
        </thead>
        <tbody>
          {chars.map((c) => (
            <tr key={c.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '0.5rem' }}>{c.name}</td>
              <td style={{ padding: '0.5rem' }}>{c.class}</td>
              <td style={{ padding: '0.5rem' }}>{c.spec}</td>
              <td style={{ padding: '0.5rem' }}>{c.role}</td>
              <td style={{ padding: '0.5rem' }}>{c.isMain ? '✔' : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
```

- [ ] **Step 5: Commit**

```bash
git add src/lib/characters src/app/admin/members src/app/roster
git commit -m "feat(members): characters service + admin CRUD + approved-only roster"
```

---

## Task 19: Admin settings editor

**Files:**
- Create: `src/app/admin/settings/page.tsx`, `src/app/admin/settings/actions.ts`

- [ ] **Step 1: Write `src/app/admin/settings/actions.ts`**

```ts
'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth } from '@/app/api/auth/[...nextauth]/route';
import { setSetting } from '@/lib/settings/store';
import { writeAudit } from '@/lib/audit/log';
import { prisma } from '@/lib/db/prisma';

async function officer() {
  const session = await auth();
  const discordId = (session as any)?.discordId as string | undefined;
  if (!discordId) redirect('/login');
  const roles = ((session as any)?.roles ?? []) as string[];
  if (!roles.includes('officer')) redirect('/403');
  const actor = await prisma.user.findUnique({ where: { discordId } });
  if (!actor) redirect('/login');
  return actor;
}

export async function saveSettingsAction(data: FormData) {
  const actor = await officer();
  const keys = [
    'home.heroText', 'home.recruitmentStatus',
    'progression.summary', 'progression.tierName',
    'about.rulesMarkdown', 'about.lootMarkdown', 'about.scheduleMarkdown',
  ];
  const diff: Record<string, string> = {};
  for (const k of keys) {
    const v = data.get(k);
    if (typeof v === 'string') { await setSetting(k, v); diff[k] = v; }
  }
  await writeAudit({ actorUserId: actor.id, action: 'settings.update', targetType: 'settings', targetId: 'global', diff });
  revalidatePath('/');
  revalidatePath('/about');
  revalidatePath('/progression');
  revalidatePath('/admin/settings');
}
```

- [ ] **Step 2: Write `src/app/admin/settings/page.tsx`**

```tsx
import { getSetting } from '@/lib/settings/store';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { saveSettingsAction } from './actions';

export default async function AdminSettings() {
  const values = {
    'home.heroText': await getSetting<string>('home.heroText', 'Persistent — recruiting for Classic+'),
    'home.recruitmentStatus': await getSetting<string>('home.recruitmentStatus', 'Open: Healers, Tanks, DPS'),
    'progression.summary': await getSetting<string>('progression.summary', 'Classic+ launch pending'),
    'progression.tierName': await getSetting<string>('progression.tierName', 'Classic+ Tier 1'),
    'about.rulesMarkdown': await getSetting<string>('about.rulesMarkdown', ''),
    'about.lootMarkdown': await getSetting<string>('about.lootMarkdown', ''),
    'about.scheduleMarkdown': await getSetting<string>('about.scheduleMarkdown', ''),
  };
  return (
    <>
      <h1>Settings</h1>
      <form action={saveSettingsAction} style={{ display: 'grid', gap: '0.75rem', maxWidth: 820 }}>
        <label>Home — hero text<Input name="home.heroText" defaultValue={values['home.heroText']} /></label>
        <label>Home — recruitment status<Input name="home.recruitmentStatus" defaultValue={values['home.recruitmentStatus']} /></label>
        <label>Progression — tier name<Input name="progression.tierName" defaultValue={values['progression.tierName']} /></label>
        <label>Progression — summary<Input name="progression.summary" defaultValue={values['progression.summary']} /></label>
        <label>About — rules (Markdown)<Textarea name="about.rulesMarkdown" defaultValue={values['about.rulesMarkdown']} rows={8} /></label>
        <label>About — loot policy (Markdown)<Textarea name="about.lootMarkdown" defaultValue={values['about.lootMarkdown']} rows={8} /></label>
        <label>About — raid schedule (Markdown)<Textarea name="about.scheduleMarkdown" defaultValue={values['about.scheduleMarkdown']} rows={6} /></label>
        <button className="btn" type="submit">Save</button>
      </form>
    </>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add src/app/admin/settings
git commit -m "feat(admin): settings editor for editable page content"
```

---

## Task 20: Dev seed script

**Files:**
- Create: `scripts/seed.ts`

- [ ] **Step 1: Write `scripts/seed.ts`**

```ts
import { prisma } from '../src/lib/db/prisma';

async function main() {
  await prisma.auditLog.deleteMany();
  await prisma.application.deleteMany();
  await prisma.character.deleteMany();
  await prisma.user.deleteMany();
  await prisma.setting.deleteMany();

  const officer = await prisma.user.create({ data: { discordId: 'dev-officer', displayName: 'Dev Officer', discordRoles: ['officer'] } });
  const approved = await prisma.user.create({ data: { discordId: 'dev-approved', displayName: 'Dev Approved', discordRoles: ['approved'] } });
  const applicant = await prisma.user.create({ data: { discordId: 'dev-applicant', displayName: 'Dev Applicant' } });

  await prisma.character.createMany({ data: [
    { name: 'Officerella', class: 'Priest', spec: 'Holy', role: 'healer', ownerUserId: officer.id, isMain: true },
    { name: 'Approvinator', class: 'Warrior', spec: 'Fury', role: 'dps', ownerUserId: approved.id, isMain: true },
  ]});

  await prisma.application.create({ data: {
    applicantUserId: applicant.id,
    charName: 'Thrallina', class: 'Shaman', spec: 'Enhancement', role: 'dps',
    answers: { experience: 'Cleared AQ40 on private realm', availability: 'Wed/Sun 20-23', computer: 'Fiber, stable', why: 'Persistent name fits my playstyle', other: '' },
    status: 'pending',
  }});

  await prisma.setting.createMany({ data: [
    { key: 'home.heroText', value: 'Persistent — Horde, EU, Classic+' },
    { key: 'home.recruitmentStatus', value: 'Open to exceptional applicants of any role' },
    { key: 'progression.tierName', value: 'Classic+ Tier 1' },
    { key: 'progression.summary', value: 'Awaiting Classic+ launch' },
  ]});

  console.log('Seeded.');
}
main().finally(() => prisma.$disconnect());
```

- [ ] **Step 2: Run seed**

Run: `npm run seed`
Expected: `Seeded.` output, 3 users + 2 characters + 1 application in db.

- [ ] **Step 3: Commit**

```bash
git add scripts/seed.ts
git commit -m "chore(seed): dev seed script"
```

---

## Task 21: E2E smoke test

**Files:**
- Create: `tests/e2e/smoke.spec.ts`

- [ ] **Step 1: Write `tests/e2e/smoke.spec.ts`**

```ts
import { test, expect } from '@playwright/test';

test('home page renders and links work', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('link', { name: /apply/i }).first().click();
  await expect(page).toHaveURL(/\/apply$/);
  await expect(page.getByRole('heading', { name: /apply/i })).toBeVisible();
});

test('about and progression pages render', async ({ page }) => {
  await page.goto('/about');
  await expect(page.getByRole('heading', { name: /about persistent/i })).toBeVisible();
  await page.goto('/progression');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('admin is blocked when unauthenticated', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login/);
});

test('roster is blocked when unauthenticated', async ({ page }) => {
  await page.goto('/roster');
  await expect(page).toHaveURL(/\/login/);
});
```

- [ ] **Step 2: Run E2E (dev server must be up)**

Run: `npm run dev` in one terminal, then in another: `npx playwright install chromium && npx playwright test`
Expected: 4 tests passing.

- [ ] **Step 3: Commit**

```bash
git add tests/e2e
git commit -m "test(e2e): smoke tests for public routes + auth redirects"
```

---

## Task 22: Production Dockerfile

**Files:**
- Create: `Dockerfile`, `.dockerignore`

- [ ] **Step 1: Write `Dockerfile`**

```dockerfile
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=nextjs:nodejs /app/node_modules/@prisma/client ./node_modules/@prisma/client
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
```

- [ ] **Step 2: Write `.dockerignore`**

```
node_modules
.next
.git
.env
.env.*
!.env.example
tests
playwright-report
test-results
docs
.superpowers
```

- [ ] **Step 3: Build the image**

Run: `docker build -t persistent-web:phase1 .`
Expected: successful build, image tagged.

- [ ] **Step 4: Commit**

```bash
git add Dockerfile .dockerignore
git commit -m "build: production Dockerfile for next.js standalone"
```

---

## Task 23: Production Docker Compose stack (web + db + caddy + ofelia + backup)

**Files:**
- Create: `compose.yaml`, `Caddyfile`, `ofelia/config.ini`, `backup.sh`

- [ ] **Step 1: Write `Caddyfile`**

```
{$SITE_HOSTNAME:localhost} {
  encode zstd gzip
  reverse_proxy web:3000
  # Caddy automatically provisions Let's Encrypt certs when SITE_HOSTNAME is a real domain.
}
```

- [ ] **Step 2: Write `ofelia/config.ini`**

```ini
# Phase 1: no scheduled jobs yet. Phase 3 adds poll-raid-helper, poll-wcl, weekly-decay.
[global]
smtp-host=
```

- [ ] **Step 3: Write `backup.sh`**

```bash
#!/bin/sh
set -eu
TS=$(date -u +%Y%m%d-%H%M%S)
DEST=/backups/persistent-${TS}.sql.gz
pg_dump -h db -U "${POSTGRES_USER}" "${POSTGRES_DB}" | gzip > "${DEST}"
# Retain only the last 30 backups
ls -1t /backups/persistent-*.sql.gz | tail -n +31 | xargs -r rm --
echo "Backup written to ${DEST}"
```

- [ ] **Step 4: Make backup.sh executable**

Run: `chmod +x backup.sh`

- [ ] **Step 5: Write `compose.yaml`**

```yaml
services:
  db:
    image: postgres:16-alpine
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: ${POSTGRES_DB}
    volumes:
      - db-data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER} -d ${POSTGRES_DB}"]
      interval: 10s
      timeout: 5s
      retries: 10

  web:
    build: .
    image: persistent-web:phase1
    restart: unless-stopped
    depends_on:
      db:
        condition: service_healthy
    environment:
      NODE_ENV: production
      DATABASE_URL: postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB}
      NEXTAUTH_URL: ${NEXTAUTH_URL}
      NEXTAUTH_SECRET: ${NEXTAUTH_SECRET}
      DISCORD_CLIENT_ID: ${DISCORD_CLIENT_ID}
      DISCORD_CLIENT_SECRET: ${DISCORD_CLIENT_SECRET}
      DISCORD_BOT_TOKEN: ${DISCORD_BOT_TOKEN}
      DISCORD_GUILD_ID: ${DISCORD_GUILD_ID}
      DISCORD_ROLE_APPROVED_ID: ${DISCORD_ROLE_APPROVED_ID}
      DISCORD_ROLE_OFFICER_ID: ${DISCORD_ROLE_OFFICER_ID}
      DISCORD_WEBHOOK_APPLICATIONS_URL: ${DISCORD_WEBHOOK_APPLICATIONS_URL}
    command: sh -c "npx prisma migrate deploy && node server.js"
    expose:
      - "3000"

  caddy:
    image: caddy:2-alpine
    restart: unless-stopped
    depends_on:
      - web
    ports:
      - "80:80"
      - "443:443"
    environment:
      SITE_HOSTNAME: ${SITE_HOSTNAME}
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy-data:/data
      - caddy-config:/config

  cron:
    image: mcuadros/ofelia:latest
    restart: unless-stopped
    depends_on:
      - web
    command: daemon --config=/etc/ofelia/config.ini
    volumes:
      - ./ofelia/config.ini:/etc/ofelia/config.ini:ro

  backup:
    image: postgres:16-alpine
    restart: unless-stopped
    depends_on:
      db:
        condition: service_healthy
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: ${POSTGRES_DB}
      PGPASSWORD: ${POSTGRES_PASSWORD}
    volumes:
      - ./backup.sh:/usr/local/bin/backup.sh:ro
      - backup-data:/backups
    entrypoint: ["sh", "-c", "while true; do /usr/local/bin/backup.sh; sleep 86400; done"]

volumes:
  db-data:
  caddy-data:
  caddy-config:
  backup-data:
```

- [ ] **Step 6: Extend `.env.example` with production vars**

Append to `.env.example`:
```
# Production-only
SITE_HOSTNAME=localhost
POSTGRES_USER=persistent
POSTGRES_PASSWORD=change-me
POSTGRES_DB=persistent
```

- [ ] **Step 7: Smoke-test compose**

Run: `cp .env.example .env.prod` and fill in secrets. Then `docker compose --env-file .env.prod up -d --build`.
Expected: `db`, `web`, `caddy`, `cron`, `backup` all running. `curl http://localhost/` returns the home page HTML.

- [ ] **Step 8: Commit**

```bash
git add compose.yaml Caddyfile ofelia backup.sh .env.example
git commit -m "feat(infra): production docker compose stack (web, db, caddy, cron, backup)"
```

---

## Manual verification (post-task checklist before calling Phase 1 complete)

- [ ] `npm run test` — all unit and integration tests pass
- [ ] `npm run e2e` — all smoke tests pass
- [ ] Stack boots via `docker compose --env-file .env.prod up -d --build`
- [ ] HTTPS certificate is provisioned by Caddy when `SITE_HOSTNAME` is a real domain
- [ ] Signing in with a Discord account that has the Officer role grants access to `/admin/*`
- [ ] Signing in with Approved (not Officer) sees `/roster` but is blocked from `/admin/*`
- [ ] An applicant can submit `/apply` and the Discord webhook fires
- [ ] Officer can accept/reject/trial an application
- [ ] Officer can add and deactivate characters; roster reflects active members
- [ ] Officer can edit home / about / progression content in `/admin/settings`
- [ ] Backup container writes a `.sql.gz` file to the `backup-data` volume

## Deferred to later phases (documented in the spec)

Reference `docs/superpowers/specs/2026-04-20-persistent-guild-site-design.md` §12:

- **Phase 2 — EPGP core manual:** ledger, standings views, `/epgp` pages, manual officer adjustments, addon import/export with preview, weekly decay.
- **Phase 3 — Automation:** Raid-Helper polling for signups, WCL polling for parses + end-of-raid attendance, `/raids` pages. This is where `ofelia` gets actual scheduled jobs.
- **Phase 4 — Classic+ launch readiness:** zone/encounter ID configuration surface, content pass on `/` and `/about`, backup restore drill.
- **Phase 4.5 — Polish (deferred):** highlight kills feed, loot-awarded history per raid, per-character PR chart.

Each phase gets its own plan document under `docs/superpowers/plans/` after the previous phase ships and has been exercised.





