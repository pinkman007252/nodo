import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { get, send } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCategories } from '../components/Catalog';
import { ErrorState } from '../components/ui';
import type { Difficulty } from '../types';
import { LANGS, LEVELS, cap } from '../utils';

interface Stats { videosCompleted: number; videosSaved: number; pathsStarted: number; pathsCompleted: number; categoriesExplored: number; weeklyActivity: Record<string, number> }

export default function ProfilePage() {
  const { profile, signOut } = useAuth(); const qc = useQueryClient(); const nav = useNavigate(); const cats = useCategories();
  const [f, setF] = useState({ display_name: '', avatar_url: '', preferred_language: 'en' as 'en' | 'ta' | 'hi', learning_level: '' as '' | Difficulty, interests: [] as string[] });
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (profile) setF({ display_name: profile.display_name ?? '', avatar_url: profile.avatar_url ?? '', preferred_language: profile.preferred_language, learning_level: profile.learning_level ?? '', interests: profile.interests }); }, [profile]);
  const stats = useQuery({ queryKey: ['stats'], queryFn: async () => (await get<Stats>('/me/stats')).data });
  const save = useMutation({
    mutationFn: () => send('PUT', '/profile', { display_name: f.display_name.trim() || undefined, avatar_url: f.avatar_url.trim() || null, preferred_language: f.preferred_language, learning_level: f.learning_level || null, interests: f.interests }),
    onSuccess: () => { setSaved(true); qc.invalidateQueries({ queryKey: ['profile'] }); qc.invalidateQueries({ queryKey: ['recommended'] }); },
  });
  const week = Object.values(stats.data?.weeklyActivity ?? {}).reduce((a, b) => a + b, 0);

  return (
    <div className="container page" style={{ maxWidth: 820 }}>
      <section className="hero"><h1>Profile & settings</h1></section>
      <section className="stack"><h2>Your learning</h2>
        {stats.isError ? <ErrorState error={stats.error} /> : <div className="stats">
          {[['Videos completed', stats.data?.videosCompleted], ['Videos saved', stats.data?.videosSaved], ['Paths started', stats.data?.pathsStarted], ['Paths completed', stats.data?.pathsCompleted], ['Categories explored', stats.data?.categoriesExplored], ['Videos watched this week', week]].map(([l, n]) =>
            <div key={l as string} className="panel stat"><b>{stats.isLoading ? '–' : n}</b><span className="muted">{l}</span></div>)}</div>}
      </section>
      <form className="panel stack" style={{ gap: 18 }} onSubmit={(e) => { e.preventDefault(); setSaved(false); save.mutate(); }}>
        <div className="field"><label htmlFor="dn">Display name</label><input id="dn" className="input" maxLength={60} value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} /></div>
        <div className="field"><label htmlFor="av">Profile image URL</label><input id="av" type="url" className="input" placeholder="https://…" value={f.avatar_url} onChange={(e) => setF({ ...f, avatar_url: e.target.value })} /></div>
        <div className="row">
          <div className="field"><label htmlFor="lang">Preferred language</label><select id="lang" className="select" value={f.preferred_language} onChange={(e) => setF({ ...f, preferred_language: e.target.value as any })}>{Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="field"><label htmlFor="lvl">Learning level</label><select id="lvl" className="select" value={f.learning_level} onChange={(e) => setF({ ...f, learning_level: e.target.value as any })}><option value="">No preference</option>{LEVELS.map((l) => <option key={l} value={l}>{cap(l)}</option>)}</select></div>
        </div>
        <div className="field"><label>Interests</label><div className="chips wrap">{cats.data?.map((c) => { const on = f.interests.includes(c.id); return <button type="button" key={c.id} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setF({ ...f, interests: on ? f.interests.filter((x) => x !== c.id) : [...f.interests, c.id] })}>{c.name}</button>; })}</div></div>
        {save.isError && <ErrorState error={save.error} />}{saved && <div className="alert info" role="status">Saved.</div>}
        <div className="row between"><button className="btn primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save changes'}</button>
          <button type="button" className="btn" onClick={async () => { await signOut(); nav('/'); }}>Log out</button></div>
      </form>
    </div>
  );
}
