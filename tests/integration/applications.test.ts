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
