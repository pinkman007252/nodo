import type { Video } from '../types';

export type BlockType = 'h1' | 'h2' | 'text' | 'bullet' | 'numbered' | 'check' | 'image';
export type NoteColor = 'default' | 'sage' | 'amber' | 'sky' | 'rose' | 'violet';
export type ImageSize = 'medium' | 'full';

export interface NoteBlock {
  id: string;
  type: BlockType;
  text: string;
  checked?: boolean;
  imgId?: string;
  size?: ImageSize;
}

export interface RichNoteDoc {
  v: 2;
  title: string;
  color: NoteColor;
  pinned?: boolean;
  blocks: NoteBlock[];
}

export interface LocalNote {
  id: string;
  video_id: string;
  content: string;
  created_at: string;
  updated_at: string;
  video?: Video;
  local?: boolean;
}

export const NOTE_COLORS: { id: NoteColor; label: string; dot: string }[] = [
  { id: 'default', label: 'Default', dot: '#2A2F38' },
  { id: 'sage', label: 'Sage', dot: '#3A6B52' },
  { id: 'amber', label: 'Amber', dot: '#85622A' },
  { id: 'sky', label: 'Sky', dot: '#2B5B7D' },
  { id: 'rose', label: 'Rose', dot: '#7B3E48' },
  { id: 'violet', label: 'Violet', dot: '#57437A' },
];

export const newBlockId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 10);

export function createBlock(type: BlockType = 'text', partial: Partial<NoteBlock> = {}): NoteBlock {
  return {
    id: newBlockId(),
    type,
    text: '',
    ...(type === 'check' ? { checked: false } : {}),
    ...(type === 'image' ? { size: 'full' as ImageSize } : {}),
    ...partial,
  };
}

export function encodeRichNote(doc: Omit<RichNoteDoc, 'v'>): string {
  const cleanedBlocks = doc.blocks.map((b) => ({
    id: b.id,
    type: b.type,
    text: b.text,
    ...(b.type === 'check' ? { checked: Boolean(b.checked) } : {}),
    ...(b.type === 'image' ? { imgId: b.imgId, size: b.size ?? 'full' } : {}),
  }));
  const payload: RichNoteDoc = {
    v: 2,
    title: doc.title.trim(),
    color: doc.color || 'default',
    ...(doc.pinned ? { pinned: true } : {}),
    blocks: cleanedBlocks.length ? cleanedBlocks : [createBlock('text')],
  };
  return JSON.stringify(payload);
}

/** Decode either v2 JSON or legacy Markdown/plain-text notes into structured blocks. */
export function decodeRichNote(content: string): RichNoteDoc {
  const raw = content?.trim() ?? '';
  if (raw.startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as Partial<RichNoteDoc>;
      if (parsed && parsed.v === 2 && Array.isArray(parsed.blocks)) {
        return {
          v: 2,
          title: typeof parsed.title === 'string' ? parsed.title : '',
          color: (parsed.color as NoteColor) ?? 'default',
          pinned: Boolean(parsed.pinned),
          blocks: parsed.blocks.length
            ? parsed.blocks.map((b) => createBlock(b.type ?? 'text', b))
            : [createBlock('text')],
        };
      }
    } catch {
      /* fall through to legacy parser */
    }
  }

  let title = '';
  let body = content ?? '';
  if (body.startsWith('title: ')) {
    const idx = body.indexOf('\n---\n');
    if (idx !== -1) {
      title = body.slice('title: '.length, idx).trim();
      body = body.slice(idx + '\n---\n'.length);
    }
  }

  const blocks: NoteBlock[] = [];
  for (const line of body.split('\n')) {
    const t = line.trim();
    if (!t) continue;
    if (/^###\s*/.test(t)) {
      blocks.push(createBlock('h2', { text: t.replace(/^###\s*/, '') }));
    } else if (/^##\s*/.test(t)) {
      blocks.push(createBlock('h1', { text: t.replace(/^##\s*/, '') }));
    } else if (/^#\s+/.test(t)) {
      blocks.push(createBlock('h1', { text: t.replace(/^#\s+/, '') }));
    } else if (/^-\s+\[[ xX]\]\s*/.test(t)) {
      blocks.push(createBlock('check', {
        checked: /^-\s+\[[xX]\]/.test(t),
        text: t.replace(/^-\s+\[[ xX]\]\s*/, ''),
      }));
    } else if (/^[-*]\s*/.test(t)) {
      blocks.push(createBlock('bullet', { text: t.replace(/^[-*]\s*/, '') }));
    } else if (/^\d+\.\s*/.test(t)) {
      blocks.push(createBlock('numbered', { text: t.replace(/^\d+\.\s*/, '') }));
    } else {
      blocks.push(createBlock('text', { text: line }));
    }
  }

  return {
    v: 2,
    title,
    color: 'default',
    blocks: blocks.length ? blocks : [createBlock('text')],
  };
}

export function computeNumberedIndices(blocks: NoteBlock[]): number[] {
  let run = 0;
  return blocks.map((b) => {
    if (b.type === 'numbered') {
      run += 1;
      return run;
    }
    run = 0;
    return 0;
  });
}

export function toggleRichCheckbox(content: string, blockIndex: number): string {
  const doc = decodeRichNote(content);
  const target = doc.blocks[blockIndex];
  if (!target || target.type !== 'check') return content;
  const blocks = doc.blocks.map((b, i) => (i === blockIndex ? { ...b, checked: !b.checked } : b));
  return encodeRichNote({ ...doc, blocks });
}

export function noteHasVisibleContent(doc: Omit<RichNoteDoc, 'v'>): boolean {
  if (doc.title.trim()) return true;
  return doc.blocks.some((b) => (b.type === 'image' ? Boolean(b.imgId) : Boolean(b.text.trim())));
}

export function noteSearchText(content: string): string {
  const doc = decodeRichNote(content);
  return [doc.title, ...doc.blocks.map((b) => b.text)].join(' ').toLowerCase();
}

export function noteHasCheckboxes(content: string): boolean {
  return decodeRichNote(content).blocks.some((b) => b.type === 'check');
}

export function noteHasImages(noteId: string, content: string): boolean {
  const doc = decodeRichNote(content);
  if (doc.blocks.some((b) => b.type === 'image' && b.imgId && getImageById(b.imgId))) return true;
  return getNoteImages(noteId).length > 0;
}

export function parseTimestampSeconds(label: string): number | null {
  const parts = label.split(':').map((n) => Number(n));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

// ---------- image compression & screen capture ----------
export async function compressImageBlob(blob: Blob, maxWidth = 840, quality = 0.74): Promise<string> {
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

export async function captureScreenScreenshot(maxWidth = 840, quality = 0.76): Promise<string> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Screen capture is not supported in this browser. Use Image to upload or paste a screenshot.');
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

// ---------- localStorage persistence for inline images & offline notes ----------
const IMG_KEY = 'nerdstream:noteImages';
const INLINE_IMG_KEY = 'nerdstream:inlineImages';
const LOCAL_NOTES_KEY = 'nerdstream:localNotes';

function readMap<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function saveImageData(dataUrl: string): string {
  const id = `img_${newBlockId()}_${Date.now().toString(36)}`;
  const all = readMap<Record<string, string>>(INLINE_IMG_KEY, {});
  all[id] = dataUrl;
  localStorage.setItem(INLINE_IMG_KEY, JSON.stringify(all));
  return id;
}

export function getImageById(imgId?: string): string | null {
  if (!imgId) return null;
  const all = readMap<Record<string, string>>(INLINE_IMG_KEY, {});
  return all[imgId] ?? null;
}

export function deleteImagesFromNote(content: string, noteId: string): void {
  const doc = decodeRichNote(content);
  const all = readMap<Record<string, string>>(INLINE_IMG_KEY, {});
  let changed = false;
  for (const b of doc.blocks) {
    if (b.type === 'image' && b.imgId && all[b.imgId]) {
      delete all[b.imgId];
      changed = true;
    }
  }
  if (changed) localStorage.setItem(INLINE_IMG_KEY, JSON.stringify(all));
  setNoteImages(noteId, []);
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
  const target = all.find((n) => n.id === noteId);
  if (target) deleteImagesFromNote(target.content, noteId);
  localStorage.setItem(LOCAL_NOTES_KEY, JSON.stringify(all.filter((n) => n.id !== noteId)));
}
