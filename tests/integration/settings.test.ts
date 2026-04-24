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
