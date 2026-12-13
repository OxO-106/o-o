// The "Paper" look (v3): 京华老宋体 on ivory paper. One set of parts — header, section, row, dock —
// is shared by Home, Search and Library; the receipt is kept for Now Playing and Lyrics.
// Deeper screens (album, playlist, settings…) reuse the classic components in Paper colours (paper.css).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { player } from '../player/player';
import { createPlaylist, toggleLike } from '../lib/actions';
import { db } from '../lib/db';
import { search, type Track } from '../lib/library';
import { albumKey, formatTime } from '../lib/text';
import { Cover, useTrackMenu } from './components';
import { useLibrary, usePlayer, usePlayerTime } from './hooks';
import { LyricsPanel } from './lyricsView';
import { useShell, type Route, type Tab } from './shell';
import { disp } from './look';
import { useSleepLeft, useSleepMenu } from './sleep';

// ---------- icons: one family, 24 grid, 1.6 stroke ----------
const S = (d: ReactNode, s = 22, w = 1.6) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const F = (d: ReactNode, s = 22) => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{d}</svg>;
const I = {
  home: () => S(<path d="M4 10.5 12 4l8 6.5V20h-5v-5.5H9V20H4z" />),
  search: (s = 22) => S(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>, s),
  lib: () => S(<path d="M5 4v16M10 4v16M14.5 4.5l4.5 15.2" />),
  gear: () => S(<><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" /></>, 20),
  import: () => S(<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14" />, 20),
  down: () => S(<path d="m6 9 6 6 6-6" />, 24, 1.7),
  back: () => S(<path d="m15 5-7 7 7 7" />, 24, 1.7),
  more: () => F(<><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></>),
  heart: () => S(<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />, 20),
  shuffle: () => S(<path d="M16 4h4v4M4 19 20 4M20 16v4h-4M14.5 14.5 20 20M4 5l5 5" />, 20),
  repeat: () => S(<path d="m17 3 3 3-3 3M4 11v-1a4 4 0 0 1 4-4h12M7 21l-3-3 3-3M20 13v1a4 4 0 0 1-4 4H4" />, 20),
  queue: () => S(<path d="M4 6h16M4 12h16M4 18h10" />, 20),
  lyrics: () => S(<path d="M5 5h14M5 10h14M5 15h9M5 20h6" />, 20),
  prev: () => F(<path d="M18.5 5.5v13a.7.7 0 0 1-1.1.6L8.6 12.6a.7.7 0 0 1 0-1.2l8.8-6.5a.7.7 0 0 1 1.1.6zM5.5 5h2v14h-2z" />, 24),
  next: () => F(<path d="M5.5 5.5v13a.7.7 0 0 0 1.1.6l8.8-6.5a.7.7 0 0 0 0-1.2L6.6 4.9a.7.7 0 0 0-1.1.6zM16.5 5h2v14h-2z" />, 24),
  pause: (s = 24) => F(<><rect x="7" y="5" width="3" height="14" rx=".6" /><rect x="14" y="5" width="3" height="14" rx=".6" /></>, s),
  pauseThin: () => F(<><rect x="7.2" y="5.5" width="2.4" height="13" rx=".6" /><rect x="14.4" y="5.5" width="2.4" height="13" rx=".6" /></>),
  play: (s = 24) => F(<path d="M8 5.5v13l10.5-6.5z" />, s),
};

/** Zig-zag torn edge of the receipt. */
function Tear({ flip }: { flip?: boolean }) {
  const pts = Array.from({ length: 36 }, (_, i) => `${i * 10},${i % 2 ? 1 : 7}`).join(' ');
  return (
    <svg className={`pp-tear ${flip ? 'flip' : ''}`} viewBox="0 0 350 7" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,7 ${pts} 350,7`} />
    </svg>
  );
}

// ---------- shared parts ----------
function Header({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <header className="pp-hdr">
      <h1>{title}</h1>
      <div className="pp-hdr-right">{right}</div>
    </header>
  );
}

function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="pp-sec">
      <div className="pp-sec-h"><h2>{title}</h2>{right}</div>
      {children}
    </section>
  );
}

function Row({ n, title, meta, onClick, on, highlight, coverId, coverLabel }: {
  n?: string;
  title: string;
  meta: string;
  onClick: () => void;
  on?: boolean;
  highlight?: string;
  coverId?: string;
  coverLabel?: string;
}) {
  const withCover = coverLabel !== undefined;
  return (
    <button className={`pp-row ${on ? 'on' : ''} ${withCover ? 'cov' : ''}`} onClick={onClick}>
      {n !== undefined && <span className="n">{n}</span>}
      {withCover && <Cover id={coverId} label={coverLabel} />}
      <span className="ti">{highlight ? <Mark text={title} q={highlight} /> : title}</span>
      <span className="lead" aria-hidden="true" />
      <span className="me">{meta}</span>
    </button>
  );
}

/** Matching characters printed in reverse, like a highlighter. */
function Mark({ text, q }: { text: string; q: string }) {
  const needle = q.trim().toLowerCase();
  const i = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + needle.length)}</mark>{text.slice(i + needle.length)}</>;
}

function playList(tracks: Track[], i: number) {
  player.playTracks(tracks.map((t) => t.id), i, { shuffle: false });
}

function NeedsMusic() {
  const { push } = useShell();
  return (
    <div className="pp-empty">
      <h2>还没有音乐</h2>
      <p>从“文件”App 导入歌曲、.zip 压缩包或整个文件夹。</p>
      <button className="pp-btn pri" onClick={() => push({ name: 'import' })}>{I.import()}导入音乐</button>
    </div>
  );
}

// ---------- Home ----------
export function PaperHome() {
  const { tracks, albums, loaded } = useLibrary();
  const { push } = useShell();
  const { track: current } = usePlayer();
  const recent = useMemo(() => tracks.filter((t) => t.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 5), [tracks]);
  const addedAlbums = useMemo(() => albums.slice().sort((a, b) => b.addedAt - a.addedAt).slice(0, 10), [albums]);
  const liked = tracks.filter((t) => t.liked).length;
  const settings = <button className="pp-ibtn" aria-label="设置" onClick={() => push({ name: 'settings' })}>{I.gear()}</button>;

  if (loaded && !tracks.length) {
    return <div className="pp-page"><Header title="o-o" right={settings} /><NeedsMusic /></div>;
  }
  return (
    <div className="pp-page">
      <Header title="o-o" right={settings} />
      <div className="pp-tiles">
        <button className="pp-btn sec pp-tile" onClick={() => push({ name: 'liked' })}>
          <span><b>喜欢的歌</b><small>{liked} 首</small></span>{I.heart()}
        </button>
        <button className="pp-btn pri pp-tile" onClick={() => tracks.length && player.playTracks(tracks.map((t) => t.id), Math.floor(Math.random() * tracks.length), { shuffle: true })}>
          <span><b>随机播放</b><small>{tracks.length.toLocaleString()} 首</small></span>{I.shuffle()}
        </button>
      </div>
      {recent.length > 0 && (
        <Section title="最近播放" right={<button className="more" onClick={() => push({ name: 'recent' })}>全部</button>}>
          {recent.map((t, i) => (
            <Row key={t.id} n={String(i + 1).padStart(2, '0')} title={t.title} meta={`${disp(t.artist)} · ${formatTime(t.duration)}`} on={current?.id === t.id} onClick={() => playList(recent, i)} />
          ))}
        </Section>
      )}
      {addedAlbums.length > 0 && (
        <Section title="最近加入" right={<button className="more" onClick={() => push({ name: 'albums' })}>全部</button>}>
          <div className="pp-shelf">
            {addedAlbums.map((a) => (
              <button key={a.key} className="pp-album" onClick={() => push({ name: 'album', key: a.key })}>
                <Cover id={a.coverId} label={a.name} />
                <span>{disp(a.name)}</span>
              </button>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

// ---------- Search ----------
let lastQuery = '';
type Filter = 'all' | 'songs' | 'albums' | 'artists';
const FILTERS: [Filter, string][] = [['all', '全部'], ['songs', '歌曲'], ['albums', '专辑'], ['artists', '歌手']];

export function PaperSearch() {
  const { tracks, albums, artists } = useLibrary();
  const { push } = useShell();
  const { track: current } = usePlayer();
  const [q, setQState] = useState(lastQuery);
  const [filter, setFilter] = useState<Filter>('all');
  const setQ = (v: string) => {
    lastQuery = v;
    setQState(v);
  };
  const r = useMemo(() => search(q, tracks, albums, artists), [q, tracks, albums, artists]);
  const count = r.tracks.length + r.albums.length + r.artists.length;
  const show = (f: Filter) => filter === 'all' || filter === f;
  const cap = (n: number) => (filter === 'all' ? n : 50);

  return (
    <div className="pp-page">
      <Header title="搜索" />
      <div className="pp-sec">
        <label className="pp-query">
          {I.search(20)}
          <input
            type="search"
            placeholder="歌名、专辑、歌手"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            aria-label="搜索歌曲、专辑、歌手"
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
          {q ? <button className="pp-ibtn dim" aria-label="清除" onClick={() => setQ('')}>×</button> : <span className="pp-cap" style={{ paddingRight: 8 }}>{tracks.length.toLocaleString()} 首</span>}
        </label>
        <div className="pp-chips" role="group" aria-label="筛选">
          {FILTERS.map(([f, label]) => (
            <button key={f} className={`pp-chip ${filter === f ? 'on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>{label}</button>
          ))}
        </div>
      </div>
      {!q.trim() ? (
        <p className="pp-hint">输入要找的歌、专辑或歌手。</p>
      ) : !count ? (
        <p className="pp-hint">音乐库里没有“{q}”。</p>
      ) : (
        <>
          {show('songs') && r.tracks.length > 0 && (
            <Section title="歌曲" right={<span className="count">{r.tracks.length}</span>}>
              {r.tracks.slice(0, cap(12)).map((t, i) => (
                <Row key={t.id} title={t.title} highlight={q} meta={`${disp(t.artist)} · ${formatTime(t.duration)}`} on={current?.id === t.id} onClick={() => playList(r.tracks, i)} />
              ))}
            </Section>
          )}
          {show('albums') && r.albums.length > 0 && (
            <Section title="专辑" right={<span className="count">{r.albums.length}</span>}>
              {r.albums.slice(0, cap(6)).map((a) => (
                <Row key={a.key} title={disp(a.name)} highlight={q} meta={`${disp(a.artist)} · ${a.tracks.length} 首`} coverId={a.coverId} coverLabel={a.name} onClick={() => push({ name: 'album', key: a.key })} />
              ))}
            </Section>
          )}
          {show('artists') && r.artists.length > 0 && (
            <Section title="歌手" right={<span className="count">{r.artists.length}</span>}>
              {r.artists.slice(0, cap(6)).map((a) => (
                <Row key={a.name} title={disp(a.name)} highlight={q} meta={`${a.tracks.length} 首`} onClick={() => push({ name: 'artist', artist: a.name })} />
              ))}
            </Section>
          )}
        </>
      )}
    </div>
  );
}

// ---------- Library ----------
export function PaperLibrary() {
  const { tracks, albums, artists, playlists } = useLibrary();
  const { push } = useShell();
  const index: [string, string, string, Route][] = [
    ['A', '歌单', String(playlists.length), { name: 'playlists' }],
    ['B', '喜欢的歌', String(tracks.filter((t) => t.liked).length), { name: 'liked' }],
    ['C', '最近播放', '›', { name: 'recent' }],
    ['D', '听歌报告', '›', { name: 'insights' }],
    ['E', '歌曲', tracks.length.toLocaleString(), { name: 'songs' }],
    ['F', '专辑', String(albums.length), { name: 'albums' }],
    ['G', '歌手', String(artists.length), { name: 'artists' }],
  ];
  const newPlaylist = async () => {
    const name = prompt('歌单名称', '新歌单');
    if (name === null) return;
    push({ name: 'playlist', id: await createPlaylist(name) });
  };
  return (
    <div className="pp-page">
      <Header
        title="音乐库"
        right={<>
          <button className="pp-ibtn" aria-label="导入音乐" onClick={() => push({ name: 'import' })}>{I.import()}</button>
          <button className="pp-ibtn" aria-label="设置" onClick={() => push({ name: 'settings' })}>{I.gear()}</button>
        </>}
      />
      {!tracks.length && <NeedsMusic />}
      <Section title="目录" right={<span className="count">{tracks.length.toLocaleString()} 首</span>}>
        {index.map(([n, label, meta, to]) => <Row key={n} n={n} title={label} meta={meta} onClick={() => push(to)} />)}
      </Section>
      <Section title="歌单" right={<button className="more" onClick={() => void newPlaylist()}>新建</button>}>
        {playlists.length ? (
          playlists.slice(0, 8).map((p) => <Row key={p.id} title={p.name} meta={`${p.trackIds.length} 首`} onClick={() => push({ name: 'playlist', id: p.id })} />)
        ) : (
          <p className="pp-cap" style={{ padding: '14px 0' }}>还没有歌单。</p>
        )}
      </Section>
    </div>
  );
}

// ---------- dock: mini player + tab bar ----------
export function PaperMini() {
  const { track, playing } = usePlayer();
  const { position, duration } = usePlayerTime();
  const { byId } = useLibrary();
  const { setNowPlaying } = useShell();
  if (!track) return null;
  const live = byId.get(track.id) ?? track;
  const pct = duration ? Math.min(100, (position / duration) * 100) : 0;
  return (
    <div className="pp-mini">
      <span className="pp-mini-prog" style={{ width: `${pct}%` }} aria-hidden="true" />
      <button className="pp-mini-open" aria-label={`打开正在播放：${live.title}`} onClick={() => setNowPlaying(true)}>
        <Cover id={live.coverId} label={live.album} />
        <span className="pp-mini-txt"><b>{live.title}</b><small>{disp(live.artist)}</small></span>
      </button>
      <button className="pp-ibtn" aria-label={playing ? '暂停' : '播放'} onClick={() => player.toggle()}>
        {playing ? I.pauseThin() : I.play(22)}
      </button>
    </div>
  );
}

const TABS: { id: Tab; label: string; icon: () => ReactNode }[] = [
  { id: 'home', label: '主页', icon: I.home },
  { id: 'search', label: '搜索', icon: () => I.search() },
  { id: 'library', label: '音乐库', icon: I.lib },
];

export function PaperTabBar() {
  const { tab, setTab } = useShell();
  return (
    <nav className="pp-tabbar" aria-label="主导航">
      {TABS.map((t) => (
        <button key={t.id} className={tab === t.id ? 'on' : ''} aria-label={t.label} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
          {t.icon()}
        </button>
      ))}
    </nav>
  );
}

// ---------- Now Playing + Lyrics ----------
const LYRICS_KEY = 'o-o:showLyrics';
function readFlag() {
  try {
    return localStorage.getItem(LYRICS_KEY) === '1';
  } catch {
    return false;
  }
}

function clock() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function Scrub({ times = true }: { times?: boolean }) {
  const { position, duration } = usePlayerTime();
  const [scrub, setScrub] = useState<number | null>(null);
  const shown = scrub ?? position;
  const pct = duration ? Math.min(100, (shown / duration) * 100) : 0;
  const commit = () => {
    if (scrub != null) player.seek(scrub);
    setScrub(null);
  };
  return (
    <div style={{ flex: times ? undefined : 1 }}>
      <div className="pp-scrub">
        <span className="tr" />
        <span className="fi" style={{ width: `${pct}%` }} />
        <span className="hd" style={{ left: `calc(${pct}% - 1px)` }} />
        <input
          type="range"
          min={0}
          max={duration || 1}
          step={0.1}
          value={Math.min(shown, duration || 1)}
          aria-label="进度"
          onChange={(e) => setScrub(Number(e.target.value))}
          onPointerUp={commit}
          onTouchEnd={commit}
          onKeyUp={commit}
        />
      </div>
      {times && <div className="pp-times"><span>{formatTime(shown)}</span><span>{formatTime(duration)}</span></div>}
    </div>
  );
}

export function PaperNowPlaying() {
  const { nowPlaying, setNowPlaying, setQueueOpen, goTo } = useShell();
  const { track, playing, queue } = usePlayer();
  const { position, duration } = usePlayerTime();
  const { byId } = useLibrary();
  const menu = useTrackMenu();
  const sleepMenu = useSleepMenu();
  const sleepLeft = useSleepLeft();
  const [dy, setDy] = useState(0);
  const start = useRef<number | null>(null);
  const [showLyrics, setShowLyrics] = useState(readFlag);
  const [searchReq, setSearchReq] = useState(0);
  const live = track ? byId.get(track.id) ?? track : null;
  const lyrics = useLiveQuery(async () => (track ? (await db.lyrics.get(track.id)) ?? null : null), [track?.id]);

  useEffect(() => {
    if (!nowPlaying) setDy(0);
  }, [nowPlaying]);

  const toggleLyrics = (on: boolean) => {
    setShowLyrics(on);
    try {
      localStorage.setItem(LYRICS_KEY, on ? '1' : '0');
    } catch {
      /* ignore */
    }
  };

  // Pull the header down to close, like a sheet.
  const drag = {
    onTouchStart: (e: React.TouchEvent) => {
      start.current = e.touches[0].clientY;
    },
    onTouchMove: (e: React.TouchEvent) => {
      if (start.current != null) setDy(Math.max(0, e.touches[0].clientY - start.current));
    },
    onTouchEnd: () => {
      if (dy > 120) setNowPlaying(false);
      else setDy(0);
      start.current = null;
    },
  };

  const nextEntry = queue.items[queue.index + 1] ?? (queue.repeat === 'all' ? queue.items[0] : undefined);
  const next = nextEntry ? byId.get(nextEntry.trackId) : undefined;
  const playBtn = (sm?: boolean) => (
    <button className={`pp-play ${sm ? 'sm' : ''}`} aria-label={playing ? '暂停' : '播放'} onClick={() => player.toggle()}>
      {playing ? I.pause() : I.play()}
    </button>
  );

  return (
    <div className={`pp-now ${nowPlaying ? 'open' : ''}`} style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}>
      {live && (showLyrics ? (
        <div className="pp-now-in">
          <div className="pp-phdr" {...drag}>
            <button className="pp-ibtn" aria-label="返回正在播放" onClick={() => toggleLyrics(false)}>{I.back()}</button>
            <span>歌词</span>
            <button className="pp-ibtn" aria-label="网上搜索歌词" onClick={() => setSearchReq((n) => n + 1)}>{I.search()}</button>
          </div>
          <div className="pp-ly">
            <div className="pp-sheet">
              <Tear />
              <div className="pp-sheet-in">
                <div className="pp-ly-song">
                  <Cover id={live.coverId} label={live.album} />
                  <span><b>{live.title}</b><span className="pp-cap">{disp(live.artist)}</span></span>
                  <span className="pp-cap" style={{ flex: 'none', fontVariantNumeric: 'tabular-nums' }}>{formatTime(position)} / {formatTime(duration)}</span>
                </div>
                <div className="pp-rule" />
                <div className="pp-ly-panel">
                  <LyricsPanel lyrics={lyrics} track={live} searchRequest={searchReq} />
                </div>
              </div>
              <Tear flip />
            </div>
          </div>
          <div className="pp-ly-bar">
            <Scrub times={false} />
            <button className="pp-ibtn" aria-label="上一首" onClick={() => player.prev()}>{I.prev()}</button>
            {playBtn(true)}
            <button className="pp-ibtn" aria-label="下一首" onClick={() => player.next()}>{I.next()}</button>
          </div>
        </div>
      ) : (
        <div className="pp-now-in">
          <div className="pp-phdr" {...drag}>
            <button className="pp-ibtn" aria-label="收起" onClick={() => setNowPlaying(false)}>{I.down()}</button>
            <span>正在播放 · {queue.index + 1} / {queue.items.length}</span>
            <button className="pp-ibtn" aria-label="更多" onClick={() => menu(live)}>{I.more()}</button>
          </div>
          <div className="pp-sheet">
            <Tear />
            <div className="pp-sheet-in">
              <div className="pp-meta"><span>{live.ext.toUpperCase()}{live.year ? ` · ${live.year}` : ''}</span><span>{clock()}</span></div>
              <div className="pp-np-cover" style={{ position: 'relative' }}>
                <Cover id={live.coverId} size="full" label={live.album} />
                {playing && <span className="pp-stamp" style={{ bottom: -10 }} aria-hidden="true">播放中</span>}
              </div>
              <h1 className="pp-np-title">{live.title}</h1>
              <div className="pp-np-sub">
                <button onClick={() => goTo({ name: 'artist', artist: live.artist })}>{disp(live.artist)}</button>
                {live.album && <><span aria-hidden="true">·</span><button onClick={() => goTo({ name: 'album', key: albumKey(live.album, live.albumArtist || live.artist) })}>《{disp(live.album)}》</button></>}
              </div>
              <Scrub />
              <div className="pp-rule" style={{ marginTop: 10 }} />
              <button className="pp-kv" aria-pressed={!!live.liked} onClick={() => void toggleLike(live.id)}>
                <span>喜欢</span><span className="lead" aria-hidden="true" /><span className={`v ${live.liked ? 'on' : ''}`}>{live.liked ? '已收藏' : '收藏'}</span>
              </button>
              <button className="pp-kv" onClick={() => setQueueOpen(true)}>
                <span>下一首</span><span className="lead" aria-hidden="true" /><span className="v">{next ? `${next.title} · ${disp(next.artist)}` : '无'}</span>
              </button>
              <button className="pp-kv" style={{ paddingBottom: 0 }} onClick={sleepMenu}>
                <span>定时停止</span><span className="lead" aria-hidden="true" /><span className={`v ${sleepLeft ? 'on' : ''}`}>{sleepLeft || '关'}</span>
              </button>
            </div>
            <Tear flip />
          </div>
          <div style={{ flex: 1, minHeight: 8 }} />
          <div className="pp-transport">
            <button className={`pp-ibtn ${queue.shuffle ? 'on' : 'dim'}`} aria-label={`随机播放：${queue.shuffle ? '开' : '关'}`} aria-pressed={queue.shuffle} onClick={() => player.setShuffle(!queue.shuffle)}>{I.shuffle()}</button>
            <button className="pp-ibtn" aria-label="上一首" onClick={() => player.prev()}>{I.prev()}</button>
            {playBtn()}
            <button className="pp-ibtn" aria-label="下一首" onClick={() => player.next()}>{I.next()}</button>
            <button className={`pp-ibtn ${queue.repeat !== 'off' ? 'on' : 'dim'}`} aria-label={`循环：${queue.repeat === 'one' ? '单曲' : queue.repeat === 'all' ? '全部' : '关'}`} onClick={() => player.cycleRepeat()}>
              {I.repeat()}{queue.repeat === 'one' && <span className="badge">1</span>}
            </button>
          </div>
          <div className="pp-np-actions">
            <button className="pp-btn sec" onClick={() => toggleLyrics(true)}>{I.lyrics()}歌词</button>
            <button className="pp-btn sec" onClick={() => setQueueOpen(true)}>{I.queue()}队列</button>
          </div>
        </div>
      ))}
    </div>
  );
}
