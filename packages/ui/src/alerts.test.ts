import { describe, expect, it } from 'vitest';
import { alertHit } from './alerts-logic';

describe('alert conditions', () => {
  const a = (condition: Parameters<typeof alertHit>[0]['condition']) => ({ condition, price: 100 });
  it('crossing needs a previous price on the other side', () => {
    expect(alertHit(a('crosses'), NaN, 101)).toBe(false);
    expect(alertHit(a('crosses'), 99, 101)).toBe(true);
    expect(alertHit(a('crosses'), 101, 99)).toBe(true);
    expect(alertHit(a('crosses'), 101, 102)).toBe(false);
    expect(alertHit(a('crosses-up'), 99, 100)).toBe(true);
    expect(alertHit(a('crosses-up'), 101, 99)).toBe(false);
    expect(alertHit(a('crosses-down'), 101, 100)).toBe(true);
  });
  it('above / below are level conditions', () => {
    expect(alertHit(a('above'), NaN, 100.5)).toBe(true);
    expect(alertHit(a('below'), NaN, 100.5)).toBe(false);
  });
});
