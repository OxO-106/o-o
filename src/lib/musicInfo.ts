// Song and artist facts from the open web, used by Charts and the Playlist Maker:
// - Deezer's public API (no account) for genres, popular artists, songs, covers, albums.
//   It doesn't allow cross-origin fetch, but it does offer JSONP, so requests go through a <script> tag.
// - Apple's iTunes Search (no account, allows fetch) for the order of a singer's most popular songs.
// - Wikipedia's REST summary for a short artist bio.
// Only names typed or tapped by the user are sent.

const DEEZER = 'https://api.deezer.com';

export interface DzArtist {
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
  artist: { id: number; name: string };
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

let seq = 0;
function jsonp<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const cb = `__oo_dz${++seq}`;
    const q = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), output: 'jsonp', callback: cb });
    const s = document.createElement('script');
    const w = window as unknown as Record<string, unknown>;
    const done = () => {
      clearTimeout(timer);
      delete w[cb];
      s.remove();
    };
    const timer = setTimeout(() => {
      done();
      reject(new Error('Timed out'));
    }, 12000);
    w[cb] = (data: T & { error?: { message?: string } }) => {
      done();
      if (data && typeof data === 'object' && 'error' in data && data.error) reject(new Error(data.error.message || 'Deezer error'));
      else resolve(data);
    };
    s.onerror = () => {
      done();
      reject(new Error('Network error'));
    };
    s.src = `${DEEZER}${path}?${q}`;
    document.head.appendChild(s);
  });
}

const memo = new Map<string, Promise<unknown>>();
function cached<T>(key: string, make: () => Promise<T>): Promise<T> {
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
  return cached('genres', async () => (await jsonp<{ data: DzGenre[] }>('/genre')).data.filter((g) => g.id !== 0));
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

export interface GenreArtists {
  /** How the artists were found: a Deezer genre, or playlists whose title matches. */
  via: { kind: 'genre'; name: string } | { kind: 'playlists'; count: number };
  artists: DzArtist[];
}

/** The most popular artists of a genre, best first. */
export function artistsForGenre(input: string): Promise<GenreArtists> {
  return cached(`ga:${key(input)}`, async () => {
    const g = matchGenre(input, await genres());
    if (g) {
      const r = await jsonp<{ data: DzArtist[] }>(`/genre/${g.id}/artists`);
      return { via: { kind: 'genre', name: g.name }, artists: r.data };
    }
    // Free-text genres (shoegaze, city pop…): count who appears most in the top matching playlists.
    const pls = (await jsonp<{ data: { id: number; nb_tracks: number }[] }>('/search/playlist', { q: input, limit: 6 })).data
      .filter((p) => p.nb_tracks >= 10)
      .slice(0, 4);
    const lists = await Promise.allSettled(pls.map((p) => jsonp<{ data: DzTrack[] }>(`/playlist/${p.id}/tracks`, { limit: 100 })));
    const tally = new Map<number, { name: string; n: number; first: number }>();
    let order = 0;
    for (const l of lists) {
      if (l.status !== 'fulfilled') continue;
      for (const t of l.value.data) {
        const a = tally.get(t.artist.id) ?? { name: t.artist.name, n: 0, first: order++ };
        a.n++;
        tally.set(t.artist.id, a);
      }
    }
    const top = [...tally.entries()].sort((a, b) => b[1].n - a[1].n || a[1].first - b[1].first).slice(0, 24);
    // Pictures come with the full artist record.
    const full = await Promise.allSettled(top.map(([id]) => artist(id)));
    const artists = full.flatMap((r, i) => (r.status === 'fulfilled' ? [r.value] : [{ id: top[i][0], name: top[i][1].name }]));
    return { via: { kind: 'playlists', count: pls.length }, artists };
  });
}

// ---------- artists ----------
export function artist(id: number): Promise<DzArtist> {
  return cached(`a:${id}`, () => jsonp<DzArtist>(`/artist/${id}`));
}

export function searchArtists(name: string, limit = 6): Promise<DzArtist[]> {
  return cached(`sa:${key(name)}:${limit}`, async () => (await jsonp<{ data: DzArtist[] }>('/search/artist', { q: name, limit })).data);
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
    const r = await jsonp<{ data: DzTrack[] }>(`/artist/${artistId}/top`, { limit: 100 });
    return dedupeSongs(r.data);
  });
}

/**
 * An artist's most popular songs, one version each, most popular first (up to 100).
 * The order comes from Apple's iTunes Search (no key), asked in the store where the singer
 * is most listened to; each song is matched to Deezer for its cover, album and length, or
 * kept with Apple's details when Deezer has no match. Deezer's own ranking fills in after,
 * and is the whole answer when iTunes can't be reached or doesn't know the singer.
 */
export function topSongs(artistId: number, artistName: string): Promise<DzTrack[]> {
  return cached(`top:${artistId}`, async () => {
    const dz = await deezerTop(artistId);
    let ranked: ItTrack[] = [];
    let it: { artistId: number; artistName: string } | undefined;
    try {
      it = await itunesArtist(artistName);
      const store = storeFor([artistName, it?.artistName ?? '', ...dz.slice(0, 10).map((t) => t.title)].join(' '));
      ranked = await itunesTop(artistName, store, it?.artistId);
    } catch {
      /* iTunes down: Deezer's order */
    }
    if (!ranked.length) return dz;

    const byKey = new Map(dz.map((t) => [songKey(t.title), t]));
    const matched = await mapLimit(ranked.slice(0, ITUNES_MATCH), 6, async (it) => {
      const dzHit = byKey.get(songKey(it.trackName)) ?? (await findArtistSong(it.trackName, artistId, artistName));
      return dzHit ?? fromItunes(it);
    });
    // Every name this singer goes by, so their songs are found in the library under either.
    const names = [...new Set([artistName, it?.artistName].filter((n): n is string => !!n))];
    return dedupeSongs([...matched.filter((t): t is DzTrack => !!t), ...dz])
      .slice(0, 100)
      .map((t) => (t.artist.id === artistId || t.id < 0 ? { ...t, aka: names.filter((n) => n !== t.artist.name) } : t));
  });
}

// ---------- iTunes Search ----------
const ITUNES = 'https://itunes.apple.com/search';
/** How many iTunes songs to look up on Deezer; the rest of the list is Deezer's own order. */
const ITUNES_MATCH = 40;

interface ItTrack {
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
function fromItunes(t: ItTrack): DzTrack {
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
    const r = await jsonp<{ data: DzTrack[] }>('/search', { q: `artist:"${artistName}" track:"${title}"`, limit: 10 });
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
  return cached(`al:${artistId}`, async () => (await jsonp<{ data: DzAlbum[] }>(`/artist/${artistId}/albums`, { limit: 50 })).data);
}

// ---------- songs ----------
export function findSong(title: string, artistName: string): Promise<DzTrack | undefined> {
  return cached(`fs:${key(title)}|${key(artistName)}`, async () => {
    const strict = await jsonp<{ data: DzTrack[] }>('/search', { q: `artist:"${artistName}" track:"${title}"`, limit: 5 });
    if (strict.data.length) return strict.data[0];
    const loose = await jsonp<{ data: DzTrack[] }>('/search', { q: `${artistName} ${title}`, limit: 5 });
    return loose.data[0];
  });
}

export function album(id: number): Promise<DzAlbum> {
  return cached(`album:${id}`, () => jsonp<DzAlbum>(`/album/${id}`));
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
