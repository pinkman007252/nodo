import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Globe, Hash, Lock, Plus, RefreshCw, Sparkles, Users } from 'lucide-react';
import { ApiError, get, send } from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  getParticipantId, getStudyName, parseRoomCode, setStudyName,
  type PublicStudyRoomSummary, type StudyRoom,
} from '../services/study';

export default function StudyLobby() {
  const nav = useNavigate();
  const { profile } = useAuth();
  const participantId = getParticipantId();

  const [nickname, setNickname] = useState(() => getStudyName(profile?.display_name));
  const [roomName, setRoomName] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState('');

  const [joinInput, setJoinInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinErr, setJoinErr] = useState('');
  const [manualRefreshing, setManualRefreshing] = useState(false);

  const publicRooms = useQuery({
    queryKey: ['study-public-rooms'],
    queryFn: () => get<PublicStudyRoomSummary[]>('/study/rooms'),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 8000,
  });

  const activeName = nickname.trim() || getStudyName(profile?.display_name);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreateErr('');
    setCreating(true);
    try {
      const cleanName = setStudyName(activeName);
      const room = await send<StudyRoom>('POST', '/study/rooms', {
        name: roomName.trim() || `${cleanName}'s study room`,
        hostName: cleanName,
        participantId,
        isPublic,
      });
      nav(`/study/${room.data.code}?invite=1`);
    } catch (err) {
      setCreateErr(err instanceof ApiError ? err.message : 'Could not create study room.');
    } finally {
      setCreating(false);
    }
  }

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setJoinErr('');
    const code = parseRoomCode(joinInput);
    if (!code) {
      setJoinErr('Enter a 6-character study code or paste a room link.');
      return;
    }
    setJoining(true);
    try {
      const cleanName = setStudyName(activeName);
      await send<StudyRoom>('POST', `/study/rooms/${code}/join`, {
        participantId,
        name: cleanName,
      });
      nav(`/study/${code}`);
    } catch (err) {
      setJoinErr(err instanceof ApiError ? err.message : 'No active study room matches that code.');
    } finally {
      setJoining(false);
    }
  }

  const rooms = publicRooms.data?.data ?? [];

  return (
    <div className="container page stack">
      <div className="row between" style={{ gap: 16, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div className="stack" style={{ gap: 6 }}>
          <span className="badge study-pill-live" style={{ width: 'fit-content' }}>
            <Sparkles size={13} /> Synced Watch Party
          </span>
          <h1 style={{ fontSize: '1.75rem' }}>Join Study</h1>
          <p className="muted">Watch lectures and technical talks together in real time with shared queue and live chat.</p>
        </div>

        <label className="study-nick-box">
          <span className="faint" style={{ fontSize: '0.78rem' }}>Your name</span>
          <input
            className="input"
            value={nickname}
            maxLength={32}
            placeholder="Your study nickname"
            onChange={(e) => {
              setNickname(e.target.value);
              setStudyName(e.target.value);
            }}
          />
        </label>
      </div>

      <div className="study-lobby-grid">
        <form className="panel stack study-lobby-card" onSubmit={handleCreate}>
          <div className="row between">
            <h2 style={{ fontSize: '1.1rem' }}>New study room</h2>
            <Users size={18} className="muted" />
          </div>
          <p className="muted" style={{ fontSize: '0.9rem' }}>
            Generate a 6-character code to invite friends, classmates, or study partners.
          </p>

          <label className="stack" style={{ gap: 6 }}>
            <span className="faint" style={{ fontSize: '0.82rem' }}>Room title (optional)</span>
            <input
              className="input"
              value={roomName}
              maxLength={60}
              placeholder={`${activeName}'s study room`}
              onChange={(e) => setRoomName(e.target.value)}
            />
          </label>

          <div className="study-privacy-row" role="group" aria-label="Room visibility">
            <button
              type="button"
              className={`study-privacy-btn ${!isPublic ? 'active' : ''}`}
              onClick={() => setIsPublic(false)}
            >
              <Lock size={15} />
              <span>Private</span>
            </button>
            <button
              type="button"
              className={`study-privacy-btn ${isPublic ? 'active' : ''}`}
              onClick={() => setIsPublic(true)}
            >
              <Globe size={15} />
              <span>Public</span>
            </button>
          </div>
          <p className="faint" style={{ fontSize: '0.8rem' }}>
            {isPublic
              ? 'Listed under Public study rooms so anyone on NerdStream can drop in.'
              : 'Invite-only: only people with your 6-character study code or link can join.'}
          </p>

          {createErr && <p className="err" style={{ fontSize: '0.85rem' }}>{createErr}</p>}

          <button type="submit" className="btn primary" disabled={creating} style={{ marginTop: 'auto' }}>
            <Plus size={17} /> {creating ? 'Creating room…' : 'Create & get study code'}
          </button>
        </form>

        <form className="panel stack study-lobby-card" onSubmit={handleJoin}>
          <div className="row between">
            <h2 style={{ fontSize: '1.1rem' }}>Join with a code</h2>
            <Hash size={18} className="muted" />
          </div>
          <p className="muted" style={{ fontSize: '0.9rem' }}>
            Got a code like <code>shob55</code> or an invite link from a friend? Paste it below to jump right in.
          </p>

          <label className="stack" style={{ gap: 6 }}>
            <span className="faint" style={{ fontSize: '0.82rem' }}>Study code or link</span>
            <input
              className="input study-code-input"
              value={joinInput}
              placeholder="e.g. 9je5hu"
              onChange={(e) => { setJoinInput(e.target.value); setJoinErr(''); }}
            />
          </label>

          {joinErr && <p className="err" style={{ fontSize: '0.85rem' }}>{joinErr}</p>}

          <button type="submit" className="btn" disabled={joining || !joinInput.trim()} style={{ marginTop: 'auto' }}>
            {joining ? 'Joining…' : 'Join study room'} <ArrowRight size={16} />
          </button>
        </form>
      </div>

      <section className="stack" aria-label="Public study rooms">
        <div className="row between">
          <div className="row" style={{ gap: 10 }}>
            <h2 style={{ fontSize: '1.15rem' }}>Public study rooms</h2>
            <span className="badge">{rooms.length} live</span>
          </div>
          <button
            type="button"
            className="btn ghost"
            onClick={async () => {
              setManualRefreshing(true);
              try { await publicRooms.refetch(); } finally { setManualRefreshing(false); }
            }}
            disabled={manualRefreshing}
          >
            <RefreshCw size={15} /> {manualRefreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>

        {publicRooms.isLoading ? (
          <div className="panel"><p className="muted">Checking live study rooms…</p></div>
        ) : !rooms.length ? (
          <div className="panel stack" style={{ alignItems: 'flex-start' }}>
            <p style={{ fontWeight: 600 }}>No public study rooms are active right now</p>
            <p className="muted" style={{ fontSize: '0.9rem' }}>
              Switch a room to <strong>Public</strong> when creating it to study alongside the NerdStream community.
            </p>
          </div>
        ) : (
          <div className="study-public-list">
            {rooms.map((r) => (
              <div key={r.code} className="panel study-public-card">
                <div className="study-public-thumb">
                  {r.currentVideo?.thumbnail_url ? (
                    <img src={r.currentVideo.thumbnail_url} alt={r.currentVideo.title} />
                  ) : (
                    <Users size={24} className="faint" />
                  )}
                </div>
                <div className="stack" style={{ gap: 4, flex: 1, minWidth: 0 }}>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '1rem' }}>{r.name}</strong>
                    <span className="badge"><code>{r.code}</code></span>
                  </div>
                  <p className="muted" style={{ fontSize: '0.86rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {r.currentVideo ? `${r.currentVideo.title} · ${r.currentVideo.channel_name}` : 'Waiting for first talk'}
                  </p>
                  <div className="row" style={{ gap: 8, fontSize: '0.8rem' }}>
                    <span className="study-live-dot" />
                    <span className="faint">{r.participantCount} studying · Host: {r.hostName}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    setStudyName(activeName);
                    nav(`/study/${r.code}`);
                  }}
                >
                  Join
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
