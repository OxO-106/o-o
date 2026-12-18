// Finding a song from the web (a title and artist) among the user's own tracks.
// Loose on purpose: brackets ("(Remastered)", "(with X)") and featured artists are ignored,
// Traditional and Simplified Chinese count as the same, and a singer can go by several names
// (Jay Chou / 周杰倫), so a song is looked up under each name it is known by.
import TS from 'opencc-js/dict/TSCharacters';
import type { Track } from './library';
import { normalize } from './text';

/** Traditional → Simplified, one character at a time ("trad simp|trad simp|…"). */
const toSimp = new Map<string, string>();
for (const pair of (TS as string).split('|')) {
  const [t, s] = pair.split(' ');
  if (t && s && [...t].length === 1) toSimp.set(t, [...s][0]);
}

export function simplify(s: string): string {
  let out = '';
  for (const ch of s) out += toSimp.get(ch) ?? ch;
  return out;
}

/** Match key for one title and artist: no brackets, lead artist only, one script. */
export function libraryKey(title: string, artist: string): string {
  const t = normalize(simplify(title.replace(/\s*[([（【].*?[)\]）】]/g, '')));
  const a = normalize(simplify(artist.split(/\s+(?:feat\.?|featuring|ft\.?|&|with|x)\s+|[,、/&＆]/i)[0]));
  return `${t}|${a}`;
}

export interface SongRef {
  title: string;
  artist: string;
  /** Other names the artist goes by. */
  aka?: string[];
}

export type LibraryIndex = Map<string, Track>;

/** Index the library by every key a track can be found under (its artist and its album artist). */
export function indexLibrary(tracks: Track[]): LibraryIndex {
  const m: LibraryIndex = new Map();
  for (const t of tracks) {
    for (const a of [t.artist, t.albumArtist]) {
      if (!a) continue;
      const k = libraryKey(t.title, a);
      if (!m.has(k)) m.set(k, t);
    }
  }
  return m;
}

export function findInLibrary(index: LibraryIndex, s: SongRef): Track | undefined {
  for (const a of [s.artist, ...(s.aka ?? [])]) {
    const t = index.get(libraryKey(s.title, a));
    if (t) return t;
  }
  return undefined;
}
