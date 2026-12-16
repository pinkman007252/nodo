import { Fragment, useState, type ReactNode } from 'react';
import { Play } from 'lucide-react';
import { decodeNoteContent, parseTimestampSeconds } from '../utils/noteFormat';
import { Modal } from './ui';

function renderInline(text: string, onSeek?: (seconds: number) => void): ReactNode {
  const parts = text.split(/(@\[\d{1,2}:\d{2}(?::\d{2})?\])/g);
  return parts.map((part, idx) => {
    const m = /^@\[(\d{1,2}:\d{2}(?::\d{2})?)\]$/.exec(part);
    if (!m) return <Fragment key={idx}>{part}</Fragment>;
    const sec = parseTimestampSeconds(m[1]);
    if (sec === null || !onSeek) return <span key={idx} className="badge">{m[1]}</span>;
    return (
      <button
        key={idx}
        type="button"
        className="note-ts"
        onClick={() => onSeek(sec)}
        title={`Jump video to ${m[1]}`}
      >
        <Play size={11} fill="currentColor" /> {m[1]}
      </button>
    );
  });
}

export default function NoteRenderer({
  content,
  images = [],
  onToggleCheckbox,
  onSeek,
}: {
  content: string;
  images?: string[];
  onToggleCheckbox?: (lineIndex: number) => void;
  onSeek?: (seconds: number) => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const { title, body } = decodeNoteContent(content);
  const lines = body.split('\n');

  const elements: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      elements.push(<h4 key={i} className="note-h3">{renderInline(trimmed.slice(4), onSeek)}</h4>);
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      elements.push(<h3 key={i} className="note-h2">{renderInline(trimmed.slice(3), onSeek)}</h3>);
      i += 1;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      elements.push(<h2 key={i} className="note-h1">{renderInline(trimmed.slice(2), onSeek)}</h2>);
      i += 1;
      continue;
    }

    if (/^-\s+\[[ xX]\]\s*/.test(trimmed)) {
      const items: { idx: number; checked: boolean; text: string }[] = [];
      while (i < lines.length && /^-\s+\[[ xX]\]\s*/.test(lines[i].trim())) {
        const cur = lines[i].trim();
        const checked = /^-\s+\[[xX]\]/.test(cur);
        const text = cur.replace(/^-\s+\[[ xX]\]\s*/, '');
        items.push({ idx: i, checked, text });
        i += 1;
      }
      elements.push(
        <ul key={`cb-${items[0].idx}`} className="note-checks">
          {items.map((item) => (
            <li key={item.idx} className={item.checked ? 'done' : ''}>
              <label>
                <input
                  type="checkbox"
                  checked={item.checked}
                  disabled={!onToggleCheckbox}
                  onChange={() => onToggleCheckbox?.(item.idx)}
                />
                <span>{renderInline(item.text, onSeek)}</span>
              </label>
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: { idx: number; text: string }[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim()) && !/^-\s+\[[ xX]\]/.test(lines[i].trim())) {
        items.push({ idx: i, text: lines[i].trim().replace(/^[-*]\s+/, '') });
        i += 1;
      }
      elements.push(
        <ul key={`ul-${items[0].idx}`} className="note-list">
          {items.map((item) => <li key={item.idx}>{renderInline(item.text, onSeek)}</li>)}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: { idx: number; text: string }[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push({ idx: i, text: lines[i].trim().replace(/^\d+\.\s+/, '') });
        i += 1;
      }
      elements.push(
        <ol key={`ol-${items[0].idx}`} className="note-list">
          {items.map((item) => <li key={item.idx}>{renderInline(item.text, onSeek)}</li>)}
        </ol>,
      );
      continue;
    }

    elements.push(<p key={i} className="note-p">{renderInline(line, onSeek)}</p>);
    i += 1;
  }

  return (
    <div className="note-rendered">
      {title && <h3 className="note-title">{title}</h3>}
      <div className="note-blocks">{elements}</div>
      {images.length > 0 && (
        <div className="note-imgs">
          {images.map((src, idx) => (
            <button key={idx} type="button" className="note-img-btn" onClick={() => setPreview(src)} title="View screenshot">
              <img src={src} alt={`Note screenshot ${idx + 1}`} loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {preview && (
        <Modal title="Note screenshot" onClose={() => setPreview(null)}>
          <img src={preview} alt="Full size note screenshot" style={{ width: '100%', borderRadius: 8 }} />
        </Modal>
      )}
    </div>
  );
}
