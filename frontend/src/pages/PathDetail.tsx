import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { get, send } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type { LearningPath } from '../types';
import { ErrorState } from '../components/ui';
import { cap, formatDuration } from '../utils';

export default function PathDetail() {
  const { id = '' } = useParams(); const { session } = useAuth(); const nav = useNavigate(); const qc = useQueryClient();
  const q = useQuery({ queryKey: ['path', id], queryFn: async () => (await get<LearningPath>(`/learning-paths/${id}`)).data });
  const start = useMutation({ mutationFn: () => send('POST', `/learning-paths/${id}/start`), onSuccess: () => { qc.invalidateQueries({ queryKey: ['path', id] }); qc.invalidateQueries({ queryKey: ['paths'] }); qc.invalidateQueries({ queryKey: ['stats'] }); } });
  if (q.isLoading) return <div className="container page"><div className="skel" style={{ height: 200 }} /></div>;
  if (q.isError) return <div className="container page"><ErrorState error={q.error} retry={() => q.refetch()} /></div>;
  const p = q.data!; const done = p.progress?.completed_videos ?? [];
  return (
    <div className="container page" style={{ maxWidth: 860 }}>
      <section className="hero"><h1>{p.title}</h1><p className="muted">{p.description}</p>
        <div className="row"><span className="badge">{cap(p.difficulty)}</span>{p.category && <span className="badge">{p.category.name}</span>}<span className="faint">{done.length} of {p.videos.length} completed</span></div>
        {!p.progress && <div><button className="btn primary" disabled={start.isPending} onClick={() => (session ? start.mutate() : nav('/login'))}>Start this path</button></div>}
        {p.progress?.completed && <div className="alert info">You completed this path.</div>}
        {start.isError && <ErrorState error={start.error} />}</section>
      <ol className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>{p.videos.map((v, i) => (
        <li key={v.id}><Link to={`/watch/${v.id}?path=${p.id}`} className="panel row" style={{ flexWrap: 'nowrap', padding: 12 }}>
          <span className="badge" aria-label={`Step ${i + 1}`}>{i + 1}</span>
          {v.thumbnail_url && <img src={v.thumbnail_url} alt="" loading="lazy" style={{ width: 128, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 8 }} />}
          <div style={{ flex: 1, minWidth: 0 }}><h3>{v.title}</h3><p className="faint">{v.channel_name} · {formatDuration(v.duration_seconds)}</p></div>
          {done.includes(v.id) && <Check color="var(--accent)" aria-label="Completed" />}</Link></li>))}</ol>
    </div>
  );
}
