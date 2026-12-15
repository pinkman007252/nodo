import { Router } from 'express';
import { z } from 'zod';
import { adminClient } from '../config/supabase.js';
import { youtubeConfigured } from '../config/env.js';
import { asyncHandler, dbError, ApiError, ok } from '../utils/errors.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import {
  approveBody, categoryBody, idParam, importBody, pagination, pathBody, reviewBody, slugify,
} from '../validators/index.js';
import { extractVideoId, getVideos, searchVideos } from '../services/youtube.js';
import { VIDEO_SELECT } from './videos.js';

const router = Router();
router.use(requireAuth, requireAdmin);
const db = () => adminClient();
const STATUSES = ['pending', 'approved', 'rejected', 'archived'] as const;

router.get('/dashboard', asyncHandler(async (_req, res) => {
  const counts = Object.fromEntries(await Promise.all(STATUSES.map(async (s) => {
    const { count } = await db().from('videos').select('id', { count: 'exact', head: true }).eq('review_status', s);
    return [s, count ?? 0] as const;
  })));
  const [users, cats, paths] = await Promise.all([
    db().from('profiles').select('id', { count: 'exact', head: true }),
    db().from('categories').select('id', { count: 'exact', head: true }),
    db().from('learning_paths').select('id', { count: 'exact', head: true }),
  ]);
  ok(res, { videos: counts, users: users.count ?? 0, categories: cats.count ?? 0, learningPaths: paths.count ?? 0, youtubeConfigured });
}));

const listByStatus = async (status: (typeof STATUSES)[number], query: unknown) => {
  const p = pagination.parse(query);
  const from = (p.page - 1) * p.pageSize;
  const { data, count, error } = await db().from('videos').select(VIDEO_SELECT, { count: 'exact' })
    .eq('review_status', status).order('created_at', { ascending: false }).range(from, from + p.pageSize - 1);
  if (error) dbError(error);
  return { data: data ?? [], meta: { page: p.page, pageSize: p.pageSize, total: count ?? 0, totalPages: Math.max(1, Math.ceil((count ?? 0) / p.pageSize)) } };
};
router.get('/videos/pending', asyncHandler(async (req, res) => { const r = await listByStatus('pending', req.query); ok(res, r.data, r.meta); }));
router.get('/videos', asyncHandler(async (req, res) => {
  const status = z.enum(STATUSES).parse(req.query.status ?? 'pending');
  const r = await listByStatus(status, req.query); ok(res, r.data, r.meta);
}));

router.get('/youtube/search', asyncHandler(async (req, res) => {
  const q = z.string().trim().min(2).max(100).parse(req.query.q);
  const pageToken = z.string().max(200).optional().parse(req.query.pageToken);
  const { items, nextPageToken } = await searchVideos(q, pageToken);
  const { data: existing } = await db().from('videos').select('youtube_video_id, review_status').in('youtube_video_id', items.map((i) => i.youtube_video_id));
  const known = new Map((existing ?? []).map((e) => [e.youtube_video_id, e.review_status]));
  ok(res, items.map((i) => ({ ...i, existing_status: known.get(i.youtube_video_id) ?? null })), { nextPageToken });
}));

router.post('/videos/import', asyncHandler(async (req, res) => {
  const { input } = importBody.parse(req.body);
  const ytId = extractVideoId(input);
  if (!ytId) throw new ApiError(400, 'invalid_video_id', 'That is not a valid YouTube video ID or URL.');
  const { eligible } = await getVideos([ytId]);
  if (!eligible.length) {
    throw new ApiError(422, 'video_ineligible', 'This video is unavailable, private, not embeddable, live, or shorter than 10 minutes.');
  }
  const { data, error } = await db().from('videos').insert({ ...eligible[0], review_status: 'pending' }).select(VIDEO_SELECT).single();
  if (error) dbError(error);
  res.status(201); ok(res, data);
}));

async function logReview(videoId: string, reviewer: string, status: string, notes?: string) {
  await db().from('content_reviews').insert({ video_id: videoId, reviewer_id: reviewer, status, review_notes: notes ?? null });
}

router.post('/videos/approve', asyncHandler(async (req, res) => {
  const b = approveBody.parse(req.body);
  const { data: v } = await db().from('videos').select('id, duration_seconds').eq('id', b.videoId).maybeSingle();
  if (!v) throw new ApiError(404, 'video_not_found', 'Video not found.');
  if (v.duration_seconds < 600) throw new ApiError(422, 'too_short', 'Videos under 10 minutes cannot be approved.');
  const { data, error } = await db().from('videos').update({
    review_status: 'approved', category_id: b.categoryIds[0], difficulty: b.difficulty, language: b.language,
    editorial_description: b.editorialDescription ?? null, featured: b.featured,
  }).eq('id', b.videoId).select(VIDEO_SELECT).single();
  if (error) dbError(error);
  await db().from('video_categories').delete().eq('video_id', b.videoId);
  const link = await db().from('video_categories').insert(b.categoryIds.map((category_id) => ({ video_id: b.videoId, category_id })));
  if (link.error) dbError(link.error);
  await logReview(b.videoId, req.user!.id, 'approved', b.editorialDescription);
  ok(res, data);
}));

const setStatus = (status: 'rejected' | 'archived') => asyncHandler(async (req, res) => {
  const b = reviewBody.parse(req.body);
  const { data, error } = await db().from('videos').update({ review_status: status, featured: false }).eq('id', b.videoId).select(VIDEO_SELECT).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, 'video_not_found', 'Video not found.');
  await logReview(b.videoId, req.user!.id, status, b.notes);
  ok(res, data);
});
router.post('/videos/reject', setStatus('rejected'));
router.post('/videos/archive', setStatus('archived'));

/** Re-validate stored metadata (YouTube policy requires periodic refresh). Unavailable videos are archived. */
router.post('/videos/refresh', asyncHandler(async (req, res) => {
  const { data: rows, error } = await db().from('videos').select('id, youtube_video_id, review_status')
    .in('review_status', ['pending', 'approved']).order('metadata_refreshed_at', { ascending: true }).limit(50);
  if (error) dbError(error);
  if (!rows?.length) return ok(res, { refreshed: 0, archived: 0 });
  const { eligible } = await getVideos(rows.map((r) => r.youtube_video_id));
  const byId = new Map(eligible.map((v) => [v.youtube_video_id, v]));
  let refreshed = 0, archived = 0;
  for (const r of rows) {
    const fresh = byId.get(r.youtube_video_id);
    if (fresh) {
      const { youtube_video_id: _y, language: _l, ...meta } = fresh;
      await db().from('videos').update({ ...meta, metadata_refreshed_at: new Date().toISOString() }).eq('id', r.id);
      refreshed++;
    } else {
      await db().from('videos').update({ review_status: 'archived', featured: false }).eq('id', r.id);
      await logReview(r.id, req.user!.id, 'archived', 'Auto-archived: unavailable or no longer eligible on refresh.');
      archived++;
    }
  }
  ok(res, { refreshed, archived });
}));

// ---- categories ----
router.post('/categories', asyncHandler(async (req, res) => {
  const b = categoryBody.parse(req.body);
  const { data, error } = await db().from('categories').insert({ ...b, slug: slugify(b.name) }).select().single();
  if (error) dbError(error);
  res.status(201); ok(res, data);
}));
router.patch('/categories/:id', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const b = categoryBody.partial().parse(req.body);
  const { data, error } = await db().from('categories').update(b).eq('id', id).select().maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, 'category_not_found', 'Category not found.');
  ok(res, data);
}));

// ---- learning paths ----
router.post('/learning-paths', asyncHandler(async (req, res) => {
  const b = pathBody.parse(req.body);
  const { data: vids } = await db().from('videos').select('id').in('id', b.videoIds).eq('review_status', 'approved');
  if ((vids?.length ?? 0) !== new Set(b.videoIds).size) throw new ApiError(422, 'unapproved_videos', 'Every video in a learning path must be approved.');
  const { data: path, error } = await db().from('learning_paths').insert({
    title: b.title, description: b.description, difficulty: b.difficulty, category_id: b.categoryId ?? null,
  }).select().single();
  if (error) dbError(error);
  const link = await db().from('learning_path_videos').insert([...new Set(b.videoIds)].map((video_id, position) => ({ learning_path_id: path.id, video_id, position })));
  if (link.error) { await db().from('learning_paths').delete().eq('id', path.id); dbError(link.error); }
  res.status(201); ok(res, path);
}));
router.delete('/learning-paths/:id', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { error } = await db().from('learning_paths').delete().eq('id', id);
  if (error) dbError(error);
  res.status(204).end();
}));

// ---- users (read-only; roles are granted via SQL, never via this API) ----
router.get('/users', asyncHandler(async (req, res) => {
  const p = pagination.extend({ pageSize: z.coerce.number().int().min(1).max(50).default(25) }).parse(req.query);
  const { data: list, error } = await db().auth.admin.listUsers({ page: p.page, perPage: p.pageSize });
  if (error) dbError(error);
  const ids = list.users.map((u) => u.id);
  const [profiles, roles] = await Promise.all([
    db().from('profiles').select('id, display_name').in('id', ids),
    db().from('user_roles').select('user_id, role').in('user_id', ids),
  ]);
  ok(res, list.users.map((u) => ({
    id: u.id, email: u.email, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at,
    display_name: profiles.data?.find((x) => x.id === u.id)?.display_name ?? null,
    is_admin: Boolean(roles.data?.some((r) => r.user_id === u.id && r.role === 'admin')),
  })), { page: p.page, pageSize: p.pageSize });
}));

export default router;
