export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${p(m)}:${p(sec)}` : `${m}:${p(sec)}`;
}
export const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
export const LANGS = { en: 'English', ta: 'Tamil', hi: 'Hindi' } as const;
export const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
