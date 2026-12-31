// QQ Music, the Playlist Maker's first source. It matters most for Chinese singers: Deezer lacks
// many of them (or has only a few live cuts), while QQ Music has nearly everyone and ranks
// songs by what listeners in China play. Its Japanese, Korean and Western songs are good too.
// No account. It's the web player's own API, not a documented one, so callers must be ready
// for it to fail. Song facts only, over JSONP; only names typed or tapped by the user are sent.
import { jsonp } from './jsonp';

export interface QqSinger {
  id: number;
  name: string;
  picture?: string;
}

export interface QqSong {
  id: number;
  title: string;
  duration: number;
  /** Who leads it. */
  singer: { id: number; name: string };
  album: string;
  cover?: string;
}

interface RawSinger {
  id: number;
  mid: string;
  name: string;
}

interface RawSong {
  id: number;
  name: string;
  interval: number;
  singer: RawSinger[];
  album?: { mid?: string; name?: string };
}

async function call<T>(module: string, method: string, param: object): Promise<T> {
  const data = encodeURIComponent(JSON.stringify({ comm: { ct: 24, cv: 0 }, req: { module, method, param } }));
  const r = await jsonp<{ req?: { code: number; data?: T } }>((cb) => `https://u.y.qq.com/cgi-bin/musicu.fcg?format=jsonp&callback=${cb}&data=${data}`);
  if (r.req?.code !== 0 || !r.req.data) throw new Error(`QQ Music ${r.req?.code ?? 'error'}`);
  return r.req.data;
}

const singerPic = (mid?: string) => (mid ? `https://y.gtimg.cn/music/photo_new/T001R300x300M000${mid}.jpg` : undefined);
const albumPic = (mid?: string) => (mid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${mid}.jpg` : undefined);

interface Found {
  id: string;
  mid: string;
  name: string;
  singer: string;
}

/** QQ Music's search suggestions: the two best singers and albums for some words. */
async function suggest(text: string): Promise<{ singer?: { itemlist?: Found[] }; album?: { itemlist?: Found[] } }> {
  const r = await jsonp<{ data?: { singer?: { itemlist?: Found[] }; album?: { itemlist?: Found[] } } }>(
    (cb) => `https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?key=${encodeURIComponent(text)}&format=jsonp&jsonpCallback=${cb}`,
  );
  return r.data ?? {};
}

export interface QqAlbum {
  mid: string;
  title: string;
  artist: string;
  cover?: string;
}

/** Albums by name. Finds Japanese ones by their Chinese name too (塞尔达传说, 进击的巨人). */
export async function qqSearchAlbums(text: string): Promise<QqAlbum[]> {
  return ((await suggest(text)).album?.itemlist ?? []).map((a) => ({ mid: a.mid, title: a.name, artist: a.singer, cover: albumPic(a.mid) }));
}

/** An album's songs in order. */
export async function qqAlbumSongs(mid: string): Promise<QqSong[]> {
  const r = await call<{ songList?: { songInfo: RawSong }[] }>('music.musichallAlbum.AlbumSongList', 'GetAlbumSongList', { albumMid: mid, begin: 0, num: 500, order: 2 });
  return (r.songList ?? []).map((x) => toSong(x.songInfo));
}

/** Singers by name. Understands Traditional and Simplified, and English names (Eason Chan → 陈奕迅). */
export async function qqSearchSingers(name: string): Promise<QqSinger[]> {
  return ((await suggest(name)).singer?.itemlist ?? []).map((s) => ({ id: Number(s.id), name: s.name, picture: singerPic(s.mid) }));
}

const toSong = (s: RawSong): QqSong => ({
  id: s.id, title: s.name, duration: s.interval, singer: { id: s.singer[0]?.id ?? 0, name: s.singer[0]?.name ?? '' }, album: s.album?.name?.trim() ?? '', cover: albumPic(s.album?.mid),
});

export interface QqTop {
  singer?: QqSinger;
  /** The singer's name abroad (Jay Chou), when QQ Music knows it. */
  foreignName?: string;
  /** Songs they lead, most popular first; may still hold several versions of one song. */
  songs: QqSong[];
}

export async function qqTopSongs(singerId: number): Promise<QqTop> {
  const r = await call<{ songList?: { songInfo: RawSong }[] }>('musichall.song_list_server', 'GetSingerSongList', { singerID: singerId, order: 1, begin: 0, num: 100 });
  const mine = (r.songList ?? []).map((x) => x.songInfo).filter((s) => s.singer[0]?.id === singerId);
  const me = mine[0]?.singer[0];
  return {
    singer: me && { id: me.id, name: me.name, picture: singerPic(me.mid) },
    foreignName: me && (await foreignName(me.mid).catch(() => undefined)),
    songs: mine.map(toSong),
  };
}

async function foreignName(mid: string): Promise<string | undefined> {
  const r = await call<{ singer_list?: { ex_info?: { foreign_name?: string } }[] }>('music.musichallSinger.SingerInfoInter', 'GetSingerDetail', { singer_mids: [mid], ex_singer: 1, wiki_singer: 0, group_singer: 0, pic: 0, photos: 0 });
  return r.singer_list?.[0]?.ex_info?.foreign_name?.trim() || undefined;
}

// ---------- genres ----------
export interface QqGenre {
  en: string;
  zh: string;
  /** Other ways to type it, lowercase, no spaces or punctuation. */
  aliases: string[];
  /** QQ Music's singer lists as [region, genre] (200 mainland, 2 Hong Kong and Taiwan, 4 Japan, 3 Korea, 5 the West; -100 any)… */
  lists?: [number, number][];
  /** …or a playlist category, where the singers in most playlists win. */
  category?: number;
}

/** East Asian genres, which Deezer has no buttons for. Only the good lists: QQ Music's Chinese electronic and mainland rock ones are mostly DJs. */
export const QQ_GENRES: QqGenre[] = [
  { en: 'Mandopop', zh: '华语流行', aliases: ['cpop', 'chinese', 'chinesepop', 'chinesemusic', 'mandarin', 'mandarinpop', '华语', '国语', '中文', '流行', '国语流行', '中文歌', '华语歌'], lists: [[200, -100], [2, -100]] },
  { en: 'Cantopop', zh: '粤语', aliases: ['cantonese', 'cantonesepop', 'hkpop', '粤语歌', '粤语流行', '广东歌', '港乐'], category: 146 },
  { en: 'Chinese hip-hop', zh: '中文说唱', aliases: ['chineserap', 'chinesehiphop', '说唱', '嘻哈', '华语说唱', '国语说唱'], lists: [[200, 6], [2, 6]] },
  { en: 'Chinese folk', zh: '民谣', aliases: ['chinesefolk', '华语民谣', '中文民谣', '国语民谣'], lists: [[200, 3], [2, 3]] },
  { en: 'Chinese rock', zh: '华语摇滚', aliases: ['chineserock', 'mandorock', '摇滚', '中文摇滚', '国语摇滚'], lists: [[2, 2]] },
  { en: 'Chinese R&B', zh: '华语 R&B', aliases: ['chineserb', 'chinesernb', '中文rb', '国语rb', '华语rnb'], lists: [[2, 8], [200, 8]] },
  { en: 'Gufeng', zh: '古风', aliases: ['中国风', '国风', 'guofeng', 'chinesetraditional', 'ancientchinese'], category: 61 },
  { en: 'Taiwanese', zh: '闽南语', aliases: ['hokkien', 'taiwanesehokkien', 'minnan', '台语', '闽南', '台语歌', '闽南语歌'], category: 113 },
  { en: 'J-pop', zh: '日语', aliases: ['japanese', 'japanesepop', 'japanesemusic', '日系', '日语歌', '日本', '日本流行'], lists: [[4, -100]] },
  { en: 'K-pop', zh: '韩语', aliases: ['korean', 'koreanpop', 'koreanmusic', '韩流', '韩语歌', '韩国', '韩国流行'], lists: [[3, -100]] },
];

/** Western genres QQ Music lists singers for, under Deezer's names for them (so they share its buttons). */
export const WESTERN_GENRES: QqGenre[] = ([
  ['Pop', '流行', 1], ['Rap/Hip Hop', '说唱', 6], ['Rock', '摇滚', 2], ['R&B', 'R&B', 8], ['Electro', '电子', 4],
  ['Folk', '民谣', 3], ['Jazz', '爵士', 5], ['Country', '乡村', 25], ['Classical', '古典', 14], ['Blues', '蓝调', 20],
] as const).map(([en, zh, genre]) => ({ en, zh, aliases: [], lists: [[5, genre]] }));

/** What a genre is called on screen: Chinese ones in Chinese, whatever the app's language. */
export function genreLabel(g: QqGenre): string {
  return g.zh !== '日语' && g.zh !== '韩语' && !WESTERN_GENRES.includes(g) ? g.zh : g.en;
}

/** Take one from each list in turn, so every region is near the top. */
export function interleave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) {
    for (const l of lists) if (i < l.length) out.push(l[i]);
  }
  return out;
}

/** Singers across playlists: those in the most playlists first, then by songs, so one playlist can't decide. */
export function rankAcross<T extends { id: number }>(playlists: T[][]): T[] {
  const tally = new Map<number, { who: T; lists: number; songs: number }>();
  for (const pl of playlists) {
    const seen = new Set<number>();
    for (const who of pl) {
      const t = tally.get(who.id) ?? { who, lists: 0, songs: 0 };
      if (!seen.has(who.id)) t.lists++;
      t.songs++;
      seen.add(who.id);
      tally.set(who.id, t);
    }
  }
  return [...tally.values()].sort((a, b) => b.lists - a.lists || b.songs - a.songs).map((t) => t.who);
}

const settled = <T>(rs: PromiseSettledResult<T>[]): T[] => {
  const ok = rs.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (!ok.length && rs.length) throw (rs[0] as PromiseRejectedResult).reason;
  return ok;
};

/** "BLACKPINK", not "BIGBANG (빅뱅)": the lists add a reading or translation to foreign names. */
const plainName = (s: string, area?: number) => (area === 3 || area === 4 || area === 5 ? s.replace(/\s*[(（][^)）]*[)）]$/, '') : s);

export async function qqGenreSingers(g: QqGenre): Promise<{ singers: QqSinger[]; playlists?: number }> {
  if (g.lists) {
    const lists = settled(await Promise.allSettled(g.lists.map(([area, genre]) =>
      call<{ singerlist?: { singer_id: number; singer_mid: string; singer_name: string }[] }>('Music.SingerListServer', 'get_singer_list', { area, genre, sex: -100, index: -100, sin: 0, cur_page: 1 }))));
    const all = interleave(lists.map((l) => l.singerlist ?? []));
    const seen = new Set<number>();
    const singers = all.filter((s) => !seen.has(s.singer_id) && seen.add(s.singer_id));
    return { singers: singers.slice(0, 48).map((s) => ({ id: s.singer_id, name: plainName(s.singer_name, g.lists?.[0][0]), picture: singerPic(s.singer_mid) })) };
  }
  const cat = await call<{ content?: { v_item?: { basic: { tid: number } }[] } }>('playlist.PlayListCategoryServer', 'get_category_content', { caller: '0', category_id: g.category, size: 12, page: 0, use_page: 1 });
  const ids = (cat.content?.v_item ?? []).map((x) => x.basic.tid);
  const pls = settled(await Promise.allSettled(ids.map((disstid) =>
    call<{ songlist?: RawSong[] }>('music.srfDissInfo.aiDissInfo', 'uniform_get_Dissinfo', { disstid, song_begin: 0, song_num: 100, userinfo: 1, tag: 1 }))));
  const singers = rankAcross(pls.map((p) => (p.songlist ?? []).flatMap((s) => (s.singer?.[0]?.id ? [s.singer[0]] : []))));
  return { singers: singers.slice(0, 30).map((s) => ({ id: s.id, name: s.name, picture: singerPic(s.mid) })), playlists: pls.length };
}
