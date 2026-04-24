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

  it('clamps above 100 to 100 EP', () => {
    expect(parseToEp(101)).toBe(100);
    expect(parseToEp(999)).toBe(100);
  });
});
