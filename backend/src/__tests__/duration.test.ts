import { describe, expect, it } from 'vitest';
import { bucketRange, meetsMinimumDuration, parseISODuration } from '../utils/duration.js';

describe('parseISODuration', () => {
  it.each([
    ['PT10M', 600], ['PT25M', 1500], ['PT1H20M', 4800], ['PT9M59S', 599], ['PT1H', 3600],
    ['PT45S', 45], ['P0D', 0], ['P1DT1H', 90000], ['PT1H2M3S', 3723],
  ])('%s -> %i', (iso, s) => expect(parseISODuration(iso)).toBe(s));
  it.each([[''], ['10 minutes'], ['PT'], ['P'], [undefined], [null], ['PTM']])('rejects %s', (v) =>
    expect(parseISODuration(v as any)).toBeNull());
});

describe('minimum duration', () => {
  it('accepts exactly 600s and above', () => {
    expect(meetsMinimumDuration(600)).toBe(true);
    expect(meetsMinimumDuration(4800)).toBe(true);
  });
  it('rejects below 600s and invalid', () => {
    expect(meetsMinimumDuration(599)).toBe(false);
    expect(meetsMinimumDuration(null)).toBe(false);
    expect(meetsMinimumDuration(undefined)).toBe(false);
  });
  it('buckets', () => {
    expect(bucketRange('10-20')).toEqual({ min: 600, max: 1200 });
    expect(bucketRange('60+')).toEqual({ min: 3600, max: null });
  });
});
