// Song and artist facts from the open web, used by Charts and the Playlist Maker:
// - Deezer's public API (no account) for the genre list, albums, and whatever QQ Music lacks.
//   It doesn't allow cross-origin fetch, but it does offer JSONP, so requests go through a <script> tag.
// - QQ Music (qqMusic.ts), asked first for singers, their songs and most genres, also JSONP.
// - Apple's iTunes Search (no account, allows fetch) for the order of a singer's most popular songs.
// - Wikipedia's REST summary for a short artist bio.
// Only names typed or tapped by the user are sent.

import { jsonp as jsonpUrl } from './jsonp';
import { QQ_GENRES, WESTERN_GENRES, genreLabel, qqGenreSingers, qqSearchSingers, qqTopSongs, rankAcross, type QqGenre, type QqSinger, type QqSong } from './qqMusic';
import { simplify } from './songMatch';

const DEEZER = 'https://api.deezer.com';

export interface DzArtist {
  /** Deezer's id, or minus the QQ Music id for a singer from there. */
  id: number;
  name: string;
  picture_medium?: string;
  picture_big?: string;
  nb_fan?: number;
  nb_album?: number;
}

export interface DzTrack {
  id: number;
  title: string;
  title_short?: string;
  duration: number;
  rank?: number;
  explicit_lyrics?: boolean;
  artist: { id: number; name: string; picture_medium?: string };
  album: { id: number; title: string; cover_medium?: string; cover_big?: string };
  /** Other names the artist goes by (Jay Chou / 周杰倫), when known. */
  aka?: string[];
}

export interface DzAlbum {
  id: number;
  title: string;
  release_date?: string;
  label?: string;
  nb_tracks?: number;
  cover_medium?: string;
  genres?: { data: { name: string }[] };
}

export interface DzGenre {
  id: number;
  name: string;
}

export async function deezer<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
  const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), output: 'jsonp' });
  for (let tries = 0; ; tries++) {
    const data = await jsonpUrl<T & { error?: { message?: string; code?: number } }>((cb) => `${DEEZER}${path}?${q}&callback=${cb}`);
    const error = data && typeof data === 'object' && 'error' in data ? data.error : undefined;
    if (!error) return data;
    // Deezer answers 50 requests per 5 seconds; code 4 means wait for the next window.
    if (error.code !== 4 || tries === 3) throw new Error(error.message || 'Deezer error');
    await new Promise((done) => setTimeout(done, 2000));
  }
}

const memo = new Map<string, Promise<unknown>>();
export function cached<T>(key: string, make: () => Promise<T>): Promise<T> {
  let p = memo.get(key) as Promise<T> | undefined;
  if (!p) {
    p = make();
    p.catch(() => memo.delete(key));
    memo.set(key, p);
  }
  return p;
}

// ---------- genres ----------
export function genres(): Promise<DzGenre[]> {
  return cached('genres', async () => (await deezer<{ data: DzGenre[] }>('/genre')).data.filter((g) => g.id !== 0));
}

/** Common ways to name a genre, mapped to Deezer's genre names. */
const ALIASES: Record<string, string> = {
  'hip hop': 'Rap/Hip Hop', hiphop: 'Rap/Hip Hop', rap: 'Rap/Hip Hop', trap: 'Rap/Hip Hop',
  'r b': 'R&B', rnb: 'R&B', 'r and b': 'R&B', 'rhythm and blues': 'R&B',
  edm: 'Dance', house: 'Dance', techno: 'Electro', electronic: 'Electro', electronica: 'Electro',
  indie: 'Alternative', 'alt rock': 'Alternative', 'indie rock': 'Alternative', punk: 'Rock', grunge: 'Rock',
  'heavy metal': 'Metal', soul: 'Soul & Funk', funk: 'Soul & Funk', motown: 'Soul & Funk',
  latin: 'Latin Music', reggaeton: 'Reggaeton', 'k pop': 'Asian Music', kpop: 'Asian Music', 'j pop': 'Asian Music', jpop: 'Asian Music',
  'c pop': 'Asian Music', cpop: 'Asian Music', mandopop: 'Asian Music', cantopop: 'Asian Music', bollywood: 'Indian Music',
  afrobeats: 'African Music', afrobeat: 'African Music', 'gospel': 'Christian', worship: 'Christian', soundtrack: 'Films/Games',
  'film score': 'Films/Games', ost: 'Films/Games', classical: 'Classical', orchestral: 'Classical', 'country music': 'Country',
  bossa: 'Brazilian Music', 'bossa nova': 'Brazilian Music', mpb: 'Brazilian Music', samba: 'Brazilian Music',
  流行: 'Pop', 摇滚: 'Rock', 说唱: 'Rap/Hip Hop', 嘻哈: 'Rap/Hip Hop', 爵士: 'Jazz', 古典: 'Classical', 民谣: 'Folk',
  电子: 'Electro', 舞曲: 'Dance', 乡村: 'Country', 金属: 'Metal', 蓝调: 'Blues', 布鲁斯: 'Blues', 灵魂乐: 'Soul & Funk',
  雷鬼: 'Reggae', 拉丁: 'Latin Music', 华语: 'Asian Music', 韩流: 'Asian Music', 日系: 'Asian Music', 原声: 'Films/Games', 另类: 'Alternative', 独立: 'Alternative',
};

function key(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** The Deezer genre a typed genre names, if any. */
export function matchGenre(input: string, list: DzGenre[]): DzGenre | undefined {
  const k = key(input);
  if (!k) return undefined;
  const byName = (n: string) => list.find((g) => key(g.name) === key(n));
  return (
    byName(input) ??
    (ALIASES[k] ? byName(ALIASES[k]) : undefined) ??
    (ALIASES[k.replace(/ /g, '')] ? byName(ALIASES[k.replace(/ /g, '')]) : undefined) ??
    list.find((g) => key(g.name).split(' ').includes(k))
  );
}

/** The QQ Music genre a typed genre names, if any (Traditional or Simplified, "C-pop", "华语", …). */
export function matchQqGenre(input: string): QqGenre | undefined {
  const flat = (x: string) => key(simplify(x)).replace(/ /g, '');
  const k = flat(input);
  return k ? QQ_GENRES.find((g) => flat(g.en) === k || flat(g.zh) === k || g.aliases.includes(k)) : undefined;
}

/**
 * What to search playlists for, per Deezer genre. Deezer's own list of a genre's artists is no use
 * (it's the same for every genre), and people don't name playlists "Films/Games".
 */
const PLAYLIST_WORDS: Record<string, string> = {
  Reggaeton: 'Reggaeton hits', Dance: 'Dance hits', Alternative: 'Alternative rock', Christian: 'Christian worship',
  Reggae: 'Reggae classics', Salsa: 'Salsa hits', 'Films/Games': 'Film scores', 'Soul & Funk': 'Soul funk',
  'African Music': 'Afrobeats', 'Asian Music': 'Asian pop', 'Brazilian Music': 'MPB', 'Indian Music': 'Bollywood',
  Kids: 'Nursery rhymes', Cumbia: 'Cumbias', 'Latin Music': 'Latin hits',
};

/** The genre buttons, in order. Any other genre can still be typed. */
export const GENRE_BUTTONS: string[] = [
  ...QQ_GENRES.filter((g) => g.en !== 'K-pop').map(genreLabel),
  'Pop', 'Rap/Hip Hop', 'Rock', 'Dance', 'R&B', 'Alternative', 'Electro', 'Folk', 'Country', 'Classical', 'Films/Games', 'Metal',
];

/** The playlist search for a genre as typed or tapped: "indie" and "Alternative" both give "Alternative rock". */
export function playlistWords(input: string, list: DzGenre[]): string {
  const g = matchGenre(input, list);
  return g ? PLAYLIST_WORDS[g.name] ?? g.name : input;
}

export interface GenreArtists {
  /** How the artists were found: a genre of QQ Music, or playlists that match. */
  via: { kind: 'genre'; name: string; source: Source } | { kind: 'playlists'; count: number; source: Source };
  artists: DzArtist[];
}

/** The Western genre of QQ Music's a typed genre names ("hip hop", "爵士"), if any. */
export function matchWesternGenre(input: string): QqGenre | undefined {
  const g = matchGenre(input, WESTERN_GENRES.map((w, id) => ({ id, name: w.en })));
  return g && WESTERN_GENRES[g.id];
}

export type Source = 'Deezer' | 'QQ Music';

/** The most popular artists of a genre, best first. */
export function artistsForGenre(input: string): Promise<GenreArtists> {
  return cached(`ga:${key(input)}`, async () => {
    const known = matchQqGenre(input) ?? matchWesternGenre(input);
    if (known) {
      try {
        const { singers, playlists } = await qqGenreSingers(known);
        if (singers.length) {
          return {
            via: playlists ? { kind: 'playlists', count: playlists, source: 'QQ Music' } : { kind: 'genre', name: genreLabel(known), source: 'QQ Music' },
            artists: singers.map(fromQqSinger),
          };
        }
      } catch {
        /* QQ Music down: Deezer playlists by that name */
      }
    }
    // Everything else (Metal, shoegaze, city pop…): who appears in the most of the top matching playlists.
    const words = known?.en ?? playlistWords(input, await genres().catch(() => []));
    const pls = (await deezer<{ data: { id: number; nb_tracks: number }[] }>('/search/playlist', { q: words, limit: 12 })).data
      .filter((p) => p.nb_tracks >= 10)
      .slice(0, 6);
    const lists = await Promise.allSettled(pls.map((p) => deezer<{ data: DzTrack[] }>(`/playlist/${p.id}/tracks`, { limit: 100 })));
    if (pls.length && lists.every((l) => l.status === 'rejected')) throw (lists[0] as PromiseRejectedResult).reason;
    const artists = rankAcross(lists.flatMap((l) => (l.status === 'fulfilled' ? [l.value.data.map((t) => t.artist)] : [])))
      .filter((a) => !/^(various artists|multi-interprètes)$/i.test(a.name))
      .slice(0, 24)
      .map(({ id, name, picture_medium }) => ({ id, name, picture_medium }));
    return { via: { kind: 'playlists', count: pls.length, source: 'Deezer' }, artists };
  });
}

// ---------- artists ----------
export function artist(id: number): Promise<DzArtist> {
  if (id < 0) return qqArtist(-id);
  return cached(`a:${id}`, () => deezer<DzArtist>(`/artist/${id}`));
}

export function searchArtists(name: string, limit = 6): Promise<DzArtist[]> {
  return cached(`sa:${key(name)}:${limit}`, async () => (await deezer<{ data: DzArtist[] }>('/search/artist', { q: name, limit })).data);
}

/**
 * Singers matching a typed name, from QQ Music and Deezer together, QQ Music's answer first.
 * Either source may be down.
 */
export function searchSingers(name: string, limit = 8): Promise<DzArtist[]> {
  return cached(`ss:${key(name)}:${limit}`, async () => {
    const [dz, qq] = await Promise.allSettled([searchArtists(name, limit), qqSingers(name)]);
    if (dz.status === 'rejected' && qq.status === 'rejected') throw dz.reason;
    return mergeSingers(dz.status === 'fulfilled' ? dz.value : [], qq.status === 'fulfilled' ? qq.value : []).slice(0, limit);
  });
}

/**
 * One list of singers, each once: QQ Music's best answer (周杰伦 for "Jay Chou") and any other
 * Chinese ones, then Deezer's, then QQ Music's long shots (tribute bands, near names).
 */
export function mergeSingers(dz: DzArtist[], qq: DzArtist[]): DzArtist[] {
  const lead = qq.filter((a, i) => i === 0 || isChinese(a.name));
  const seen = new Set<string>();
  return [...lead, ...dz, ...qq].filter((a) => {
    const k = key(simplify(a.name)) || String(a.id);
    // Two singers on the same service can share a name; the same name on both is one person.
    const other = `${a.id < 0 ? 'dz' : 'qq'}:${k}`;
    if (seen.has(other) || seen.has(`id:${a.id}`)) return false;
    seen.add(`${a.id < 0 ? 'qq' : 'dz'}:${k}`).add(`id:${a.id}`);
    return true;
  });
}

/** The artist Deezer knows by this name (exact match preferred, then the most-followed result). */
export async function findArtist(name: string): Promise<DzArtist | undefined> {
  const hits = await searchArtists(name);
  return hits.find((a) => key(a.name) === key(name)) ?? hits[0];
}

/** Drop "(Remastered 2011)", "- Live", "feat. …" so one song isn't offered twice. */
export function songKey(title: string): string {
  return key(
    title
      .replace(/\s*[([](?:[^)\]]*(?:remaster|live|version|edit|mix|mono|stereo|feat|ft\.|with|acoustic|demo|deluxe|anniversary|explicit|clean)[^)\]]*)[)\]]/gi, '')
      .replace(/\s+-\s+.*(?:remaster|live|version|edit|mix|mono|stereo|acoustic|demo).*$/i, ''),
  );
}

export function dedupeSongs(tracks: DzTrack[]): DzTrack[] {
  const seen = new Set<string>();
  return tracks.filter((t) => {
    const k = songKey(t.title);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Deezer's own ranking of an artist's songs (plays by Deezer listeners), one version each. */
function deezerTop(artistId: number): Promise<DzTrack[]> {
  return cached(`dztop:${artistId}`, async () => {
    const r = await deezer<{ data: DzTrack[] }>(`/artist/${artistId}/top`, { limit: 100 });
    return dedupeSongs(r.data);
  });
}

/**
 * An artist's most popular songs, one version each, most popular first (up to 100).
 * QQ Music's songs and order come first. For singers it doesn't have, and when it can't
 * be reached, the order comes from Apple's iTunes Search (no key), asked in the store where the
 * singer is most listened to; each song is matched to Deezer for its cover, album and length, or
 * kept with Apple's details when Deezer has no match. Deezer's own ranking fills in after,
 * and is the whole answer when iTunes can't be reached or doesn't know the singer.
 */
export function topSongs(artistId: number, artistName: string): Promise<DzTrack[]> {
  return cached(`top:${artistId}`, async () => {
    if (artistId < 0) {
      try {
        const songs = await qqSongs(-artistId, [artistName]);
        if (songs.length) return songs;
      } catch {
        /* QQ Music down: the same singer on Deezer and Apple */
      }
      const twin = (await searchArtists(artistName).catch(() => [])).find((a) => key(simplify(a.name)) === key(simplify(artistName)));
      return deezerAndApple(twin?.id ?? 0, artistName);
    }
    return deezerAndApple(artistId, artistName);
  });
}

/** Top songs of a Deezer artist, or of a singer Deezer doesn't have (id 0). */
async function deezerAndApple(artistId: number, artistName: string): Promise<DzTrack[]> {
  const dz = artistId ? await deezerTop(artistId) : [];
  let ranked: ItTrack[] = [];
  let it: { artistId: number; artistName: string } | undefined;
  const titles = dz.slice(0, 10).map((t) => t.title);
  let store = storeFor([artistName, ...titles].join(' '));
  try {
    it = await itunesArtist(artistName);
    store = storeFor([artistName, it?.artistName ?? '', ...titles].join(' '));
  } catch {
    /* iTunes down */
  }
  if (artistId) {
    const names = [artistName, it?.artistName].filter((n): n is string => !!n);
    const qq = await qqSongsByName(names, store === 'TW' ? undefined : dz).catch(() => []);
    if (qq.length) return qq;
  }
  try {
    ranked = await itunesTop(artistName, store, it?.artistId);
  } catch {
    /* iTunes down: Deezer's order */
  }
  if (!ranked.length) return dz;

  const byKey = new Map(dz.map((t) => [songKey(t.title), t]));
  const matched = await mapLimit(ranked.slice(0, ITUNES_MATCH), 6, async (it) => {
    const dzHit = byKey.get(songKey(it.trackName)) ?? (artistId ? await findArtistSong(it.trackName, artistId, artistName) : undefined);
    return dzHit ?? fromItunes(it);
  });
  // Every name this singer goes by, so their songs are found in the library under either.
  const names = [...new Set([artistName, it?.artistName].filter((n): n is string => !!n))];
  return dedupeSongs([...matched.filter((t): t is DzTrack => !!t), ...dz])
    .slice(0, 100)
    .map((t) => (t.artist.id === artistId || t.id < 0 ? { ...t, aka: names.filter((n) => n !== t.artist.name) } : t));
}

// ---------- QQ Music ----------
/** QQ Music songs are numbered below this, so they never clash with Deezer (> 0) or Apple (small negative) ids. */
const QQ_SONG_BASE = 1e12;

/** Has Chinese characters and no kana or Hangul. */
function isChinese(s: string): boolean {
  return /[\u4e00-\u9fff]/.test(s) && !/[\u3040-\u30ff\uac00-\ud7af]/.test(s);
}

const qqSeen = new Map<number, DzArtist>();

function fromQqSinger(s: QqSinger): DzArtist {
  const a = { id: -s.id, name: s.name, picture_medium: s.picture, picture_big: s.picture };
  qqSeen.set(s.id, a);
  return a;
}

function qqSingers(name: string): Promise<DzArtist[]> {
  return cached(`qs:${key(name)}`, async () => (await qqSearchSingers(name)).map(fromQqSinger));
}

function qqTop(singerId: number) {
  return cached(`qt:${singerId}`, () => qqTopSongs(singerId));
}

async function qqArtist(singerId: number): Promise<DzArtist> {
  const seen = qqSeen.get(singerId);
  if (seen) return seen;
  const { singer } = await qqTop(singerId);
  if (!singer) throw new Error('Singer not found');
  return fromQqSinger(singer);
}

/** Every name in a QQ Music credit, so a library tagged with any of them matches: "G.E.M. 邓紫棋" is also "G.E.M." and "邓紫棋". */
export function namesIn(name: string): string[] {
  const han = name.match(/[\u4e00-\u9fff]+(?:[·\s]*[\u4e00-\u9fff]+)*/g) ?? [];
  const latin = name.match(/[A-Za-z][A-Za-z0-9.'’ &-]*/g) ?? [];
  const parts = [...han, ...latin].map((p) => p.trim()).filter((p) => p.length > 1);
  return [...new Set([name, ...parts])];
}

/** A QQ Music singer's songs: studio versions, one each, most popular first. */
async function qqSongs(singerId: number, alsoKnownAs: string[]): Promise<DzTrack[]> {
  const { singer, foreignName, songs } = await qqTop(singerId);
  if (!singer) return [];
  const names = [...new Set([...namesIn(singer.name), ...alsoKnownAs, ...(foreignName ? [foreignName] : [])])].filter((n) => n !== singer.name);
  return studioSongs(songs).map((s) => ({ ...fromQqSong(s), aka: names }));
}

export function fromQqSong(s: QqSong): DzTrack {
  return {
    id: -(QQ_SONG_BASE + s.id),
    title: s.title,
    duration: s.duration,
    artist: { id: -s.singer.id, name: s.singer.name },
    album: { id: 0, title: s.album, cover_medium: s.cover },
  };
}

/**
 * The songs of a singer known by these names elsewhere, if QQ Music has them. A Chinese singer
 * is told by name. Anyone else must share a song title with `known` (their songs on Deezer),
 * since unrelated acts can go by one name; Chinese titles are often translated on Deezer, so
 * that check can't be used for Chinese singers.
 */
async function qqSongsByName(names: string[], known?: DzTrack[]): Promise<DzTrack[]> {
  const unique = [...new Set(names)].sort((a, b) => Number(isChinese(b)) - Number(isChinese(a)));
  for (const n of unique) {
    const hits = await qqSingers(n);
    if (known) {
      const titles = new Set(known.map((t) => songKey(t.title)));
      for (const h of hits.slice(0, 2)) {
        const songs = await qqSongs(-h.id, names);
        if (songs.some((t) => titles.has(songKey(t.title)))) return songs;
      }
      continue;
    }
    // A Chinese name must match; for "Eason Chan" trust the first Chinese singer QQ Music offers.
    const chinese = hits.filter((a) => isChinese(a.name));
    const want = key(simplify(n));
    const hit = isChinese(n) ? chinese.find((a) => namesIn(a.name).some((x) => key(simplify(x)) === want)) : chinese[0];
    if (hit) return qqSongs(-hit.id, names);
  }
  return [];
}

/** Drop live cuts, backing tracks and DJ remixes, and keep the first of "空空" / "空空 - 健康版". */
export function studioSongs<T extends Pick<QqSong, 'title'>>(songs: T[]): T[] {
  const seen = new Set<string>();
  return songs.filter((s) => {
    if (NOT_THE_SONG.test(s.title) || /[([（【-][^)\]）】]*(?:\bdj\b|DJ|remix|片段|翻自|试听|纯音乐)/i.test(s.title)) return false;
    const k = songKey(s.title.replace(/\s*(?:[(（]|-\s*)[^()（）]*版\s*[)）]?$/, ''));
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ---------- iTunes Search ----------
const ITUNES = 'https://itunes.apple.com/search';
/** How many iTunes songs to look up on Deezer; the rest of the list is Deezer's own order. */
const ITUNES_MATCH = 40;

export interface ItTrack {
  trackId: number;
  trackName: string;
  artistId: number;
  artistName: string;
  collectionName?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
}

/**
 * The iTunes store whose ranking fits this singer, guessed from the script of their name
 * and song titles: Apple orders results by popularity in that country, so a Mandarin singer
 * asked in the US store gets live cuts and duets instead of their hits.
 */
export function storeFor(text: string): string {
  if (/[\u3040-\u30ff]/.test(text)) return 'JP';
  if (/[\uac00-\ud7af]/.test(text)) return 'KR';
  if (/[\u4e00-\u9fff]/.test(text)) return 'TW';
  return 'US';
}

/** Apple's entry for this singer: its id is the same in every store, and its name is the one
 *  the singer is known by at home (周杰倫 for "Jay Chou"), which tells which store to ask. */
function itunesArtist(artistName: string): Promise<{ artistId: number; artistName: string } | undefined> {
  return cached(`ita:${key(artistName)}`, async () => {
    const q = new URLSearchParams({ term: artistName, entity: 'musicArtist', limit: '5', country: 'US' });
    const r = await fetch(`${ITUNES}?${q}`);
    if (!r.ok) throw new Error(`iTunes ${r.status}`);
    const all = ((await r.json()) as { results?: { artistId: number; artistName: string }[] }).results ?? [];
    return all.find((a) => key(a.artistName) === key(artistName)) ?? all[0];
  });
}

/** The singer's songs in the order Apple ranks them in this store, studio versions, one each. */
function itunesTop(artistName: string, country: string, artistId?: number): Promise<ItTrack[]> {
  return cached(`it:${country}:${key(artistName)}`, async () => {
    const q = new URLSearchParams({ term: artistName, entity: 'song', attribute: 'artistTerm', limit: '100', country });
    const r = await fetch(`${ITUNES}?${q}`);
    if (!r.ok) throw new Error(`iTunes ${r.status}`);
    const all = ((await r.json()) as { results?: ItTrack[] }).results ?? [];
    return mainArtistSongs(all, artistId);
  });
}

/** "(Live)", "(Instrumental)", "- Karaoke", "(伴奏)": versions that aren't the song people mean. */
const NOT_THE_SONG = /[([（【-][^)\]）】]*(?:\blive\b|instrumental|\binst\b|karaoke|off vocal|伴奏|現場|现场|ライブ|カラオケ|라이브)/i;

/** Keep only the songs led by this artist (or the one most results are by), studio versions, one each, in order. */
export function mainArtistSongs<T extends { artistId: number; trackName: string }>(all: T[], artistId?: number): T[] {
  const counts = new Map<number, number>();
  for (const t of all) counts.set(t.artistId, (counts.get(t.artistId) ?? 0) + 1);
  const main = artistId && counts.has(artistId) ? artistId : [...counts].sort((x, y) => y[1] - x[1])[0]?.[0];
  const seen = new Set<string>();
  return all.filter((t) => {
    if (t.artistId !== main || NOT_THE_SONG.test(t.trackName)) return false;
    const k = songKey(t.trackName);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** A song Deezer doesn't have, shown with Apple's details. Negative id so it never clashes with a Deezer id. */
export function fromItunes(t: ItTrack): DzTrack {
  return {
    id: -t.trackId,
    title: t.trackName,
    duration: Math.round((t.trackTimeMillis ?? 0) / 1000),
    artist: { id: 0, name: t.artistName },
    album: { id: 0, title: t.collectionName ?? '', cover_medium: t.artworkUrl100?.replace('100x100', '300x300') },
  };
}

/** A Deezer track of this title by this artist (lead or credited), or nothing. */
async function findArtistSong(title: string, artistId: number, artistName: string): Promise<DzTrack | undefined> {
  return cached(`fas:${artistId}|${key(title)}`, async () => {
    const r = await deezer<{ data: DzTrack[] }>('/search', { q: `artist:"${artistName}" track:"${title}"`, limit: 10 });
    const k = songKey(title);
    const mine = r.data.filter((t) => t.artist.id === artistId);
    return mine.find((t) => songKey(t.title) === k);
  });
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<(R | undefined)[]> {
  const out: (R | undefined)[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = await fn(items[i]);
      } catch {
        out[i] = undefined;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export function artistAlbums(artistId: number): Promise<DzAlbum[]> {
  return cached(`al:${artistId}`, async () => (await deezer<{ data: DzAlbum[] }>(`/artist/${artistId}/albums`, { limit: 50 })).data);
}

// ---------- songs ----------
export function findSong(title: string, artistName: string): Promise<DzTrack | undefined> {
  return cached(`fs:${key(title)}|${key(artistName)}`, async () => {
    const strict = await deezer<{ data: DzTrack[] }>('/search', { q: `artist:"${artistName}" track:"${title}"`, limit: 5 });
    if (strict.data.length) return strict.data[0];
    const loose = await deezer<{ data: DzTrack[] }>('/search', { q: `${artistName} ${title}`, limit: 5 });
    return loose.data[0];
  });
}

export function album(id: number): Promise<DzAlbum> {
  return cached(`album:${id}`, () => deezer<DzAlbum>(`/album/${id}`));
}

// ---------- Wikipedia ----------
export interface WikiSummary {
  title: string;
  description?: string;
  extract: string;
  url: string;
}

/** A short bio from English Wikipedia; tries "Name (singer)"-style pages when the plain name is ambiguous. */
export function wikiSummary(name: string, hint: 'musician' | 'song' = 'musician'): Promise<WikiSummary | null> {
  return cached(`wiki:${hint}:${name}`, async () => {
    const tries = hint === 'song' ? [`${name} (song)`, name] : [name, `${name} (singer)`, `${name} (musician)`, `${name} (band)`, `${name} (rapper)`];
    for (const t of tries) {
      try {
        const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, '_'))}`);
        if (!r.ok) continue;
        const d = (await r.json()) as { type: string; title: string; description?: string; extract?: string; content_urls?: { mobile?: { page?: string } } };
        if (d.type === 'disambiguation' || !d.extract) continue;
        const looksRight = hint === 'song'
          ? /song|single|track/i.test(`${d.description} ${d.extract}`)
          : /sing|music|band|rapper|record|song|album|composer|dj|producer|group/i.test(`${d.description} ${d.extract}`);
        if (!looksRight) continue;
        return { title: d.title, description: d.description, extract: d.extract, url: d.content_urls?.mobile?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(d.title)}` };
      } catch {
        /* try the next title */
      }
    }
    return null;
  });
}

export function compactNumber(n: number): string {
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}
