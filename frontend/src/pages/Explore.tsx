import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { get } from '../services/api';
import type { LearningPath } from '../types';
import { useCategories } from '../components/Catalog';
import { Empty, ErrorState, VideoGridSkeleton } from '../components/ui';
import { PathMosaic } from './Paths';
import { cap } from '../utils';

export default function Explore() {
  const cats = useCategories();
  const paths = useQuery({ queryKey: ['paths'], queryFn: async () => (await get<LearningPath[]>('/learning-paths')).data });
  return (
    <div className="container page">
      <section className="hero"><h1>Explore</h1><p className="muted">Pick a subject and go deep.</p></section>
      {cats.isLoading ? <VideoGridSkeleton n={6} /> : cats.isError ? <ErrorState error={cats.error} retry={() => cats.refetch()} /> :
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))' }}>
          {cats.data?.map((c) => (
            <Link key={c.id} to={`/?category=${c.slug}`} className="cat-card">
              {c.thumbnail_url && <img src={c.thumbnail_url} alt="" loading="lazy" style={{ borderRadius: 8, aspectRatio: '16/9', objectFit: 'cover' }} />}
              <h3>{c.name}</h3><p className="muted" style={{ fontSize: 14 }}>{c.description}</p>
              <span className="faint">{c.video_count ? `${c.video_count} approved video${c.video_count === 1 ? '' : 's'}` : 'No approved videos yet'}</span>
            </Link>
          ))}
        </div>}
      <section className="stack" style={{ gap: 16 }}>
        <h2>Curated collections</h2>
        {paths.isError ? <ErrorState error={paths.error} /> : !paths.data?.length
          ? <Empty title="No collections yet" body="Editors publish learning paths here once there are enough approved videos on a subject." />
          : <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))' }}>
            {paths.data.map((p) => <Link key={p.id} to={`/paths/${p.id}`} className="cat-card">
              <PathMosaic path={p} />
              <h3>{p.title}</h3>
              <p className="muted" style={{ fontSize: 14 }}>{p.description}</p><span className="faint">{p.videos.length} videos · {cap(p.difficulty)}</span></Link>)}
          </div>}
      </section>
    </div>
  );
}
