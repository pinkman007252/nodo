import { describe, expect, it } from 'vitest';
import {
  computeNumberedIndices,
  createBlock,
  decodeRichNote,
  encodeRichNote,
  parseTimestampSeconds,
  toggleRichCheckbox,
} from './noteFormat';

describe('noteFormat', () => {
  it('encodes and decodes rich v2 notes with title, color, headings, points, and images', () => {
    const encoded = encodeRichNote({
      title: 'Backprop Notes',
      color: 'sage',
      pinned: true,
      blocks: [
        createBlock('h1', { text: 'Core Idea' }),
        createBlock('h2', { text: 'Chain Rule' }),
        createBlock('bullet', { text: 'Compute local gradients' }),
        createBlock('numbered', { text: 'Forward pass' }),
        createBlock('numbered', { text: 'Backward pass' }),
        createBlock('image', { imgId: 'img_123', text: 'Slide 4', size: 'full' }),
        createBlock('check', { text: 'Implement micrograd', checked: false }),
      ],
    });
    const decoded = decodeRichNote(encoded);
    expect(decoded.title).toBe('Backprop Notes');
    expect(decoded.color).toBe('sage');
    expect(decoded.pinned).toBe(true);
    expect(decoded.blocks).toHaveLength(7);
    expect(decoded.blocks[5].imgId).toBe('img_123');
    expect(computeNumberedIndices(decoded.blocks)).toEqual([0, 0, 0, 1, 2, 0, 0]);
  });

  it('parses legacy markdown notes cleanly without showing # or - symbols', () => {
    const legacy = 'title: Old Note\n---\n## Heading\n### Sub\n- Point A\n1. First\n1. Second\n- [ ] Todo';
    const decoded = decodeRichNote(legacy);
    expect(decoded.title).toBe('Old Note');
    expect(decoded.blocks.map((b) => [b.type, b.text])).toEqual([
      ['h1', 'Heading'],
      ['h2', 'Sub'],
      ['bullet', 'Point A'],
      ['numbered', 'First'],
      ['numbered', 'Second'],
      ['check', 'Todo'],
    ]);
    expect(computeNumberedIndices(decoded.blocks)).toEqual([0, 0, 0, 1, 2, 0]);
  });

  it('toggles checkboxes by block index', () => {
    const encoded = encodeRichNote({
      title: 'Tasks',
      color: 'default',
      blocks: [
        createBlock('h1', { text: 'Checklist' }),
        createBlock('check', { text: 'First', checked: false }),
        createBlock('check', { text: 'Second', checked: true }),
      ],
    });
    const toggled = toggleRichCheckbox(encoded, 1);
    expect(decodeRichNote(toggled).blocks[1].checked).toBe(true);
    expect(decodeRichNote(toggled).blocks[2].checked).toBe(true);
  });

  it('parses mm:ss and h:mm:ss timestamps into seconds', () => {
    expect(parseTimestampSeconds('05:30')).toBe(330);
    expect(parseTimestampSeconds('1:02:03')).toBe(3723);
    expect(parseTimestampSeconds('bad')).toBeNull();
  });
});
