import { describe, expect, it } from 'vitest';
import { formatNum } from './format';

describe('formatNum', () => {
  it('shortens with K/M/B and beyond', () => {
    expect(formatNum(0)).toBe('0');
    expect(formatNum(999)).toBe('999');
    expect(formatNum(999.6)).toBe('1K');
    expect(formatNum(1000)).toBe('1K');
    expect(formatNum(1234)).toBe('1.2K');
    expect(formatNum(1999)).toBe('1.9K');
    expect(formatNum(12345)).toBe('12.3K');
    expect(formatNum(123456)).toBe('123K');
    expect(formatNum(1e6)).toBe('1M');
    expect(formatNum(3.4e6)).toBe('3.4M');
    expect(formatNum(5.6e9)).toBe('5.6B');
    expect(formatNum(7.8e12)).toBe('7.8T');
    expect(formatNum(1e15)).toBe('1Qa');
    expect(formatNum(2e36)).toBe('2aa');
    expect(formatNum(-1500)).toBe('-1.5K');
    expect(formatNum(2.5, 1)).toBe('2.5');
  });
});
