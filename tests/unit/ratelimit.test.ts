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
