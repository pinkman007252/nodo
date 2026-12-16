import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Trash2 } from 'lucide-react';
import { get, send } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import type { Note } from '../types';
import { formatDate, formatDuration } from '../utils';
import {
  decodeNoteContent, deleteLocalNote, getLocalNotes, getNoteImages,
  saveLocalNote, setNoteImages, toggleCheckboxLine,
} from '../utils/noteFormat';
import NoteRenderer from '../components/NoteRenderer';
import { Empty, ErrorState, VideoGridSkeleton } from '../components/ui';

type FilterKind = 'all' | 'tasks' | 'images';

export default function NotesPage() {
  const { session } = useAuth();
  const { thumbFor } = usePreferences();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<FilterKind>('all');
  const [localNotes, setLocalNotes] = useState<Note[]>(() => getLocalNotes());

  const remote = useQuery({
    queryKey: ['all-notes'],
    enabled: !!session,
    queryFn: async () => (await get<Note[]>('/notes')).data,
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ note, lineIndex }: { note: Note; lineIndex: number }) => {
      const updated = toggleCheckboxLine(note.content, lineIndex);
      if (session && !note.id.startsWith('local-')) {
        return (await send<Note>('PATCH', `/notes/${note.id}`, { content: updated })).data;
      }
      saveLocalNote({
        id: note.id,
        video_id: note.video_id ?? note.video?.id ?? '',
        content: updated,
        created_at: note.created_at,
        updated_at: new Date().toISOString(),
        video: note.video,
        local: true,
      });
      setLocalNotes(getLocalNotes());
      return null;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['all-notes'] }),
  });

  const delMutation = useMutation({
    mutationFn: async (note: Note) => {
      if (session && !note.id.startsWith('local-')) {
        await send('DELETE', `/notes/${note.id}`);
        setNoteImages(note.id, []);
        return;
      }
      deleteLocalNote(note.id);
      setLocalNotes(getLocalNotes());
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['all-notes'] }),
  });

  const allNotes = useMemo(() => {
    const base = session ? (remote.data ?? []) : localNotes;
    const query = q.trim().toLowerCase();
    return base.filter((n) => {
      const imgs = getNoteImages(n.id);
      if (kind === 'images' && imgs.length === 0) return false;
      if (kind === 'tasks' && !/-\s+\[[ xX]\]/.test(n.content)) return false;
      if (!query) return true;
      const parsed = decodeNoteContent(n.content);
      return (
        parsed.title.toLowerCase().includes(query) ||
        parsed.body.toLowerCase().includes(query) ||
        (n.video?.title.toLowerCase().includes(query) ?? false) ||
        (n.video?.channel_name.toLowerCase().includes(query) ?? false)
      );
    });
  }, [session, remote.data, localNotes, q, kind]);

  return (
    <div className="container page">
      <section className="hero">
        <h1>Notes</h1>
        <p className="muted">
          Your structured study notes, checklists, timestamps, and screenshots across talks.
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
        <div className="chips">
          <button className={`chip ${kind === 'all' ? 'on' : ''}`} onClick={() => setKind('all')}>All</button>
          <button className={`chip ${kind === 'tasks' ? 'on' : ''}`} onClick={() => setKind('tasks')}>With checkboxes</button>
          <button className={`chip ${kind === 'images' ? 'on' : ''}`} onClick={() => setKind('images')}>With screenshots</button>
        </div>
      </div>

      {(remote.isError || toggleMutation.isError || delMutation.isError) && (
        <ErrorState error={remote.error ?? toggleMutation.error ?? delMutation.error} retry={() => remote.refetch()} />
      )}

      {session && remote.isLoading ? (
        <VideoGridSkeleton n={3} />
      ) : allNotes.length === 0 ? (
        <Empty
          title={q || kind !== 'all' ? 'No matching notes' : 'No notes yet'}
          body="Open any video and use Your notes to add titles, headings, bullet points, checkboxes, or video screenshots."
          action={<Link className="btn primary" to="/">Browse talks</Link>}
        />
      ) : (
        <div className="stack" style={{ gap: 16 }}>
          {allNotes.map((n) => {
            const videoId = n.video?.id ?? n.video_id ?? '';
            const thumb = n.video ? thumbFor(n.video) : null;
            return (
              <article key={n.id} className="panel stack" style={{ gap: 14 }}>
                {n.video && (
                  <div className="row between" style={{ gap: 12 }}>
                    <Link to={`/watch/${videoId}`} className="row" style={{ flexWrap: 'nowrap', flex: 1, minWidth: 0 }}>
                      {thumb && (
                        <img
                          src={thumb}
                          alt=""
                          loading="lazy"
                          style={{ width: 112, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 8, flexShrink: 0 }}
                        />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 15 }}>{n.video.title}</div>
                        <div className="faint">
                          {n.video.channel_name} · {formatDuration(n.video.duration_seconds)} · Updated {formatDate(n.updated_at || n.created_at)}
                        </div>
                      </div>
                    </Link>
                    <div className="row" style={{ gap: 6 }}>
                      <Link to={`/watch/${videoId}`} className="btn sm">
                        Open talk <ExternalLink size={13} />
                      </Link>
                      <button
                        className="btn sm ghost"
                        aria-label="Delete note"
                        onClick={() => delMutation.mutate(n)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                )}

                <div className="note-card" style={{ marginTop: 0 }}>
                  <NoteRenderer
                    content={n.content}
                    images={getNoteImages(n.id)}
                    onToggleCheckbox={(lineIndex) => toggleMutation.mutate({ note: n, lineIndex })}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
