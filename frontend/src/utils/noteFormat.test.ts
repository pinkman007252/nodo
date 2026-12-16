import { describe, expect, it } from 'vitest';
import { decodeNoteContent, encodeNoteContent, parseTimestampSeconds, toggleCheckboxLine } from './noteFormat';

describe('noteFormat', () => {
  it('encodes and decodes note titles and structured bodies', () => {
    const encoded = encodeNoteContent('Backprop Notes', '## Core Idea\n- [ ] Derive gradients\n1. Check chain rule');
    expect(decodeNoteContent(encoded)).toEqual({
      title: 'Backprop Notes',
      body: '## Core Idea\n- [ ] Derive gradients\n1. Check chain rule',
    });
    expect(decodeNoteContent('Plain note text')).toEqual({ title: '', body: 'Plain note text' });
  });

  it('toggles checkboxes by line index cleanly', () => {
    const content = encodeNoteContent('Checklist', '## Tasks\n- [ ] First\n- [x] Second');
    const checked = toggleCheckboxLine(content, 1);
    expect(decodeNoteContent(checked).body).toBe('## Tasks\n- [x] First\n- [x] Second');
    const unchecked = toggleCheckboxLine(checked, 2);
    expect(decodeNoteContent(unchecked).body).toBe('## Tasks\n- [x] First\n- [ ] Second');
  });

  it('parses mm:ss and h:mm:ss timestamps into seconds', () => {
    expect(parseTimestampSeconds('05:30')).toBe(330);
    expect(parseTimestampSeconds('1:02:03')).toBe(3723);
    expect(parseTimestampSeconds('bad')).toBeNull();
  });
});
