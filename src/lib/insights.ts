// Listening insights: what was played, how much, and when, over a period. Pure; tested in insights.test.ts.
// A "play" is recorded once a song has played 30 s (or 90% of a short one), so listening time is
// estimated as the song's length for each play.
import { albumKey } from './text';
import type { Track } from './library';

export type Period = '7d' | 'month' | 'year' | 'all';
/** A song's lyrics language: Japanese, Chinese, other, or no lyrics saved. */
export type LyricsLang = 'ja' | 'zh' | 'other' | 'none';

export interface PlayLike {
  trackId: string;
  at: number;
}

export interface Ranked<T> {
  item: T;
  plays: number;
  seconds: number;
}

export interface ArtistStat {
  name: string;
  coverId: string;
}

export interface AlbumStat {
  key: string;
  name: string;
  artist: string;
  coverId: string;
}

export interface Insights {
  start: number;
  end: number;
  plays: number;
  seconds: number;
  /** Listening time in the span of the same length just before `start`; null for "all". */
  prevSeconds: number | null;
  songs: number;
  artists: number;
  /** Songs whose first play ever falls in this period. */
  firstListens: number;
  /** Days in the period with at least one play. */
  activeDays: number;
  topTracks: Ranked<Track>[];
  topArtists: Ranked<ArtistStat>[];
  topAlbums: Ranked<AlbumStat>[];
  /** Plays by hour of day, 0–23, local time. */
  hours: number[];
  /** Plays by weekday, Monday first. */
  weekdays: number[];
  langs: Record<LyricsLang, number>;
  /** Consecutive days with plays, ending today (or yesterday, if nothing yet today). Not limited to the period. */
  streak: number;
}

const DAY = 86_400_000;

function dayKey(t: number): string {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Start of the period containing `now` (local time). */
export function periodStart(p: Period, now: number, firstPlay = now): number {
  const d = new Date(now);
  switch (p) {
    case '7d': {
      const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      return s.getTime() - 6 * DAY;
    }
    case 'month':
      return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    case 'year':
      return new Date(d.getFullYear(), 0, 1).getTime();
    case 'all':
      return Math.min(firstPlay, now);
  }
}

function rank<T>(m: Map<string, Ranked<T>>, n: number): Ranked<T>[] {
  return [...m.values()].sort((a, b) => b.plays - a.plays || b.seconds - a.seconds).slice(0, n);
}

function bump<T>(m: Map<string, Ranked<T>>, key: string, item: () => T, seconds: number) {
  let r = m.get(key);
  if (!r) m.set(key, (r = { item: item(), plays: 0, seconds: 0 }));
  r.plays++;
  r.seconds += seconds;
}

export function computeInsights(
  plays: PlayLike[],
  byId: Map<string, Track>,
  period: Period,
  now: number,
  langOf: (trackId: string) => LyricsLang = () => 'none',
  top = 5,
): Insights {
  let first = now;
  const firstPlayOf = new Map<string, number>();
  for (const p of plays) {
    if (!byId.has(p.trackId)) continue;
    if (p.at < first) first = p.at;
    const f = firstPlayOf.get(p.trackId);
    if (f === undefined || p.at < f) firstPlayOf.set(p.trackId, p.at);
  }
  const start = periodStart(period, now, first);
  const end = now;
  const span = end - start;

  const tracks = new Map<string, Ranked<Track>>();
  const artists = new Map<string, Ranked<ArtistStat>>();
  const albums = new Map<string, Ranked<AlbumStat>>();
  const hours = Array<number>(24).fill(0);
  const weekdays = Array<number>(7).fill(0);
  const langs: Record<LyricsLang, number> = { ja: 0, zh: 0, other: 0, none: 0 };
  const days = new Set<string>();
  const allDays = new Set<string>();
  let count = 0;
  let seconds = 0;
  let prev = 0;

  for (const p of plays) {
    const t = byId.get(p.trackId);
    if (!t) continue;
    allDays.add(dayKey(p.at));
    const len = t.duration || 0;
    if (p.at >= start - span && p.at < start) prev += len;
    if (p.at < start || p.at > end) continue;
    count++;
    seconds += len;
    days.add(dayKey(p.at));
    const d = new Date(p.at);
    hours[d.getHours()]++;
    weekdays[(d.getDay() + 6) % 7]++;
    langs[langOf(t.id)]++;
    bump(tracks, t.id, () => t, len);
    bump(artists, t.artist.toLowerCase(), () => ({ name: t.artist, coverId: t.coverId }), len);
    const artist = t.albumArtist || t.artist;
    bump(albums, albumKey(t.album, artist), () => ({ key: albumKey(t.album, artist), name: t.album, artist, coverId: t.coverId }), len);
    const a = artists.get(t.artist.toLowerCase())!;
    if (!a.item.coverId && t.coverId) a.item.coverId = t.coverId;
  }

  let firstListens = 0;
  for (const [id, at] of firstPlayOf) if (at >= start && at <= end && tracks.has(id)) firstListens++;

  let streak = 0;
  let day = now;
  if (!allDays.has(dayKey(day))) day -= DAY;
  while (allDays.has(dayKey(day))) {
    streak++;
    day -= DAY;
  }

  return {
    start,
    end,
    plays: count,
    seconds,
    prevSeconds: period === 'all' ? null : prev,
    songs: tracks.size,
    artists: artists.size,
    firstListens,
    activeDays: days.size,
    topTracks: rank(tracks, top),
    topArtists: rank(artists, top),
    topAlbums: rank(albums, top),
    hours,
    weekdays,
    langs,
    streak,
  };
}

/** Percent change from `prev` to `cur`, rounded; null when there is nothing to compare with. */
export function change(cur: number, prev: number | null): number | null {
  if (prev == null || prev <= 0) return null;
  return Math.round(((cur - prev) / prev) * 100);
}
