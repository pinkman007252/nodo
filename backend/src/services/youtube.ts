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

export interface PublicSearchVideo {
  id: string;
  youtube_video_id: string;
  title: string;
  description: string;
  channel_id: string;
  channel_name: string;
  thumbnail_url: string;
  duration_seconds: number;
  language: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  published_at: string;
  category_id: string | null;
  review_status: 'approved';
  editorial_description: string | null;
  featured: boolean;
  category: null;
}

function parseClockDur(str?: string): number {
  if (!str || /live|upcoming|short/i.test(str)) return 0;
  const parts = str.trim().split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

const pubVideoCache = new Map<string, PublicSearchVideo>();

/** Public YouTube search fallback for queries beyond the seeded catalog (cached, fast timeout). */
export async function searchPublicYouTube(
  query: string,
  limit = 12,
  opts: { longOnly?: boolean; minSeconds?: number; maxSeconds?: number | null } = {},
): Promise<PublicSearchVideo[]> {
  const cleanQ = query.trim();
  if (cleanQ.length < 2) return [];
  const minSec = opts.minSeconds ?? 600;
  const maxSec = opts.maxSeconds ?? 43200;
  const longFlag = opts.longOnly ? '1' : '0';
  return cached(`pubsearch:${cleanQ.toLowerCase()}:${limit}:${longFlag}:${minSec}:${maxSec}`, async () => {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 3500);
    try {
      const sp = opts.longOnly ? '&sp=EgIYAg%3D%3D' : '';
      const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanQ)}${sp}`;
      const res = await fetch(url, {
        signal: ac.signal,
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          'accept-language': 'en-US,en;q=0.9',
        },
      });
      if (!res.ok) return [];
      const html = await res.text();
      const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
      if (!match) return [];
      const data = JSON.parse(match[1]);
      const items: PublicSearchVideo[] = [];
      const seen = new Set<string>();
      const walk = (node: any) => {
        if (!node || typeof node !== 'object' || items.length >= limit) return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        const v = node.videoRenderer;
        if (v?.videoId && YT_ID.test(v.videoId) && !seen.has(v.videoId)) {
          const title = (v.title?.runs?.map((r: any) => r.text).join('') || v.title?.simpleText || '').trim();
          const dur = parseClockDur(v.lengthText?.simpleText);
          const channel = (v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || 'YouTube').trim();
          if (title && dur >= minSec && dur <= maxSec) {
            seen.add(v.videoId);
            const entry: PublicSearchVideo = {
              id: `yt-${v.videoId}`,
              youtube_video_id: v.videoId,
              title: title.slice(0, 190),
              description: `${title} — by ${channel} on YouTube.`,
              channel_id: `yt:${channel.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'youtube'}`,
              channel_name: channel.slice(0, 100),
              thumbnail_url: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
              duration_seconds: dur,
              language: 'en',
              difficulty: dur >= 3600 ? 'advanced' : 'intermediate',
              published_at: new Date().toISOString(),
              category_id: null,
              review_status: 'approved',
              editorial_description: null,
              featured: false,
              category: null,
            };
            pubVideoCache.set(v.videoId, entry);
            if (pubVideoCache.size > 1000) pubVideoCache.delete(pubVideoCache.keys().next().value as string);
            items.push(entry);
          }
        }
        for (const val of Object.values(node)) {
          if (val && typeof val === 'object') walk(val);
        }
      };
      walk(data);
      return items;
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  });
}

export async function resolvePublicYouTubeVideo(ytId: string): Promise<PublicSearchVideo | null> {
  if (!YT_ID.test(ytId)) return null;
  const cachedEntry = pubVideoCache.get(ytId);
  if (cachedEntry && cachedEntry.duration_seconds > 0) return cachedEntry;
  return cached(`pubvid:${ytId}`, async () => {
    let title = `YouTube Video (${ytId})`;
    let channel = 'YouTube';
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 3000);
    try {
      const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${ytId}&format=json`, { signal: ac.signal });
      if (res.ok) {
        const d: any = await res.json();
        if (typeof d?.title === 'string' && d.title.trim()) title = d.title.trim().slice(0, 190);
        if (typeof d?.author_name === 'string' && d.author_name.trim()) channel = d.author_name.trim().slice(0, 100);
      }
    } catch { /* fallback title */ } finally {
      clearTimeout(timer);
    }
    return {
      id: `yt-${ytId}`,
      youtube_video_id: ytId,
      title,
      description: `${title} — by ${channel}.`,
      channel_id: `yt:${channel.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'youtube'}`,
      channel_name: channel,
      thumbnail_url: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      duration_seconds: 0,
      language: 'en',
      difficulty: 'intermediate',
      published_at: new Date().toISOString(),
      category_id: null,
      review_status: 'approved',
      editorial_description: null,
      featured: false,
      category: null,
    };
  });
}
