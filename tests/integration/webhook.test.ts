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
