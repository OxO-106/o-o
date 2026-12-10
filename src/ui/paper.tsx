// The "Paper" look: 京华老宋体 on ivory paper, receipts for the player and search.
// Only the main screens are drawn differently; deeper screens (album, playlist, settings…) reuse the
// classic components and pick up Paper's colours and font from paper.css.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { player } from '../player/player';
import { toggleLike } from '../lib/actions';
import { db } from '../lib/db';
import { search, type Track } from '../lib/library';
import { albumKey, formatTime } from '../lib/text';
import { useTrackMenu } from './components';
import { useLibrary, usePlayer, usePlayerTime } from './hooks';
import { LyricsPanel } from './lyricsView';
import { useShell, type Route, type Tab } from './shell';
import { disp } from './look';

// ---------- small pieces ----------
const svg = (d: ReactNode, size = 22, sw = 1.7) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
export const PIcon = {
  home: (s?: number) => svg(<path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z" />, s),
  search: (s?: number) => svg(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>, s),
  library: (s?: number) => svg(<path d="M5 4v16M10 4v16M15 4l4 16" />, s),
  gear: (s?: number) => svg(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" /></>, s, 1.6),
  down: (s?: number) => svg(<path d="m6 9 6 6 6-6" />, s, 1.8),
  back: (s?: number) => svg(<path d="m15 6-6 6 6 6" />, s, 1.8),
  more: (s = 22) => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></svg>,
  pause: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="5" width="2.6" height="14" rx="1" /><rect x="14.4" y="5" width="2.6" height="14" rx="1" /></svg>,
  play: (s = 18) => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>,
  prev: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 5v14l-10-7zM5 5h2.5v14H5z" /></svg>,
  next: (s = 20) => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 5v14l10-7zM16.5 5H19v14h-2.5z" /></svg>,
  scissors: (s = 16) => svg(<><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12" /></>, s, 1.6),
};

/** Zig-zag torn edge of a receipt. */
export function Tear({ flip }: { flip?: boolean }) {
  const pts: string[] = [];
  for (let x = 0; x <= 340; x += 10) pts.push(`${x},${x % 20 === 0 ? 0 : 8}`);
  return (
    <svg className={`pp-tear ${flip ? 'flip' : ''}`} viewBox="0 0 340 8" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,8 ${pts.join(' ')} 340,8`} />
    </svg>
  );
}

function Lead() {
  return <span className="pp-lead" aria-hidden="true" />;
}

function playList(tracks: Track[], i: number) {
  player.playTracks(tracks.map((t) => t.id), i, { shuffle: false });
}

function ItemRow({ n, title, right, onClick, highlight }: { n?: string; title: string; right: string; onClick: () => void; highlight?: string }) {
  return (
    <button className="pp-item" onClick={onClick}>
      {n !== undefined && <span className="pp-num">{n}</span>}
      <span className="pp-item-title">{highlight ? <Mark text={title} q={highlight} /> : title}</span>
      <Lead />
      <span className="pp-item-right">{right}</span>
    </button>
  );
}

/** Matching characters printed in reverse, like a highlighter on a receipt. */
function Mark({ text, q }: { text: string; q: string }) {
  const needle = q.trim().toLowerCase();
  const i = needle ? text.toLowerCase().indexOf(needle) : -1;
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + needle.length)}</mark>{text.slice(i + needle.length)}</>;
}

function NeedsMusic() {
  const { push } = useShell();
  return (
    <div className="pp-empty">
      <p className="pp-empty-title">还没有音乐</p>
      <p className="pp-muted">从“文件”App 导入歌曲、.zip 压缩包或整个文件夹。</p>
      <button className="pp-btn dark" onClick={() => push({ name: 'import' })}>导入音乐</button>
    </div>
  );
}

// ---------- Home ----------
export function PaperHome() {
  const { tracks, playlists, loaded } = useLibrary();
  const { push } = useShell();
  const recent = useMemo(() => tracks.filter((t) => t.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 8), [tracks]);
  const added = useMemo(() => tracks.slice().sort((a, b) => b.addedAt - a.addedAt).slice(0, 8), [tracks]);
  const liked = tracks.filter((t) => t.liked).length;
  const list = recent.length ? recent : added;

  return (
    <div className="pp-page">
      <header className="pp-top">
        <span className="pp-logo">o-o</span>
        <button className="pp-icon" aria-label="设置" onClick={() => push({ name: 'settings' })}>{PIcon.gear(20)}</button>
      </header>
      {loaded && !tracks.length ? (
        <NeedsMusic />
      ) : (
        <>
          <div className="pp-cards">
            <button className="pp-card" onClick={() => push({ name: 'liked' })}>
              <span className="pp-card-tag">♥ 喜欢</span>
              <span className="pp-card-title">喜欢的歌</span>
              <span className="pp-muted small">{liked} 首</span>
            </button>
            <button className="pp-card" onClick={() => player.playTracks(tracks.map((t) => t.id), Math.floor(Math.random() * tracks.length), { shuffle: true })}>
              <span className="pp-card-tag">⇄ 随机</span>
              <span className="pp-card-title">随机播放</span>
              <span className="pp-muted small">全部 {tracks.length.toLocaleString()} 首</span>
            </button>
          </div>
          <section className="pp-section">
            <div className="pp-section-head">
              <h2>{recent.length ? '最近播放' : '最近加入'}</h2>
              <button className="pp-link" onClick={() => push(recent.length ? { name: 'recent' } : { name: 'songs' })}>全部 ›</button>
            </div>
            {list.map((t, i) => (
              <ItemRow key={t.id} n={String(i + 1).padStart(2, '0')} title={t.title} right={`${disp(t.artist)} · ${formatTime(t.duration)}`} onClick={() => playList(list, i)} />
            ))}
          </section>
          {playlists.length > 0 && (
            <section className="pp-section">
              <div className="pp-section-head"><h2>歌单</h2></div>
              {playlists.slice(0, 6).map((p) => (
                <ItemRow key={p.id} title={p.name} right={`${p.trackIds.length} 首`} onClick={() => push({ name: 'playlist', id: p.id })} />
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}

// ---------- Search (a query slip) ----------
let lastQuery = '';
type Filter = 'all' | 'songs' | 'albums' | 'artists';

export function PaperSearch() {
  const { tracks, albums, artists } = useLibrary();
  const { push } = useShell();
  const [q, setQState] = useState(lastQuery);
  const [filter, setFilter] = useState<Filter>('all');
  const setQ = (v: string) => {
    lastQuery = v;
    setQState(v);
  };
  const r = useMemo(() => search(q, tracks, albums, artists), [q, tracks, albums, artists]);
  const count = r.tracks.length + r.albums.length + r.artists.length;
  const show = (f: Filter) => filter === 'all' || filter === f;
  const FILTERS: [Filter, string][] = [['all', '全部'], ['songs', '歌曲'], ['albums', '专辑'], ['artists', '歌手']];

  return (
    <div className="pp-counter">
      <div className="pp-receipt">
        <div className="pp-paper">
          <div className="pp-slip-head"><h1>查询单</h1><span className="pp-muted small">共 {tracks.length.toLocaleString()} 首</span></div>
          <label className="pp-query">
            {PIcon.search(16)}
            <input
              type="search"
              placeholder="歌名、专辑、歌手"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="search"
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            {q ? <button className="pp-clear" aria-label="清除" onClick={() => setQ('')}>×</button> : null}
          </label>
          <div className="pp-chips">
            {FILTERS.map(([f, label]) => (
              <button key={f} className={`pp-chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>{label}</button>
            ))}
          </div>
          {!q.trim() ? (
            <p className="pp-muted pp-hint">输入要找的歌、专辑或歌手。</p>
          ) : !count ? (
            <p className="pp-muted pp-hint">音乐库里没有“{q}”。</p>
          ) : (
            <>
              {show('songs') && r.tracks.length > 0 && (
                <>
                  <div className="pp-sec">歌曲</div>
                  {r.tracks.slice(0, filter === 'all' ? 12 : 50).map((t, i) => (
                    <ItemRow key={t.id} title={t.title} highlight={q} right={`${disp(t.artist)} · ${formatTime(t.duration)}`} onClick={() => playList(r.tracks, i)} />
                  ))}
                </>
              )}
              {show('albums') && r.albums.length > 0 && (
                <>
                  <div className="pp-sec">专辑</div>
                  {r.albums.slice(0, filter === 'all' ? 8 : 50).map((a) => (
                    <ItemRow key={a.key} title={disp(a.name)} highlight={q} right={`${disp(a.artist)} · ${a.tracks.length} 首`} onClick={() => push({ name: 'album', key: a.key })} />
                  ))}
                </>
              )}
              {show('artists') && r.artists.length > 0 && (
                <>
                  <div className="pp-sec">歌手</div>
                  {r.artists.slice(0, filter === 'all' ? 8 : 50).map((a) => (
                    <ItemRow key={a.name} title={disp(a.name)} highlight={q} right={`${a.tracks.length} 首`} onClick={() => push({ name: 'artist', artist: a.name })} />
                  ))}
                </>
              )}
              <div className="pp-total"><span>合计</span><span>{count} 项</span></div>
            </>
          )}
        </div>
        <Tear flip />
      </div>
    </div>
  );
}

// ---------- Library (an index printed on a receipt) ----------
export function PaperLibrary() {
  const { tracks, albums, artists, playlists } = useLibrary();
  const { push } = useShell();
  const rows: [string, string, string, Route][] = [
    ['A', '歌单', String(playlists.length), { name: 'playlists' }],
    ['B', '喜欢的歌', String(tracks.filter((t) => t.liked).length), { name: 'liked' }],
    ['C', '最近播放', '›', { name: 'recent' }],
    ['D', '歌曲', tracks.length.toLocaleString(), { name: 'songs' }],
    ['E', '专辑', String(albums.length), { name: 'albums' }],
    ['F', '歌手', String(artists.length), { name: 'artists' }],
    ['G', '导入音乐', '→', { name: 'import' }],
  ];
  return (
    <div className="pp-counter">
      <div className="pp-receipt">
        <div className="pp-paper">
          <div className="pp-slip-head"><h1>音乐库</h1><button className="pp-icon" aria-label="设置" onClick={() => push({ name: 'settings' })}>{PIcon.gear(18)}</button></div>
          <div className="pp-rule" />
          {rows.map(([n, label, right, to]) => (
            <ItemRow key={n} n={n} title={label} right={right} onClick={() => push(to)} />
          ))}
          <div className="pp-total"><span>合计</span><span>{tracks.length.toLocaleString()} 首</span></div>
        </div>
        <Tear flip />
      </div>
    </div>
  );
}

// ---------- mini player + tab bar ----------
export function PaperMini() {
  const { track, playing } = usePlayer();
  const { position, duration } = usePlayerTime();
  const { byId } = useLibrary();
  const { setNowPlaying } = useShell();
  if (!track) return null;
  const live = byId.get(track.id) ?? track;
  const pct = duration ? (position / duration) * 100 : 0;
  return (
    <div className="pp-mini" onClick={() => setNowPlaying(true)}>
      <div className="pp-mini-text">
        <div className="pp-mini-title">{live.title} <span className="pp-muted">— {disp(live.artist)}</span></div>
        <div className="pp-mini-progress">
          <span className="pp-mini-track"><span style={{ width: `${pct}%` }} /></span>
          <span className="pp-muted">{formatTime(position)}</span>
        </div>
      </div>
      <button className="pp-mini-btn" aria-label={playing ? '暂停' : '播放'} onClick={(e) => { e.stopPropagation(); player.toggle(); }}>
        {playing ? PIcon.pause() : PIcon.play()}
      </button>
    </div>
  );
}

const TABS: { id: Tab; label: string; icon: () => ReactNode }[] = [
  { id: 'home', label: '主页', icon: () => PIcon.home() },
  { id: 'search', label: '搜索', icon: () => PIcon.search() },
  { id: 'library', label: '音乐库', icon: () => PIcon.library() },
];

export function PaperTabBar() {
  const { tab, setTab } = useShell();
  return (
    <nav className="pp-tabbar">
      {TABS.map((t) => (
        <button key={t.id} className={tab === t.id ? 'on' : ''} aria-label={t.label} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
          {t.icon()}
        </button>
      ))}
    </nav>
  );
}

// ---------- Now Playing: a receipt (and the lyrics, still on receipt paper) ----------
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

function Scrub() {
  const { position, duration } = usePlayerTime();
  const [scrub, setScrub] = useState<number | null>(null);
  const shown = scrub ?? position;
  const pct = duration ? Math.min(100, (shown / duration) * 100) : 0;
  const commit = () => {
    if (scrub != null) player.seek(scrub);
    setScrub(null);
  };
  return (
    <>
      <div className="pp-scrub">
        <div className="bar" />
        <div className="fill" style={{ width: `${pct}%` }} />
        <div className="head" style={{ left: `calc(${pct}% - 1px)` }} />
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
      <div className="pp-times"><span>{formatTime(shown)}</span><span>{formatTime(duration)}</span></div>
    </>
  );
}

export function PaperNowPlaying() {
  const { nowPlaying, setNowPlaying, setQueueOpen, goTo } = useShell();
  const { track, playing, queue } = usePlayer();
  const { byId } = useLibrary();
  const menu = useTrackMenu();
  const [dy, setDy] = useState(0);
  const start = useRef<number | null>(null);
  const [showLyrics, setShowLyrics] = useState(readFlag);
  const live = track ? byId.get(track.id) ?? track : null;
  const lyrics = useLiveQuery(async () => (track ? (await db.lyrics.get(track.id)) ?? null : null), [track?.id]);
  const { position, duration } = usePlayerTime();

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

  const touch = {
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
  const repeatLabel = queue.repeat === 'one' ? '单曲' : queue.repeat === 'all' ? '全部' : '关';

  return (
    <div className={`pp-now ${nowPlaying ? 'open' : ''}`} style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}>
      {live && (
        <div className="pp-now-inner">
          <div className="pp-now-head" {...touch}>
            {showLyrics ? (
              <button aria-label="返回" onClick={() => toggleLyrics(false)}>{PIcon.back()}</button>
            ) : (
              <button aria-label="收起" onClick={() => setNowPlaying(false)}>{PIcon.down(24)}</button>
            )}
            <span>{showLyrics ? '歌词' : 'o-o · 点唱机'}</span>
            <button aria-label="更多" onClick={() => menu(live)}>{PIcon.more()}</button>
          </div>

          {showLyrics ? (
            <div className="pp-lyrics">
              <div className="pp-receipt">
                <Tear />
                <div className="pp-paper">
                  <div className="pp-lyrics-meta"><span>{live.title} · {disp(live.artist)}</span><span>{formatTime(position)} / {formatTime(duration)}</span></div>
                  <div className="pp-rule" />
                  <LyricsPanel lyrics={lyrics} track={live} />
                </div>
                <Tear flip />
              </div>
              <div className="pp-ctl">
                <button className="side" aria-label="上一首" onClick={() => player.prev()}>{PIcon.prev()}</button>
                <button className="play" aria-label={playing ? '暂停' : '播放'} onClick={() => player.toggle()}>{playing ? PIcon.pause(16) : PIcon.play(16)}{playing ? '暂停' : '播放'}</button>
                <button className="side" aria-label="下一首" onClick={() => player.next()}>{PIcon.next()}</button>
              </div>
            </div>
          ) : (
            <>
              <div className="pp-receipt">
                <Tear />
                <div className="pp-paper">
                  <div className="pp-center">正在播放</div>
                  <div className="pp-meta"><span>第 {queue.index + 1} 首 / 共 {queue.items.length} 首</span><span>{clock()}</span></div>
                  <div className="pp-rule" />
                  <h1>{live.title}</h1>
                  <div className="pp-now-sub">
                    <button onClick={() => goTo({ name: 'artist', artist: live.artist })}>{disp(live.artist)}</button>
                    {live.album && <> — <button onClick={() => goTo({ name: 'album', key: albumKey(live.album, live.albumArtist || live.artist) })}>《{disp(live.album)}》</button></>}
                  </div>
                  {playing && <span className="pp-stamp" aria-hidden="true">播放中</span>}
                  <Scrub />
                  <div className="pp-ctl">
                    <button className="side" aria-label="上一首" onClick={() => player.prev()}>{PIcon.prev()}</button>
                    <button className="play" aria-label={playing ? '暂停' : '播放'} onClick={() => player.toggle()}>{playing ? PIcon.pause(16) : PIcon.play(16)}{playing ? '暂停' : '播放'}</button>
                    <button className="side" aria-label="下一首" onClick={() => player.next()}>{PIcon.next()}</button>
                  </div>
                  <div className="pp-rule" />
                  <button className="pp-line" aria-pressed={queue.shuffle} onClick={() => player.setShuffle(!queue.shuffle)}>
                    <span>随机播放</span><Lead /><span className={queue.shuffle ? 'on' : ''}>{queue.shuffle ? '开' : '关'}</span>
                  </button>
                  <button className="pp-line" onClick={() => player.cycleRepeat()}>
                    <span>循环</span><Lead /><span className={queue.repeat !== 'off' ? 'on' : ''}>{repeatLabel}</span>
                  </button>
                  <button className="pp-line" aria-pressed={!!live.liked} onClick={() => void toggleLike(live.id)}>
                    <span>喜欢</span><Lead /><span className={live.liked ? 'on' : ''}>{live.liked ? '♥ 已收藏' : '收藏'}</span>
                  </button>
                  <div className="pp-line dim">
                    <span>下一首</span><Lead /><span className="val">{next ? `${next.title} · ${disp(next.artist)}` : '无'}</span>
                  </div>
                </div>
                <Tear flip />
              </div>
              <div className="pp-cut">{PIcon.scissors()}<i />沿此撕下</div>
              <div className="pp-coupons">
                <button className="pp-coupon" onClick={() => toggleLyrics(true)}><small>优惠券 · 歌词</small><span>歌词 →</span></button>
                <button className="pp-coupon" onClick={() => setQueueOpen(true)}><small>优惠券 · 队列</small><span>队列 →</span></button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
