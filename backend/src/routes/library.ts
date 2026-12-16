import { Router } from 'express';
import { z } from 'zod';
import { userClient, publicClient } from '../config/supabase.js';
import { asyncHandler, dbError, ApiError, ok } from '../utils/errors.js';
import { requireAuth } from '../middleware/auth.js';
import {
  historyBody, idParam, noteBody, playlistBody, playlistPatch, ratingBody, uuid, videoRef,
} from '../validators/index.js';
import { VIDEO_SELECT } from './videos.js';

const router = Router();
router.use(/^\/(library|history|playlists|notes)(?=\/|$)/, requireAuth);
router.use(/^\/videos\/[^/]+\/(notes|rating|state)$/, requireAuth);
const db = (req: any) => userClient(req.token);

// ---------- saved ----------
router.get('/library/saved', asyncHandler(async (req, res) => {
  const { data, error } = await db(req).from('saved_videos')
    .select(`id, saved_at, video:videos(${VIDEO_SELECT})`).eq('user_id', req.user!.id).order('saved_at', { ascending: false });
  if (error) dbError(error);
  ok(res, (data ?? []).filter((r: any) => r.video)); // archived/unapproved videos disappear via RLS
}));

router.post('/library/saved', asyncHandler(async (req, res) => {
  const { videoId } = videoRef.parse(req.body);
  const { data, error } = await db(req).from('saved_videos').insert({ user_id: req.user!.id, video_id: videoId }).select().single();
  if (error) dbError(error); // 23505 -> 409 "already exists"
  res.status(201); ok(res, data);
}));

router.delete('/library/saved/:id', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { error } = await db(req).from('saved_videos').delete().eq('user_id', req.user!.id).eq('video_id', id);
  if (error) dbError(error);
  res.status(204).end();
}));

// ---------- history ----------
router.get('/history', asyncHandler(async (req, res) => {
  const { data, error } = await db(req).from('watch_history')
    .select(`id, last_position_seconds, watched_at, completed, video:videos(${VIDEO_SELECT})`)
    .eq('user_id', req.user!.id).order('watched_at', { ascending: false }).limit(100);
  if (error) dbError(error);
  ok(res, (data ?? []).filter((r: any) => r.video));
}));

router.post('/history', asyncHandler(async (req, res) => {
  const b = historyBody.parse(req.body);
  const c = db(req);
  const { data: existing } = await c.from('watch_history').select('completed').eq('user_id', req.user!.id).eq('video_id', b.videoId).maybeSingle();
  const { data, error } = await c.from('watch_history').upsert({
    user_id: req.user!.id, video_id: b.videoId, last_position_seconds: b.positionSeconds,
    watched_at: new Date().toISOString(),
    completed: b.completed ?? existing?.completed ?? false, // never auto-complete; only explicit signals
  }, { onConflict: 'user_id,video_id' }).select().single();
  if (error) dbError(error);
  ok(res, data);
}));

router.delete('/history/:id', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { error } = await db(req).from('watch_history').delete().eq('id', id).eq('user_id', req.user!.id);
  if (error) dbError(error);
  res.status(204).end();
}));

// ---------- playlists ----------
const PL_SELECT = `*, playlist_videos(position, added_at, video:videos(${VIDEO_SELECT}))`;
const shapePlaylist = (p: any) => ({
  ...p,
  playlist_videos: undefined,
  videos: (p.playlist_videos ?? []).filter((x: any) => x.video).sort((a: any, b: any) => a.position - b.position).map((x: any) => x.video),
});

router.get('/playlists', asyncHandler(async (req, res) => {
  const { data, error } = await db(req).from('playlists').select(PL_SELECT).eq('user_id', req.user!.id).order('created_at', { ascending: false });
  if (error) dbError(error);
  ok(res, (data ?? []).map(shapePlaylist));
}));

router.get('/playlists/:id', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { data, error } = await db(req).from('playlists').select(PL_SELECT).eq('id', id).eq('user_id', req.user!.id).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, 'playlist_not_found', 'This playlist no longer exists.');
  ok(res, shapePlaylist(data));
}));

router.post('/playlists', asyncHandler(async (req, res) => {
  const b = playlistBody.parse(req.body);
  const { data, error } = await db(req).from('playlists').insert({ ...b, user_id: req.user!.id }).select().single();
  if (error) dbError(error);
  res.status(201); ok(res, data);
}));

router.patch('/playlists/:id', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const b = playlistPatch.parse(req.body);
  const { data, error } = await db(req).from('playlists').update(b).eq('id', id).eq('user_id', req.user!.id).select().maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, 'playlist_not_found', 'This playlist no longer exists.');
  ok(res, data);
}));

router.delete('/playlists/:id', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { error } = await db(req).from('playlists').delete().eq('id', id).eq('user_id', req.user!.id);
  if (error) dbError(error);
  res.status(204).end();
}));

router.post('/playlists/:id/videos', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { videoId } = videoRef.parse(req.body);
  const c = db(req);
  const { data: pl } = await c.from('playlists').select('id').eq('id', id).eq('user_id', req.user!.id).maybeSingle();
  if (!pl) throw new ApiError(404, 'playlist_not_found', 'This playlist no longer exists.');
  const { data: last } = await c.from('playlist_videos').select('position').eq('playlist_id', id).order('position', { ascending: false }).limit(1);
  const { data, error } = await c.from('playlist_videos').insert({ playlist_id: id, video_id: videoId, position: (last?.[0]?.position ?? -1) + 1 }).select().single();
  if (error) dbError(error);
  res.status(201); ok(res, data);
}));

router.delete('/playlists/:id/videos/:videoId', asyncHandler(async (req, res) => {
  const p = z.object({ id: uuid, videoId: uuid }).parse(req.params);
  const { error } = await db(req).from('playlist_videos').delete().eq('playlist_id', p.id).eq('video_id', p.videoId);
  if (error) dbError(error);
  res.status(204).end();
}));

// ---------- notes ----------
router.get('/notes', asyncHandler(async (req, res) => {
  const { data, error } = await db(req).from('video_notes')
    .select(`*, video:videos(${VIDEO_SELECT})`)
    .eq('user_id', req.user!.id)
    .order('updated_at', { ascending: false })
    .limit(200);
  if (error) dbError(error);
  ok(res, (data ?? []).filter((r: any) => r.video));
}));
router.get('/videos/:id/notes', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { data, error } = await db(req).from('video_notes').select('*').eq('video_id', id).eq('user_id', req.user!.id).order('created_at', { ascending: false });
  if (error) dbError(error);
  ok(res, data);
}));
router.post('/videos/:id/notes', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { content } = noteBody.parse(req.body);
  const { data, error } = await db(req).from('video_notes').insert({ user_id: req.user!.id, video_id: id, content }).select().single();
  if (error) dbError(error);
  res.status(201); ok(res, data);
}));
router.patch('/notes/:id', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { content } = noteBody.parse(req.body);
  const { data, error } = await db(req).from('video_notes').update({ content }).eq('id', id).eq('user_id', req.user!.id).select().maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, 'note_not_found', 'Note not found.');
  ok(res, data);
}));
router.delete('/notes/:id', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { error } = await db(req).from('video_notes').delete().eq('id', id).eq('user_id', req.user!.id);
  if (error) dbError(error);
  res.status(204).end();
}));

// ---------- ratings + per-video user state ----------
router.put('/videos/:id/rating', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const { rating } = ratingBody.parse(req.body);
  const { data, error } = await db(req).from('ratings').upsert({ user_id: req.user!.id, video_id: id, rating }, { onConflict: 'user_id,video_id' }).select().single();
  if (error) dbError(error);
  ok(res, data);
}));

router.get('/videos/:id/state', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const c = db(req); const uid = req.user!.id;
  const [saved, hist, rating, pls] = await Promise.all([
    c.from('saved_videos').select('id').eq('user_id', uid).eq('video_id', id).maybeSingle(),
    c.from('watch_history').select('id,last_position_seconds,completed').eq('user_id', uid).eq('video_id', id).maybeSingle(),
    c.from('ratings').select('rating').eq('user_id', uid).eq('video_id', id).maybeSingle(),
    c.from('playlist_videos').select('playlist_id, playlists!inner(user_id)').eq('video_id', id).eq('playlists.user_id', uid),
  ]);
  ok(res, {
    saved: Boolean(saved.data), history: hist.data ?? null, rating: rating.data?.rating ?? null,
    playlistIds: (pls.data ?? []).map((p: any) => p.playlist_id),
  });
}));

void publicClient;
export default router;
