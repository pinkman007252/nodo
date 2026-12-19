import { describe, expect, it } from 'vitest';
import { buildPdfFilename, formatPdfText, sanitizePdfFilename } from './notePdf';
import type { Note } from '../types';

describe('notePdf helpers', () => {
  it('sanitizes filenames safely with fallback', () => {
    expect(sanitizePdfFilename('  Distributed Systems: Lecture #1! ')).toBe('distributed-systems-lecture-1.pdf');
    expect(sanitizePdfFilename('***')).toBe('nerdstream-notes.pdf');
  });

  it('builds a PDF filename from the rich note title or video title', () => {
    const n1: Note = {
      id: '1',
      video_id: 'v1',
      content: JSON.stringify({ v: 2, title: 'Raft Consensus Notes', color: 'sage', blocks: [] }),
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
      video: {
        id: 'v1', youtube_video_id: 'abc12345678', title: 'MIT 6.824', description: '',
        channel_id: 'mit', channel_name: 'MIT', thumbnail_url: null, duration_seconds: 3600,
        language: 'en', difficulty: 'advanced', published_at: null, review_status: 'approved',
        editorial_description: null, featured: false, category: null,
      },
    };
    expect(buildPdfFilename(n1)).toBe('raft-consensus-notes.pdf');

    const n2: Note = { ...n1, content: JSON.stringify({ v: 2, title: '', color: 'default', blocks: [] }) };
    expect(buildPdfFilename(n2)).toBe('mit-6-824.pdf');
  });

  it('formats inline video timestamps cleanly for PDF text output', () => {
    expect(formatPdfText('See @[12:34] and @[1:02:03] for details.')).toBe('See [12:34] and [1:02:03] for details.');
  });
});
