import { Router } from 'express';
import { userClient } from '../config/supabase.js';
import { asyncHandler, dbError, ok } from '../utils/errors.js';
import { isAdminUser, requireAuth } from '../middleware/auth.js';
import { profileBody } from '../validators/index.js';

const router = Router();
router.use(/^\/(profile|auth|me)(?=\/|$)/, requireAuth);

const getProfile = async (token: string, uid: string) => {
  const c = userClient(token);
  const [p, i] = await Promise.all([
    c.from('profiles').select('*').eq('id', uid).maybeSingle(),
    c.from('user_interests').select('category_id').eq('user_id', uid),
  ]);
  if (p.error) dbError(p.error); if (i.error) dbError(i.error);
  return { ...(p.data ?? { id: uid }), interests: (i.data ?? []).map((x) => x.category_id) };
};

router.get('/profile', asyncHandler(async (req, res) => {
  const profile = await getProfile(req.token!, req.user!.id);
  ok(res, { ...profile, email: req.user!.email, is_admin: await isAdminUser(req.user!.id) });
}));

const save = asyncHandler(async (req, res) => {
  const { interests, ...fields } = profileBody.parse(req.body);
  const c = userClient(req.token!); const uid = req.user!.id;
  const { error } = await c.from('profiles').upsert({ id: uid, ...fields }, { onConflict: 'id' });
  if (error) dbError(error);
  if (interests) {
    const del = await c.from('user_interests').delete().eq('user_id', uid);
    if (del.error) dbError(del.error);
    if (interests.length) {
      const ins = await c.from('user_interests').insert(interests.map((category_id) => ({ user_id: uid, category_id })));
      if (ins.error) dbError(ins.error);
    }
  }
  ok(res, await getProfile(req.token!, uid));
});
router.put('/profile', save);
router.post('/auth/profile', save); // idempotent create/update right after sign-up

router.get('/me/stats', asyncHandler(async (req, res) => {
  const c = userClient(req.token!); const uid = req.user!.id;
  const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
  const [done, saved, paths, hist, week] = await Promise.all([
    c.from('watch_history').select('id', { count: 'exact', head: true }).eq('user_id', uid).eq('completed', true),
    c.from('saved_videos').select('id', { count: 'exact', head: true }).eq('user_id', uid),
    c.from('learning_path_progress').select('completed_videos, learning_path_id, learning_paths(learning_path_videos(video_id))').eq('user_id', uid),
    c.from('watch_history').select('videos(category_id)').eq('user_id', uid),
    c.from('watch_history').select('watched_at').eq('user_id', uid).gte('watched_at', weekAgo),
  ]);
  const completedPaths = (paths.data ?? []).filter((p: any) => {
    const total = p.learning_paths?.learning_path_videos?.length ?? 0;
    return total > 0 && p.completed_videos.length >= total;
  }).length;
  const cats = new Set((hist.data ?? []).map((h: any) => h.videos?.category_id).filter(Boolean));
  const days: Record<string, number> = {};
  (week.data ?? []).forEach((w) => { const d = w.watched_at.slice(0, 10); days[d] = (days[d] ?? 0) + 1; });
  ok(res, {
    videosCompleted: done.count ?? 0, videosSaved: saved.count ?? 0,
    pathsStarted: paths.data?.length ?? 0, pathsCompleted: completedPaths,
    categoriesExplored: cats.size, weeklyActivity: days,
  });
}));

export default router;
