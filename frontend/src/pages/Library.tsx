import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Trash2, X } from 'lucide-react';
import { get, send } from '../services/api';
import type { HistoryItem, Playlist, Video } from '../types';
import { VideoCard } from '../components/VideoCard';
import { Empty, ErrorState, VideoGridSkeleton } from '../components/ui';
import { VideoGrid } from '../components/Catalog';

type Tab = 'saved' | 'playlists' | 'continue' | 'completed';

export default function Library() {
  const [tab, setTab] = useState<Tab>('saved');
  const saved = useQuery({ queryKey: ['saved'], queryFn: async () => (await get<{ id: string; video: Video }[]>('/library/saved')).data });
  const hist = useQuery({ queryKey: ['history'], queryFn: async () => (await get<HistoryItem[]>('/history')).data });
  const tabs: [Tab, string][] = [['saved', 'Saved'], ['playlists', 'Playlists'], ['continue', 'Continue watching'], ['completed', 'Completed']];

  return (
    <div className="container page">
      <section className="hero"><h1>Your library</h1><p className="muted">Everything here is private to you.</p></section>
      <div className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'saved' && (saved.isLoading ? <VideoGridSkeleton n={4} /> : saved.isError ? <ErrorState error={saved.error} retry={() => saved.refetch()} /> :
        saved.data?.length ? <VideoGrid videos={saved.data.map((s) => s.video)} /> : <Empty title="Nothing saved yet" body="Use the bookmark on any video to keep it here." action={<Link className="btn primary" to="/explore">Explore topics</Link>} />)}
      {tab === 'playlists' && <Playlists />}
      {tab === 'continue' && (hist.isError ? <ErrorState error={hist.error} /> : (() => { const items = (hist.data ?? []).filter((h) => !h.completed && h.last_position_seconds > 0);
        return items.length ? <div className="grid">{items.map((h) => <VideoCard key={h.id} video={h.video} showWhy={false} progress={h.video.duration_seconds ? Math.min(100, (h.last_position_seconds / h.video.duration_seconds) * 100) : 5} />)}</div>
          : <Empty title="Nothing in progress" body="Videos you start but leave before finishing appear here." />; })())}
      {tab === 'completed' && (hist.isError ? <ErrorState error={hist.error} /> : (() => { const items = (hist.data ?? []).filter((h) => h.completed);
        return items.length ? <VideoGrid videos={items.map((h) => h.video)} /> : <Empty title="No completed videos" body="Watch a video all the way to the end and it will show up here." />; })())}
    </div>
  );
}

function Playlists() {
  const qc = useQueryClient(); const [name, setName] = useState(''); const [editing, setEditing] = useState<string | null>(null); const [rename, setRename] = useState('');
  const q = useQuery({ queryKey: ['playlists'], queryFn: async () => (await get<Playlist[]>('/playlists')).data });
  const inv = () => qc.invalidateQueries({ queryKey: ['playlists'] });
  const create = useMutation({ mutationFn: () => send('POST', '/playlists', { name }), onSuccess: () => { setName(''); inv(); } });
  const ren = useMutation({ mutationFn: (id: string) => send('PATCH', `/playlists/${id}`, { name: rename }), onSuccess: () => { setEditing(null); inv(); } });
  const del = useMutation({ mutationFn: (id: string) => send('DELETE', `/playlists/${id}`), onSuccess: inv });
  const rm = useMutation({ mutationFn: (p: { id: string; v: string }) => send('DELETE', `/playlists/${p.id}/videos/${p.v}`), onSuccess: inv });
  return (
    <div className="stack" style={{ gap: 20 }}>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate(); }}>
        <input className="input" style={{ maxWidth: 320 }} aria-label="New playlist name" placeholder="New playlist name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" disabled={!name.trim() || create.isPending}>Create playlist</button></form>
      {[create, ren, del, rm].map((m, i) => m.isError && <ErrorState key={i} error={m.error} />)}
      {q.isLoading ? <VideoGridSkeleton n={2} /> : q.isError ? <ErrorState error={q.error} retry={() => q.refetch()} /> : !q.data?.length ? <Empty title="No playlists yet" body="Group videos into playlists to build your own learning sequences." /> :
        q.data.map((p) => (
          <section key={p.id} className="panel stack">
            <div className="row between">
              {editing === p.id ? <form className="row" onSubmit={(e) => { e.preventDefault(); if (rename.trim()) ren.mutate(p.id); }}>
                <input className="input" aria-label="Playlist name" value={rename} maxLength={80} onChange={(e) => setRename(e.target.value)} autoFocus />
                <button className="btn primary sm">Save</button><button type="button" className="btn sm" onClick={() => setEditing(null)}>Cancel</button></form>
                : <h2>{p.name} <span className="faint">({p.videos.length})</span></h2>}
              <div className="row" style={{ gap: 6 }}>
                <button className="btn sm" onClick={() => { setEditing(p.id); setRename(p.name); }}><Pencil size={14} /> Rename</button>
                <button className="btn sm danger" onClick={() => { if (confirm(`Delete “${p.name}”? Videos stay in the catalogue.`)) del.mutate(p.id); }}><Trash2 size={14} /> Delete</button></div>
            </div>
            {p.videos.length === 0 ? <p className="muted">Empty. Add videos from any watch page.</p> :
              <div className="grid">{p.videos.map((v) => <div key={v.id} className="stack" style={{ gap: 6 }}><VideoCard video={v} showWhy={false} />
                <button className="btn sm ghost" onClick={() => rm.mutate({ id: p.id, v: v.id })}><X size={14} /> Remove from playlist</button></div>)}</div>}
          </section>))}
    </div>
  );
}
