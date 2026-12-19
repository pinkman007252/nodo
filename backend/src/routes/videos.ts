import { Router } from 'express';
import { z } from 'zod';
import { adminClient, publicClient, userClient } from '../config/supabase.js';
import { env, useLocalCatalog } from '../config/env.js';
import { getLocalVideoById, LOCAL_VIDEOS, localSuggest, queryLocalVideos } from '../services/localCatalog.js';
import { asyncHandler, dbError, ApiError, ok } from '../utils/errors.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { bucketRange } from '../utils/duration.js';
import { videoIdParam, videoListQuery, pagination } from '../validators/index.js';
import { resolvePublicYouTubeVideo, searchPublicYouTube } from '../services/youtube.js';
import { explain, rankVideos, type Candidate, type UserSignals } from '../services/recommend.js';

export const VIDEO_SELECT = '*, category:categories!videos_category_id_fkey(id,name,slug)';
const router = Router();

const clean = (q: string) => q.replace(/[,()%*\\"':]/g, ' ').replace(/\s+/g, ' ').trim();

async function queryCatalog(query: z.infer<typeof videoListQuery>) {
  if (useLocalCatalog) {
    return queryLocalVideos(query);
  }
  const db = publicClient(); // RLS: approved videos only
  let req = db.from('videos').select(VIDEO_SELECT, { count: 'exact' });

  if (query.category) {
    const { data: cat } = await db.from('categories').select('id').eq('slug', query.category).maybeSingle();
    if (!cat) return { rows: [], total: 0 };
    req = req.eq('category_id', cat.id);
  }
  if (query.q) {
    const q = clean(query.q);
    if (q) {
      const { data: cats } = await db.from('categories').select('id').ilike('name', `%${q}%`);
      const parts = [`title.ilike.%${q}%`, `channel_name.ilike.%${q}%`, `editorial_description.ilike.%${q}%`, `description.ilike.%${q}%`];
      if (cats?.length) parts.push(`category_id.in.(${cats.map((c) => c.id).join(',')})`);
      req = req.or(parts.join(','));
    }
  }
  if (query.difficulty) req = req.eq('difficulty', query.difficulty);
  if (query.language) req = req.eq('language', query.language);
  if (query.duration) {
    const { min, max } = bucketRange(query.duration);
    req = req.gte('duration_seconds', min);
    if (max) req = req.lt('duration_seconds', max);
  }
  req = query.sort === 'newest'
    ? req.order('published_at', { ascending: false, nullsFirst: false })
    : query.sort === 'longest'
      ? req.order('duration_seconds', { ascending: false })
      : req.order('featured', { ascending: false }).order('published_at', { ascending: false, nullsFirst: false });

  const from = (query.page - 1) * query.pageSize;
  const { data, count, error } = await req.range(from, from + query.pageSize - 1);
  if (error) dbError(error);
  return { rows: data ?? [], total: count ?? 0 };
}

const respondList = (query: z.infer<typeof videoListQuery>, includeYouTubeFallback = false) => async (_req: any, res: any) => {
  let { rows, total } = await queryCatalog(query);
  if (
    includeYouTubeFallback &&
    env.NODE_ENV !== 'test' &&
    query.q &&
    query.q.trim().length >= 2 &&
    query.page === 1 &&
    !query.freshness &&
    !query.tag &&
    rows.length < query.pageSize
  ) {
    const durRange = query.duration ? bucketRange(query.duration) : { min: 600, max: null };
    const catHint = query.category ? ` ${query.category.replace(/-/g, ' ')}` : '';
    const extra = await searchPublicYouTube(`${query.q}${catHint}`, query.pageSize - rows.length, {
      longOnly: query.duration === '20-40' || query.duration === '40-60' || query.duration === '60+',
      minSeconds: durRange.min,
      maxSeconds: durRange.max ? durRange.max - 1 : 43200,
    });
    const seen = new Set(rows.map((r: any) => r.youtube_video_id));
    const filtered = extra.filter((v) => !seen.has(v.youtube_video_id));
    rows = [...rows, ...filtered];
    total = Math.max(total, rows.length);
  }
  ok(res, rows, { page: query.page, pageSize: query.pageSize, total, totalPages: Math.max(1, Math.ceil(total / query.pageSize)) });
};

router.get('/', asyncHandler(async (req, res) => respondList(videoListQuery.parse(req.query), false)(req, res)));
router.get('/search', asyncHandler(async (req, res) => respondList(videoListQuery.parse(req.query), true)(req, res)));

router.get('/suggest', asyncHandler(async (req, res) => {
  const q = clean(z.string().trim().min(1).max(60).parse(req.query.q ?? ''));
  if (!q) return ok(res, []);
  if (useLocalCatalog) return ok(res, localSuggest(q));
  const db = publicClient();
  const [vids, cats] = await Promise.all([
    db.from('videos').select('title').ilike('title', `%${q}%`).limit(5),
    db.from('categories').select('name').ilike('name', `%${q}%`).limit(3),
  ]);
  ok(res, [
    ...(cats.data ?? []).map((c) => ({ type: 'category', text: c.name })),
    ...(vids.data ?? []).map((v) => ({ type: 'video', text: v.title })),
  ]);
}));

router.get('/featured', asyncHandler(async (_req, res) => {
  if (useLocalCatalog) {
    return ok(res, LOCAL_VIDEOS.filter((v) => v.featured).slice(0, 6));
  }
  const db = publicClient();
  const { data, error } = await db.from('videos').select(VIDEO_SELECT)
    .order('featured', { ascending: false }).order('published_at', { ascending: false, nullsFirst: false }).limit(6);
  if (error) dbError(error);
  ok(res, data);
}));

router.get('/recommended', requireAuth, asyncHandler(async (req, res) => {
  const refresh = req.query.refresh === 'true';
  const limit = pagination.shape.pageSize.parse(req.query.limit ?? 12);
  const me = userClient(req.token!);
  const uid = req.user!.id;

  const [profile, interests, saved, history, catalog] = await Promise.all([
    me.from('profiles').select('learning_level, preferred_language').eq('id', uid).maybeSingle(),
    me.from('user_interests').select('category_id').eq('user_id', uid),
    me.from('saved_videos').select('video_id, videos(category_id)').eq('user_id', uid),
    me.from('watch_history').select('video_id, completed, videos(category_id)').eq('user_id', uid),
    publicClient().from('videos').select(VIDEO_SELECT).order('published_at', { ascending: false, nullsFirst: false }).limit(1000),
  ]);
  for (const r of [profile, interests, saved, history, catalog]) if (r.error) dbError(r.error);

  const videos = catalog.data ?? [];
  const catNames = new Map<string, string>();
  for (const v of videos) if (v.category) catNames.set(v.category.id, v.category.name);

  const engaged = new Map<string, number>();
  const bump = (rows: any[] | null) => rows?.forEach((r) => {
    const c = r.videos?.category_id; if (c) engaged.set(c, (engaged.get(c) ?? 0) + 1);
  });
  bump(saved.data); bump(history.data);

  const signals: UserSignals = {
    interestCategoryIds: new Set((interests.data ?? []).map((i) => i.category_id)),
    engagedCategoryCounts: engaged,
    level: profile.data?.learning_level ?? null,
    language: profile.data?.preferred_language ?? null,
    savedIds: new Set((saved.data ?? []).map((s) => s.video_id)),
    completedIds: new Set((history.data ?? []).filter((h) => h.completed).map((h) => h.video_id)),
    watchedIds: new Set((history.data ?? []).map((h) => h.video_id)),
  };

  // Aggregate ratings need the service role (individual ratings are private).
  const { data: ratings } = await adminClient().from('ratings').select('video_id, rating').limit(20000);
  const byVideo = new Map<string, number[]>();
  ratings?.forEach((r) => byVideo.set(r.video_id, [...(byVideo.get(r.video_id) ?? []), r.rating]));
  const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const videoAvg = new Map([...byVideo].map(([k, v]) => [k, avg(v)]));
  const byChannel = new Map<string, number[]>();
  for (const v of videos) { const a = byVideo.get(v.id); if (a) byChannel.set(v.channel_id, [...(byChannel.get(v.channel_id) ?? []), ...a]); }
  const channelAvg = new Map([...byChannel].map(([k, v]) => [k, avg(v)]));

  const ranked = rankVideos(videos as Candidate[], signals, { channelAvg, videoAvg }, (id) => (id ? catNames.get(id) : undefined),
    { limit, jitter: refresh ? Math.random : undefined });
  const full = new Map(videos.map((v) => [v.id, v]));
  ok(res, ranked.map((r) => ({ ...full.get(r.video.id), why: explain(r.reasons) })));
}));

router.get('/:id', optionalAuth, asyncHandler(async (req, res) => {
  const { id } = videoIdParam.parse(req.params);
  if (id.startsWith('yt-')) {
    const ytId = id.slice(3);
    if (!useLocalCatalog) {
      const { data: existing } = await publicClient().from('videos').select(VIDEO_SELECT).eq('youtube_video_id', ytId).maybeSingle();
      if (existing) {
        const { data: related } = await publicClient().from('videos').select(VIDEO_SELECT)
          .eq('category_id', existing.category_id ?? '00000000-0000-0000-0000-000000000000').neq('id', existing.id).limit(6);
        return ok(res, { ...existing, related: related ?? [] });
      }
      const pub = await resolvePublicYouTubeVideo(ytId);
      if (!pub) throw new ApiError(404, 'video_not_found', 'Video not found.');
      const { data: related } = await publicClient().from('videos').select(VIDEO_SELECT).order('featured', { ascending: false }).limit(6);
      return ok(res, { ...pub, related: related ?? [] });
    }
    const localMatch = LOCAL_VIDEOS.find((v) => v.youtube_video_id === ytId);
    if (localMatch) return ok(res, getLocalVideoById(localMatch.id));
    const pub = await resolvePublicYouTubeVideo(ytId);
    if (!pub) throw new ApiError(404, 'video_not_found', 'Video not found.');
    return ok(res, { ...pub, related: LOCAL_VIDEOS.slice(0, 6) });
  }
  if (useLocalCatalog) {
    const local = getLocalVideoById(id);
    if (!local) throw new ApiError(404, 'video_not_found', 'This video is not available in the NerdStream catalogue.');
    return ok(res, local);
  }
  const { data, error } = await publicClient().from('videos').select(VIDEO_SELECT).eq('id', id).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, 'video_not_found', 'This video is not available in the NerdStream catalogue.');
  const { data: related } = await publicClient().from('videos').select(VIDEO_SELECT)
    .eq('category_id', data.category_id ?? '00000000-0000-0000-0000-000000000000').neq('id', id).limit(6);
  ok(res, { ...data, related: related ?? [] });
}));

export default router;
