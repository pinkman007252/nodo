import { Modal } from './ui';
import { usePreferences } from '../context/PreferencesContext';

const SHORTCUTS: [string, string][] = [
  ['/', 'Focus search bar'],
  ['j / k', 'Next / previous video card'],
  ['Enter', 'Open highlighted video'],
  ['h', 'Go to Home'],
  ['?', 'Toggle this shortcuts panel'],
  ['Esc', 'Close modal or clear focus'],
];

export default function ShortcutsModal() {
  const { shortcutsOpen, setShortcutsOpen, useVideoFrames, toggleVideoFrames } = usePreferences();
  if (!shortcutsOpen) return null;

  return (
    <Modal title="Keyboard shortcuts & display" onClose={() => setShortcutsOpen(false)}>
      <div className="stack" style={{ gap: 10 }}>
        {SHORTCUTS.map(([key, label]) => (
          <div key={key} className="row between">
            <span className="muted">{label}</span>
            <kbd className="kbd">{key}</kbd>
          </div>
        ))}
      </div>
      <hr className="side-sep" />
      <label className="row between" style={{ cursor: 'pointer' }}>
        <div>
          <div style={{ fontWeight: 600 }}>Anti-clickbait video frames</div>
          <div className="faint">Show middle-of-video frames instead of custom thumbnails</div>
        </div>
        <input type="checkbox" checked={useVideoFrames} onChange={toggleVideoFrames} />
      </label>
    </Modal>
  );
}
