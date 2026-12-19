import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, ExternalLink, Pencil, Pin, Trash2 } from 'lucide-react';
import { get, send } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import type { Note } from '../types';
import { formatDate, formatDuration } from '../utils';
import {
  decodeRichNote, deleteImagesFromNote, deleteLocalNote, encodeRichNote,
  getLocalNotes, getNoteImages, noteHasCheckboxes, noteHasImages,
  noteSearchText, saveLocalNote, toggleRichCheckbox,
} from '../utils/noteFormat';
import { downloadNotesAsPdf } from '../utils/notePdf';
import NoteRenderer from '../components/NoteRenderer';
import { KeepBlockComposer } from '../components/NotesEditor';
import { Empty, ErrorState, Modal, VideoGridSkeleton } from '../components/ui';

type FilterKind = 'all' | 'tasks' | 'images';

export default function NotesPage() {
  const { session } = useAuth();
  const { thumbFor } = usePreferences();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<FilterKind>('all');
  const [editing, setEditing] = useState<Note | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [localNotes, setLocalNotes] = useState<Note[]>(() => getLocalNotes());

  const remote = useQuery({
    queryKey: ['all-notes'],
    enabled: !!session,
    queryFn: async () => (await get<Note[]>('/notes')).data,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['all-notes'] });
    qc.invalidateQueries({ queryKey: ['notes'] });
  };

  const patchMutation = useMutation({
    mutationFn: async ({ note, content }: { note: Note; content: string }) => {
      if (session && !note.id.startsWith('local-')) {
        return (await send<Note>('PATCH', `/notes/${note.id}`, { content })).data;
      }
      saveLocalNote({
        id: note.id,
        video_id: note.video_id ?? note.video?.id ?? '',
        content,
        created_at: note.created_at,
        updated_at: new Date().toISOString(),
        video: note.video,
        local: true,
      });
      setLocalNotes(getLocalNotes());
      return null;
    },
    onSuccess: () => {
      setEditing(null);
      invalidate();
    },
  });

  const delMutation = useMutation({
    mutationFn: async (note: Note) => {
      deleteImagesFromNote(note.content, note.id);
      if (session && !note.id.startsWith('local-')) {
        await send('DELETE', `/notes/${note.id}`);
        return;
      }
      deleteLocalNote(note.id);
      setLocalNotes(getLocalNotes());
    },
    onSuccess: invalidate,
  });

  const allNotes = useMemo(() => {
    const base = session ? (remote.data ?? []) : localNotes;
    const query = q.trim().toLowerCase();
    const filtered = base.filter((n) => {
      if (kind === 'images' && !noteHasImages(n.id, n.content)) return false;
      if (kind === 'tasks' && !noteHasCheckboxes(n.content)) return false;
      if (!query) return true;
      return (
        noteSearchText(n.content).includes(query) ||
        (n.video?.title.toLowerCase().includes(query) ?? false) ||
        (n.video?.channel_name.toLowerCase().includes(query) ?? false)
      );
    });
    return [...filtered].sort((a, b) => {
      const ap = decodeRichNote(a.content).pinned ? 1 : 0;
      const bp = decodeRichNote(b.content).pinned ? 1 : 0;
      return bp - ap;
    });
  }, [session, remote.data, localNotes, q, kind]);

  const editingDoc = editing ? decodeRichNote(editing.content) : null;

  return (
    <div className="container page">
      <section className="hero">
        <h1>Notes</h1>
        <p className="muted">
          Your Keep-style study board across talks — checklists, headings, numbered points, and inline screenshots.
        </p>
      </section>

      <div className="row between" style={{ gap: 12 }}>
        <input
          className="input"
          style={{ maxWidth: 380 }}
          aria-label="Filter notes"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search notes, headings, tasks, or video…"
        />
        <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <div className="chips">
            <button className={`chip ${kind === 'all' ? 'on' : ''}`} onClick={() => setKind('all')}>All</button>
            <button className={`chip ${kind === 'tasks' ? 'on' : ''}`} onClick={() => setKind('tasks')}>With checkboxes</button>
            <button className={`chip ${kind === 'images' ? 'on' : ''}`} onClick={() => setKind('images')}>With images</button>
          </div>
          {allNotes.length > 0 && (
            <button
              type="button"
              className="btn pill"
              disabled={exportingId === 'all'}
              onClick={async () => {
                setExportingId('all');
                try { await downloadNotesAsPdf(allNotes); } finally { setExportingId(null); }
              }}
            >
              <Download size={15} /> {exportingId === 'all' ? 'Preparing PDF…' : 'Download all PDF'}
            </button>
          )}
        </div>
      </div>

      {(remote.isError || patchMutation.isError || delMutation.isError) && (
        <ErrorState error={remote.error ?? patchMutation.error ?? delMutation.error} retry={() => remote.refetch()} />
      )}

      {session && remote.isLoading ? (
        <VideoGridSkeleton n={3} />
      ) : allNotes.length === 0 ? (
        <Empty
          title={q || kind !== 'all' ? 'No matching notes' : 'No notes yet'}
          body="Open any video and use Your notes to create Keep-style notes with titles, headings, numbered lists, checkboxes, or inline images."
          action={<Link className="btn primary" to="/">Browse talks</Link>}
        />
      ) : (
        <div className="keep-board">
          {allNotes.map((n) => {
            const videoId = n.video?.id ?? n.video_id ?? '';
            const thumb = n.video ? thumbFor(n.video) : null;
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
                        try { await downloadNotesAsPdf([n]); } finally { setExportingId(null); }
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

                {n.video && (
                  <Link to={`/watch/${videoId}`} className="keep-video-chip">
                    {thumb && <img src={thumb} alt="" loading="lazy" />}
                    <div className="keep-video-meta">
                      <strong>{n.video.title}</strong>
                      <span className="faint">
                        {n.video.channel_name} · {formatDuration(n.video.duration_seconds)}
                      </span>
                    </div>
                    <ExternalLink size={14} className="keep-video-ext" aria-hidden="true" />
                  </Link>
                )}

                <NoteRenderer
                  content={n.content}
                  legacyImages={getNoteImages(n.id)}
                  onToggleCheckbox={(blockIndex) => patchMutation.mutate({ note: n, content: toggleRichCheckbox(n.content, blockIndex) })}
                />
              </article>
            );
          })}
        </div>
      )}

      {editing && editingDoc && (
        <Modal title="Edit note" onClose={() => setEditing(null)}>
          <KeepBlockComposer
            initialTitle={editingDoc.title}
            initialColor={editingDoc.color}
            initialPinned={editingDoc.pinned}
            initialBlocks={editingDoc.blocks}
            editing
            saving={patchMutation.isPending}
            onCancel={() => setEditing(null)}
            onSave={(content) => patchMutation.mutate({ note: editing, content })}
          />
        </Modal>
      )}
    </div>
  );
}
