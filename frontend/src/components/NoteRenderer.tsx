import { Fragment, useState, type ReactNode } from 'react';
import { Play } from 'lucide-react';
import {
  computeNumberedIndices,
  decodeRichNote,
  getImageById,
  parseTimestampSeconds,
} from '../utils/noteFormat';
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
        onClick={(e) => { e.stopPropagation(); onSeek(sec); }}
        title={`Jump video to ${m[1]}`}
      >
        <Play size={11} fill="currentColor" /> {m[1]}
      </button>
    );
  });
}

export default function NoteRenderer({
  content,
  legacyImages = [],
  onToggleCheckbox,
  onSeek,
}: {
  content: string;
  legacyImages?: string[];
  onToggleCheckbox?: (blockIndex: number) => void;
  onSeek?: (seconds: number) => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const doc = decodeRichNote(content);
  const numbers = computeNumberedIndices(doc.blocks);

  return (
    <div className="keep-view">
      {doc.title && <h3 className="keep-title">{doc.title}</h3>}
      <div className="keep-blocks">
        {doc.blocks.map((block, idx) => {
          if (block.type === 'image') {
            const src = getImageById(block.imgId);
            if (!src) return null;
            return (
              <figure key={block.id} className={`keep-inline-img ${block.size === 'medium' ? 'med' : 'full'}`}>
                <button
                  type="button"
                  className="keep-img-zoom"
                  onClick={(e) => { e.stopPropagation(); setPreview(src); }}
                  title="Zoom image"
                >
                  <img src={src} alt={block.text || 'Note image'} loading="lazy" />
                </button>
                {block.text && <figcaption className="faint">{block.text}</figcaption>}
              </figure>
            );
          }

          if (block.type === 'h1') {
            return block.text ? <h4 key={block.id} className="keep-h1">{renderInline(block.text, onSeek)}</h4> : null;
          }
          if (block.type === 'h2') {
            return block.text ? <h5 key={block.id} className="keep-h2">{renderInline(block.text, onSeek)}</h5> : null;
          }
          if (block.type === 'bullet') {
            return (
              <div key={block.id} className="keep-row-item">
                <span className="keep-marker" aria-hidden="true">•</span>
                <span>{renderInline(block.text, onSeek)}</span>
              </div>
            );
          }
          if (block.type === 'numbered') {
            return (
              <div key={block.id} className="keep-row-item">
                <span className="keep-marker num">{numbers[idx]}.</span>
                <span>{renderInline(block.text, onSeek)}</span>
              </div>
            );
          }
          if (block.type === 'check') {
            return (
              <label
                key={block.id}
                className={`keep-check-item ${block.checked ? 'done' : ''}`}
                onClick={(e) => e.stopPropagation()}
              >
                <input
                  type="checkbox"
                  checked={Boolean(block.checked)}
                  disabled={!onToggleCheckbox}
                  onChange={() => onToggleCheckbox?.(idx)}
                />
                <span>{renderInline(block.text, onSeek)}</span>
              </label>
            );
          }
          return block.text ? <p key={block.id} className="keep-p">{renderInline(block.text, onSeek)}</p> : null;
        })}
      </div>

      {legacyImages.length > 0 && (
        <div className="note-imgs">
          {legacyImages.map((src, idx) => (
            <button
              key={idx}
              type="button"
              className="note-img-btn"
              onClick={(e) => { e.stopPropagation(); setPreview(src); }}
              title="View image"
            >
              <img src={src} alt={`Attachment ${idx + 1}`} loading="lazy" />
            </button>
          ))}
        </div>
      )}

      {preview && (
        <Modal title="Note image" onClose={() => setPreview(null)}>
          <img src={preview} alt="Full size note attachment" style={{ width: '100%', borderRadius: 8 }} />
        </Modal>
      )}
    </div>
  );
}
