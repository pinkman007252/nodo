import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { get } from '../services/api';
import type { LearningPath } from '../types';
import { usePreferences } from '../context/PreferencesContext';
import { Empty, ErrorState, VideoGridSkeleton } from '../components/ui';
import { cap, formatDuration } from '../utils';

export function PathMosaic({ path }: { path: LearningPath }) {
  const { thumbFor } = usePreferences();
  const thumbs = path.videos.slice(0, 4).map((v) => thumbFor(v)).filter(Boolean) as string[];
  const totalSec = path.videos.reduce((s, v) => s + v.duration_seconds, 0);

  return (
    <div className="mosaic">
      {[0, 1, 2, 3].map((i) =>
        thumbs[i]
          ? <img key={i} src={thumbs[i]} alt="" loading="lazy" />
          : <div key={i} className="mosaic-blank" />,
      )}
      <span className="dur">{path.videos.length} videos · {formatDuration(totalSec)}</span>
    </div>
  );
}

export default function Paths() {
  const q = useQuery({ queryKey: ['paths'], queryFn: async () => (await get<LearningPath[]>('/learning-paths')).data });
  return (
    <div className="container page">
      <section className="hero">
        <h1>Learning paths</h1>
        <p className="muted">Ordered sequences from curated talks, so each video builds on the last.</p>
      </section>
      {q.isLoading ? <VideoGridSkeleton n={3} /> : q.isError ? <ErrorState error={q.error} retry={() => q.refetch()} /> :
        !q.data?.length ? <Empty title="No learning paths yet" body="Paths are created by NerdStream editors from approved videos." /> :
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(310px,1fr))' }}>
            {q.data.map((p) => {
              const done = p.progress?.completed_videos.length ?? 0;
              const isCompleted = Boolean(p.progress?.completed);
              return (
                <Link key={p.id} to={`/paths/${p.id}`} className={`cat-card ${isCompleted ? 'path-completed' : ''}`}>
                  <PathMosaic path={p} />
                  <h3>{p.title}</h3>
                  <p className="muted" style={{ fontSize: 14 }}>{p.description}</p>
                  <div className="row">
                    <span className="badge">{cap(p.difficulty)}</span>
                    {p.category && <span className="badge">{p.category.name}</span>}
                  </div>
                  {isCompleted ? (
                    <span className="badge ok" style={{ width: 'fit-content', gap: 5 }}>
                      <Check size={13} /> Completed
                    </span>
                  ) : (
                    <span className="faint">
                      {p.progress ? `${done} of ${p.videos.length} done` : `${p.videos.length} talks`}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>}
    </div>
  );
}
