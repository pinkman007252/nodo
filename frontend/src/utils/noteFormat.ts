import type { Video } from '../types';

export interface ParsedNote {
  title: string;
  body: string;
}

export interface LocalNote extends VideoNoteMeta {
  id: string;
  video_id: string;
  content: string;
  created_at: string;
  updated_at: string;
  video?: Video;
}

interface VideoNoteMeta {
  local?: boolean;
}

const TITLE_PREFIX = 'title: ';
const SPLIT_MARKER = '\n---\n';

export function encodeNoteContent(title: string, body: string): string {
  const t = title.trim();
  const b = body.trimEnd();
  if (!t) return b.trim() ? b : '';
  return `${TITLE_PREFIX}${t}${SPLIT_MARKER}${b || ' '}`;
}

export function decodeNoteContent(content: string): ParsedNote {
  if (content.startsWith(TITLE_PREFIX)) {
    const idx = content.indexOf(SPLIT_MARKER);
    if (idx !== -1) {
      return {
        title: content.slice(TITLE_PREFIX.length, idx).trim(),
        body: content.slice(idx + SPLIT_MARKER.length).trimEnd(),
      };
    }
  }
  return { title: '', body: content };
}

export function toggleCheckboxLine(content: string, bodyLineIndex: number): string {
  const { title, body } = decodeNoteContent(content);
  const lines = body.split('\n');
  const line = lines[bodyLineIndex];
  if (line === undefined) return content;
  if (/^\s*-\s+\[\s\]\s*/.test(line)) {
    lines[bodyLineIndex] = line.replace(/^(\s*-\s+)\[\s\]/, '$1[x]');
  } else if (/^\s*-\s+\[[xX]\]\s*/.test(line)) {
    lines[bodyLineIndex] = line.replace(/^(\s*-\s+)\[[xX]\]/, '$1[ ]');
  }
  return encodeNoteContent(title, lines.join('\n'));
}

export function parseTimestampSeconds(label: string): number | null {
  const parts = label.split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

// ---------- image compression & screen capture ----------
export async function compressImageBlob(blob: Blob, maxWidth = 720, quality = 0.72): Promise<string> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = url;
    });
    const scale = Math.min(1, maxWidth / Math.max(1, img.width));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is unavailable in this browser.');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function captureScreenScreenshot(maxWidth = 720, quality = 0.75): Promise<string> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Screen capture is not supported in this browser. You can upload or paste a screenshot instead.');
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 1 } as MediaTrackConstraints,
    audio: false,
    preferCurrentTab: true,
  } as DisplayMediaStreamOptions);
  try {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();
    await new Promise<void>((resolve) => {
      if (video.readyState >= 2 && video.videoWidth > 0) resolve();
      else video.onloadeddata = () => resolve();
    });
    const scale = Math.min(1, maxWidth / Math.max(1, video.videoWidth));
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is unavailable.');
    ctx.drawImage(video, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

// ---------- localStorage persistence for screenshots & offline notes ----------
const IMG_KEY = 'nerdstream:noteImages';
const LOCAL_NOTES_KEY = 'nerdstream:localNotes';

function readMap<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function getNoteImages(noteId: string): string[] {
  const all = readMap<Record<string, string[]>>(IMG_KEY, {});
  return all[noteId] ?? [];
}

export function setNoteImages(noteId: string, images: string[]): void {
  const all = readMap<Record<string, string[]>>(IMG_KEY, {});
  if (images.length) all[noteId] = images;
  else delete all[noteId];
  localStorage.setItem(IMG_KEY, JSON.stringify(all));
}

export function getAllNoteImagesMap(): Record<string, string[]> {
  return readMap<Record<string, string[]>>(IMG_KEY, {});
}

export function getLocalNotes(videoId?: string): LocalNote[] {
  const all = readMap<LocalNote[]>(LOCAL_NOTES_KEY, []);
  return videoId ? all.filter((n) => n.video_id === videoId) : all;
}

export function saveLocalNote(note: LocalNote): void {
  const all = readMap<LocalNote[]>(LOCAL_NOTES_KEY, []);
  const next = [note, ...all.filter((n) => n.id !== note.id)];
  localStorage.setItem(LOCAL_NOTES_KEY, JSON.stringify(next));
}

export function deleteLocalNote(noteId: string): void {
  const all = readMap<LocalNote[]>(LOCAL_NOTES_KEY, []);
  localStorage.setItem(LOCAL_NOTES_KEY, JSON.stringify(all.filter((n) => n.id !== noteId)));
  setNoteImages(noteId, []);
}
