import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { get, send } from '../services/api';
import type { HistoryItem } from '../types';
import { Empty, ErrorState, VideoGridSkeleton } from '../components/ui';
import { formatDate, formatDuration } from '../utils';

export default function HistoryPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['history'], queryFn: async () => (await get<HistoryItem[]>('/history')).data });
  const del = useMutation({ mutationFn: (id: string) => send('DELETE', `/history/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['history'] }) });
  return (
    <div className="container page">
      <section className="hero"><h1>Learning history</h1><p className="muted">Removing an entry only affects your own history.</p></section>
      {del.isError && <ErrorState error={del.error} />}
      {q.isLoading ? <VideoGridSkeleton n={3} /> : q.isError ? <ErrorState error={q.error} retry={() => q.refetch()} /> :
        !q.data?.length ? <Empty title="No history yet" body="Videos you watch while signed in will be listed here." /> :
          <div className="stack" style={{ gap: 14 }}>{q.data.map((h) => (
            <div key={h.id} className="panel row between" style={{ padding: 12 }}>
              <Link to={`/watch/${h.video.id}`} className="row" style={{ flexWrap: 'nowrap', flex: 1, minWidth: 0 }}>
                {h.video.thumbnail_url && <img src={h.video.thumbnail_url} alt="" loading="lazy" style={{ width: 128, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 8 }} />}
                <div style={{ minWidth: 0 }}><h3>{h.video.title}</h3><p className="muted" style={{ fontSize: 13 }}>{h.video.channel_name}</p>
                  <p className="faint">Last watched {formatDate(h.watched_at)} · {h.completed ? <span className="badge ok">Completed</span> : `${formatDuration(h.last_position_seconds)} of ${formatDuration(h.video.duration_seconds)}`}</p></div>
              </Link>
              <button className="btn sm ghost" aria-label={`Remove ${h.video.title} from history`} onClick={() => del.mutate(h.id)}><Trash2 size={15} /></button>
            </div>))}</div>}
    </div>
  );
}
