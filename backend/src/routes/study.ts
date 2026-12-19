import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, ApiError, ok } from '../utils/errors.js';
import { extractVideoId } from '../services/youtube.js';
import { LOCAL_VIDEOS } from '../services/localCatalog.js';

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
  version: number;
  participants: StudyParticipant[];
  messages: StudyMessage[];
  createdAt: string;
  updatedAt: number;
}

const serializeRoom = (room: StudyRoom) => ({ ...room, serverTime: Date.now() });

const CODE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
const ROOM_TTL_MS = 12 * 60 * 60 * 1000;
const PARTICIPANT_TTL_MS = 18 * 1000;
const EMPTY_GRACE_MS = 15 * 1000;
const rooms = new Map<string, StudyRoom>();

export const clearStudyRooms = () => rooms.clear();

function makeCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 8).padEnd(6, '2');
}

function pruneRooms() {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (now - room.updatedAt > ROOM_TTL_MS) {
      rooms.delete(code);
      continue;
    }
    room.participants = room.participants.filter((p) => now - p.lastSeenAt < PARTICIPANT_TTL_MS);
    if (room.participants.length === 0 && now - room.updatedAt > EMPTY_GRACE_MS) {
      rooms.delete(code);
    }
  }
}

function getRoomOrThrow(rawCode: string): StudyRoom {
  pruneRooms();
  const code = rawCode.trim().toLowerCase();
  if (!/^[a-z0-9]{6}$/.test(code)) {
    throw new ApiError(400, 'invalid_code', 'Study room code must be 6 letters or numbers.');
  }
  const room = rooms.get(code);
  if (!room) throw new ApiError(404, 'room_not_found', 'Study room not found or has ended.');
  return room;
}

function touchParticipant(room: StudyRoom, participantId?: string, name?: string) {
  if (!participantId) return;
  const now = Date.now();
  const cleanName = (name || 'Guest').trim().slice(0, 40) || 'Guest';
  const existing = room.participants.find((p) => p.id === participantId);
  if (existing) {
    existing.lastSeenAt = now;
    if (name?.trim()) existing.name = cleanName;
  } else {
    room.participants.push({ id: participantId, name: cleanName, joinedAt: now, lastSeenAt: now });
  }
}

const studyVideoSchema = z.object({
  id: z.string().min(1).max(80),
  youtube_video_id: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  title: z.string().trim().min(1).max(200),
  channel_name: z.string().trim().min(1).max(120),
  thumbnail_url: z.string().nullable().default(null),
  duration_seconds: z.number().int().min(0).default(0),
  queuedBy: z.string().trim().max(50).default('Host'),
});

const createRoomSchema = z.object({
  name: z.string().trim().max(80).optional(),
  hostName: z.string().trim().max(40).optional(),
  participantId: z.string().trim().max(80).optional(),
  isPublic: z.boolean().default(false),
  video: studyVideoSchema.optional(),
});

const joinSchema = z.object({
  participantId: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(40).default('Guest'),
});

const leaveSchema = z.object({
  participantId: z.string().trim().min(1).max(80),
});

const patchRoomSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  isPublic: z.boolean().optional(),
  playing: z.boolean().optional(),
  positionSeconds: z.number().min(0).max(86400).optional(),
  loop: z.boolean().optional(),
  currentVideo: studyVideoSchema.nullable().optional(),
  queue: z.array(studyVideoSchema).max(50).optional(),
  participantId: z.string().trim().max(80).optional(),
  participantName: z.string().trim().max(40).optional(),
});

const queueAddSchema = z.object({
  video: studyVideoSchema.optional(),
  url: z.string().trim().min(5).max(300).optional(),
  queuedBy: z.string().trim().max(40).default('Guest'),
  playNow: z.boolean().default(false),
});

const messageSchema = z.object({
  senderId: z.string().trim().min(1).max(80),
  senderName: z.string().trim().min(1).max(40),
  text: z.string().trim().min(1).max(500),
  kind: z.enum(['chat', 'system', 'heart']).default('chat'),
});

async function resolveYouTubeLink(url: string, queuedBy: string): Promise<StudyVideo> {
  const ytId = extractVideoId(url);
  if (!ytId) throw new ApiError(400, 'invalid_youtube_url', 'Please paste a valid YouTube video URL or 11-character video ID.');

  const localMatch = LOCAL_VIDEOS.find((v) => v.youtube_video_id === ytId);
  if (localMatch) {
    return {
      id: localMatch.id,
      youtube_video_id: localMatch.youtube_video_id,
      title: localMatch.title,
      channel_name: localMatch.channel_name,
      thumbnail_url: localMatch.thumbnail_url,
      duration_seconds: localMatch.duration_seconds,
      queuedBy,
    };
  }

  let title = `YouTube Video (${ytId})`;
  let channel = 'YouTube';
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${ytId}&format=json`);
    if (res.ok) {
      const data: any = await res.json();
      if (typeof data?.title === 'string' && data.title.trim()) title = data.title.trim().slice(0, 200);
      if (typeof data?.author_name === 'string' && data.author_name.trim()) channel = data.author_name.trim().slice(0, 120);
    }
  } catch { /* fallback to generic title if oEmbed unreachable */ }

  return {
    id: `yt-${ytId}`,
    youtube_video_id: ytId,
    title,
    channel_name: channel,
    thumbnail_url: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
    duration_seconds: 0,
    queuedBy,
  };
}

const router = Router();

router.get('/rooms', asyncHandler(async (_req, res) => {
  pruneRooms();
  const list = [...rooms.values()]
    .filter((r) => r.isPublic && r.participants.length > 0)
    .sort((a, b) => b.participants.length - a.participants.length || b.updatedAt - a.updatedAt)
    .slice(0, 30)
    .map((r) => ({
      code: r.code,
      name: r.name,
      hostName: r.hostName,
      isPublic: r.isPublic,
      currentVideo: r.currentVideo,
      participantCount: r.participants.length,
      participants: r.participants.slice(0, 5),
      createdAt: r.createdAt,
    }));
  ok(res, list);
}));

router.post('/rooms', asyncHandler(async (req, res) => {
  pruneRooms();
  const b = createRoomSchema.parse(req.body ?? {});
  const hostName = (b.hostName || 'Host').trim() || 'Host';
  const code = makeCode();
  const now = Date.now();
  const room: StudyRoom = {
    code,
    name: (b.name || `${hostName}'s study room`).trim(),
    hostName,
    isPublic: b.isPublic,
    currentVideo: b.video ? { ...b.video, queuedBy: b.video.queuedBy || hostName } : null,
    queue: [],
    playing: false,
    positionSeconds: 0,
    playbackUpdatedAt: now,
    loop: false,
    version: 1,
    participants: b.participantId
      ? [{ id: b.participantId, name: hostName, joinedAt: now, lastSeenAt: now }]
      : [],
    messages: [],
    createdAt: new Date(now).toISOString(),
    updatedAt: now,
  };
  rooms.set(code, room);
  res.status(201);
  ok(res, serializeRoom(room));
}));

router.get('/rooms/:code', asyncHandler(async (req, res) => {
  const room = getRoomOrThrow(req.params.code);
  const pid = typeof req.query.participantId === 'string' ? req.query.participantId : undefined;
  const pname = typeof req.query.participantName === 'string' ? req.query.participantName : undefined;
  if (pid) touchParticipant(room, pid, pname);
  ok(res, serializeRoom(room));
}));

router.post('/rooms/:code/join', asyncHandler(async (req, res) => {
  const room = getRoomOrThrow(req.params.code);
  const b = joinSchema.parse(req.body);
  const already = room.participants.some((p) => p.id === b.participantId);
  touchParticipant(room, b.participantId, b.name);
  room.updatedAt = Date.now();
  if (!already) {
    room.version += 1;
    room.messages.push({
      id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      senderId: 'system',
      senderName: b.name,
      text: `${b.name} joined the study room`,
      createdAt: new Date().toISOString(),
      kind: 'system',
    });
    if (room.messages.length > 100) room.messages = room.messages.slice(-100);
  }
  ok(res, serializeRoom(room));
}));

router.post('/rooms/:code/leave', asyncHandler(async (req, res) => {
  const code = req.params.code.trim().toLowerCase();
  if (!/^[a-z0-9]{6}$/.test(code)) {
    throw new ApiError(400, 'invalid_code', 'Study room code must be 6 letters or numbers.');
  }
  const room = rooms.get(code);
  if (!room) return ok(res, { closed: true, code });

  const b = leaveSchema.parse(req.body ?? {});
  const departing = room.participants.find((p) => p.id === b.participantId);
  room.participants = room.participants.filter((p) => p.id !== b.participantId);

  if (room.participants.length === 0) {
    rooms.delete(code);
    return ok(res, { closed: true, code });
  }

  const now = Date.now();
  if (departing) {
    room.messages.push({
      id: `sys-${now}-${Math.random().toString(36).slice(2, 6)}`,
      senderId: 'system',
      senderName: departing.name,
      text: `${departing.name} left the study room`,
      createdAt: new Date(now).toISOString(),
      kind: 'system',
    });
    if (room.messages.length > 100) room.messages = room.messages.slice(-100);
  }
  room.version += 1;
  room.updatedAt = now;
  ok(res, { closed: false, room: serializeRoom(room) });
}));

router.patch('/rooms/:code', asyncHandler(async (req, res) => {
  const room = getRoomOrThrow(req.params.code);
  const b = patchRoomSchema.parse(req.body);
  const now = Date.now();
  if (b.participantId) touchParticipant(room, b.participantId, b.participantName);
  if (b.name !== undefined) room.name = b.name;
  if (b.isPublic !== undefined) room.isPublic = b.isPublic;
  if (b.loop !== undefined) room.loop = b.loop;
  if (b.currentVideo !== undefined) room.currentVideo = b.currentVideo;
  if (b.queue !== undefined) room.queue = b.queue;
  if (b.playing !== undefined) {
    room.playing = b.playing;
    room.playbackUpdatedAt = now;
  }
  if (b.positionSeconds !== undefined) {
    room.positionSeconds = Math.max(0, b.positionSeconds);
    room.playbackUpdatedAt = now;
  }
  room.version += 1;
  room.updatedAt = now;
  ok(res, serializeRoom(room));
}));

router.post('/rooms/:code/queue', asyncHandler(async (req, res) => {
  const room = getRoomOrThrow(req.params.code);
  const b = queueAddSchema.parse(req.body);
  let video: StudyVideo;
  if (b.video) {
    video = { ...b.video, queuedBy: b.video.queuedBy || b.queuedBy };
  } else if (b.url) {
    video = await resolveYouTubeLink(b.url, b.queuedBy);
  } else {
    throw new ApiError(400, 'validation_error', 'Provide a video or YouTube URL.');
  }

  const now = Date.now();
  if (b.playNow || !room.currentVideo) {
    room.currentVideo = video;
    room.positionSeconds = 0;
    room.playing = true;
    room.playbackUpdatedAt = now;
  } else {
    room.queue.push(video);
  }
  room.version += 1;
  room.updatedAt = now;
  ok(res, serializeRoom(room));
}));

router.post('/rooms/:code/messages', asyncHandler(async (req, res) => {
  const room = getRoomOrThrow(req.params.code);
  const b = messageSchema.parse(req.body);
  const now = Date.now();
  touchParticipant(room, b.senderId, b.senderName);
  const cmd = b.text.trim().toLowerCase();

  if (b.kind === 'chat' && cmd === '!shuffle' && room.queue.length > 1) {
    for (let i = room.queue.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [room.queue[i], room.queue[j]] = [room.queue[j], room.queue[i]];
    }
    room.messages.push({
      id: `sys-${now}`,
      senderId: 'system',
      senderName: b.senderName,
      text: `${b.senderName} shuffled the queue`,
      createdAt: new Date(now).toISOString(),
      kind: 'system',
    });
  } else if (b.kind === 'chat' && cmd === '!next' && room.queue.length > 0) {
    const [next, ...rest] = room.queue;
    room.currentVideo = next;
    room.queue = rest;
    room.positionSeconds = 0;
    room.playing = true;
    room.playbackUpdatedAt = now;
    room.messages.push({
      id: `sys-${now}`,
      senderId: 'system',
      senderName: b.senderName,
      text: `${b.senderName} skipped to ${next.title}`,
      createdAt: new Date(now).toISOString(),
      kind: 'system',
    });
  } else {
    room.messages.push({
      id: `msg-${now}-${Math.random().toString(36).slice(2, 6)}`,
      senderId: b.senderId,
      senderName: b.senderName,
      text: b.text,
      createdAt: new Date(now).toISOString(),
      kind: b.kind,
    });
  }

  if (room.messages.length > 100) room.messages = room.messages.slice(-100);
  room.version += 1;
  room.updatedAt = now;
  res.status(201);
  ok(res, serializeRoom(room));
}));

export default router;
