// Album search for the Playlist Maker: a show, game or album name → albums → their tracks.
// QQ Music, Deezer and Apple are asked together. They rarely have game soundtracks (a search for
// Zelda gives covers), so MusicBrainz, a free music database, is asked for soundtracks separately:
// it is slow and often busy, and must never hold up the others.
import { cached, deezer, fromItunes, fromQqSong, storeFor, type DzTrack, type ItTrack } from './musicInfo';
import { qqAlbumSongs, qqSearchAlbums } from './qqMusic';
import { simplify } from './songMatch';
import { normalize } from './text';

export interface WebAlbum {
  source: 'QQ Music' | 'Deezer' | 'Apple' | 'MusicBrainz';
  id: string;
  title: string;
  artist: string;
  tracks?: number;
  year?: string;
  cover?: string;
  /** The iTunes store it was found in. */
  store?: string;
}

// ---------- ranking ----------
const SOUNDTRACK = /original\b.{0,30}\b(?:soundtrack|score)|soundtrack from|music from the|\bo\.?s\.?t\b|サウンド\s*・?\s*トラック|原声|原聲/i;
/** Signs of a cover, remix or spoken album. */
const NOT_THE_ALBUM = [
  'cover', 'covers', 'tribute', 'remix', 'remixes', 'remixed', 'nightcore', 'lofi', 'lo-fi', 'piano', 'violin', 'guitar', 'mandolin', 'music box', 'karaoke', 'lullaby', 'renditions',
  '8-bit', '8 bit', 'orchestrated', 'metal version', 'trap', 'rap', 'inspired by', '钢琴', '鋼琴', '翻唱', '有声', '有聲', '广播剧', '廣播劇', '多人', '伴奏',
];

const words = (s: string) => ` ${s.toLowerCase().replace(/[()[\]（）【】"“”『』「」:：,.!?~]/g, ' ').replace(/\s+/g, ' ')} `;
const flat = (s: string) => normalize(simplify(s));

/** Signs in the title that it isn't the real album, unless the user typed them. */
function offKey(a: WebAlbum, query: string): boolean {
  const [t, q] = [words(`${a.title} ${a.artist}`), words(query)];
  return NOT_THE_ALBUM.some((w) => {
    const has = /[a-z]/.test(w) ? (s: string) => s.includes(` ${w} `) : (s: string) => s.includes(w);
    return has(t) && !has(q);
  });
}

/** Looks like the official soundtrack of something: says so, and isn't a single or a cover album. */
export function isSoundtrack(a: WebAlbum, query = ''): boolean {
  return SOUNDTRACK.test(a.title) && (a.tracks ?? 99) > 2 && !offKey(a, query);
}

/** The very album typed, as "1989" or "1989 Taylor Swift", and not a single or a cover of it. */
export function isExact(a: WebAlbum, query: string): boolean {
  const q = flat(query);
  const named = [a.title, `${a.title} ${a.artist}`, `${a.artist} ${a.title}`].some((n) => flat(n) === q);
  return named && (a.tracks ?? 99) > 2 && !offKey(a, query);
}

/** Official soundtracks first, then close title matches; covers and singles last. Each album once. */
export function rankAlbums(query: string, lists: WebAlbum[][]): WebAlbum[] {
  const q = flat(query);
  const score = (a: WebAlbum) => {
    return (isSoundtrack(a, query) ? 4 : 0) + (isExact(a, query) ? 3 : flat(a.title).includes(q) ? 1 : 0) - (offKey(a, query) ? 5 : 0) - ((a.tracks ?? 99) <= 2 ? 2 : 0);
  };
  const seen = new Set<string>();
  return lists
    .flat()
    .map((a, i) => ({ a, i, s: score(a) }))
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .map((x) => x.a)
    .filter((a) => {
      // Soundtracks are credited differently everywhere, so their title is enough.
      const k = isSoundtrack(a, query) ? flat(a.title) : `${flat(a.title)}|${flat(a.artist)}`;
      return !seen.has(k) && !!seen.add(k);
    });
}

// ---------- search ----------
interface ItAlbum { collectionId: number; collectionName: string; artistName: string; trackCount?: number; releaseDate?: string; artworkUrl100?: string }
interface DzFoundAlbum { id: number; title: string; nb_tracks?: number; cover_medium?: string; artist: { name: string } }

async function appleAlbums(q: string): Promise<WebAlbum[]> {
  const store = storeFor(q);
  const r = await fetch(`https://itunes.apple.com/search?${new URLSearchParams({ term: q, entity: 'album', limit: '12', country: store })}`);
  if (!r.ok) throw new Error(`iTunes ${r.status}`);
  return (((await r.json()) as { results?: ItAlbum[] }).results ?? []).map((a) => ({
    source: 'Apple', id: String(a.collectionId), title: a.collectionName, artist: a.artistName, tracks: a.trackCount,
    year: a.releaseDate?.slice(0, 4), cover: a.artworkUrl100?.replace('100x100', '300x300'), store,
  }));
}

async function deezerAlbums(q: string): Promise<WebAlbum[]> {
  const r = await deezer<{ data: DzFoundAlbum[] }>('/search/album', { q, limit: 12 });
  return r.data.map((a) => ({ source: 'Deezer', id: String(a.id), title: a.title, artist: a.artist.name, tracks: a.nb_tracks, cover: a.cover_medium }));
}

async function qqAlbums(q: string): Promise<WebAlbum[]> {
  return (await qqSearchAlbums(q)).map((a) => ({ source: 'QQ Music', id: a.mid, title: a.title, artist: a.artist, cover: a.cover }));
}

/** Albums by name from QQ Music, Deezer and Apple; any of them may be down. `found`: a soundtrack or the album itself is among them. */
export function searchAlbums(query: string): Promise<{ albums: WebAlbum[]; found: boolean }> {
  const q = query.trim();
  return cached(`albums:${q.toLowerCase()}`, async () => {
    const answers = await Promise.allSettled([qqAlbums(q), deezerAlbums(q), appleAlbums(q)]);
    const lists = answers.flatMap((f) => (f.status === 'fulfilled' ? [f.value] : []));
    if (!lists.length) throw (answers[0] as PromiseRejectedResult).reason;
    const albums = rankAlbums(q, lists).slice(0, 15);
    return { albums, found: albums.some((a) => isSoundtrack(a, q) || isExact(a, q)) };
  });
}

// ---------- MusicBrainz ----------
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let mbQueue: Promise<unknown> = Promise.resolve();

/** One request at a time, over a second apart, as MusicBrainz asks. Its servers are often overloaded (503) for seconds at a time, so keep asking for about 25 seconds. */
function musicBrainz<T>(path: string): Promise<T> {
  const run = async () => {
    for (let tries = 0; ; tries++) {
      const r = await fetch(`https://musicbrainz.org/ws/2/${path}`);
      if (r.ok) {
        const data = (await r.json()) as T;
        await wait(1100);
        return data;
      }
      if (r.status !== 503 || tries === 7) throw new Error(r.status === 503 ? 'MusicBrainz is busy' : `MusicBrainz ${r.status}`);
      await wait(Math.min(2000 + 1000 * tries, 4000));
    }
  };
  const p = mbQueue.then(run, run);
  mbQueue = p.catch(() => undefined);
  return p;
}

interface MbCredit { name: string }
interface MbRelease { id: string; title: string; date?: string; 'track-count'?: number; 'artist-credit'?: MbCredit[] }

/** Every typed word must be in the title; a word in Chinese or Japanese as a phrase. */
export function mbQuery(q: string): string {
  const terms = q.split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => `"${w}"`);
  return `release:(${terms.join(' AND ')}) AND secondarytype:soundtrack`;
}

/** Soundtracks MusicBrainz knows by this name, one edition each. */
export function searchSoundtracks(query: string): Promise<WebAlbum[]> {
  const q = query.trim();
  return cached(`mb:${q.toLowerCase()}`, async () => {
    const r = await musicBrainz<{ releases?: MbRelease[] }>(`release?${new URLSearchParams({ query: mbQuery(q), fmt: 'json', limit: '40' })}`);
    const all = (r.releases ?? []).map((a): WebAlbum => ({
      source: 'MusicBrainz', id: a.id, title: a.title, artist: a['artist-credit']?.[0]?.name ?? '', tracks: a['track-count'],
      year: a.date?.slice(0, 4) || undefined, cover: `https://coverartarchive.org/release/${a.id}/front-250`,
    }));
    return rankAlbums(q, [all]).slice(0, 15);
  });
}

// ---------- tracks ----------
/** MusicBrainz tracks are numbered below this, clear of the Deezer, Apple and QQ Music ids. */
const MB_TRACK_BASE = 1e15;

interface MbTrack { id: string; title: string; length?: number | null; 'artist-credit'?: MbCredit[] }

/** An album's songs in album order. */
export function albumSongs(a: WebAlbum): Promise<DzTrack[]> {
  return cached(`as:${a.source}:${a.id}`, async () => {
    const inAlbum = (t: DzTrack): DzTrack => ({
      ...t,
      album: { id: 0, title: a.title, cover_medium: a.cover },
      // Soundtrack files are often tagged with the album's artist instead of the song's.
      ...(a.artist && a.artist !== t.artist.name ? { aka: [a.artist] } : {}),
    });
    if (a.source === 'QQ Music') return (await qqAlbumSongs(a.id)).map((s) => inAlbum(fromQqSong(s)));
    if (a.source === 'Deezer') return (await deezer<{ data: DzTrack[] }>(`/album/${a.id}/tracks`, { limit: 500 })).data.map(inAlbum);
    if (a.source === 'Apple') {
      const r = await fetch(`https://itunes.apple.com/lookup?${new URLSearchParams({ id: a.id, entity: 'song', limit: '200', country: a.store ?? 'US' })}`);
      if (!r.ok) throw new Error(`iTunes ${r.status}`);
      return ((await r.json()) as { results: (ItTrack & { wrapperType: string })[] }).results.filter((t) => t.wrapperType === 'track').map((t) => inAlbum(fromItunes(t)));
    }
    const r = await musicBrainz<{ media?: { tracks?: MbTrack[] }[] }>(`release/${a.id}?inc=recordings+artist-credits&fmt=json`);
    return (r.media ?? []).flatMap((m) => m.tracks ?? []).map((t) => inAlbum({
      id: -(MB_TRACK_BASE + parseInt(t.id.replace(/-/g, '').slice(0, 12), 16)),
      title: t.title,
      duration: Math.round((t.length ?? 0) / 1000),
      artist: { id: 0, name: t['artist-credit']?.[0]?.name ?? a.artist },
      album: { id: 0, title: a.title },
    }));
  });
}
