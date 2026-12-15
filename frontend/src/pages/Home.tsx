import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { get } from '../services/api';
import type { HistoryItem, Video } from '../types';
import { CatalogList, VideoGrid, useCategories } from '../components/Catalog';
import { VideoCard } from '../components/VideoCard';
import { FilterDrawer, FilterToggle, activeFilterCount, type FilterValues } from '../components/FilterBar';
import { Empty, ErrorState, VideoGridSkeleton } from '../components/ui';

export default function Home() {
  const { session, profile } = useAuth();
  const [sp, setSp] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);

  const category = sp.get('category') ?? '';
  const page = Number(sp.get('page') ?? 1);
  const filters: FilterValues = {
    duration: sp.get('duration') ?? '',
    type: sp.get('type') ?? '',
    difficulty: sp.get('difficulty') ?? '',
    freshness: sp.get('freshness') ?? '',
    sort: sp.get('sort') ?? '',
    tag: sp.get('tag') ?? '',
  };
  const filterCount = activeFilterCount(filters);
  const isFiltered = Boolean(category || filterCount > 0);

  const cats = useCategories();
  const qc = useQueryClient();

  const rec = useQuery({
    queryKey: ['recommended'], enabled: !!session && !isFiltered, staleTime: 5 * 60_000,
    queryFn: async () => (await get<Video[]>('/videos/recommended', { limit: 8 })).data,
  });
  const cont = useQuery({
    queryKey: ['history'], enabled: !!session && !isFiltered,
    queryFn: async () => (await get<HistoryItem[]>('/history')).data,
  });
  const featured = useQuery({
    queryKey: ['featured'], enabled: !isFiltered,
    queryFn: async () => (await get<Video[]>('/videos/featured')).data,
  });
  const latest = useQuery({
    queryKey: ['latest'], enabled: !isFiltered,
    queryFn: async () => (await get<Video[]>('/videos', { sort: 'newest', pageSize: 8 })).data,
  });

  const inProgress = (cont.data ?? []).filter((h) => !h.completed && h.last_position_seconds > 0).slice(0, 4);
  const setParam = (key: string, val: string) => {
    const n = new URLSearchParams(sp);
    if (val) n.set(key, val); else n.delete(key);
    n.delete('page');
    setSp(n);
  };
  const clearFilters = () => {
    const n = new URLSearchParams();
    if (category) n.set('category', category);
    setSp(n);
  };
  const setCat = (slug: string) => setParam('category', slug);
  const refresh = async () => {
    await qc.fetchQuery({
      queryKey: ['recommended'],
      queryFn: async () => (await get<Video[]>('/videos/recommended', { limit: 8, refresh: true })).data,
      staleTime: 0,
    });
  };

  return (
    <div className="container page">
      <section className="hero">
        <h1>{session && profile?.display_name ? `Welcome back, ${profile.display_name}.` : 'Less scrolling. More thinking.'}</h1>
        <p className="muted">
          {session
            ? 'Pick something worth your next hour.'
            : 'Long-form, editorially approved videos for people who want to understand things.'}
        </p>
      </section>

      <div className="stack" style={{ gap: 14 }}>
        <div className="row between" style={{ gap: 12, flexWrap: 'nowrap' }}>
          <div className="chips" role="tablist" aria-label="Categories" style={{ flex: 1, minWidth: 0 }}>
            <button className={`chip ${!category ? 'on' : ''}`} onClick={() => setCat('')}>{session ? 'For you' : 'All'}</button>
            {cats.data?.filter((c) => (c.video_count ?? 0) > 0 || !cats.data?.some((x) => (x.video_count ?? 0) > 0)).map((c) => (
              <button key={c.id} className={`chip ${category === c.slug ? 'on' : ''}`} onClick={() => setCat(c.slug)}>
                {c.name}
                {c.video_count ? <span className="chip-n">{c.video_count}</span> : null}
              </button>
            ))}
          </div>
          <FilterToggle open={filtersOpen} count={filterCount} onToggle={() => setFiltersOpen((v) => !v)} />
        </div>

        {filtersOpen && (
          <FilterDrawer
            values={filters}
            onChange={(k, v) => setParam(k, v)}
            onClear={clearFilters}
          />
        )}
      </div>

      {isFiltered ? (
        <CatalogList
          params={{ category, ...filters, page, pageSize: 12, sort: filters.sort || 'recommended' }}
          onPage={(p) => { const n = new URLSearchParams(sp); n.set('page', String(p)); setSp(n); }}
          emptyTitle="No matching videos"
          emptyBody="Try relaxing one of the filters or browsing all categories."
        />
      ) : (<>
        {session && (
          <section className="stack" style={{ gap: 16 }}>
            <div className="row between"><h2>Recommended for you</h2>
              <button className="btn sm" onClick={refresh} disabled={rec.isFetching}><RefreshCw size={14} /> Refresh</button></div>
            {rec.isLoading ? <VideoGridSkeleton n={4} /> : rec.isError ? <ErrorState error={rec.error} retry={() => rec.refetch()} /> :
              rec.data?.length ? <VideoGrid videos={rec.data} /> : <Empty title="No recommendations yet" body="Once videos are approved in your topics, they will show up here with a reason for each pick." />}
          </section>
        )}
        {inProgress.length > 0 && (
          <section className="stack" style={{ gap: 16 }}><h2>Continue learning</h2>
            <div className="grid">{inProgress.map((h) => <VideoCard key={h.id} video={h.video} showWhy={false} progress={(h.last_position_seconds / h.video.duration_seconds) * 100} />)}</div></section>
        )}
        <section className="stack" style={{ gap: 16 }}>
          <div className="row between">
            <h2>Featured talks &amp; deep dives</h2>
            <Link className="btn sm" to="/search?sort=recommended">Most recommended</Link>
          </div>
          {featured.isLoading ? <VideoGridSkeleton n={6} /> : featured.isError ? <ErrorState error={featured.error} retry={() => featured.refetch()} /> :
            featured.data?.length ? <VideoGrid videos={featured.data} /> :
              <Empty title="The catalogue is empty" body="Videos appear here after an administrator reviews and approves them." action={<Link className="btn" to="/explore">Browse categories</Link>} />}
        </section>
        {!!latest.data?.length && (
          <section className="stack" style={{ gap: 16 }}>
            <div className="row between"><h2>Recently added</h2><Link className="btn sm" to="/search?sort=newest">See all</Link></div>
            <VideoGrid videos={latest.data} />
          </section>
        )}
        {!!cats.data?.length && (
          <section className="stack" style={{ gap: 16 }}><h2>Explore a topic</h2>
            <div className="chips wrap">{cats.data.map((c) => <Link key={c.id} className="chip" to={`/?category=${c.slug}`}>{c.name}</Link>)}</div></section>
        )}
      </>)}
    </div>
  );
}
