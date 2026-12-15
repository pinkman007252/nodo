import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, ExternalLink, Flame, ListPlus, Play, Star, Trash2 } from 'lucide-react';
import { get, send, ApiError } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import type { Note, Playlist, Video, VideoState } from '../types';
import YouTubePlayer, { type PlayerHandle } from '../components/YouTubePlayer';
import { ErrorState, Modal } from '../components/ui';
import { VideoCard } from '../components/VideoCard';
import { cap, formatDate, formatDuration } from '../utils';

export default function Watch() {
  const { id = '' } = useParams();
  const [sp] = useSearchParams();
  const pathId = sp.get('path');
  const { session } = useAuth();
  const { isLocalSaved, toggleLocalSave, isLocalCompleted, recordLocalWatch, thumbFor } = usePreferences();
  const nav = useNavigate(); const qc = useQueryClient();
  const handle = useRef<PlayerHandle | null>(null);
  const [playerErr, setPlayerErr] = useState('');
  const [plOpen, setPlOpen] = useState(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    setPlaying(false);
    setPlayerErr('');
  }, [id]);

  const video = useQuery({ queryKey: ['video', id], queryFn: async () => (await get<Video>(`/videos/${id}`)).data });
  const state = useQuery({ queryKey: ['state', id], enabled: !!session, queryFn: async () => (await get<VideoState>(`/videos/${id}/state`)).data });

  const progress = useMutation({
    mutationFn: (b: { positionSeconds: number; completed?: boolean }) => send('POST', '/history', { videoId: id, ...b }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['history'] }); qc.invalidateQueries({ queryKey: ['state', id] }); },
  });
  const complete = useMutation({
    mutationFn: async (done: boolean) => {
      await send('POST', '/history', { videoId: id, positionSeconds: handle.current?.getTime() ?? state.data?.history?.last_position_seconds ?? 0, completed: done });
      if (pathId) await send('POST', `/learning-paths/${pathId}/progress`, { videoId: id, completed: done });
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['state', id] }); qc.invalidateQueries({ queryKey: ['history'] }); qc.invalidateQueries({ queryKey: ['paths'] }); qc.invalidateQueries({ queryKey: ['path'] }); qc.invalidateQueries({ queryKey: ['stats'] }); },
  });
  const toggleSave = useMutation({
    mutationFn: () => (state.data?.saved ? send('DELETE', `/library/saved/${id}`) : send('POST', '/library/saved', { videoId: id })),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['state', id] }); qc.invalidateQueries({ queryKey: ['saved'] }); },
  });
  const rate = useMutation({ mutationFn: (rating: number) => send('PUT', `/videos/${id}/rating`, { rating }), onSuccess: () => qc.invalidateQueries({ queryKey: ['state', id] }) });

  if (video.isLoading) return <div className="container page"><div className="skel" style={{ aspectRatio: '16/9', maxWidth: 900 }} /></div>;
  if (video.isError) return <div className="container page"><ErrorState error={video.error} retry={video.error instanceof ApiError && video.error.status === 404 ? () => nav('/') : () => video.refetch()} /></div>;

  const v = video.data!;
  const s = state.data;
  const saved = session ? !!s?.saved : isLocalSaved(v.id);
  const completed = session ? !!s?.history?.completed : isLocalCompleted(v.id);
  const posterThumb = thumbFor(v);
  const needAuth = (fn: () => void) => () => (session ? fn() : nav('/login', { state: { from: `/watch/${id}` } }));

  const startPlayback = () => {
    setPlaying(true);
    if (!session) recordLocalWatch(v);
  };

  return (
    <div className="container page"><div className="watch">
      <div className="stack" style={{ gap: 18 }}>
        {playerErr ? (
          <div className="player" style={{ display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
            <div className="stack">
              <p>{playerErr}</p>
              <a className="btn" href={`https://www.youtube.com/watch?v=${v.youtube_video_id}`} target="_blank" rel="noopener noreferrer">
                Try on YouTube <ExternalLink size={14} />
              </a>
            </div>
          </div>
        ) : !playing ? (
          <button
            type="button"
            className="player poster"
            onClick={startPlayback}
            aria-label={`Play ${v.title}`}
          >
            {posterThumb && <img src={posterThumb} alt="" />}
            <span className="poster-play" aria-hidden="true">
              <Play size={28} fill="currentColor" />
            </span>
            <span className="dur">{formatDuration(v.duration_seconds)}</span>
          </button>
        ) : (
          <YouTubePlayer
            youtubeId={v.youtube_video_id}
            autoplay
            startSeconds={s && !s.history?.completed ? s.history?.last_position_seconds : 0}
            handleRef={handle}
            onError={setPlayerErr}
            onProgress={(t) => session && t > 0 && progress.mutate({ positionSeconds: t })}
            onEnded={(t) => {
              if (!session) recordLocalWatch(v, true);
              else progress.mutate({ positionSeconds: t, completed: true }, { onSuccess: () => pathId && send('POST', `/learning-paths/${pathId}/progress`, { videoId: id, completed: true }) });
            }}
          />
        )}

        <div className="stack">
          <h1 style={{ fontSize: '1.45rem' }}>{v.title}</h1>
          <div className="row between" style={{ gap: 12 }}>
            <div className="stack" style={{ gap: 4 }}>
              <div className="vmeta">
                <strong>{v.channel_name}</strong>
                {v.category && <Link to={`/?category=${v.category.slug}`} className="badge">{v.category.name}</Link>}
                <span className="badge">{cap(v.difficulty)}</span>
              </div>
              {v.hn_summary && (
                <p className="faint" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Flame size={13} color="var(--hn)" /> {v.hn_summary}
                </p>
              )}
            </div>

            <div className="row" style={{ gap: 8 }}>
              <button
                className={`btn pill ${saved ? 'active' : ''}`}
                onClick={() => (session ? toggleSave.mutate() : toggleLocalSave(v))}
                disabled={toggleSave.isPending}
              >
                {saved ? <Check size={16} /> : <Clock size={16} />} {saved ? 'In Watch later' : 'Watch later'}
              </button>
              <button
                className={`btn pill ${completed ? 'active' : ''}`}
                onClick={() => (session ? complete.mutate(!completed) : recordLocalWatch(v, !completed))}
                disabled={complete.isPending}
              >
                <Check size={16} /> {completed ? 'Completed' : 'Mark completed'}
              </button>
              {session && (
                <button className="btn pill" onClick={needAuth(() => setPlOpen(true))}>
                  <ListPlus size={16} /> Playlist
                </button>
              )}
              <a className="btn pill" href={`https://www.youtube.com/watch?v=${v.youtube_video_id}`} target="_blank" rel="noopener noreferrer">
                YouTube <ExternalLink size={14} />
              </a>
            </div>
          </div>

          {session && (
            <div className="row" style={{ gap: 2 }} role="group" aria-label="Rate this video">
              <span className="faint" style={{ marginRight: 6 }}>Your rating:</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} className="btn ghost icon-btn" aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={s?.rating === n} onClick={() => rate.mutate(n)}>
                  <Star size={18} fill={(s?.rating ?? 0) >= n ? 'var(--accent)' : 'none'} color={(s?.rating ?? 0) >= n ? 'var(--accent)' : 'currentColor'} />
                </button>
              ))}
            </div>
          )}
          {[complete, toggleSave, rate].map((m, i) => m.isError && <ErrorState key={i} error={m.error} />)}
        </div>

        <div className="panel stack">
          <div className="vmeta">
            <strong>{formatDuration(v.duration_seconds)}</strong>
            {v.published_at && <span>· {formatDate(v.published_at)}</span>}
            {v.video_type && <span>· {cap(v.video_type)}</span>}
            {v.freshness && <span>· {cap(v.freshness)}</span>}
          </div>
          {v.editorial_description && (
            <div className="alert info">
              <strong>Why it’s curated: </strong>{v.editorial_description}
            </div>
          )}
          <p className="muted" style={{ whiteSpace: 'pre-line', maxHeight: 240, overflow: 'auto' }}>{v.description || 'No description provided.'}</p>

          {v.tags && v.tags.length > 0 && (
            <div className="chips wrap">
              {v.tags.map((tag) => (
                <Link key={tag} to={`/search?tag=${encodeURIComponent(tag)}`} className="badge tag-pill">
                  #{tag}
                </Link>
              ))}
            </div>
          )}

          <p className="faint">
            Source: <a href={`https://www.youtube.com/watch?v=${v.youtube_video_id}`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>{v.channel_name} on YouTube</a>.
          </p>
        </div>

        <Notes videoId={id} signedIn={!!session} />
      </div>

      <aside className="stack" style={{ gap: 16 }}>
        <h2>Related talks</h2>
        {v.related?.length ? v.related.map((r) => <VideoCard key={r.id} video={r} showWhy={false} />) : <p className="muted">No related approved videos yet.</p>}
      </aside>
      {plOpen && <PlaylistModal videoId={id} inIds={s?.playlistIds ?? []} onClose={() => setPlOpen(false)} />}
    </div></div>
  );
}

function Notes({ videoId, signedIn }: { videoId: string; signedIn: boolean }) {
  const qc = useQueryClient(); const [text, setText] = useState('');
  const notes = useQuery({ queryKey: ['notes', videoId], enabled: signedIn, queryFn: async () => (await get<Note[]>(`/videos/${videoId}/notes`)).data });
  const add = useMutation({ mutationFn: () => send('POST', `/videos/${videoId}/notes`, { content: text }), onSuccess: () => { setText(''); qc.invalidateQueries({ queryKey: ['notes', videoId] }); } });
  const del = useMutation({ mutationFn: (id: string) => send('DELETE', `/notes/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['notes', videoId] }) });
  return (
    <div className="panel stack"><h3>Your notes</h3>
      {!signedIn ? <p className="muted"><Link to="/login" style={{ textDecoration: 'underline' }}>Log in</Link> to sync private notes across devices.</p> : <>
        <textarea className="textarea" aria-label="New note" value={text} maxLength={5000} onChange={(e) => setText(e.target.value)} placeholder="What did you learn? Only you can see this." />
        <div><button className="btn primary sm" disabled={!text.trim() || add.isPending} onClick={() => add.mutate()}>Save note</button></div>
        {(add.isError || del.isError) && <ErrorState error={add.error ?? del.error} />}
        {notes.data?.map((n) => <div key={n.id} className="alert row between" style={{ alignItems: 'flex-start' }}><div><p style={{ whiteSpace: 'pre-line' }}>{n.content}</p><span className="faint">{formatDate(n.created_at)}</span></div>
          <button className="btn ghost sm" aria-label="Delete note" onClick={() => del.mutate(n.id)}><Trash2 size={15} /></button></div>)}
      </>}
    </div>
  );
}

function PlaylistModal({ videoId, inIds, onClose }: { videoId: string; inIds: string[]; onClose: () => void }) {
  const qc = useQueryClient(); const [name, setName] = useState('');
  const pls = useQuery({ queryKey: ['playlists'], queryFn: async () => (await get<Playlist[]>('/playlists')).data });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['playlists'] }); qc.invalidateQueries({ queryKey: ['state', videoId] }); };
  const toggle = useMutation({ mutationFn: (p: { id: string; has: boolean }) => p.has ? send('DELETE', `/playlists/${p.id}/videos/${videoId}`) : send('POST', `/playlists/${p.id}/videos`, { videoId }), onSuccess: refresh });
  const create = useMutation({ mutationFn: async () => { const { data } = await send<Playlist>('POST', '/playlists', { name }); await send('POST', `/playlists/${data.id}/videos`, { videoId }); }, onSuccess: () => { setName(''); refresh(); } });
  return (
    <Modal title="Add to playlist" onClose={onClose}>
      {pls.isError && <ErrorState error={pls.error} />}
      <div className="stack" style={{ gap: 6 }}>{pls.data?.map((p) => { const has = inIds.includes(p.id); return (
        <label key={p.id} className="row" style={{ cursor: 'pointer' }}><input type="checkbox" checked={has} disabled={toggle.isPending} onChange={() => toggle.mutate({ id: p.id, has })} /> {p.name}</label>); })}
        {pls.data?.length === 0 && <p className="muted">You have no playlists yet.</p>}</div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create.mutate(); }}>
        <input className="input" style={{ flex: 1 }} placeholder="New playlist name" aria-label="New playlist name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" disabled={!name.trim() || create.isPending}>Create</button></form>
      {(toggle.isError || create.isError) && <ErrorState error={toggle.error ?? create.error} />}
    </Modal>
  );
}
