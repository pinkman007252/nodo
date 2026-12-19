import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Check, ChevronLeft, Copy, Globe, Heart, Link2, Lock, Pause, Play,
  Plus, Repeat, Search as SearchIcon, Send, Share2, Shuffle, SkipBack,
  SkipForward, Users, X,
} from 'lucide-react';
import YouTubePlayer, { type PlayerHandle } from '../components/YouTubePlayer';
import { Modal } from '../components/ui';
import { API_BASE, ApiError, get, send } from '../services/api';
import { supabase, supabaseConfigured } from '../services/supabase';
import { useAuth } from '../context/AuthContext';
import {
  formatClock, getParticipantId, getStudyName,
  type StudyRoom, type StudyVideo,
} from '../services/study';
import type { Video } from '../types';
import { formatDuration } from '../utils';

type PanelTab = 'chat' | 'search' | 'queue';

interface FloatingHeart {
  id: string;
  senderName: string;
  left: number;
}

export default function StudyRoomPage() {
  const { code = '' } = useParams();
  const cleanCode = code.toLowerCase();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const { profile } = useAuth();

  const participantId = useMemo(() => getParticipantId(), []);
  const myName = getStudyName(profile?.display_name);

  const [room, setRoom] = useState<StudyRoom | null>(null);
  const [loadErr, setLoadErr] = useState('');
  const [tab, setTab] = useState<PanelTab>('chat');
  const [inviteOpen, setInviteOpen] = useState(sp.get('invite') === '1');
  const [membersOpen, setMembersOpen] = useState(false);

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkErr, setLinkErr] = useState('');
  const [addingLink, setAddingLink] = useState(false);

  const [hearts, setHearts] = useState<FloatingHeart[]>([]);
  const [inSync, setInSync] = useState(true);
  const [localTime, setLocalTime] = useState(0);
  const [localDuration, setLocalDuration] = useState(0);
  const [scrubber, setScrubber] = useState<number | null>(null);

  const playerRef = useRef<PlayerHandle | null>(null);
  const suppressEventsUntil = useRef(0);
  const localLockUntilRef = useRef(0);
  const pendingPatchesRef = useRef(0);
  const highestVersionRef = useRef(0);
  const clockOffsetRef = useRef(0);
  const roomRef = useRef<StudyRoom | null>(null);
  roomRef.current = room;
  const leftExplicitlyRef = useRef(false);
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const shareUrl = `${window.location.origin}/study/${cleanCode}`;

  const spawnHeart = useCallback((senderName: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const left = 18 + Math.floor(Math.random() * 64);
    setHearts((prev) => [...prev.slice(-12), { id, senderName, left }]);
    window.setTimeout(() => {
      setHearts((prev) => prev.filter((h) => h.id !== id));
    }, 2200);
  }, []);

  const broadcast = useCallback((event: string, payload: Record<string, unknown>) => {
    try {
      channelRef.current?.send({ type: 'broadcast', event, payload });
    } catch { /* fallback polling still keeps everyone in sync */ }
  }, []);

  const expectedServerTime = useCallback((r: StudyRoom) => {
    if (!r.playing) return r.positionSeconds;
    const serverNow = Date.now() + clockOffsetRef.current;
    const elapsed = Math.max(0, (serverNow - r.playbackUpdatedAt) / 1000);
    return r.positionSeconds + elapsed;
  }, []);

  const acceptServerRoom = useCallback((incoming: StudyRoom) => {
    if (incoming.serverTime) {
      clockOffsetRef.current = incoming.serverTime - Date.now();
    }
    const ver = incoming.version ?? 0;
    if (ver > 0 && ver < highestVersionRef.current) return false;
    if (ver > highestVersionRef.current) highestVersionRef.current = ver;
    setRoom(incoming);
    return true;
  }, []);

  const syncPlayerToRoom = useCallback((r: StudyRoom, force = false) => {
    const p = playerRef.current;
    if (!p || !r.currentVideo) return;
    if (!force && (pendingPatchesRef.current > 0 || Date.now() < localLockUntilRef.current)) return;

    const target = expectedServerTime(r);
    const current = p.getTime();
    const state = p.getState(); // 1 = playing, 2 = paused, 3 = buffering
    if (!force && state === 3) return; // never fight an active YouTube buffer transition

    const drift = Math.abs(current - target);
    const mismatchPlay = (r.playing && state !== 1) || (!r.playing && state === 1);

    if (!force && drift <= 3.5 && !mismatchPlay) {
      setInSync(true);
      return;
    }

    suppressEventsUntil.current = Date.now() + 2800;
    if (force || drift > 3.5) {
      p.seekTo(target);
      setLocalTime(Math.floor(target));
    }
    if (r.playing && state !== 1) p.play();
    if (!r.playing && state === 1) p.pause();
    setInSync(true);
  }, [expectedServerTime]);

  // Remove ?invite=1 query param cleanly once opened
  useEffect(() => {
    if (sp.get('invite') === '1') {
      setInviteOpen(true);
      const next = new URLSearchParams(sp);
      next.delete('invite');
      setSp(next, { replace: true });
    }
  }, [sp, setSp]);

  // Join room initially and poll for authoritative fallback
  useEffect(() => {
    let alive = true;
    async function joinAndFetch() {
      try {
        const res = await send<StudyRoom>('POST', `/study/rooms/${cleanCode}/join`, {
          participantId,
          name: myName,
        });
        if (!alive) return;
        acceptServerRoom(res.data);
        setLoadErr('');
      } catch (err) {
        if (!alive) return;
        setLoadErr(err instanceof ApiError ? err.message : 'Study room could not be loaded.');
      }
    }
    joinAndFetch();

    const mountedAt = Date.now();
    leftExplicitlyRef.current = false;

    const sendLeaveKeepalive = () => {
      if (leftExplicitlyRef.current) return;
      leftExplicitlyRef.current = true;
      try {
        fetch(`${API_BASE}/api/study/rooms/${cleanCode}/leave`, {
          method: 'POST',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ participantId }),
        }).catch(() => {});
      } catch { /* ignore */ }
    };

    window.addEventListener('pagehide', sendLeaveKeepalive);

    const poll = window.setInterval(async () => {
      if (pendingPatchesRef.current > 0 || Date.now() < localLockUntilRef.current) return;
      try {
        const res = await get<StudyRoom>(`/study/rooms/${cleanCode}`, {
          participantId,
          participantName: myName,
        });
        if (!alive) return;
        if (pendingPatchesRef.current > 0 || Date.now() < localLockUntilRef.current) return;
        const latest = res.data;
        if (acceptServerRoom(latest)) {
          syncPlayerToRoom(latest);
        }
      } catch (err) {
        if (alive && err instanceof ApiError && err.status === 404) {
          setLoadErr(err.message);
        }
      }
    }, 3000);

    return () => {
      alive = false;
      window.clearInterval(poll);
      window.removeEventListener('pagehide', sendLeaveKeepalive);
      if (Date.now() - mountedAt > 400) {
        sendLeaveKeepalive();
      }
    };
  }, [cleanCode, participantId, myName, acceptServerRoom, syncPlayerToRoom]);

  // Supabase Realtime low-latency broadcast channel
  useEffect(() => {
    if (!supabaseConfigured || !supabase || !cleanCode) return;
    const ch = supabase.channel(`study:${cleanCode}`, {
      config: { broadcast: { self: false } },
    });
    ch.on('broadcast', { event: 'room_update' }, ({ payload }: { payload: { room?: StudyRoom } }) => {
      if (!payload?.room) return;
      if (pendingPatchesRef.current > 0 || Date.now() < localLockUntilRef.current) return;
      if (acceptServerRoom(payload.room)) {
        syncPlayerToRoom(payload.room);
      }
    });
    ch.on('broadcast', { event: 'heart' }, ({ payload }: { payload: { senderName?: string } }) => {
      spawnHeart(payload?.senderName || 'Someone');
    });
    ch.subscribe();
    channelRef.current = ch;
    return () => {
      channelRef.current = null;
      supabase?.removeChannel(ch);
    };
  }, [cleanCode, spawnHeart, acceptServerRoom, syncPlayerToRoom]);

  // Tick local playback clock & drift status
  useEffect(() => {
    const id = window.setInterval(() => {
      const p = playerRef.current;
      const r = roomRef.current;
      if (!p || !r?.currentVideo) return;
      const t = p.getTime();
      const d = p.getDuration() || r.currentVideo.duration_seconds || 0;
      setLocalTime(t);
      if (d > 0) setLocalDuration(d);
      const drift = Math.abs(t - expectedServerTime(r));
      setInSync(drift <= 4);
    }, 500);
    return () => window.clearInterval(id);
  }, [expectedServerTime]);

  // Auto-scroll chat
  useEffect(() => {
    if (tab === 'chat') chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [room?.messages.length, tab]);

  const patchRoom = useCallback(async (patch: Partial<StudyRoom>) => {
    pendingPatchesRef.current += 1;
    localLockUntilRef.current = Date.now() + 3500;
    try {
      const res = await send<StudyRoom>('PATCH', `/study/rooms/${cleanCode}`, {
        ...patch,
        participantId,
        participantName: myName,
      });
      acceptServerRoom(res.data);
      broadcast('room_update', { room: res.data });
      return res.data;
    } catch {
      return null;
    } finally {
      pendingPatchesRef.current = Math.max(0, pendingPatchesRef.current - 1);
    }
  }, [cleanCode, participantId, myName, acceptServerRoom, broadcast]);

  // Search catalog for Search tab (shows top recommendations when query is blank)
  const searchResults = useQuery({
    queryKey: ['study-search', searchQuery],
    queryFn: () => searchQuery.trim()
      ? get<Video[]>('/videos/search', { q: searchQuery.trim(), limit: 20 })
      : get<Video[]>('/videos', { sort: 'recommended', limit: 15 }),
    enabled: tab === 'search',
  });

  async function queueCatalogVideo(v: Video, playNow = false) {
    const payload: StudyVideo = {
      id: v.id,
      youtube_video_id: v.youtube_video_id,
      title: v.title,
      channel_name: v.channel_name,
      thumbnail_url: v.thumbnail_url,
      duration_seconds: v.duration_seconds,
      queuedBy: myName,
    };
    const startingFirst = playNow || !roomRef.current?.currentVideo;
    if (startingFirst) {
      suppressEventsUntil.current = Date.now() + 2800;
      localLockUntilRef.current = Date.now() + 3500;
    }
    const res = await send<StudyRoom>('POST', `/study/rooms/${cleanCode}/queue`, {
      video: payload,
      queuedBy: myName,
      playNow,
    });
    acceptServerRoom(res.data);
    broadcast('room_update', { room: res.data });
    if (playNow || res.data.queue.length === 0) setTab('queue');
  }

  async function handlePasteLink(e: React.FormEvent) {
    e.preventDefault();
    if (!linkUrl.trim()) return;
    setLinkErr('');
    setAddingLink(true);
    try {
      const startingFirst = !roomRef.current?.currentVideo;
      if (startingFirst) {
        suppressEventsUntil.current = Date.now() + 2800;
        localLockUntilRef.current = Date.now() + 3500;
      }
      const res = await send<StudyRoom>('POST', `/study/rooms/${cleanCode}/queue`, {
        url: linkUrl.trim(),
        queuedBy: myName,
        playNow: startingFirst,
      });
      acceptServerRoom(res.data);
      broadcast('room_update', { room: res.data });
      setLinkUrl('');
      setLinkOpen(false);
    } catch (err) {
      setLinkErr(err instanceof ApiError ? err.message : 'Could not add that YouTube link.');
    } finally {
      setAddingLink(false);
    }
  }

  async function playNext(fromEnd = false) {
    if (!room) return;
    if (fromEnd && room.loop && room.currentVideo) {
      suppressEventsUntil.current = Date.now() + 2800;
      localLockUntilRef.current = Date.now() + 3500;
      playerRef.current?.seekTo(0);
      playerRef.current?.play();
      await patchRoom({ positionSeconds: 0, playing: true });
      return;
    }
    if (!room.queue.length) {
      if (fromEnd) await patchRoom({ playing: false, positionSeconds: 0 });
      return;
    }
    suppressEventsUntil.current = Date.now() + 2800;
    const [next, ...rest] = room.queue;
    const updated = await patchRoom({
      currentVideo: next,
      queue: rest,
      positionSeconds: 0,
      playing: true,
    });
    if (updated) setLocalTime(0);
  }

  async function handleShuffle() {
    if (!room || room.queue.length < 2) return;
    const shuffled = [...room.queue];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    await patchRoom({ queue: shuffled });
  }

  async function handlePlayFromQueue(idx: number) {
    if (!room) return;
    const chosen = room.queue[idx];
    if (!chosen) return;
    const rest = room.queue.filter((_, i) => i !== idx);
    await patchRoom({
      currentVideo: chosen,
      queue: rest,
      positionSeconds: 0,
      playing: true,
    });
  }

  async function handleRemoveFromQueue(idx: number) {
    if (!room) return;
    await patchRoom({ queue: room.queue.filter((_, i) => i !== idx) });
  }

  async function handleTogglePlay() {
    if (!room?.currentVideo) return;
    const nextPlaying = !room.playing;
    const currentPos = playerRef.current?.getTime() ?? localTime;
    suppressEventsUntil.current = Date.now() + 2800;
    localLockUntilRef.current = Date.now() + 3500;
    setRoom((prev) => prev ? {
      ...prev,
      playing: nextPlaying,
      positionSeconds: currentPos,
      playbackUpdatedAt: Date.now() + clockOffsetRef.current,
    } : prev);
    if (nextPlaying) playerRef.current?.play();
    else playerRef.current?.pause();
    await patchRoom({ playing: nextPlaying, positionSeconds: currentPos });
  }

  async function handleRestartOrPrev() {
    if (!room?.currentVideo) return;
    suppressEventsUntil.current = Date.now() + 2800;
    localLockUntilRef.current = Date.now() + 3500;
    playerRef.current?.seekTo(0);
    setLocalTime(0);
    await patchRoom({ positionSeconds: 0 });
  }

  async function handleSendHeart() {
    spawnHeart(myName);
    broadcast('heart', { senderName: myName });
    try {
      const res = await send<StudyRoom>('POST', `/study/rooms/${cleanCode}/messages`, {
        senderId: participantId,
        senderName: myName,
        text: 'sent love ❤️',
        kind: 'heart',
      });
      acceptServerRoom(res.data);
      broadcast('room_update', { room: res.data });
    } catch { /* ignore */ }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || sendingChat) return;
    setSendingChat(true);
    setChatInput('');
    try {
      const res = await send<StudyRoom>('POST', `/study/rooms/${cleanCode}/messages`, {
        senderId: participantId,
        senderName: myName,
        text,
        kind: 'chat',
      });
      acceptServerRoom(res.data);
      broadcast('room_update', { room: res.data });
    } finally {
      setSendingChat(false);
    }
  }

  function copyText(text: string, which: 'code' | 'link') {
    navigator.clipboard?.writeText(text).catch(() => {});
    if (which === 'code') {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } else {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    }
  }

  if (loadErr) {
    return (
      <div className="container page">
        <div className="panel stack" style={{ alignItems: 'flex-start' }}>
          <h2>Study room unavailable</h2>
          <p className="muted">{loadErr}</p>
          <Link className="btn primary" to="/study">Back to Join Study</Link>
        </div>
      </div>
    );
  }

  if (!room) {
    return <div className="container page"><p className="muted" role="status">Connecting to study room <code>{cleanCode}</code>…</p></div>;
  }

  const totalDur = localDuration || room.currentVideo?.duration_seconds || 0;
  const currentSlider = scrubber ?? localTime;
  const remaining = totalDur > 0 ? Math.max(0, totalDur - currentSlider) : 0;

  async function handleLeaveRoom() {
    leftExplicitlyRef.current = true;
    try {
      await send('POST', `/study/rooms/${cleanCode}/leave`, { participantId });
    } catch { /* ignore */ }
    nav('/study');
  }

  return (
    <div className="study-room-shell">
      <header className="study-topbar">
        <button type="button" className="btn ghost icon-btn" aria-label="Back to Join Study" onClick={handleLeaveRoom}>
          <ChevronLeft size={20} />
        </button>

        <div className="study-topbar-title">
          <strong>{room.name}</strong>
          <div className="study-topbar-sub">
            <span className="study-live-dot" />
            <span>{Math.max(1, room.participants.length)} studying</span>
            <span>·</span>
            <button
              type="button"
              className="study-privacy-chip"
              onClick={() => patchRoom({ isPublic: !room.isPublic })}
              title="Click to switch Private / Public"
            >
              {room.isPublic ? <><Globe size={12} /> Public</> : <><Lock size={12} /> Private</>}
            </button>
          </div>
        </div>

        <div className="row" style={{ gap: 6, position: 'relative' }}>
          <button
            type="button"
            className="btn ghost icon-btn"
            aria-label="Share study code"
            title="Share study code"
            onClick={() => setInviteOpen(true)}
          >
            <Share2 size={18} />
          </button>
          <button
            type="button"
            className="btn ghost"
            aria-label="Study participants"
            onClick={() => setMembersOpen((v) => !v)}
            style={{ padding: '6px 10px', gap: 5 }}
          >
            <Users size={17} />
            <span style={{ fontSize: '0.84rem' }}>{Math.max(1, room.participants.length)}</span>
          </button>

          {membersOpen && (
            <div className="panel study-members-pop stack" role="dialog" aria-label="People in this room">
              <div className="row between">
                <strong style={{ fontSize: '0.88rem' }}>Studying now</strong>
                <button type="button" className="btn ghost icon-btn" onClick={() => setMembersOpen(false)} aria-label="Close">
                  <X size={15} />
                </button>
              </div>
              <div className="stack" style={{ gap: 6 }}>
                {room.participants.map((p) => (
                  <div key={p.id} className="row" style={{ gap: 8 }}>
                    <span className="study-avatar">{p.name.slice(0, 1).toUpperCase()}</span>
                    <span style={{ fontSize: '0.88rem' }}>{p.name}{p.id === participantId ? ' (you)' : ''}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </header>

      <div className="study-grid">
        {/* Left: Synchronized Player Stage */}
        <section className="study-stage">
          <div className="study-player-box">
            {room.currentVideo ? (
              <YouTubePlayer
                youtubeId={room.currentVideo.youtube_video_id}
                startSeconds={Math.floor(expectedServerTime(room))}
                autoplay={room.playing}
                handleRef={playerRef}
                onReady={() => syncPlayerToRoom(room, true)}
                onPlay={(sec) => {
                  if (Date.now() < suppressEventsUntil.current) return;
                  if (roomRef.current?.playing) return;
                  localLockUntilRef.current = Date.now() + 3500;
                  setRoom((prev) => prev ? {
                    ...prev,
                    playing: true,
                    positionSeconds: sec,
                    playbackUpdatedAt: Date.now() + clockOffsetRef.current,
                  } : prev);
                  patchRoom({ playing: true, positionSeconds: sec });
                }}
                onPause={(sec) => {
                  if (Date.now() < suppressEventsUntil.current) return;
                  if (!roomRef.current?.playing) return;
                  localLockUntilRef.current = Date.now() + 3500;
                  setRoom((prev) => prev ? {
                    ...prev,
                    playing: false,
                    positionSeconds: sec,
                    playbackUpdatedAt: Date.now() + clockOffsetRef.current,
                  } : prev);
                  patchRoom({ playing: false, positionSeconds: sec });
                }}
                onEnded={() => playNext(true)}
              />
            ) : (
              <div className="study-empty-stage stack">
                <Users size={30} className="muted" />
                <strong>No video playing yet</strong>
                <p className="muted" style={{ fontSize: '0.9rem' }}>
                  Pick a NerdStream talk or paste any YouTube link to watch together.
                </p>
                <button type="button" className="btn primary" onClick={() => setTab('search')}>
                  <SearchIcon size={16} /> Find a video
                </button>
              </div>
            )}

            <div className="study-hearts-layer" aria-hidden="true">
              {hearts.map((h) => (
                <span key={h.id} className="study-floating-heart" style={{ left: `${h.left}%` }}>❤️</span>
              ))}
            </div>
          </div>

          <div className="study-sync-row">
            {inSync ? (
              <span className="study-sync-pill synced">
                <span className="study-live-dot" /> In sync
              </span>
            ) : (
              <button
                type="button"
                className="study-sync-pill drifted"
                onClick={() => syncPlayerToRoom(room, true)}
              >
                ↻ Sync to room
              </button>
            )}
          </div>

          {room.currentVideo && (
            <div className="study-track-meta">
              <div className="row between" style={{ gap: 12, alignItems: 'flex-start' }}>
                <div className="stack" style={{ gap: 4, minWidth: 0 }}>
                  <h1 className="study-track-title">{room.currentVideo.title}</h1>
                  <p className="muted" style={{ fontSize: '0.9rem' }}>{room.currentVideo.channel_name}</p>
                </div>
                <button
                  type="button"
                  className="study-heart-btn"
                  aria-label="Send heart reaction"
                  onClick={handleSendHeart}
                >
                  <Heart size={18} />
                </button>
              </div>

              <div className="row" style={{ gap: 8 }}>
                <span className="study-avatar">{room.currentVideo.queuedBy.slice(0, 1).toUpperCase()}</span>
                <span className="muted" style={{ fontSize: '0.84rem' }}>
                  Queued by <strong style={{ color: 'var(--text)' }}>{room.currentVideo.queuedBy}</strong>
                </span>
              </div>

              <div className="study-scrubber stack" style={{ gap: 6 }}>
                <input
                  type="range"
                  aria-label="Seek video position"
                  min={0}
                  max={Math.max(1, totalDur)}
                  value={Math.min(currentSlider, Math.max(1, totalDur))}
                  onChange={(e) => setScrubber(Number(e.target.value))}
                  onMouseUp={(e) => {
                    const sec = Number((e.target as HTMLInputElement).value);
                    setScrubber(null);
                    suppressEventsUntil.current = Date.now() + 2800;
                    localLockUntilRef.current = Date.now() + 3500;
                    playerRef.current?.seekTo(sec);
                    setLocalTime(sec);
                    setRoom((prev) => prev ? {
                      ...prev,
                      positionSeconds: sec,
                      playbackUpdatedAt: Date.now() + clockOffsetRef.current,
                    } : prev);
                    patchRoom({ positionSeconds: sec });
                  }}
                  onTouchEnd={(e) => {
                    const sec = Number((e.target as HTMLInputElement).value);
                    setScrubber(null);
                    suppressEventsUntil.current = Date.now() + 2800;
                    localLockUntilRef.current = Date.now() + 3500;
                    playerRef.current?.seekTo(sec);
                    setLocalTime(sec);
                    setRoom((prev) => prev ? {
                      ...prev,
                      positionSeconds: sec,
                      playbackUpdatedAt: Date.now() + clockOffsetRef.current,
                    } : prev);
                    patchRoom({ positionSeconds: sec });
                  }}
                />
                <div className="row between faint" style={{ fontSize: '0.78rem' }}>
                  <span>{formatClock(currentSlider)}</span>
                  <span>{totalDur > 0 ? `-${formatClock(remaining)}` : '--:--'}</span>
                </div>
              </div>

              <div className="study-transport">
                <button
                  type="button"
                  className="btn ghost icon-btn"
                  aria-label="Shuffle queue"
                  title="Shuffle queue"
                  disabled={room.queue.length < 2}
                  onClick={handleShuffle}
                >
                  <Shuffle size={18} />
                </button>
                <button
                  type="button"
                  className="btn ghost icon-btn"
                  aria-label="Restart video"
                  title="Restart video"
                  onClick={handleRestartOrPrev}
                >
                  <SkipBack size={22} />
                </button>
                <button
                  type="button"
                  className="study-play-circle"
                  aria-label={room.playing ? 'Pause for everyone' : 'Play for everyone'}
                  onClick={handleTogglePlay}
                >
                  {room.playing ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" style={{ marginLeft: 2 }} />}
                </button>
                <button
                  type="button"
                  className="btn ghost icon-btn"
                  aria-label="Next in queue"
                  title="Next in queue"
                  disabled={!room.queue.length}
                  onClick={() => playNext(false)}
                >
                  <SkipForward size={22} />
                </button>
                <button
                  type="button"
                  className={`btn ghost icon-btn ${room.loop ? 'study-ctrl-on' : ''}`}
                  aria-label="Toggle loop"
                  aria-pressed={room.loop}
                  title="Loop current video"
                  onClick={() => patchRoom({ loop: !room.loop })}
                >
                  <Repeat size={18} />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Right / Bottom Panel: Chat | Search | Up next */}
        <aside className="study-panel">
          <div className="study-tabs" role="tablist" aria-label="Study room panel">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'chat'}
              className={`study-tab ${tab === 'chat' ? 'active' : ''}`}
              onClick={() => setTab('chat')}
            >
              Chat
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'search'}
              className={`study-tab ${tab === 'search' ? 'active' : ''}`}
              onClick={() => setTab('search')}
            >
              Search
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'queue'}
              className={`study-tab ${tab === 'queue' ? 'active' : ''}`}
              onClick={() => setTab('queue')}
            >
              Up next <span className="study-tab-count">{room.queue.length}</span>
            </button>
          </div>

          {tab === 'chat' && (
            <div className="study-panel-body study-chat-body">
              <div className="study-chat-presence">
                <span className="study-live-dot" />
                <span>{room.participants.map((p) => p.name).join(', ') || myName} joined</span>
              </div>

              <div className="study-chat-feed">
                {room.messages.length === 0 ? (
                  <p className="faint" style={{ textAlign: 'center', margin: 'auto 0', fontSize: '0.88rem' }}>
                    Say hello or try <code>!next</code> / <code>!shuffle</code>.
                  </p>
                ) : room.messages.map((m) => {
                  if (m.kind === 'system' || m.kind === 'heart') {
                    return (
                      <div key={m.id} className="study-msg-sys">
                        {m.kind === 'heart' ? `${m.senderName} ${m.text}` : m.text}
                      </div>
                    );
                  }
                  const mine = m.senderId === participantId;
                  return (
                    <div key={m.id} className={`study-msg ${mine ? 'mine' : ''}`}>
                      {!mine && <span className="study-msg-author">{m.senderName}</span>}
                      <div className="study-msg-bubble">{m.text}</div>
                    </div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>

              <form className="study-chat-form" onSubmit={handleSendChat}>
                <input
                  className="input"
                  value={chatInput}
                  maxLength={400}
                  placeholder="Message or !command"
                  onChange={(e) => setChatInput(e.target.value)}
                />
                <button type="button" className="btn ghost icon-btn" aria-label="Send heart" onClick={handleSendHeart}>
                  <Heart size={18} />
                </button>
                <button type="submit" className="btn primary icon-btn" aria-label="Send message" disabled={!chatInput.trim() || sendingChat}>
                  <Send size={16} />
                </button>
              </form>
            </div>
          )}

          {tab === 'search' && (
            <div className="study-panel-body stack" style={{ gap: 10 }}>
              <div className="study-search-bar">
                <SearchIcon size={16} className="faint" />
                <input
                  value={searchQuery}
                  placeholder="Search talks, topics, channels…"
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button type="button" className="btn ghost icon-btn" onClick={() => setSearchQuery('')} aria-label="Clear search">
                    <X size={15} />
                  </button>
                )}
              </div>

              <div className="row between">
                <span className="faint" style={{ fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em' }}>
                  {searchQuery.trim() ? 'RESULTS' : 'CURATED FOR STUDY'}
                </span>
                <button type="button" className="study-paste-toggle" onClick={() => { setLinkOpen((v) => !v); setLinkErr(''); }}>
                  <Link2 size={14} /> Paste a link
                </button>
              </div>

              {linkOpen && (
                <form className="stack" style={{ gap: 6 }} onSubmit={handlePasteLink}>
                  <div className="row" style={{ gap: 6 }}>
                    <input
                      className="input"
                      value={linkUrl}
                      placeholder="https://youtube.com/watch?v=..."
                      onChange={(e) => { setLinkUrl(e.target.value); setLinkErr(''); }}
                    />
                    <button type="submit" className="btn primary" disabled={addingLink || !linkUrl.trim()}>
                      {addingLink ? '…' : 'Add'}
                    </button>
                  </div>
                  {linkErr && <p className="err" style={{ fontSize: '0.8rem' }}>{linkErr}</p>}
                </form>
              )}

              <div className="study-scroll-list">
                {searchResults.isLoading ? (
                  <p className="muted" style={{ fontSize: '0.88rem' }}>Searching NerdStream talks…</p>
                ) : !(searchResults.data?.data ?? []).length ? (
                  <p className="muted" style={{ fontSize: '0.88rem' }}>No matching talks found. Try pasting a YouTube link above.</p>
                ) : (searchResults.data?.data ?? []).map((v) => (
                  <div key={v.id} className="study-item-row">
                    <img className="study-item-thumb" src={v.thumbnail_url || `https://i.ytimg.com/vi/${v.youtube_video_id}/hqdefault.jpg`} alt="" />
                    <div className="study-item-info" onClick={() => queueCatalogVideo(v, !room.currentVideo)}>
                      <strong>{v.title}</strong>
                      <span>{v.channel_name} · {formatDuration(v.duration_seconds)}</span>
                    </div>
                    <button
                      type="button"
                      className="study-plus-btn"
                      aria-label={`Queue ${v.title}`}
                      title={!room.currentVideo ? 'Play now' : 'Add to queue'}
                      onClick={() => queueCatalogVideo(v, !room.currentVideo)}
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'queue' && (
            <div className="study-panel-body stack" style={{ gap: 10 }}>
              <div className="row between">
                <span className="faint" style={{ fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.06em' }}>
                  UP NEXT · {room.queue.length} {room.queue.length === 1 ? 'TALK' : 'TALKS'}
                </span>
                {room.queue.length > 1 && (
                  <button type="button" className="study-paste-toggle" onClick={handleShuffle}>
                    <Shuffle size={14} /> Shuffle
                  </button>
                )}
              </div>

              <div className="study-scroll-list">
                {!room.queue.length ? (
                  <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '28px 12px' }}>
                    <p className="muted" style={{ fontSize: '0.9rem' }}>Your study queue is empty.</p>
                    <button type="button" className="btn" onClick={() => setTab('search')}>
                      <Plus size={16} /> Queue talks or paste link
                    </button>
                  </div>
                ) : room.queue.map((item, idx) => (
                  <div key={`${item.id}-${idx}`} className={`study-item-row ${idx === 0 ? 'next-up' : ''}`}>
                    <span className="study-q-idx">{idx + 1}</span>
                    <img className="study-item-thumb" src={item.thumbnail_url || `https://i.ytimg.com/vi/${item.youtube_video_id}/hqdefault.jpg`} alt="" />
                    <div className="study-item-info" onClick={() => handlePlayFromQueue(idx)} title="Click to play now">
                      {idx === 0 && <span className="study-plays-next">PLAYS NEXT</span>}
                      <strong>{item.title}</strong>
                      <span>{item.channel_name} · Queued by {item.queuedBy}</span>
                    </div>
                    <button
                      type="button"
                      className="btn ghost icon-btn"
                      aria-label={`Remove ${item.title}`}
                      onClick={() => handleRemoveFromQueue(idx)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Share / Study Code Modal */}
      {inviteOpen && (
        <Modal onClose={() => setInviteOpen(false)} title="Here's the study code">
          <div className="stack" style={{ gap: 14, textAlign: 'center' }}>
            <p className="muted" style={{ fontSize: '0.92rem' }}>
              Share this code with friends to join your study room
            </p>

            <div className="study-modal-code-box">
              <code>{room.code}</code>
            </div>

            <p className="faint" style={{ fontSize: '0.82rem' }}>
              Friends can enter this code in <strong>Join Study</strong> or open the invite link
            </p>

            <div className="study-modal-actions">
              <button type="button" className="btn" onClick={() => copyText(room.code, 'code')}>
                {copiedCode ? <><Check size={16} /> Copied!</> : <><Copy size={16} /> Copy Code</>}
              </button>
              <button type="button" className="btn" onClick={() => copyText(shareUrl, 'link')}>
                {copiedLink ? <><Check size={16} /> Copied!</> : <><Link2 size={16} /> Copy Link</>}
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  if (navigator.share) {
                    navigator.share({ title: `${room.name} · NerdStream`, text: `Join my NerdStream study room (${room.code})`, url: shareUrl }).catch(() => {});
                  } else {
                    copyText(shareUrl, 'link');
                  }
                }}
              >
                <Share2 size={16} /> Share
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
