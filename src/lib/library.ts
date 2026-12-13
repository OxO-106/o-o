// Derived views over the track list (albums, artists, search). Pure.
import { albumKey, normalize, sortName } from './text';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  albumArtist: string;
  trackNo: number;
  discNo: number;
  year: number;
  duration: number;
  size: number;
  ext: string;
  fileName: string;
  coverId: string;
  dupKey: string;
  addedAt: number;
  liked: number; // 0 | 1 (indexable)
  likedAt: number;
  playCount: number;
  lastPlayedAt: number;
  /** Original file name without extension, normalized; used to match .lrc files later. */
  srcName?: string;
  /** Show Cantonese readings for this song's Chinese lyrics. Off unless turned on (not every Chinese song is Cantonese). */
  cantonese?: boolean;
  /** Integrated loudness in LUFS, from ReplayGain tags or measured on first play (for "Even out volume"). */
  loudness?: number;
  /** Sample peak, linear (1 = full scale), measured together with `loudness`. */
  peak?: number;
}

export interface Album {
  key: string;
  name: string;
  artist: string;
  year: number;
  coverId: string;
  tracks: Track[];
  addedAt: number;
}

export interface Artist {
  name: string;
  coverId: string;
  tracks: Track[];
  albums: Album[];
}

export const UNKNOWN_ARTIST = 'Unknown Artist';
export const UNKNOWN_ALBUM = 'Unknown Album';

function byDiscTrack(a: Track, b: Track) {
  return a.discNo - b.discNo || a.trackNo - b.trackNo || sortName(a.title).localeCompare(sortName(b.title));
}

export function byTitle(a: Track, b: Track) {
  return sortName(a.title).localeCompare(sortName(b.title));
}

export function groupAlbums(tracks: Track[]): Album[] {
  const map = new Map<string, Album>();
  for (const t of tracks) {
    const artist = t.albumArtist || t.artist;
    const key = albumKey(t.album, artist);
    let a = map.get(key);
    if (!a) {
      a = { key, name: t.album, artist, year: t.year, coverId: t.coverId, tracks: [], addedAt: t.addedAt };
      map.set(key, a);
    }
    a.tracks.push(t);
    if (!a.coverId && t.coverId) a.coverId = t.coverId;
    if (!a.year && t.year) a.year = t.year;
    a.addedAt = Math.max(a.addedAt, t.addedAt);
  }
  const albums = [...map.values()];
  for (const a of albums) a.tracks.sort(byDiscTrack);
  return albums.sort((x, y) => sortName(x.name).localeCompare(sortName(y.name)));
}

export function groupArtists(tracks: Track[], albums: Album[]): Artist[] {
  const map = new Map<string, Artist>();
  const get = (name: string) => {
    const k = normalize(name);
    let a = map.get(k);
    if (!a) {
      a = { name, coverId: '', tracks: [], albums: [] };
      map.set(k, a);
    }
    return a;
  };
  for (const t of tracks) {
    const a = get(t.artist);
    a.tracks.push(t);
    if (!a.coverId && t.coverId) a.coverId = t.coverId;
  }
  for (const al of albums) {
    const a = get(al.artist);
    a.albums.push(al);
    if (!a.coverId && al.coverId) a.coverId = al.coverId;
  }
  const artists = [...map.values()];
  for (const a of artists) {
    a.tracks.sort(byTitle);
    a.albums.sort((x, y) => (y.year || 0) - (x.year || 0));
  }
  return artists.sort((x, y) => sortName(x.name).localeCompare(sortName(y.name)));
}

export interface SearchResult {
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
}

/** Every query word must appear somewhere in the item's text. */
export function search(q: string, tracks: Track[], albums: Album[], artists: Artist[], limit = 50): SearchResult {
  const words = normalize(q).split(' ').filter(Boolean);
  if (!words.length) return { tracks: [], albums: [], artists: [] };
  const hit = (text: string) => words.every((w) => text.includes(w));
  const score = (name: string) => {
    const n = normalize(name);
    const full = words.join(' ');
    return n === full ? 0 : n.startsWith(full) ? 1 : 2;
  };
  const rank = <T,>(items: T[], name: (x: T) => string, text: (x: T) => string) =>
    items
      .filter((x) => hit(text(x)))
      .sort((a, b) => score(name(a)) - score(name(b)) || sortName(name(a)).localeCompare(sortName(name(b))))
      .slice(0, limit);
  return {
    tracks: rank(tracks, (t) => t.title, (t) => normalize(`${t.title} ${t.artist} ${t.album} ${t.albumArtist}`)),
    albums: rank(albums, (a) => a.name, (a) => normalize(`${a.name} ${a.artist}`)),
    artists: rank(artists, (a) => a.name, (a) => normalize(a.name)),
  };
}
