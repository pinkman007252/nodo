import { describe, expect, it } from 'vitest';
import { cap, formatDuration } from './utils';

describe('formatDuration', () => {
  it('formats minutes and hours', () => {
    expect(formatDuration(600)).toBe('10:00');
    expect(formatDuration(1500)).toBe('25:00');
    expect(formatDuration(4800)).toBe('1:20:00');
    expect(formatDuration(3723)).toBe('1:02:03');
  });
  it('never goes negative', () => expect(formatDuration(-5)).toBe('0:00'));
  it('capitalises', () => expect(cap('beginner')).toBe('Beginner'));
});
