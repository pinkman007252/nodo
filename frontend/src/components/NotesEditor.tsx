import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown, ArrowUp, Camera, CheckSquare, Clock, Download, Heading1, Heading2,
  ImagePlus, List, ListOrdered, Maximize2, Minimize2, Palette, Pencil,
  Pin, Trash2, Type, X,
} from 'lucide-react';
import { get, send } from '../services/api';
import type { Note, Video } from '../types';
import { formatDate, formatDuration } from '../utils';
import {
  captureScreenScreenshot, compressImageBlob, computeNumberedIndices,
  createBlock, decodeRichNote, deleteImagesFromNote, deleteLocalNote,
  encodeRichNote, getImageById, getLocalNotes, getNoteImages,
  NOTE_COLORS, noteHasVisibleContent, saveImageData, saveLocalNote,
  toggleRichCheckbox, type BlockType, type NoteBlock, type NoteColor,
} from '../utils/noteFormat';
import { downloadNotesAsPdf } from '../utils/notePdf';
import { ErrorState } from './ui';
import NoteRenderer from './NoteRenderer';

function autoGrow(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = '0px';
  el.style.height = `${Math.max(24, el.scrollHeight)}px`;
}

export function KeepBlockComposer({
  initialTitle = '',
  initialColor = 'default',
  initialPinned = false,
  initialBlocks,
  saving = false,
  editing = false,
  getTime,
  onCancel,
  onSave,
}: {
  initialTitle?: string;
  initialColor?: NoteColor;
  initialPinned?: boolean;
  initialBlocks?: NoteBlock[];
  saving?: boolean;
  editing?: boolean;
  getTime?: () => number;
  onCancel?: () => void;
  onSave: (content: string) => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [color, setColor] = useState<NoteColor>(initialColor);
  const [pinned, setPinned] = useState(initialPinned);
  const [blocks, setBlocks] = useState<NoteBlock[]>(() =>
    initialBlocks?.length ? initialBlocks : [createBlock('text')],
  );
  const [activeId, setActiveId] = useState<string>(() => blocks[0]?.id ?? '');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [busyImg, setBusyImg] = useState(false);
  const [imgErr, setImgErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRefs = useRef<Record<string, HTMLTextAreaElement | HTMLInputElement | null>>({});

  const focusBlock = (id: string) => {
    setActiveId(id);
    requestAnimationFrame(() => {
      const el = inputRefs.current[id];
      if (el) {
        el.focus();
        if (el instanceof HTMLTextAreaElement) autoGrow(el);
      }
    });
  };

  const activeIndex = Math.max(0, blocks.findIndex((b) => b.id === activeId));

  const insertAfterActive = (newBlock: NoteBlock) => {
    setBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === activeId);
      const at = idx === -1 ? prev.length : idx + 1;
      return [...prev.slice(0, at), newBlock, ...prev.slice(at)];
    });
    focusBlock(newBlock.id);
  };

  const applyTypeToActive = (type: BlockType) => {
    const cur = blocks[activeIndex];
    if (cur && cur.type !== 'image' && cur.text.trim() === '') {
      const nextType = cur.type === type ? 'text' : type;
      setBlocks((prev) =>
        prev.map((b) =>
          b.id === cur.id
            ? { ...b, type: nextType, checked: nextType === 'check' ? Boolean(b.checked) : undefined }
            : b,
        ),
      );
      focusBlock(cur.id);
      return;
    }
    insertAfterActive(createBlock(type));
  };

  const updateBlock = (id: string, patch: Partial<NoteBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= blocks.length) return;
    setBlocks((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removeBlock = (index: number) => {
    if (blocks.length === 1) {
      const fresh = createBlock('text');
      setBlocks([fresh]);
      focusBlock(fresh.id);
      return;
    }
    const nextFocus = blocks[index - 1]?.id ?? blocks[index + 1]?.id ?? '';
    setBlocks((prev) => prev.filter((_, i) => i !== index));
    if (nextFocus) focusBlock(nextFocus);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>, block: NoteBlock, index: number) => {
    if (e.key === 'Enter' && !e.shiftKey && block.type !== 'text') {
      e.preventDefault();
      const continueType: BlockType =
        block.type === 'bullet' || block.type === 'numbered' || block.type === 'check'
          ? block.type
          : 'text';
      if (block.text.trim() === '' && (block.type === 'bullet' || block.type === 'numbered' || block.type === 'check')) {
        updateBlock(block.id, { type: 'text', checked: undefined });
        return;
      }
      insertAfterActive(createBlock(continueType));
      return;
    }

    if (e.key === 'Backspace' && block.text === '') {
      if (block.type !== 'text') {
        e.preventDefault();
        updateBlock(block.id, { type: 'text', checked: undefined });
      } else if (blocks.length > 1) {
        e.preventDefault();
        removeBlock(index);
      }
    }
  };

  const insertImageAtCursor = (dataUrl: string) => {
    const imgId = saveImageData(dataUrl);
    const imgBlock = createBlock('image', { imgId, size: 'full', text: '' });
    const afterText = createBlock('text');
    setBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === activeId);
      const cur = idx >= 0 ? prev[idx] : undefined;
      const at = idx === -1 ? prev.length : cur && cur.type === 'text' && !cur.text.trim() ? idx : idx + 1;
      const replaceEmpty = cur && cur.type === 'text' && !cur.text.trim() ? 1 : 0;
      const hasNextText = prev[at + replaceEmpty]?.type === 'text';
      const tail = hasNextText ? [] : [afterText];
      return [...prev.slice(0, at), imgBlock, ...tail, ...prev.slice(at + replaceEmpty)];
    });
    focusBlock(afterText.id);
  };

  const handleFiles = async (files: FileList | File[]) => {
    setImgErr('');
    setBusyImg(true);
    try {
      for (const f of Array.from(files).slice(0, 4)) {
        if (!f.type.startsWith('image/')) continue;
        const compressed = await compressImageBlob(f);
        insertImageAtCursor(compressed);
      }
    } catch (err) {
      setImgErr(err instanceof Error ? err.message : 'Could not add image.');
    } finally {
      setBusyImg(false);
    }
  };

  const handleCapture = async () => {
    setImgErr('');
    setBusyImg(true);
    try {
      const shot = await captureScreenScreenshot();
      insertImageAtCursor(shot);
    } catch (err) {
      if (err instanceof Error && err.name === 'NotAllowedError') return;
      setImgErr(err instanceof Error ? err.message : 'Could not capture screenshot.');
    } finally {
      setBusyImg(false);
    }
  };

  const handlePaste = (e: ClipboardEvent) => {
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
    if (files.length) {
      e.preventDefault();
      void handleFiles(files);
    }
  };

  const insertTimestamp = () => {
    const sec = Math.max(0, Math.floor(getTime?.() ?? 0));
    const tag = `@[${formatDuration(sec)}] `;
    const cur = blocks[activeIndex];
    if (!cur || cur.type === 'image') {
      insertAfterActive(createBlock('text', { text: tag }));
      return;
    }
    const el = inputRefs.current[cur.id];
    const start = el && 'selectionStart' in el && el.selectionStart !== null ? el.selectionStart : cur.text.length;
    const end = el && 'selectionEnd' in el && el.selectionEnd !== null ? el.selectionEnd : cur.text.length;
    const nextText = `${cur.text.slice(0, start)}${tag}${cur.text.slice(end)}`;
    updateBlock(cur.id, { text: nextText });
    focusBlock(cur.id);
  };

  const numbers = computeNumberedIndices(blocks);
  const canSave = noteHasVisibleContent({ title, color, pinned, blocks });

  const submit = () => {
    if (!canSave) return;
    onSave(encodeRichNote({ title, color, pinned, blocks }));
  };

  return (
    <div className={`keep-composer keep-tint-${color}`} onPaste={handlePaste}>
      <div className="keep-composer-top">
        <input
          className="keep-title-input"
          aria-label="Note title"
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title"
        />
        <button
          type="button"
          className={`btn ghost icon-btn ${pinned ? 'active' : ''}`}
          aria-pressed={pinned}
          title={pinned ? 'Unpin note' : 'Pin note'}
          onClick={() => setPinned((v) => !v)}
        >
          <Pin size={16} fill={pinned ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="keep-editor-blocks">
        {blocks.map((block, idx) => {
          const isFocused = activeId === block.id;

          if (block.type === 'image') {
            const src = getImageById(block.imgId);
            return (
              <div key={block.id} className={`keep-block-row is-img ${isFocused ? 'focused' : ''}`} onClick={() => setActiveId(block.id)}>
                <div className={`keep-img-box ${block.size === 'medium' ? 'med' : 'full'}`}>
                  {src ? <img src={src} alt={block.text || 'Note attachment'} /> : <div className="alert">Image unavailable</div>}
                  <div className="keep-img-controls">
                    <button type="button" className="tool-btn" onClick={() => moveBlock(idx, -1)} disabled={idx === 0} title="Move image up">
                      <ArrowUp size={13} />
                    </button>
                    <button type="button" className="tool-btn" onClick={() => moveBlock(idx, 1)} disabled={idx === blocks.length - 1} title="Move image down">
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="tool-btn"
                      onClick={() => updateBlock(block.id, { size: block.size === 'medium' ? 'full' : 'medium' })}
                      title={block.size === 'medium' ? 'Full width' : 'Medium width'}
                    >
                      {block.size === 'medium' ? <Maximize2 size={13} /> : <Minimize2 size={13} />}
                    </button>
                    <button type="button" className="tool-btn" onClick={() => removeBlock(idx)} title="Remove image">
                      <X size={13} />
                    </button>
                  </div>
                  <input
                    className="keep-caption-input"
                    value={block.text}
                    placeholder="Caption (optional)"
                    onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                  />
                </div>
              </div>
            );
          }

          const placeholder =
            block.type === 'h1' ? 'Heading' :
            block.type === 'h2' ? 'Subheading' :
            block.type === 'bullet' ? 'Bullet point' :
            block.type === 'numbered' ? 'Numbered point' :
            block.type === 'check' ? 'To-do item' :
            idx === 0 ? 'Take a note…' : 'Continue writing…';

          return (
            <div key={block.id} className={`keep-block-row ${isFocused ? 'focused' : ''}`}>
              {block.type === 'bullet' && <span className="keep-marker" aria-hidden="true">•</span>}
              {block.type === 'numbered' && <span className="keep-marker num">{numbers[idx]}.</span>}
              {block.type === 'check' && (
                <input
                  type="checkbox"
                  className="keep-checkbox"
                  checked={Boolean(block.checked)}
                  onChange={(e) => updateBlock(block.id, { checked: e.target.checked })}
                  aria-label="Toggle item"
                />
              )}

              {block.type === 'text' ? (
                <textarea
                  ref={(el) => { inputRefs.current[block.id] = el; autoGrow(el); }}
                  className="keep-block-input is-text"
                  rows={1}
                  value={block.text}
                  placeholder={placeholder}
                  onFocus={() => setActiveId(block.id)}
                  onChange={(e) => { updateBlock(block.id, { text: e.target.value }); autoGrow(e.target); }}
                  onKeyDown={(e) => handleKeyDown(e, block, idx)}
                />
              ) : (
                <input
                  ref={(el) => { inputRefs.current[block.id] = el; }}
                  className={`keep-block-input is-${block.type} ${block.type === 'check' && block.checked ? 'done' : ''}`}
                  value={block.text}
                  placeholder={placeholder}
                  onFocus={() => setActiveId(block.id)}
                  onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                  onKeyDown={(e) => handleKeyDown(e, block, idx)}
                />
              )}

              <div className="keep-row-actions">
                <button type="button" className="keep-mini" onClick={() => moveBlock(idx, -1)} disabled={idx === 0} title="Move up" aria-label="Move block up">
                  <ArrowUp size={12} />
                </button>
                <button type="button" className="keep-mini" onClick={() => moveBlock(idx, 1)} disabled={idx === blocks.length - 1} title="Move down" aria-label="Move block down">
                  <ArrowDown size={12} />
                </button>
                {blocks.length > 1 && (
                  <button type="button" className="keep-mini" onClick={() => removeBlock(idx)} title="Delete line" aria-label="Delete block">
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {imgErr && <div className="alert err" role="alert">{imgErr}</div>}

      <div className="keep-bar">
        <div className="keep-tools" role="toolbar" aria-label="Note blocks">
          <button type="button" className={`tool-btn ${blocks[activeIndex]?.type === 'h1' ? 'on' : ''}`} onClick={() => applyTypeToActive('h1')} title="Heading">
            <Heading1 size={15} /><span>Heading</span>
          </button>
          <button type="button" className={`tool-btn ${blocks[activeIndex]?.type === 'h2' ? 'on' : ''}`} onClick={() => applyTypeToActive('h2')} title="Subheading">
            <Heading2 size={15} /><span>Sub</span>
          </button>
          <button type="button" className={`tool-btn ${blocks[activeIndex]?.type === 'bullet' ? 'on' : ''}`} onClick={() => applyTypeToActive('bullet')} title="Bullet list">
            <List size={15} /><span>Bullets</span>
          </button>
          <button type="button" className={`tool-btn ${blocks[activeIndex]?.type === 'numbered' ? 'on' : ''}`} onClick={() => applyTypeToActive('numbered')} title="Numbered list (1, 2, 3...)">
            <ListOrdered size={15} /><span>Numbers</span>
          </button>
          <button type="button" className={`tool-btn ${blocks[activeIndex]?.type === 'check' ? 'on' : ''}`} onClick={() => applyTypeToActive('check')} title="Checkboxes">
            <CheckSquare size={15} /><span>Checks</span>
          </button>
          <button type="button" className="tool-btn" onClick={() => insertAfterActive(createBlock('text'))} title="Add paragraph">
            <Type size={15} /><span>Text</span>
          </button>
          {getTime && (
            <button type="button" className="tool-btn" onClick={insertTimestamp} title="Insert video timestamp">
              <Clock size={15} /><span>Time</span>
            </button>
          )}
          <button type="button" className="tool-btn accent" disabled={busyImg} onClick={() => void handleCapture()} title="Capture video/screen frame at current position">
            <Camera size={15} /><span>{busyImg ? 'Saving…' : 'Capture'}</span>
          </button>
          <button type="button" className="tool-btn" disabled={busyImg} onClick={() => fileRef.current?.click()} title="Insert image anywhere in note (or Ctrl+V)">
            <ImagePlus size={15} /><span>Image</span>
          </button>
          <div className="tool-pop-wrap">
            <button type="button" className="tool-btn" onClick={() => setPaletteOpen((v) => !v)} title="Note color" aria-label="Note color">
              <Palette size={15} /><span className="only-mobile">Color</span>
            </button>
            {paletteOpen && (
              <div className="keep-palette">
                {NOTE_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`keep-dot ${color === c.id ? 'on' : ''}`}
                    style={{ background: c.dot }}
                    aria-label={`${c.label} color`}
                    title={c.label}
                    onClick={() => { setColor(c.id); setPaletteOpen(false); }}
                  />
                ))}
              </div>
            )}
          </div>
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

        <div className="keep-submit-row">
          {onCancel && <button type="button" className="btn sm ghost" onClick={onCancel}>Cancel</button>}
          <button type="button" className="btn primary sm" disabled={!canSave || saving} onClick={submit}>
            {editing ? 'Update note' : 'Save note'}
          </button>
        </div>
      </div>
    </div>
  );
}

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
  const [editing, setEditing] = useState<Note | null>(null);
  const [composerKey, setComposerKey] = useState(0);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [localList, setLocalList] = useState<Note[]>(() => getLocalNotes(video.id));

  useEffect(() => {
    setLocalList(getLocalNotes(video.id));
    setEditing(null);
    setComposerKey((k) => k + 1);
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

  const saveMutation = useMutation({
    mutationFn: async (content: string) => {
      if (signedIn) {
        if (editing && !editing.id.startsWith('local-')) {
          return (await send<Note>('PATCH', `/notes/${editing.id}`, { content })).data;
        }
        return (await send<Note>('POST', `/videos/${video.id}/notes`, { content })).data;
      }
      const now = new Date().toISOString();
      const id = editing?.id ?? `local-${Date.now()}`;
      saveLocalNote({
        id,
        video_id: video.id,
        content,
        created_at: editing?.created_at ?? now,
        updated_at: now,
        video,
        local: true,
      });
      setLocalList(getLocalNotes(video.id));
      return null;
    },
    onSuccess: () => {
      setEditing(null);
      setComposerKey((k) => k + 1);
      invalidate();
    },
  });

  const patchMutation = useMutation({
    mutationFn: async ({ note, content }: { note: Note; content: string }) => {
      if (signedIn && !note.id.startsWith('local-')) {
        return (await send<Note>('PATCH', `/notes/${note.id}`, { content })).data;
      }
      saveLocalNote({
        id: note.id,
        video_id: video.id,
        content,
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
    mutationFn: async (note: Note) => {
      deleteImagesFromNote(note.content, note.id);
      if (signedIn && !note.id.startsWith('local-')) {
        await send('DELETE', `/notes/${note.id}`);
        return;
      }
      deleteLocalNote(note.id);
      setLocalList(getLocalNotes(video.id));
    },
    onSuccess: () => {
      setEditing(null);
      invalidate();
    },
  });

  const notes = [...(signedIn ? (remoteNotes.data ?? []) : localList)].sort((a, b) => {
    const ap = decodeRichNote(a.content).pinned ? 1 : 0;
    const bp = decodeRichNote(b.content).pinned ? 1 : 0;
    return bp - ap;
  });

  const editingDoc = editing ? decodeRichNote(editing.content) : null;

  return (
    <div className="panel stack" style={{ gap: 16 }}>
      <div className="row between" style={{ gap: 10 }}>
        <div>
          <h3>Your notes</h3>
          {!signedIn && <p className="faint">Saved in this browser. Log in to sync notes across devices.</p>}
        </div>
        {notes.length > 0 && (
          <button
            type="button"
            className="btn sm pill"
            disabled={exportingId === 'all'}
            onClick={async () => {
              setExportingId('all');
              try {
                await downloadNotesAsPdf(
                  notes.map((n) => (n.video ? n : { ...n, video })),
                  { headerLabel: video.title },
                );
              } finally {
                setExportingId(null);
              }
            }}
          >
            <Download size={14} /> {exportingId === 'all' ? 'Preparing PDF…' : 'Download PDF'}
          </button>
        )}
      </div>

      <KeepBlockComposer
        key={`${video.id}-${editing?.id ?? 'new'}-${composerKey}`}
        initialTitle={editingDoc?.title}
        initialColor={editingDoc?.color}
        initialPinned={editingDoc?.pinned}
        initialBlocks={editingDoc?.blocks}
        editing={Boolean(editing)}
        saving={saveMutation.isPending}
        getTime={getTime}
        onCancel={editing ? () => setEditing(null) : undefined}
        onSave={(content) => saveMutation.mutate(content)}
      />

      {(saveMutation.isError || delMutation.isError || patchMutation.isError) && (
        <ErrorState error={saveMutation.error ?? delMutation.error ?? patchMutation.error} />
      )}

      {notes.length > 0 && (
        <div className="keep-grid">
          {notes.map((n) => {
            const doc = decodeRichNote(n.content);
            return (
              <article key={n.id} className={`keep-card keep-tint-${doc.color}`}>
                <div className="keep-card-head">
                  <span className="faint">{formatDate(n.updated_at || n.created_at)}</span>
                  <div className="row" style={{ gap: 2 }}>
                    <button
                      type="button"
                      className={`btn ghost sm icon-btn ${doc.pinned ? 'active' : ''}`}
                      aria-label={doc.pinned ? 'Unpin note' : 'Pin note'}
                      onClick={() => patchMutation.mutate({ note: n, content: encodeRichNote({ ...doc, pinned: !doc.pinned }) })}
                    >
                      <Pin size={14} fill={doc.pinned ? 'currentColor' : 'none'} />
                    </button>
                    <button
                      type="button"
                      className="btn ghost sm icon-btn"
                      aria-label="Download note as PDF"
                      title="Download PDF"
                      disabled={exportingId === n.id}
                      onClick={async () => {
                        setExportingId(n.id);
                        try {
                          await downloadNotesAsPdf([n.video ? n : { ...n, video }]);
                        } finally {
                          setExportingId(null);
                        }
                      }}
                    >
                      <Download size={14} />
                    </button>
                    <button type="button" className="btn ghost sm icon-btn" aria-label="Edit note" onClick={() => setEditing(n)}>
                      <Pencil size={14} />
                    </button>
                    <button type="button" className="btn ghost sm icon-btn" aria-label="Delete note" onClick={() => delMutation.mutate(n)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <NoteRenderer
                  content={n.content}
                  legacyImages={getNoteImages(n.id)}
                  onSeek={onSeek}
                  onToggleCheckbox={(blockIndex) => patchMutation.mutate({ note: n, content: toggleRichCheckbox(n.content, blockIndex) })}
                />
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
