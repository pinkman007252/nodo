export interface StudyVideo {
  id: string;
  youtube_video_id: string;
  title: string;
  channel_name: string;
  thumbnail_url: string | null;
  duration_seconds: number;
  queuedBy: string;
}

export interface StudyParticipant {
  id: string;
  name: string;
  joinedAt: number;
  lastSeenAt: number;
}

export interface StudyMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
  kind: 'chat' | 'system' | 'heart';
}

export interface StudyRoom {
  code: string;
  name: string;
  hostName: string;
  isPublic: boolean;
  currentVideo: StudyVideo | null;
  queue: StudyVideo[];
  playing: boolean;
  positionSeconds: number;
  playbackUpdatedAt: number;
  loop: boolean;
  version?: number;
  serverTime?: number;
  participants: StudyParticipant[];
  messages: StudyMessage[];
  createdAt: string;
  updatedAt: number;
}

export interface PublicStudyRoomSummary {
  code: string;
  name: string;
  hostName: string;
  isPublic: boolean;
  currentVideo: StudyVideo | null;
  participantCount: number;
  participants: StudyParticipant[];
  createdAt: string;
}

const ID_KEY = 'nerdstream.studyId';
const NAME_KEY = 'nerdstream.studyName';

export function getParticipantId(): string {
  try {
    let id = localStorage.getItem(ID_KEY);
    if (!id) {
      id = `u-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
      localStorage.setItem(ID_KEY, id);
    }
    return id;
  } catch {
    return `u-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getStudyName(profileName?: string | null): string {
  if (profileName?.trim()) return profileName.trim();
  try {
    return localStorage.getItem(NAME_KEY)?.trim() || 'Guest';
  } catch {
    return 'Guest';
  }
}

export function setStudyName(name: string): string {
  const clean = name.trim().slice(0, 40) || 'Guest';
  try { localStorage.setItem(NAME_KEY, clean); } catch { /* ignore */ }
  return clean;
}

/** Accepts either a raw 6-char room code ("9je5hu") or a shared /study/9je5hu URL. */
export function parseRoomCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const fromPath = trimmed.match(/\/study\/([A-Za-z0-9]{6})(?:[/?#]|$)/i);
  if (fromPath) return fromPath[1].toLowerCase();
  const clean = trimmed.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
  return clean.length === 6 ? clean : null;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
