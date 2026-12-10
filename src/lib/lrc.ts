// LRC synced lyrics: parsing, and matching a .lrc file to a song in the library.
import { normalize } from './text';

export interface SyncedLine {
  /** Seconds from the start of the song. */
  t: number;
  /** '' marks an instrumental gap. */
  text: string;
}

export interface ParsedLrc {
  lines: SyncedLine[];
  /** Lyrics without timestamps, for the plain view. */
  text: string;
  meta: { ti?: string; ar?: string; al?: string };
}

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const LEADING_TIMES = /^\s*((?:\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]\s*)+)(.*)$/;
const ID_TAG = /^\s*\[([a-z#]+)\s*:([^\]]*)\]\s*$/i;
const WORD_TIME = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

export function hasTimestamps(text: string): boolean {
  return /(^|\n)\s*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(text.replace(/\r\n?/g, '\n'));
}

function seconds(min: string, sec: string, frac = ''): number {
  const f = frac ? Number(frac) / 10 ** frac.length : 0;
  return Number(min) * 60 + Number(sec) + f;
}

export function parseLrc(raw: string): ParsedLrc {
  const meta: ParsedLrc['meta'] = {};
  let offset = 0;
  const lines: SyncedLine[] = [];
  const plain: string[] = [];
  for (const rawLine of raw.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n')) {
    const id = ID_TAG.exec(rawLine);
    if (id && !/^\d+$/.test(id[1])) {
      const key = id[1].toLowerCase();
      const value = id[2].trim();
      if (key === 'offset') offset = Number(value) / 1000 || 0;
      else if (key === 'ti' || key === 'ar' || key === 'al') meta[key] = value;
      continue;
    }
    const m = LEADING_TIMES.exec(rawLine);
    if (m) {
      const text = m[2].replace(WORD_TIME, '').replace(/\s+/g, ' ').trim();
      for (const t of m[1].matchAll(TIME_TAG)) lines.push({ t: seconds(t[1], t[2], t[3]), text });
      plain.push(text);
    } else if (rawLine.trim()) {
      plain.push(rawLine.replace(WORD_TIME, '').trim());
    }
  }
  // [offset:+500] means the lyrics come 0.5s sooner.
  for (const l of lines) l.t = Math.max(0, l.t - offset);
  lines.sort((a, b) => a.t - b.t); // stable: equal times keep file order
  const text = plain
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { lines, text, meta };
}

/** Index of the line being sung at `time` (seconds), or -1 before the first line. */
export function currentLine(lines: SyncedLine[], time: number, lead = 0.15): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= time + lead) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/**
 * Where to start playing when a lyric line is tapped: a little before its timestamp, because
 * LRC times mark the first sung syllable and seeking in compressed audio can land slightly late.
 * Never earlier than the previous line's start.
 */
export function seekTimeForLine(lines: SyncedLine[], index: number, lead = 0.4): number {
  const t = lines[index]?.t ?? 0;
  const floor = index > 0 ? lines[index - 1].t : 0;
  return Math.max(0, floor, t - lead);
}

export interface MatchCandidate {
  id: string;
  title: string;
  artist: string;
  /** Normalized original file name without extension, when known. */
  srcName?: string;
}

/**
 * Find the one song a .lrc file belongs to, or null if none or several fit.
 * Order: same file name in this import → same original file name → [ti]/[ar] tags → "Artist - Title" name.
 */
export function matchLrc(
  lrcBaseName: string,
  meta: ParsedLrc['meta'],
  tracks: MatchCandidate[],
  sameImport: Map<string, string>,
): string | null {
  const name = normalize(lrcBaseName);
  const inBatch = sameImport.get(name);
  if (inBatch) return inBatch;

  const unique = (list: MatchCandidate[]) => (list.length === 1 ? list[0].id : null);

  const bySource = tracks.filter((t) => t.srcName && t.srcName === name);
  if (bySource.length) return unique(bySource);

  const titleIs = (t: MatchCandidate, title: string) => normalize(t.title) === normalize(title);
  const artistIs = (t: MatchCandidate, artist: string) => normalize(t.artist).includes(normalize(artist));

  if (meta.ti) {
    const byTitle = tracks.filter((t) => titleIs(t, meta.ti!));
    const narrowed = meta.ar ? byTitle.filter((t) => artistIs(t, meta.ar!)) : byTitle;
    const hit = unique(narrowed.length ? narrowed : byTitle);
    if (hit) return hit;
  }

  // "Artist - Title", optionally with a leading track number: "03 - Artist - Title" / "03. Title"
  const stripped = lrcBaseName.replace(/^\s*\d{1,3}\s*[-.)]?\s*/, '');
  const dash = stripped.split(/\s+-\s+/);
  if (dash.length >= 2) {
    const artist = dash[0];
    const title = dash.slice(1).join(' - ');
    const hit = unique(tracks.filter((t) => titleIs(t, title) && artistIs(t, artist)));
    if (hit) return hit;
  }
  return unique(tracks.filter((t) => titleIs(t, stripped)));
}
