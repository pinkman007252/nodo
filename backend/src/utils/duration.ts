export const MIN_DURATION_SECONDS = 600;

/** Parse an ISO 8601 duration (YouTube contentDetails.duration) into seconds. Returns null if invalid. */
export function parseISODuration(iso: string | undefined | null): number | null {
  if (!iso) return null;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(iso);
  if (!m || iso === 'P' || iso.endsWith('T')) return null;
  const [, d = '0', h = '0', min = '0', s = '0'] = m;
  return Math.round(+d * 86400 + +h * 3600 + +min * 60 + parseFloat(s));
}

export const meetsMinimumDuration = (seconds: number | null | undefined): boolean =>
  typeof seconds === 'number' && seconds >= MIN_DURATION_SECONDS;

export type DurationBucket = '10-20' | '20-40' | '40-60' | '60+';
export function bucketRange(b: DurationBucket): { min: number; max: number | null } {
  switch (b) {
    case '10-20': return { min: 600, max: 1200 };
    case '20-40': return { min: 1200, max: 2400 };
    case '40-60': return { min: 2400, max: 3600 };
    case '60+': return { min: 3600, max: null };
  }
}
