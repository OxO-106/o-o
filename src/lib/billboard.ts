// Billboard Hot 100, from the public weekly archive at github.com/mhollingshead/billboard-hot-100
// (served through jsDelivr, which allows browser requests). Only chart facts: no audio.
// The latest chart is kept in localStorage so the page still shows something offline.

export interface ChartEntry {
  song: string;
  artist: string;
  rank: number;
  lastWeek: number | null;
  peak: number;
  weeks: number;
}

export interface Chart {
  date: string; // YYYY-MM-DD, the chart week
  entries: ChartEntry[];
}

interface RawEntry {
  song: string;
  artist: string;
  this_week: number;
  last_week: number | null;
  peak_position: number;
  weeks_on_chart: number;
}

const SOURCES = [
  'https://cdn.jsdelivr.net/gh/mhollingshead/billboard-hot-100@main/',
  'https://raw.githubusercontent.com/mhollingshead/billboard-hot-100/main/',
];
const CACHE_KEY = 'o-o:hot100';

async function getJson<T>(path: string): Promise<T> {
  let lastErr: unknown;
  for (const base of SOURCES) {
    try {
      const r = await fetch(base + path);
      if (r.ok) return (await r.json()) as T;
      lastErr = new Error(`HTTP ${r.status}`);
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Network error');
}

export function parseChart(raw: { date: string; data: RawEntry[] }): Chart {
  return {
    date: raw.date,
    entries: raw.data
      .map((d) => ({
        song: d.song,
        artist: d.artist,
        rank: d.this_week,
        lastWeek: d.last_week ?? null,
        peak: d.peak_position,
        weeks: d.weeks_on_chart,
      }))
      .sort((a, b) => a.rank - b.rank),
  };
}

const charts = new Map<string, Promise<Chart>>();

/** The chart for a week (YYYY-MM-DD), or the latest one. */
export function loadChart(date?: string): Promise<Chart> {
  const key = date ?? 'latest';
  let p = charts.get(key);
  if (!p) {
    p = getJson<{ date: string; data: RawEntry[] }>(date ? `date/${date}.json` : 'recent.json').then(parseChart);
    if (!date) {
      p = p.then(
        (c) => {
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(c));
          } catch {
            /* full or private: fine */
          }
          return c;
        },
        (e) => {
          const cached = cachedChart();
          if (cached) return cached;
          throw e;
        },
      );
    }
    p.catch(() => charts.delete(key));
    charts.set(key, p);
  }
  return p;
}

export function cachedChart(): Chart | null {
  try {
    const s = localStorage.getItem(CACHE_KEY);
    return s ? (JSON.parse(s) as Chart) : null;
  } catch {
    return null;
  }
}

let dates: Promise<string[]> | null = null;
/** Every chart week in the archive, oldest first. */
export function loadDates(): Promise<string[]> {
  if (!dates) {
    dates = getJson<string[]>('valid_dates.json');
    dates.catch(() => (dates = null));
  }
  return dates;
}

// ---------- movement ----------
export type Move =
  | { kind: 'new' } // debut
  | { kind: 're' } // back on the chart after dropping off
  | { kind: 'up' | 'down'; by: number }
  | { kind: 'same' };

export function movement(e: ChartEntry): Move {
  if (e.lastWeek == null) return e.weeks <= 1 ? { kind: 'new' } : { kind: 're' };
  const d = e.lastWeek - e.rank;
  if (d > 0) return { kind: 'up', by: d };
  if (d < 0) return { kind: 'down', by: -d };
  return { kind: 'same' };
}

export interface ChartHighlights {
  topDebut?: ChartEntry;
  biggestGain?: ChartEntry;
  biggestFall?: ChartEntry;
  longest?: ChartEntry;
  debuts: number;
}

export function highlights(entries: ChartEntry[]): ChartHighlights {
  let topDebut: ChartEntry | undefined;
  let biggestGain: ChartEntry | undefined;
  let biggestFall: ChartEntry | undefined;
  let longest: ChartEntry | undefined;
  let debuts = 0;
  let gain = 0;
  let fall = 0;
  for (const e of entries) {
    const m = movement(e);
    if (m.kind === 'new') {
      debuts++;
      if (!topDebut || e.rank < topDebut.rank) topDebut = e;
    }
    if (m.kind === 'up' && m.by > gain) [gain, biggestGain] = [m.by, e];
    if (m.kind === 'down' && m.by > fall) [fall, biggestFall] = [m.by, e];
    if (!longest || e.weeks > longest.weeks) longest = e;
  }
  return { topDebut, biggestGain, biggestFall, longest, debuts };
}

/** "Drake Featuring 21 Savage & Future" → ["Drake", "21 Savage", "Future"]. (Duos named with "&" split too.) */
export function splitArtists(credit: string): string[] {
  return credit
    .split(/\s+(?:featuring|feat\.?|ft\.?|with|&)\s+|\s*,\s*|\s+\/\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The first-named artist of a chart credit. */
export function leadArtist(credit: string): string {
  return credit.split(/\s+(?:featuring|feat\.?|ft\.?|with)\s+/i)[0].trim();
}

/** The week before / after, as listed in the archive. */
export function neighbour(all: string[], date: string, step: -1 | 1): string | undefined {
  const i = all.indexOf(date);
  return i < 0 ? undefined : all[i + step];
}

/** Rank of one song in each of the given weeks' charts (null where it wasn't on). */
export async function rankHistory(song: string, artist: string, weeks: string[]): Promise<{ date: string; rank: number | null }[]> {
  const results = await Promise.allSettled(weeks.map((w) => loadChart(w)));
  return results.map((r, i) => {
    if (r.status !== 'fulfilled') return { date: weeks[i], rank: null };
    const e = r.value.entries.find((x) => x.song === song && x.artist === artist);
    return { date: weeks[i], rank: e ? e.rank : null };
  });
}
