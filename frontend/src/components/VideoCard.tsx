import { Link } from 'react-router-dom';
import { Bookmark, Check, Clock, Flame } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Video } from '../types';
import { formatDuration, cap } from '../utils';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { get, send } from '../services/api';

export function useSavedIds() {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['saved'], enabled: !!session,
    queryFn: async () => (await get<{ id: string; video: Video }[]>('/library/saved')).data,
  });
}

export function SaveButton({ video }: { video: Video }) {
  const { session } = useAuth();
  const { isLocalSaved, toggleLocalSave } = usePreferences();
  const qc = useQueryClient();
  const saved = useSavedIds();
  const isRemoteSaved = !!saved.data?.some((s) => s.video.id === video.id);
  const isSaved = session ? isRemoteSaved : isLocalSaved(video.id);

  const m = useMutation({
    mutationFn: () => (isRemoteSaved ? send('DELETE', `/library/saved/${video.id}`) : send('POST', '/library/saved', { videoId: video.id })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['saved'] }); qc.invalidateQueries({ queryKey: ['state', video.id] }); },
  });

  return (
    <button
      className={`save ${isSaved ? 'on' : ''}`}
      aria-pressed={isSaved}
      aria-label={isSaved ? 'Remove from watch later' : 'Save to watch later'}
      title={isSaved ? 'Saved in Watch later' : 'Watch later'}
      disabled={m.isPending}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!session) { toggleLocalSave(video); return; }
        m.mutate();
      }}
    >
      {isSaved ? <Check size={16} /> : <Clock size={16} />}
    </button>
  );
}

export function VideoCard({ video, progress, showWhy = true }: { video: Video; progress?: number; showWhy?: boolean }) {
  const { thumbFor } = usePreferences();
  const thumb = thumbFor(video);

  return (
    <article className="vcard" data-video-id={video.id}>
      <Link to={`/watch/${video.id}`} className="stack" style={{ gap: 10 }}>
        <div className="thumb">
          {thumb
            ? <img src={thumb} alt="" loading="lazy" decoding="async" />
            : <div className="skel" style={{ height: '100%' }} aria-label="No thumbnail" />}
          <span className="dur">{formatDuration(video.duration_seconds)}</span>
          {progress ? <span className="progress" style={{ width: `${Math.min(100, progress)}%` }} /> : null}
        </div>
        <h3>{video.title}</h3>
        <div className="vmeta">
          <span className="vchannel">{video.channel_name}</span>
          {video.hn_recommenders ? (
            <span className="badge hn" title={video.hn_summary ?? `${video.hn_recommenders} HN recommenders`}>
              <Flame size={11} style={{ verticalAlign: '-1px', marginRight: 3 }} />
              {video.hn_recommenders} HN
            </span>
          ) : null}
          {video.category && <span className="badge">{video.category.name}</span>}
          {video.video_type && <span className="badge">{cap(video.video_type)}</span>}
          {!video.video_type && <span className="badge">{cap(video.difficulty)}</span>}
        </div>
        {(video.editorial_description || video.description) && <p className="desc">{video.editorial_description || video.description}</p>}
        {showWhy && video.why && <p className="why"><Bookmark size={12} /> {video.why}</p>}
      </Link>
      <SaveButton video={video} />
    </article>
  );
}
