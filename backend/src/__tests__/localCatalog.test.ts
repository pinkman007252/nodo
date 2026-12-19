import { describe, expect, it } from 'vitest';
import {
  getLocalVideoById,
  LOCAL_CATEGORIES,
  LOCAL_PATHS,
  LOCAL_VIDEOS,
  localCategoriesWithCounts,
  localSuggest,
  queryLocalVideos,
} from '../services/localCatalog.js';
import { meetsMinimumDuration } from '../utils/duration.js';

describe('localCatalog (HackerTube seed)', () => {
  it('enforces the 10-minute minimum, unique YouTube IDs, and valid categories on all videos', () => {
    expect(LOCAL_VIDEOS.length).toBeGreaterThanOrEqual(4000);
    const catIds = new Set(LOCAL_CATEGORIES.map((c) => c.id));
    const seenYt = new Set<string>();
    for (const v of LOCAL_VIDEOS) {
      expect(meetsMinimumDuration(v.duration_seconds)).toBe(true);
      expect(v.youtube_video_id).toMatch(/^[A-Za-z0-9_-]{11}$/);
      expect(seenYt.has(v.youtube_video_id)).toBe(false);
      seenYt.add(v.youtube_video_id);
      expect(catIds.has(v.category_id)).toBe(true);
      expect(v.review_status).toBe('approved');
    }
  });

  it('filters by category, type (including lecture and documentary), freshness, tag, duration, and query', () => {
    const talks = queryLocalVideos({ type: 'talk', freshness: 'evergreen' });
    expect(talks.total).toBeGreaterThan(0);
    expect(talks.rows.every((v) => v.video_type === 'talk' && v.freshness === 'evergreen')).toBe(true);

    const lectures = queryLocalVideos({ type: 'lecture' });
    expect(lectures.total).toBeGreaterThanOrEqual(5);
    expect(lectures.rows.every((v) => v.video_type === 'lecture')).toBe(true);

    const docs = queryLocalVideos({ type: 'documentary' });
    expect(docs.total).toBeGreaterThanOrEqual(4);

    const longs = queryLocalVideos({ duration: '60+', sort: 'longest' });
    expect(longs.total).toBeGreaterThan(10);
    expect(longs.rows.every((v) => v.duration_seconds >= 3600)).toBe(true);
    for (let i = 1; i < longs.rows.length; i++) {
      expect(longs.rows[i - 1].duration_seconds).toBeGreaterThanOrEqual(longs.rows[i].duration_seconds);
    }

    const karpathy = queryLocalVideos({ q: 'Karpathy' });
    expect(karpathy.total).toBeGreaterThanOrEqual(2);

    const tagged = queryLocalVideos({ tag: '#haskell' });
    expect(tagged.total).toBeGreaterThanOrEqual(1);
  });

  it('populates all 12 categories with 300+ videos each, suggestions, related videos, and 20 learning paths', () => {
    const cats = localCategoriesWithCounts();
    expect(cats.length).toBe(12);
    expect(cats.every((c) => c.video_count >= 300)).toBe(true);
    expect(cats.reduce((acc, c) => acc + c.video_count, 0)).toBe(LOCAL_VIDEOS.length);

    expect(localSuggest('Fourier').some((s) => s.type === 'video' || s.type === 'tag')).toBe(true);
    const detail = getLocalVideoById(LOCAL_VIDEOS[0].id);
    expect(detail?.related.length).toBeGreaterThan(0);
    expect(detail?.related.every((r) => r.id !== LOCAL_VIDEOS[0].id)).toBe(true);
    expect(LOCAL_PATHS.length).toBeGreaterThanOrEqual(20);
  });
});
