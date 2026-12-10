// Online lyrics lookup via LRCLIB (https://lrclib.net) — free, no account, allows browser requests.
// Only used when the user taps "Search online"; sends the search words and nothing else.
import { parseLrc } from './lrc';
import type { LyricsData } from './lyrics';

const API = 'https://lrclib.net/api';

export interface LrclibHit {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number; // seconds
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

export interface SongInfo {
  title: string;
  artist: string;
  duration: number;
}

/** Usable hits, best first: has lyrics, synced before plain, closest duration. */
export function rankHits(hits: LrclibHit[], song?: SongInfo): LrclibHit[] {
  const usable = hits.filter((h) => h.syncedLyrics?.trim() || h.plainLyrics?.trim() || h.instrumental);
  const score = (h: LrclibHit) => {
    const off = song?.duration ? Math.abs(h.duration - song.duration) : 0;
    return (h.syncedLyrics?.trim() ? 0 : 1000) + (h.instrumental ? 2000 : 0) + Math.min(off, 600);
  };
  return usable
    .map((h, i) => ({ h, i, s: score(h) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.h);
}

export function hitToLyrics(hit: LrclibHit): LyricsData | null {
  if (hit.syncedLyrics?.trim()) {
    const lrc = parseLrc(hit.syncedLyrics);
    if (lrc.lines.some((l) => l.text)) {
      return { text: hit.plainLyrics?.trim() || lrc.text, synced: lrc.lines };
    }
  }
  const plain = hit.plainLyrics?.replace(/\r\n?/g, '\n').trim();
  if (plain) return { text: plain };
  if (hit.instrumental) return { text: '♪ Instrumental ♪' };
  return null;
}

export async function searchLrclib(query: string, signal?: AbortSignal): Promise<LrclibHit[]> {
  const q = query.trim();
  if (!q) return [];
  let res: Response;
  try {
    res = await fetch(`${API}/search?q=${encodeURIComponent(q)}`, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new Error(navigator.onLine ? "Couldn't reach the lyrics service" : "You're offline");
  }
  if (!res.ok) throw new Error(`Lyrics service answered ${res.status}`);
  const data = (await res.json()) as unknown;
  return Array.isArray(data) ? (data as LrclibHit[]) : [];
}

/** Search words for a song: title plus artist, without "Unknown Artist" noise. */
export function defaultQuery(song: { title: string; artist: string }): string {
  const artist = /^unknown artist$/i.test(song.artist) ? '' : song.artist;
  return `${song.title} ${artist}`.trim();
}
