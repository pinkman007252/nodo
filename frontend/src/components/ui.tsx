import type { ReactNode } from 'react';
import { AlertTriangle, Inbox } from 'lucide-react';
import { ApiError } from '../services/api';

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="logo" aria-label="NerdStream">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect x="2" y="4" width="28" height="24" rx="7" fill="none" stroke="var(--accent)" strokeWidth="2.5" />
        <polygon points="13,10.5 23,16 13,21.5" fill="var(--accent)" />
      </svg>
      <span>NerdStream</span>
    </span>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={32} aria-hidden="true" />
      <h3>{title}</h3>
      {body && <p className="muted" style={{ maxWidth: 440 }}>{body}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const e = error instanceof ApiError ? error : null;
  const setup = e?.code === 'not_configured' || e?.code === 'youtube_not_configured';
  return (
    <div className={`alert ${setup ? 'info' : 'err'}`} role="alert">
      <div className="row"><AlertTriangle size={18} aria-hidden="true" />
        <strong>{setup ? 'Setup needed' : e?.status === 0 ? 'You appear to be offline' : 'Something went wrong'}</strong></div>
      <p style={{ marginTop: 6 }}>{e?.message ?? (error instanceof Error ? error.message : 'Please try again.')}</p>
      {retry && <button className="btn sm" style={{ marginTop: 10 }} onClick={retry}>Try again</button>}
    </div>
  );
}

export function VideoGridSkeleton({ n = 8 }: { n?: number }) {
  return (
    <div className="grid" aria-busy="true" aria-label="Loading videos">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="stack"><div className="skel" style={{ aspectRatio: '16/9' }} /><div className="skel" style={{ height: 16, width: '85%' }} /><div className="skel" style={{ height: 12, width: '55%' }} /></div>
      ))}
    </div>
  );
}

export function Pager({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (p: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <nav className="pager" aria-label="Pagination">
      <button className="btn" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
      <span className="muted">Page {page} of {totalPages}</span>
      <button className="btn" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>Next</button>
    </nav>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="row between"><h2>{title}</h2><button className="btn ghost sm" onClick={onClose} aria-label="Close">✕</button></div>
        {children}
      </div>
    </div>
  );
}
