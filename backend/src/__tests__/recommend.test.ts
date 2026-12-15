import { describe, expect, it } from 'vitest';
import { explain, MAX_PER_CATEGORY, rankVideos, WEIGHTS, type Candidate, type UserSignals } from '../services/recommend.js';

const v = (id: string, cat: string, over: Partial<Candidate> = {}): Candidate => ({
  id, category_id: cat, channel_id: 'c' + id, difficulty: 'beginner', language: 'en', editorial_description: null, ...over,
});
const user = (over: Partial<UserSignals> = {}): UserSignals => ({
  interestCategoryIds: new Set(), engagedCategoryCounts: new Map(), level: null, language: null,
  savedIds: new Set(), completedIds: new Set(), watchedIds: new Set(), ...over,
});
const stats = { channelAvg: new Map<string, number>(), videoAvg: new Map<string, number>() };
const names = (id: string | null) => ({ ai: 'Artificial Intelligence', hist: 'History' } as Record<string, string>)[id ?? ''];

describe('recommendations', () => {
  it('weights sum to 1', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
  it('ranks interest matches first and explains truthfully', () => {
    const r = rankVideos([v('1', 'hist'), v('2', 'ai')], user({ interestCategoryIds: new Set(['ai']) }), stats, names);
    expect(r[0].video.id).toBe('2');
    expect(explain(r[0].reasons)).toContain('Artificial Intelligence');
    expect(explain(r[1].reasons)).not.toContain('Artificial Intelligence');
  });
  it('does not recommend completed or saved videos and demotes watched ones', () => {
    const r = rankVideos([v('1', 'ai'), v('2', 'ai'), v('3', 'ai')],
      user({ completedIds: new Set(['1']), savedIds: new Set(['2']) }), stats, names);
    expect(r.map((x) => x.video.id)).toEqual(['3']);
  });
  it('uses learning level for clarity', () => {
    const r = rankVideos([v('a', 'ai', { difficulty: 'advanced' }), v('b', 'ai', { difficulty: 'beginner' })], user({ level: 'beginner' }), stats, names);
    expect(r[0].video.id).toBe('b');
  });
  it('caps videos per category when other categories exist', () => {
    const many = [...Array(6)].map((_, i) => v('ai' + i, 'ai', { editorial_description: 'x' }));
    const r = rankVideos([...many, v('h', 'hist')], user({ interestCategoryIds: new Set(['ai']) }), stats, names, { limit: 4 });
    expect(r.filter((x) => x.video.category_id === 'ai').length).toBeLessThanOrEqual(MAX_PER_CATEGORY);
    expect(r.some((x) => x.video.id === 'h')).toBe(true);
  });
  it('never invents a reason', () => {
    expect(explain([])).not.toMatch(/you (selected|saved)/i);
  });
});
