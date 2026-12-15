import { SlidersHorizontal, X } from 'lucide-react';
import { LEVELS, cap } from '../utils';

export const DURATIONS = [
  ['10-20', '10–20 min'],
  ['20-40', '20–40 min'],
  ['40-60', '40–60 min'],
  ['60+', 'Over 1 hour'],
] as const;

export const VIDEO_TYPES = ['talk', 'lecture', 'explainer', 'interview', 'demo', 'documentary', 'commentary', 'podcast'] as const;
export const FRESHNESS = [
  ['evergreen', 'Evergreen only'],
  ['dated', 'Time-bound / dated'],
] as const;
export const SORTS = [
  ['relevance', 'Featured first'],
  ['recommended', 'Most recommended'],
  ['newest', 'Upload date (newest)'],
  ['longest', 'Longest first'],
] as const;

export interface FilterValues {
  duration?: string;
  type?: string;
  difficulty?: string;
  freshness?: string;
  sort?: string;
  tag?: string;
}

export function activeFilterCount(v: FilterValues): number {
  return [v.duration, v.type, v.difficulty, v.freshness, v.tag, v.sort && v.sort !== 'relevance' ? v.sort : '']
    .filter(Boolean).length;
}

export function FilterToggle({
  open,
  count,
  onToggle,
}: {
  open: boolean;
  count: number;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`chip ${open || count > 0 ? 'on' : ''}`}
      aria-expanded={open}
      onClick={onToggle}
    >
      <SlidersHorizontal size={14} />
      <span>Filters{count > 0 ? ` (${count})` : ''}</span>
    </button>
  );
}

export function FilterDrawer({
  values,
  onChange,
  onClear,
}: {
  values: FilterValues;
  onChange: (key: keyof FilterValues, value: string) => void;
  onClear: () => void;
}) {
  const count = activeFilterCount(values);
  return (
    <div className="filters" role="region" aria-label="Video filters">
      <div className="filter-col">
        <h4>Duration</h4>
        <button className={!values.duration ? 'on' : ''} onClick={() => onChange('duration', '')}>Any (10m+)</button>
        {DURATIONS.map(([val, label]) => (
          <button key={val} className={values.duration === val ? 'on' : ''} onClick={() => onChange('duration', values.duration === val ? '' : val)}>
            {label}
          </button>
        ))}
      </div>
      <div className="filter-col">
        <h4>Type</h4>
        <button className={!values.type ? 'on' : ''} onClick={() => onChange('type', '')}>Any type</button>
        {VIDEO_TYPES.map((t) => (
          <button key={t} className={values.type === t ? 'on' : ''} onClick={() => onChange('type', values.type === t ? '' : t)}>
            {cap(t)}
          </button>
        ))}
      </div>
      <div className="filter-col">
        <h4>Difficulty</h4>
        <button className={!values.difficulty ? 'on' : ''} onClick={() => onChange('difficulty', '')}>Any level</button>
        {LEVELS.map((l) => (
          <button key={l} className={values.difficulty === l ? 'on' : ''} onClick={() => onChange('difficulty', values.difficulty === l ? '' : l)}>
            {cap(l)}
          </button>
        ))}
      </div>
      <div className="filter-col">
        <h4>Freshness</h4>
        <button className={!values.freshness ? 'on' : ''} onClick={() => onChange('freshness', '')}>All videos</button>
        {FRESHNESS.map(([val, label]) => (
          <button key={val} className={values.freshness === val ? 'on' : ''} onClick={() => onChange('freshness', values.freshness === val ? '' : val)}>
            {label}
          </button>
        ))}
      </div>
      <div className="filter-col">
        <h4>Sort by</h4>
        {SORTS.map(([val, label]) => (
          <button key={val} className={(values.sort || 'relevance') === val ? 'on' : ''} onClick={() => onChange('sort', val === 'relevance' ? '' : val)}>
            {label}
          </button>
        ))}
        {count > 0 && (
          <button className="filter-clear" onClick={onClear}>
            <X size={13} /> Clear all filters
          </button>
        )}
      </div>
    </div>
  );
}
