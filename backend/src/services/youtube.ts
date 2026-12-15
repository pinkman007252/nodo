import { env, youtubeConfigured } from '../config/env.js';
import { ApiError } from '../utils/errors.js';
import { meetsMinimumDuration, parseISODuration } from '../utils/duration.js';

const BASE = 'https://www.googleapis.com/youtube/v3';
const YT_ID = /^[A-Za-z0-9_-]{11}$/;

export interface YouTubeVideo {
  youtube_video_id: string;
  title: string;
  description: string;
  channel_id: string;
  channel_name: string;
  thumbnail_url: string | null;
  duration_seconds: number;
  language: string;
  published_at: string | null;
}

interface RawVideo {
  id: string;
  snippet?: any;
  contentDetails?: { duration?: string };
  status?: { privacyStatus?: string; embeddable?: boolean; uploadStatus?: string };
}

/** Pure eligibility check, applied to every video regardless of what search filter was used. */
export function toEligibleVideo(raw: RawVideo): YouTubeVideo | null {
  const seconds = parseISODuration(raw.contentDetails?.duration);
  if (!meetsMinimumDuration(seconds)) return null;
  if (raw.status?.privacyStatus !== 'public' || raw.status?.embeddable === false) return null;
  if (raw.snippet?.liveBroadcastContent && raw.snippet.liveBroadcastContent !== 'none') return null;
  const s = raw.snippet ?? {};
  if (!s.title || !YT_ID.test(raw.id)) return null;
  if (/#shorts?\b/i.test(`${s.title} ${s.description ?? ''}`.slice(0, 300))) return null;
  const t = s.thumbnails ?? {};
  return {
    youtube_video_id: raw.id,
    title: s.title,
    description: s.description ?? '',
    channel_id: s.channelId,
    channel_name: s.channelTitle,
    thumbnail_url: (t.maxres ?? t.high ?? t.medium ?? t.default)?.url ?? null,
    duration_seconds: seconds as number,
    language: (s.defaultAudioLanguage ?? s.defaultLanguage ?? 'en').slice(0, 2).toLowerCase(),
    published_at: s.publishedAt ?? null,
  };
}

// ---- tiny TTL cache to protect quota ----
const cache = new Map<string, { at: number; value: unknown }>();
const TTL_MS = 10 * 60 * 1000;
const cached = async <T>(key: string, fn: () => Promise<T>): Promise<T> => {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as T;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return value;
};
export const clearYouTubeCache = () => cache.clear();

async function call(path: string, params: Record<string, string>) {
  if (!youtubeConfigured) {
    throw new ApiError(503, 'youtube_not_configured', 'YouTube API key is not configured. Set YOUTUBE_API_KEY on the backend.');
  }
  const url = `${BASE}/${path}?${new URLSearchParams({ ...params, key: env.YOUTUBE_API_KEY })}`;
  let res: Response;
  try { res = await fetch(url); } catch { throw new ApiError(502, 'youtube_unreachable', 'Could not reach YouTube.'); }
  if (res.ok) return res.json() as Promise<any>;
  const body: any = await res.json().catch(() => ({}));
  const reason = body?.error?.errors?.[0]?.reason as string | undefined;
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded' || reason === 'rateLimitExceeded')
    throw new ApiError(429, 'youtube_quota', 'YouTube API quota exceeded. Try again later.');
  if (reason === 'keyInvalid' || reason === 'badRequest' && /API key/i.test(body?.error?.message ?? ''))
    throw new ApiError(503, 'youtube_invalid_key', 'The YouTube API key is invalid.');
  if (res.status === 403) throw new ApiError(503, 'youtube_forbidden', 'YouTube rejected the request. Check API key restrictions.');
  throw new ApiError(502, 'youtube_error', 'YouTube returned an error.');
}

/** videos.list for exact metadata; results are filtered by toEligibleVideo. Unavailable IDs are simply absent. */
export async function getVideos(ids: string[]): Promise<{ eligible: YouTubeVideo[]; rejectedIds: string[] }> {
  const valid = [...new Set(ids.filter((i) => YT_ID.test(i)))];
  const eligible: YouTubeVideo[] = [];
  for (let i = 0; i < valid.length; i += 50) {
    const chunk = valid.slice(i, i + 50);
    const data = await cached(`v:${chunk.join(',')}`, () =>
      call('videos', { part: 'snippet,contentDetails,status', id: chunk.join(','), maxResults: '50' }));
    for (const raw of data.items ?? []) {
      const v = toEligibleVideo(raw);
      if (v) eligible.push(v);
    }
  }
  const found = new Set(eligible.map((v) => v.youtube_video_id));
  return { eligible, rejectedIds: valid.filter((id) => !found.has(id)) };
}

export async function searchVideos(q: string, pageToken?: string) {
  const out: YouTubeVideo[] = [];
  let nextPageToken: string | undefined;
  // YouTube cannot filter ">=10 min": run "medium" (4-20m) and "long" (>20m), then validate exactly.
  for (const videoDuration of ['long', 'medium'] as const) {
    const data = await cached(`s:${videoDuration}:${q}:${pageToken ?? ''}`, () =>
      call('search', {
        part: 'snippet', type: 'video', q, videoDuration, videoEmbeddable: 'true',
        safeSearch: 'strict', maxResults: '25', ...(pageToken ? { pageToken } : {}),
      }));
    if (videoDuration === 'long') nextPageToken = data.nextPageToken;
    const ids = (data.items ?? []).map((i: any) => i.id?.videoId).filter(Boolean);
    out.push(...(await getVideos(ids)).eligible);
  }
  const seen = new Set<string>();
  return { items: out.filter((v) => !seen.has(v.youtube_video_id) && seen.add(v.youtube_video_id)), nextPageToken };
}

/** Accepts a bare ID or any common YouTube URL. */
export function extractVideoId(input: string): string | null {
  const s = input.trim();
  if (YT_ID.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.hostname === 'youtu.be') return YT_ID.test(u.pathname.slice(1)) ? u.pathname.slice(1) : null;
    if (/(^|\.)youtube\.com$/.test(u.hostname)) {
      const v = u.searchParams.get('v') ?? u.pathname.split('/').filter(Boolean).pop();
      return v && YT_ID.test(v) ? v : null;
    }
  } catch { /* not a URL */ }
  return null;
}
