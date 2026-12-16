import { useEffect, useRef, useState, type ClipboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera, CheckSquare, Clock, Heading2, Heading3, ImagePlus,
  List, ListOrdered, Pencil, Trash2, X,
} from 'lucide-react';
import { get, send } from '../services/api';
import type { Note, Video } from '../types';
import { formatDate, formatDuration } from '../utils';
import {
  captureScreenScreenshot, compressImageBlob, decodeNoteContent,
  deleteLocalNote, encodeNoteContent, getLocalNotes, getNoteImages,
  saveLocalNote, setNoteImages, toggleCheckboxLine,
} from '../utils/noteFormat';
import { ErrorState } from './ui';
import NoteRenderer from './NoteRenderer';

export default function NotesEditor({
  video,
  signedIn,
  getTime,
  onSeek,
}: {
  video: Video;
  signedIn: boolean;
  getTime?: () => number;
  onSeek?: (seconds: number) => void;
}) {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busyImg, setBusyImg] = useState(false);
  const [imgErr, setImgErr] = useState('');
  const [localList, setLocalList] = useState<Note[]>(() => getLocalNotes(video.id));
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLocalList(getLocalNotes(video.id));
    setEditingId(null);
    setTitle('');
    setBody('');
    setImages([]);
  }, [video.id]);

  const remoteNotes = useQuery({
    queryKey: ['notes', video.id],
    enabled: signedIn,
    queryFn: async () => (await get<Note[]>(`/videos/${video.id}/notes`)).data,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['notes', video.id] });
    qc.invalidateQueries({ queryKey: ['all-notes'] });
  };

  const resetForm = () => {
    setTitle('');
    setBody('');
    setImages([]);
    setEditingId(null);
    setImgErr('');
  };

  const addMutation = useMutation({
    mutationFn: async () => {
      const content = encodeNoteContent(title, body);
      if (signedIn) {
        const res = editingId
          ? await send<Note>('PATCH', `/notes/${editingId}`, { content })
          : await send<Note>('POST', `/videos/${video.id}/notes`, { content });
        setNoteImages(res.data.id, images);
        return res.data;
      }
      const now = new Date().toISOString();
      const existing = editingId ? localList.find((n) => n.id === editingId) : undefined;
      const id = editingId ?? `local-${Date.now()}`;
      saveLocalNote({
        id,
        video_id: video.id,
        content,
        created_at: existing?.created_at ?? now,
        updated_at: now,
        video,
        local: true,
      });
      setNoteImages(id, images);
      setLocalList(getLocalNotes(video.id));
      return null;
    },
    onSuccess: () => {
      resetForm();
      invalidate();
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ note, lineIndex }: { note: Note; lineIndex: number }) => {
      const updated = toggleCheckboxLine(note.content, lineIndex);
      if (signedIn && !note.id.startsWith('local-')) {
        return (await send<Note>('PATCH', `/notes/${note.id}`, { content: updated })).data;
      }
      saveLocalNote({
        id: note.id,
        video_id: video.id,
        content: updated,
        created_at: note.created_at,
        updated_at: new Date().toISOString(),
        video,
        local: true,
      });
      setLocalList(getLocalNotes(video.id));
      return null;
    },
    onSuccess: invalidate,
  });

  const delMutation = useMutation({
    mutationFn: async (id: string) => {
      if (signedIn && !id.startsWith('local-')) {
        await send('DELETE', `/notes/${id}`);
        setNoteImages(id, []);
        return;
      }
      deleteLocalNote(id);
      setLocalList(getLocalNotes(video.id));
    },
    onSuccess: () => {
      if (editingId) resetForm();
      invalidate();
    },
  });

  const insertLinePrefix = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) {
      setBody((prev) => (prev ? `${prev}\n${prefix}` : prefix));
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const before = body.slice(0, start);
    const selected = body.slice(start, end);
    const after = body.slice(end);
    const needsNewline = before.length > 0 && !before.endsWith('\n');
    const insert = `${needsNewline ? '\n' : ''}${prefix}${selected}`;
    const next = `${before}${insert}${after}`;
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = before.length + insert.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const insertTimestamp = () => {
    const sec = Math.max(0, Math.floor(getTime?.() ?? 0));
    const tag = `@[${formatDuration(sec)}] `;
    const el = textareaRef.current;
    if (!el) {
      setBody((prev) => `${prev}${prev && !prev.endsWith(' ') && !prev.endsWith('\n') ? ' ' : ''}${tag}`);
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = `${body.slice(0, start)}${tag}${body.slice(end)}`;
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + tag.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleFiles = async (files: FileList | File[]) => {
    setImgErr('');
    setBusyImg(true);
    try {
      const added: string[] = [];
      for (const f of Array.from(files).slice(0, 4)) {
        if (!f.type.startsWith('image/')) continue;
        added.push(await compressImageBlob(f));
      }
      if (added.length) setImages((prev) => [...prev, ...added].slice(0, 6));
    } catch (e) {
      setImgErr(e instanceof Error ? e.message : 'Could not add image.');
    } finally {
      setBusyImg(false);
    }
  };

  const handleCapture = async () => {
    setImgErr('');
    setBusyImg(true);
    try {
      const shot = await captureScreenScreenshot();
      setImages((prev) => [...prev, shot].slice(0, 6));
      if (getTime) {
        const sec = Math.floor(getTime());
        if (sec > 0 && !body.includes(`@[${formatDuration(sec)}]`)) {
          setBody((prev) => (prev ? `${prev}\n@[${formatDuration(sec)}] Screenshot` : `@[${formatDuration(sec)}] Screenshot`));
        }
      }
    } catch (e) {
      if (e instanceof Error && e.name === 'NotAllowedError') return;
      setImgErr(e instanceof Error ? e.message : 'Could not capture screenshot.');
    } finally {
      setBusyImg(false);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
    if (files.length) {
      e.preventDefault();
      void handleFiles(files);
    }
  };

  const startEdit = (n: Note) => {
    const parsed = decodeNoteContent(n.content);
    setEditingId(n.id);
    setTitle(parsed.title);
    setBody(parsed.body);
    setImages(getNoteImages(n.id));
    textareaRef.current?.focus();
  };

  const notes: Note[] = signedIn ? (remoteNotes.data ?? []) : localList;
  const canSave = Boolean(title.trim() || body.trim());

  return (
    <div className="panel stack" style={{ gap: 14 }}>
      <div className="row between">
        <div>
          <h3>Your notes</h3>
          {!signedIn && <p className="faint">Saved in this browser. Log in to sync text notes across devices.</p>}
        </div>
        {editingId && (
          <button type="button" className="btn sm ghost" onClick={resetForm}>
            <X size={14} /> Cancel edit
          </button>
        )}
      </div>

      <input
        className="input"
        aria-label="Note title"
        value={title}
        maxLength={120}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title (optional)"
      />

      <div className="note-toolbar" role="toolbar" aria-label="Note formatting">
        <button type="button" className="tool-btn" onClick={() => insertLinePrefix('## ')} title="Add heading">
          <Heading2 size={15} /><span>Heading</span>
        </button>
        <button type="button" className="tool-btn" onClick={() => insertLinePrefix('### ')} title="Add subheading">
          <Heading3 size={15} /><span>Subheading</span>
        </button>
        <button type="button" className="tool-btn" onClick={() => insertLinePrefix('- ')} title="Add bullet point">
          <List size={15} /><span>Bullet</span>
        </button>
        <button type="button" className="tool-btn" onClick={() => insertLinePrefix('1. ')} title="Add numbered point">
          <ListOrdered size={15} /><span>Points</span>
        </button>
        <button type="button" className="tool-btn" onClick={() => insertLinePrefix('- [ ] ')} title="Add checkbox">
          <CheckSquare size={15} /><span>Checkbox</span>
        </button>
        {getTime && (
          <button type="button" className="tool-btn" onClick={insertTimestamp} title="Insert current video timestamp">
            <Clock size={15} /><span>Timestamp</span>
          </button>
        )}
        <button type="button" className="tool-btn accent" disabled={busyImg} onClick={() => void handleCapture()} title="Capture a screenshot from the video/screen">
          <Camera size={15} /><span>{busyImg ? 'Capturing…' : 'Screenshot'}</span>
        </button>
        <button type="button" className="tool-btn" disabled={busyImg} onClick={() => fileRef.current?.click()} title="Upload or paste (Ctrl+V) an image">
          <ImagePlus size={15} /><span>Image</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      <textarea
        ref={textareaRef}
        className="textarea"
        aria-label="New note"
        value={body}
        maxLength={18000}
        onChange={(e) => setBody(e.target.value)}
        onPaste={handlePaste}
        placeholder="Write notes using headings, points, checkboxes (- [ ] task), or paste a screenshot (Ctrl+V)…"
      />

      {images.length > 0 && (
        <div className="note-imgs">
          {images.map((src, idx) => (
            <div key={idx} className="note-img-draft">
              <img src={src} alt={`Draft screenshot ${idx + 1}`} />
              <button
                type="button"
                className="note-img-rm"
                aria-label="Remove image"
                onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
              >
                <X size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      {imgErr && <div className="alert err" role="alert">{imgErr}</div>}

      <div className="row between">
        <button
          className="btn primary sm"
          disabled={!canSave || addMutation.isPending}
          onClick={() => addMutation.mutate()}
        >
          {editingId ? 'Update note' : 'Save note'}
        </button>
        <span className="faint">Tip: Paste images directly with Ctrl+V</span>
      </div>

      {(addMutation.isError || delMutation.isError || toggleMutation.isError) && (
        <ErrorState error={addMutation.error ?? delMutation.error ?? toggleMutation.error} />
      )}

      {notes.map((n) => (
        <article key={n.id} className="note-card">
          <div className="row between" style={{ alignItems: 'flex-start', gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <NoteRenderer
                content={n.content}
                images={getNoteImages(n.id)}
                onSeek={onSeek}
                onToggleCheckbox={(lineIndex) => toggleMutation.mutate({ note: n, lineIndex })}
              />
              <span className="faint" style={{ display: 'block', marginTop: 8 }}>
                {formatDate(n.updated_at || n.created_at)}
              </span>
            </div>
            <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
              <button className="btn ghost sm" aria-label="Edit note" onClick={() => startEdit(n)} title="Edit note">
                <Pencil size={15} />
              </button>
              <button className="btn ghost sm" aria-label="Delete note" onClick={() => delMutation.mutate(n.id)} title="Delete note">
                <Trash2 size={15} />
              </button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
