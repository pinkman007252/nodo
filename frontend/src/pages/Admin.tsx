import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, send } from '../services/api';
import type { Category, Difficulty, Meta, Video } from '../types';
import { Empty, ErrorState, Pager } from '../components/ui';
import { useCategories } from '../components/Catalog';
import { LANGS, LEVELS, cap, formatDuration } from '../utils';

type Tab = 'overview' | 'pending' | 'approved' | 'rejected' | 'archived' | 'discover' | 'categories' | 'paths' | 'users';
const TABS: [Tab, string][] = [['overview', 'Overview'], ['pending', 'Pending reviews'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['archived', 'Archived'], ['discover', 'Find on YouTube'], ['categories', 'Categories'], ['paths', 'Learning paths'], ['users', 'Users']];

export default function Admin() {
  const [tab, setTab] = useState<Tab>('overview');
  return (
    <div className="container page">
      <section className="hero"><h1>Admin</h1><p className="muted">Only approved videos reach the public catalogue.</p></section>
      <div className="tabs" role="tablist">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'overview' && <Overview />}
      {(tab === 'pending' || tab === 'approved' || tab === 'rejected' || tab === 'archived') && <Review key={tab} status={tab} />}
      {tab === 'discover' && <Discover />}
      {tab === 'categories' && <Categories />}
      {tab === 'paths' && <PathsAdmin />}
      {tab === 'users' && <Users />}
    </div>
  );
}

function Overview() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['admin', 'dash'], queryFn: async () => (await get<any>('/admin/dashboard')).data });
  const refresh = useMutation({ mutationFn: () => send<{ refreshed: number; archived: number }>('POST', '/admin/videos/refresh'), onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }) });
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const d = q.data;
  return <div className="stack" style={{ gap: 20 }}>
    {d && !d.youtubeConfigured && <div className="alert info">YouTube search is disabled: set <code>YOUTUBE_API_KEY</code> on the backend. You can still import by video URL once it is set.</div>}
    <div className="stats">{[['Pending', d?.videos.pending], ['Approved', d?.videos.approved], ['Rejected', d?.videos.rejected], ['Archived', d?.videos.archived], ['Users', d?.users], ['Categories', d?.categories], ['Learning paths', d?.learningPaths]].map(([l, n]) => <div key={l as string} className="panel stat"><b>{q.isLoading ? '–' : n}</b><span className="muted">{l}</span></div>)}</div>
    <div className="panel stack"><h3>Metadata refresh</h3><p className="muted">Re-checks up to 50 of the least recently refreshed videos with YouTube. Anything deleted, private or no longer embeddable is archived.</p>
      <div><button className="btn" disabled={refresh.isPending} onClick={() => refresh.mutate()}>{refresh.isPending ? 'Refreshing…' : 'Refresh metadata'}</button></div>
      {refresh.data && <div className="alert info" role="status">Refreshed {refresh.data.data.refreshed}, archived {refresh.data.data.archived}.</div>}
      {refresh.isError && <ErrorState error={refresh.error} />}</div>
  </div>;
}

function Review({ status }: { status: 'pending' | 'approved' | 'rejected' | 'archived' }) {
  const [page, setPage] = useState(1); const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['admin', 'videos', status, page], queryFn: () => get<Video[]>('/admin/videos', { status, page, pageSize: 12 }) });
  if (q.isLoading) return <p className="muted" role="status">Loading…</p>;
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const vids = q.data?.data ?? []; const meta = q.data?.meta as Meta;
  if (!vids.length) return <Empty title={`No ${status} videos`} body={status === 'pending' ? 'Use “Find on YouTube” to import candidates for review.' : undefined} />;
  return <div className="stack" style={{ gap: 16 }}>
    {vids.map((v) => <div key={v.id} className="panel stack">
      <div className="row between"><div className="row" style={{ flexWrap: 'nowrap' }}>{v.thumbnail_url && <img src={v.thumbnail_url} alt="" loading="lazy" style={{ width: 128, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 8 }} />}
        <div><h3>{v.title}</h3><p className="faint">{v.channel_name} · {formatDuration(v.duration_seconds)} · {v.language}</p></div></div>
        <button className="btn sm" onClick={() => setOpen(open === v.id ? null : v.id)}>{open === v.id ? 'Close' : status === 'pending' ? 'Review' : 'Manage'}</button></div>
      {open === v.id && <ReviewForm video={v} onDone={() => { setOpen(null); q.refetch(); }} />}
    </div>)}
    <Pager page={page} totalPages={meta.totalPages} onChange={setPage} />
  </div>;
}

function ReviewForm({ video, onDone }: { video: Video; onDone: () => void }) {
  const qc = useQueryClient(); const cats = useCategories();
  const [ids, setIds] = useState<string[]>(video.category ? [video.category.id] : []);
  const [diff, setDiff] = useState<Difficulty>(video.difficulty); const [lang, setLang] = useState(video.language);
  const [ed, setEd] = useState(video.editorial_description ?? ''); const [feat, setFeat] = useState(video.featured); const [notes, setNotes] = useState('');
  const done = () => { qc.invalidateQueries({ queryKey: ['admin'] }); qc.invalidateQueries({ queryKey: ['catalog'] }); qc.invalidateQueries({ queryKey: ['featured'] }); onDone(); };
  const approve = useMutation({ mutationFn: () => send('POST', '/admin/videos/approve', { videoId: video.id, categoryIds: ids, difficulty: diff, language: lang, editorialDescription: ed || undefined, featured: feat }), onSuccess: done });
  const reject = useMutation({ mutationFn: () => send('POST', '/admin/videos/reject', { videoId: video.id, notes: notes || undefined }), onSuccess: done });
  const archive = useMutation({ mutationFn: () => send('POST', '/admin/videos/archive', { videoId: video.id, notes: notes || undefined }), onSuccess: done });
  const busy = approve.isPending || reject.isPending || archive.isPending;
  return <div className="stack" style={{ gap: 14 }}>
    <div className="player" style={{ maxWidth: 640 }}><iframe title={video.title} src={`https://www.youtube.com/embed/${video.youtube_video_id}`} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" /></div>
    <p className="muted" style={{ whiteSpace: 'pre-line', maxHeight: 120, overflow: 'auto' }}>{video.description || 'No description.'}</p>
    <div className="field"><label>Categories (first is primary)</label><div className="chips wrap">{cats.data?.map((c: Category) => { const on = ids.includes(c.id); return <button key={c.id} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setIds(on ? ids.filter((x) => x !== c.id) : [...ids, c.id])}>{c.name}</button>; })}</div></div>
    <div className="row"><div className="field"><label>Difficulty</label><select className="select" value={diff} onChange={(e) => setDiff(e.target.value as Difficulty)}>{LEVELS.map((l) => <option key={l} value={l}>{cap(l)}</option>)}</select></div>
      <div className="field"><label>Language</label><select className="select" value={lang} onChange={(e) => setLang(e.target.value)}>{Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}{!(lang in LANGS) && <option value={lang}>{lang}</option>}</select></div>
      <label className="row" style={{ alignSelf: 'end', height: 42 }}><input type="checkbox" checked={feat} onChange={(e) => setFeat(e.target.checked)} /> Featured</label></div>
    <div className="field"><label>Editorial description (shown to viewers)</label><textarea className="textarea" maxLength={1000} value={ed} onChange={(e) => setEd(e.target.value)} placeholder="Why is this worth an hour of someone’s time?" /></div>
    <div className="field"><label>Review notes (internal, for reject/archive)</label><input className="input" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
    {[approve, reject, archive].map((m, i) => m.isError && <ErrorState key={i} error={m.error} />)}
    <div className="row"><button className="btn primary" disabled={busy || !ids.length} onClick={() => approve.mutate()}>{video.review_status === 'approved' ? 'Save changes' : 'Approve'}</button>
      {video.review_status !== 'rejected' && <button className="btn danger" disabled={busy} onClick={() => reject.mutate()}>Reject</button>}
      {video.review_status !== 'archived' && <button className="btn" disabled={busy} onClick={() => archive.mutate()}>Archive</button>}
      {!ids.length && <span className="faint">Choose at least one category to approve.</span>}</div>
  </div>;
}

function Discover() {
  const qc = useQueryClient();
  const [q, setQ] = useState(''); const [term, setTerm] = useState(''); const [url, setUrl] = useState(''); const [token, setToken] = useState<string | undefined>();
  const res = useQuery({ queryKey: ['admin', 'yt', term, token], enabled: term.length >= 2, retry: false,
    queryFn: () => get<(Video & { existing_status: string | null })[]>('/admin/youtube/search', { q: term, pageToken: token }) });
  const imp = useMutation({ mutationFn: (input: string) => send('POST', '/admin/videos/import', { input }), onSuccess: () => { setUrl(''); qc.invalidateQueries({ queryKey: ['admin'] }); } });
  return <div className="stack" style={{ gap: 18 }}>
    <div className="alert">Results are limited to public, embeddable videos of at least 10 minutes (verified exactly from YouTube metadata). Imported videos start as <b>pending</b> and are invisible to the public until approved.</div>
    <form className="row" onSubmit={(e) => { e.preventDefault(); setToken(undefined); setTerm(q.trim()); }}><input className="input" style={{ maxWidth: 420 }} aria-label="Search YouTube" placeholder="Search YouTube for candidates" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn primary" disabled={q.trim().length < 2}>Search</button></form>
    <form className="row" onSubmit={(e) => { e.preventDefault(); if (url.trim()) imp.mutate(url.trim()); }}><input className="input" style={{ maxWidth: 420 }} aria-label="YouTube URL or ID" placeholder="…or paste a YouTube URL or video ID" value={url} onChange={(e) => setUrl(e.target.value)} /><button className="btn" disabled={!url.trim() || imp.isPending}>Import</button></form>
    {imp.isError && <ErrorState error={imp.error} />}{imp.isSuccess && <div className="alert info" role="status">Imported as pending. Find it under Pending reviews.</div>}
    {res.isLoading && <p className="muted" role="status">Searching…</p>}{res.isError && <ErrorState error={res.error} retry={() => res.refetch()} />}
    {res.data && (res.data.data.length === 0 ? <Empty title="No eligible videos" body="Nothing 10 minutes or longer matched that search." /> :
      <div className="stack">{res.data.data.map((v) => <div key={v.youtube_video_id} className="panel row between"><div className="row" style={{ flexWrap: 'nowrap' }}>{v.thumbnail_url && <img src={v.thumbnail_url} alt="" loading="lazy" style={{ width: 128, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 8 }} />}
        <div><h3>{v.title}</h3><p className="faint">{v.channel_name} · {formatDuration(v.duration_seconds)}</p></div></div>
        {v.existing_status ? <span className="badge">{v.existing_status}</span> : <button className="btn sm" disabled={imp.isPending} onClick={() => imp.mutate(v.youtube_video_id)}>Import for review</button>}</div>)}
        {res.data.meta?.nextPageToken && <div><button className="btn" onClick={() => setToken(res.data.meta!.nextPageToken)}>Next results</button></div>}</div>)}
  </div>;
}

function Categories() {
  const qc = useQueryClient(); const cats = useCategories(); const [name, setName] = useState(''); const [desc, setDesc] = useState('');
  const add = useMutation({ mutationFn: () => send('POST', '/admin/categories', { name, description: desc }), onSuccess: () => { setName(''); setDesc(''); qc.invalidateQueries({ queryKey: ['categories'] }); } });
  return <div className="stack" style={{ gap: 18 }}>
    <form className="panel row" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}><input className="input" style={{ maxWidth: 240 }} aria-label="Category name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} /><input className="input" style={{ flex: 1, minWidth: 220 }} aria-label="Description" placeholder="Description" value={desc} onChange={(e) => setDesc(e.target.value)} /><button className="btn primary" disabled={name.trim().length < 2 || add.isPending}>Add category</button></form>
    {add.isError && <ErrorState error={add.error} />}
    <div className="scroll-x"><table className="table"><thead><tr><th>Name</th><th>Slug</th><th>Approved videos</th></tr></thead><tbody>{cats.data?.map((c) => <tr key={c.id}><td>{c.name}</td><td className="muted">{c.slug}</td><td>{c.video_count ?? 0}</td></tr>)}</tbody></table></div>
  </div>;
}

function PathsAdmin() {
  const qc = useQueryClient(); const cats = useCategories();
  const approved = useQuery({ queryKey: ['admin', 'approved-all'], queryFn: async () => (await get<Video[]>('/videos/search', { pageSize: 24, sort: 'newest' })).data });
  const [title, setTitle] = useState(''); const [desc, setDesc] = useState(''); const [diff, setDiff] = useState<Difficulty>('beginner'); const [cat, setCat] = useState(''); const [picked, setPicked] = useState<string[]>([]);
  const create = useMutation({ mutationFn: () => send('POST', '/admin/learning-paths', { title, description: desc, difficulty: diff, categoryId: cat || undefined, videoIds: picked }), onSuccess: () => { setTitle(''); setDesc(''); setPicked([]); qc.invalidateQueries({ queryKey: ['paths'] }); } });
  const title_of = (id: string) => approved.data?.find((v) => v.id === id)?.title ?? id;
  return <form className="panel stack" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
    <h2>New learning path</h2>
    <div className="field"><label>Title</label><input className="input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></div>
    <div className="field"><label>Description</label><textarea className="textarea" value={desc} maxLength={1000} onChange={(e) => setDesc(e.target.value)} /></div>
    <div className="row"><select className="select" style={{ width: 'auto' }} aria-label="Difficulty" value={diff} onChange={(e) => setDiff(e.target.value as Difficulty)}>{LEVELS.map((l) => <option key={l} value={l}>{cap(l)}</option>)}</select>
      <select className="select" style={{ width: 'auto' }} aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">No category</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
    <div className="field"><label>Select approved videos in the order they should be watched (min 2)</label>
      {approved.data?.length === 0 && <p className="muted">Approve some videos first.</p>}
      <div className="chips wrap">{approved.data?.map((v) => { const i = picked.indexOf(v.id); return <button type="button" key={v.id} className={`chip ${i >= 0 ? 'on' : ''}`} aria-pressed={i >= 0} onClick={() => setPicked(i >= 0 ? picked.filter((x) => x !== v.id) : [...picked, v.id])}>{i >= 0 ? `${i + 1}. ` : ''}{v.title.slice(0, 48)}</button>; })}</div></div>
    {picked.length > 0 && <ol className="muted">{picked.map((id) => <li key={id}>{title_of(id)}</li>)}</ol>}
    {create.isError && <ErrorState error={create.error} />}{create.isSuccess && <div className="alert info" role="status">Learning path created.</div>}
    <div><button className="btn primary" disabled={title.trim().length < 3 || picked.length < 2 || create.isPending}>Create path</button></div>
  </form>;
}

function Users() {
  const q = useQuery({ queryKey: ['admin', 'users'], queryFn: async () => (await get<any[]>('/admin/users', { pageSize: 50 })).data });
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  return <div className="stack"><p className="muted">Read-only. Administrator roles are granted directly in the database (see docs/deployment.md), never through the app.</p>
    <div className="scroll-x"><table className="table"><thead><tr><th>Name</th><th>Email</th><th>Joined</th><th>Role</th></tr></thead><tbody>{q.data?.map((u) => <tr key={u.id}><td>{u.display_name ?? '–'}</td><td>{u.email}</td><td>{new Date(u.created_at).toLocaleDateString()}</td><td>{u.is_admin ? <span className="badge ok">admin</span> : 'user'}</td></tr>)}</tbody></table></div></div>;
}
