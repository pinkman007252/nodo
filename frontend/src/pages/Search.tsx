import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Flame, LayoutGrid, List } from 'lucide-react';
import { CatalogList, useCategories } from '../components/Catalog';
import { DURATIONS, FRESHNESS, SORTS, VIDEO_TYPES } from '../components/FilterBar';
import { Empty, ErrorState, Pager, VideoGridSkeleton } from '../components/ui';
import { usePreferences } from '../context/PreferencesContext';
import { get } from '../services/api';
import type { Meta, Video } from '../types';
import { LANGS, LEVELS, cap, formatDuration } from '../utils';

export default function SearchPage() {
  const [sp, setSp] = useSearchParams();
  const cats = useCategories();
  const { thumbFor } = usePreferences();
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [view, setView] = useState<'grid' | 'list'>('list');
  useEffect(() => setQ(sp.get('q') ?? ''), [sp]);

  const p = Object.fromEntries(sp.entries());
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); n.delete('page'); setSp(n); };
  const filtered = ['category', 'difficulty', 'language', 'duration', 'type', 'freshness', 'tag'].some((k) => sp.get(k));

  const params = { ...p, page: Number(p.page ?? 1), pageSize: 12 };
  const heading = sp.get('q')
    ? `Results for “${sp.get('q')}”`
    : sp.get('tag')
      ? `#${sp.get('tag')}`
      : sp.get('duration') === '60+'
        ? 'Longs (1 hour+)'
        : 'Browse & Search';

  return (
    <div className="container page">
      <section className="hero row between">
        <h1>{heading}</h1>
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className={`btn sm ${view === 'list' ? 'active' : ''}`} onClick={() => setView('list')} aria-label="List view">
            <List size={15} /> List
          </button>
          <button type="button" className={`btn sm ${view === 'grid' ? 'active' : ''}`} onClick={() => setView('grid')} aria-label="Grid view">
            <LayoutGrid size={15} /> Grid
          </button>
        </div>
      </section>

      <form className="row" onSubmit={(e) => { e.preventDefault(); set('q', q.trim()); }}>
        <input className="input" style={{ maxWidth: 420 }} aria-label="Search query" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Topic, title, #tag, channel or keyword" />
        <button className="btn primary">Search</button>
      </form>

      <div className="row" style={{ gap: 10 }}>
        <select className="select" style={{ width: 'auto' }} aria-label="Category" value={p.category ?? ''} onChange={(e) => set('category', e.target.value)}>
          <option value="">All categories</option>{cats.data?.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} aria-label="Duration" value={p.duration ?? ''} onChange={(e) => set('duration', e.target.value)}>
          <option value="">Any duration (10 min+)</option>{DURATIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} aria-label="Type" value={p.type ?? ''} onChange={(e) => set('type', e.target.value)}>
          <option value="">Any type</option>{VIDEO_TYPES.map((t) => <option key={t} value={t}>{cap(t)}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} aria-label="Difficulty" value={p.difficulty ?? ''} onChange={(e) => set('difficulty', e.target.value)}>
          <option value="">Any level</option>{LEVELS.map((l) => <option key={l} value={l}>{cap(l)}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} aria-label="Freshness" value={p.freshness ?? ''} onChange={(e) => set('freshness', e.target.value)}>
          <option value="">All freshness</option>{FRESHNESS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} aria-label="Language" value={p.language ?? ''} onChange={(e) => set('language', e.target.value)}>
          <option value="">Any language</option>{Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="select" style={{ width: 'auto' }} aria-label="Sort" value={p.sort ?? 'relevance'} onChange={(e) => set('sort', e.target.value)}>
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        {(filtered || sp.get('q')) && <button className="btn ghost" onClick={() => { setQ(''); setSp({}); }}>Clear filters</button>}
      </div>

      {view === 'grid' ? (
        <CatalogList params={params} onPage={(n) => { const x = new URLSearchParams(sp); x.set('page', String(n)); setSp(x); }}
          emptyTitle="No matching videos" emptyBody="Nothing in the approved catalogue matches. Try broader terms or clear the filters." />
      ) : (
        <SearchListView params={params} thumbFor={thumbFor} onPage={(n) => { const x = new URLSearchParams(sp); x.set('page', String(n)); setSp(x); }} />
      )}
    </div>
  );
}

function SearchListView({
  params,
  thumbFor,
  onPage,
}: {
  params: Record<string, unknown>;
  thumbFor: (v: Video) => string | null;
  onPage: (p: number) => void;
}) {
  const q = useQuery({
    queryKey: ['catalog', params],
    placeholderData: (p) => p,
    queryFn: () => get<Video[]>('/videos/search', params),
  });
  if (q.isLoading) return <VideoGridSkeleton />;
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const videos = q.data?.data ?? [];
  const meta = q.data?.meta as Meta;
  if (!videos.length) return <Empty title="No matching videos" body="Nothing in the approved catalogue matches. Try broader terms or clear the filters." />;

  return (
    <div className="stack" style={{ gap: 20 }}>
      <p className="faint" role="status">{meta.total} video{meta.total === 1 ? '' : 's'}</p>
      <div className="results">
        {videos.map((v) => {
          const thumb = thumbFor(v);
          return (
            <Link key={v.id} to={`/watch/${v.id}`} className="srow">
              <div className="thumb">
                {thumb ? <img src={thumb} alt="" loading="lazy" /> : <div className="skel" style={{ height: '100%' }} />}
                <span className="dur">{formatDuration(v.duration_seconds)}</span>
              </div>
              <div className="stack" style={{ gap: 8, alignContent: 'start' }}>
                <h3 style={{ fontSize: '1.1rem' }}>{v.title}</h3>
                <div className="vmeta">
                  <strong>{v.channel_name}</strong>
                  {v.hn_recommenders ? (
                    <span className="badge hn"><Flame size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />{v.hn_recommenders} HN</span>
                  ) : null}
                  {v.category && <span className="badge">{v.category.name}</span>}
                  {v.video_type && <span className="badge">{cap(v.video_type)}</span>}
                  {v.freshness && <span className="badge">{cap(v.freshness)}</span>}
                </div>
                <p className="snip">{v.editorial_description || v.description}</p>
                {v.tags && v.tags.length > 0 && (
                  <div className="row" style={{ gap: 6 }}>
                    {v.tags.slice(0, 4).map((t) => <span key={t} className="faint">#{t}</span>)}
                  </div>
                )}
              </div>
            </Link>
          );
        })}
      </div>
      <Pager page={meta.page} totalPages={meta.totalPages} onChange={onPage} />
    </div>
  );
}
