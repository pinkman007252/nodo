import { Router } from 'express';
import { publicClient, userClient } from '../config/supabase.js';
import { useLocalCatalog } from '../config/env.js';
import { LOCAL_PATHS, LOCAL_VIDEOS, localCategoriesWithCounts } from '../services/localCatalog.js';
import { asyncHandler, dbError, ApiError, ok } from '../utils/errors.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { idParam, pathProgressBody } from '../validators/index.js';
import { VIDEO_SELECT } from './videos.js';

export const categories = Router();
categories.get('/', asyncHandler(async (_req, res) => {
  if (useLocalCatalog) return ok(res, localCategoriesWithCounts());
  const db = publicClient();
  const [cats, vids] = await Promise.all([
    db.from('categories').select('*').order('name'),
    db.from('videos').select('category_id').limit(5000), // RLS: approved only
  ]);
  if (cats.error) dbError(cats.error);
  const counts = new Map<string, number>();
  vids.data?.forEach((v) => v.category_id && counts.set(v.category_id, (counts.get(v.category_id) ?? 0) + 1));
  ok(res, (cats.data ?? []).map((c) => ({ ...c, video_count: counts.get(c.id) ?? 0 })));
}));
categories.get('/:id/videos', asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  if (useLocalCatalog) return ok(res, LOCAL_VIDEOS.filter((v) => v.category_id === id));
  const { data, error } = await publicClient().from('videos').select(VIDEO_SELECT).eq('category_id', id)
    .order('published_at', { ascending: false, nullsFirst: false }).limit(48);
  if (error) dbError(error);
  ok(res, data);
}));

export const paths = Router();
const PATH_SELECT = `*, category:categories(id,name,slug), learning_path_videos(position, video:videos(${VIDEO_SELECT}))`;
const shape = (p: any, progress?: any) => {
  const vids = (p.learning_path_videos ?? []).filter((x: any) => x.video).sort((a: any, b: any) => a.position - b.position).map((x: any) => x.video);
  const done: string[] = progress?.completed_videos ?? [];
  return {
    ...p, learning_path_videos: undefined, videos: vids,
    progress: progress ? {
      completed_videos: done, started: true,
      completed: vids.length > 0 && vids.every((v: any) => done.includes(v.id)),
    } : null,
  };
};

paths.get('/', optionalAuth, asyncHandler(async (req, res) => {
  if (useLocalCatalog) return ok(res, LOCAL_PATHS);
  const { data, error } = await publicClient().from('learning_paths').select(PATH_SELECT).order('created_at', { ascending: false });
  if (error) dbError(error);
  let prog: any[] = [];
  if (req.user) prog = (await userClient(req.token!).from('learning_path_progress').select('*').eq('user_id', req.user.id)).data ?? [];
  ok(res, (data ?? []).map((p) => shape(p, prog.find((x) => x.learning_path_id === p.id))));
}));

paths.get('/:id', optionalAuth, asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  if (useLocalCatalog) {
    const local = LOCAL_PATHS.find((p) => p.id === id);
    if (!local) throw new ApiError(404, 'path_not_found', 'Learning path not found.');
    return ok(res, local);
  }
  const { data, error } = await publicClient().from('learning_paths').select(PATH_SELECT).eq('id', id).maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, 'path_not_found', 'Learning path not found.');
  let progress = null;
  if (req.user) progress = (await userClient(req.token!).from('learning_path_progress').select('*').eq('user_id', req.user.id).eq('learning_path_id', id).maybeSingle()).data;
  ok(res, shape(data, progress));
}));

paths.post('/:id/start', requireAuth, asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const c = userClient(req.token!);
  const { data: existing } = await c.from('learning_path_progress').select('*').eq('user_id', req.user!.id).eq('learning_path_id', id).maybeSingle();
  if (existing) return ok(res, existing);
  const { data, error } = await c.from('learning_path_progress').insert({ user_id: req.user!.id, learning_path_id: id }).select().single();
  if (error) dbError(error);
  res.status(201); ok(res, data);
}));

paths.post('/:id/progress', requireAuth, asyncHandler(async (req, res) => {
  const { id } = idParam.parse(req.params);
  const b = pathProgressBody.parse(req.body);
  const c = userClient(req.token!);
  const { data: members } = await c.from('learning_path_videos').select('video_id').eq('learning_path_id', id);
  if (!members?.some((m) => m.video_id === b.videoId)) throw new ApiError(400, 'not_in_path', 'This video is not part of the learning path.');
  const { data: cur } = await c.from('learning_path_progress').select('completed_videos').eq('user_id', req.user!.id).eq('learning_path_id', id).maybeSingle();
  const set = new Set<string>(cur?.completed_videos ?? []);
  b.completed ? set.add(b.videoId) : set.delete(b.videoId);
  const { data, error } = await c.from('learning_path_progress').upsert(
    { user_id: req.user!.id, learning_path_id: id, completed_videos: [...set], updated_at: new Date().toISOString() },
    { onConflict: 'user_id,learning_path_id' }).select().single();
  if (error) dbError(error);
  ok(res, data);
}));
