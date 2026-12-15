import { describe, expect, it } from 'vitest';
import { extractVideoId, toEligibleVideo } from '../services/youtube.js';

const base = (over: any = {}) => ({
  id: 'dQw4w9WgXcQ',
  snippet: { title: 'How neural networks learn', description: 'A deep dive', channelId: 'UC1', channelTitle: 'Chan',
    thumbnails: { high: { url: 'https://i.ytimg.com/x.jpg' } }, publishedAt: '2024-01-01T00:00:00Z', liveBroadcastContent: 'none' },
  contentDetails: { duration: 'PT25M' },
  status: { privacyStatus: 'public', embeddable: true },
  ...over,
});

describe('toEligibleVideo', () => {
  it('accepts a 25 minute public embeddable video', () => {
    const v = toEligibleVideo(base());
    expect(v?.duration_seconds).toBe(1500);
    expect(v?.thumbnail_url).toContain('ytimg');
  });
  it('rejects videos under 10 minutes even if search said "medium"', () => {
    expect(toEligibleVideo(base({ contentDetails: { duration: 'PT9M59S' } }))).toBeNull();
  });
  it('rejects private, non-embeddable, live and missing-duration videos', () => {
    expect(toEligibleVideo(base({ status: { privacyStatus: 'private', embeddable: true } }))).toBeNull();
    expect(toEligibleVideo(base({ status: { privacyStatus: 'public', embeddable: false } }))).toBeNull();
    expect(toEligibleVideo(base({ snippet: { ...base().snippet, liveBroadcastContent: 'live' } }))).toBeNull();
    expect(toEligibleVideo(base({ contentDetails: {} }))).toBeNull();
  });
  it('rejects #shorts-tagged content and malformed ids', () => {
    expect(toEligibleVideo(base({ snippet: { ...base().snippet, title: 'Cool #shorts' } }))).toBeNull();
    expect(toEligibleVideo(base({ id: 'bad' }))).toBeNull();
  });
});

describe('extractVideoId', () => {
  it('handles ids and urls', () => {
    expect(extractVideoId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5')).toBe('dQw4w9WgXcQ');
    expect(extractVideoId('https://youtu.be/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractVideoId('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(extractVideoId('nope')).toBeNull();
  });
});
