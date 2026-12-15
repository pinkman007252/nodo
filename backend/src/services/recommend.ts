/**
 * Recommendation scoring. Weights are configurable product defaults.
 * Every component is derived from stored data; reasons list only signals that actually matched.
 */
export const WEIGHTS = { interest: 0.30, educational: 0.25, creator: 0.20, clarity: 0.15, feedback: 0.10 } as const;
export const MAX_PER_CATEGORY = 3;

export interface Candidate {
  id: string; category_id: string | null; channel_id: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced'; language: string;
  editorial_description: string | null; featured?: boolean;
}
export interface UserSignals {
  interestCategoryIds: Set<string>;
  engagedCategoryCounts: Map<string, number>; // from saved + watched + completed
  level: 'beginner' | 'intermediate' | 'advanced' | null;
  language: string | null;
  savedIds: Set<string>;
  completedIds: Set<string>;
  watchedIds: Set<string>;
}
export interface Stats {
  channelAvg: Map<string, number>; // avg rating 1-5 across curated videos from the channel
  videoAvg: Map<string, number>;   // avg rating 1-5
}
export interface Scored { video: Candidate; score: number; reasons: string[] }

const LEVELS = ['beginner', 'intermediate', 'advanced'] as const;
const norm = (avg: number | undefined) => (avg === undefined ? 0.5 : (avg - 1) / 4); // neutral when no ratings

export function scoreVideo(v: Candidate, u: UserSignals, s: Stats, catName: (id: string | null) => string | undefined): Scored {
  const reasons: string[] = [];
  const cat = v.category_id;
  const name = catName(cat);

  let interest = 0;
  if (cat && u.interestCategoryIds.has(cat)) { interest = 1; if (name) reasons.push(`you selected ${name}`); }
  const eng = cat ? u.engagedCategoryCounts.get(cat) ?? 0 : 0;
  if (eng > 0) { interest = Math.min(1, interest + Math.min(0.5, eng * 0.15)); if (interest < 1 || !reasons.length) reasons.push(`you have saved or watched ${name ?? 'similar'} videos`); }

  let educational = 0.6; // editorially approved baseline
  if (v.editorial_description) educational += 0.2;
  if (v.featured) educational += 0.2;

  let clarity = 0.5;
  if (u.level) {
    const gap = Math.abs(LEVELS.indexOf(u.level) - LEVELS.indexOf(v.difficulty));
    clarity = gap === 0 ? 1 : gap === 1 ? 0.5 : 0;
    if (gap === 0) reasons.push(`it matches your ${u.level} level`);
  }
  if (u.language && u.language === v.language) { clarity = Math.min(1, clarity + 0.1); reasons.push('it is in your preferred language'); }

  const creator = norm(s.channelAvg.get(v.channel_id));
  const feedback = norm(s.videoAvg.get(v.id));
  if (s.videoAvg.has(v.id) && feedback >= 0.75) reasons.push('viewers rated it highly');

  const score =
    WEIGHTS.interest * interest + WEIGHTS.educational * Math.min(1, educational) +
    WEIGHTS.creator * creator + WEIGHTS.clarity * clarity + WEIGHTS.feedback * feedback;

  return { video: v, score, reasons };
}

/** Rank, drop videos the user already completed/saved, cap per category. `jitter` supports "refresh". */
export function rankVideos(
  candidates: Candidate[], u: UserSignals, s: Stats,
  catName: (id: string | null) => string | undefined,
  opts: { limit: number; jitter?: () => number } = { limit: 12 },
): Scored[] {
  const scored = candidates
    .filter((v) => !u.completedIds.has(v.id) && !u.savedIds.has(v.id))
    .map((v) => {
      const r = scoreVideo(v, u, s, catName);
      if (u.watchedIds.has(v.id)) r.score *= 0.5; // already seen: show less
      if (opts.jitter) r.score += opts.jitter() * 0.05;
      return r;
    })
    .sort((a, b) => b.score - a.score);

  const perCat = new Map<string, number>();
  const picked: Scored[] = [];
  const overflow: Scored[] = [];
  for (const r of scored) {
    const k = r.video.category_id ?? 'none';
    if ((perCat.get(k) ?? 0) >= MAX_PER_CATEGORY) { overflow.push(r); continue; }
    perCat.set(k, (perCat.get(k) ?? 0) + 1);
    picked.push(r);
  }
  return [...picked, ...overflow].slice(0, opts.limit);
}

export function explain(reasons: string[]): string {
  if (!reasons.length) return 'Editorially approved and relevant to the topics NerdStream covers.';
  const uniq = [...new Set(reasons)];
  return `Recommended because ${uniq.length > 1 ? uniq.slice(0, -1).join(', ') + ' and ' + uniq[uniq.length - 1] : uniq[0]}.`;
}
