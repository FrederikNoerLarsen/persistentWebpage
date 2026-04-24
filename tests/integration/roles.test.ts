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
