// Discover tab: the Billboard Hot 100 (facts only, no audio) with song and artist info,
// and the Playlist Maker (genre → popular singers → their best-known songs → a list).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  cachedChart, highlights, leadArtist, loadChart, loadDates, movement, neighbour, rankHistory, splitArtists,
  type ChartEntry, type Move,
} from '../lib/billboard';
import {
  album as loadAlbum, artistsForGenre, compactNumber, findArtist, findSong, GENRE_BUTTONS, matchQqGenre, searchSingers, topSongs, wikiSummary,
  artist as loadArtist, type DzArtist, type DzTrack,
} from '../lib/musicInfo';
import {
  clearDraft, deleteList, linkPlaylist, listAsText, moveInDraft, removeFromDraft, removeFromList, renameList, saveDraft,
  setDraftGenre, setInDraft, toggleDraft, useMade, type MadeSong,
} from '../lib/madeLists';
import { albumSongs, searchAlbums, searchSoundtracks, type WebAlbum } from '../lib/albums';
import { genreLabel } from '../lib/qqMusic';
import { createLinkedPlaylist } from '../lib/actions';
import { findInLibrary, indexLibrary } from '../lib/songMatch';
import type { Track } from '../lib/library';
import { formatTime } from '../lib/text';
import { player } from '../player/player';
import { Header } from './components';
import { useLibrary } from './hooks';
import { tr } from './look';
import { useShell } from './shell';
import * as Icon from './icons';

// ---------- small helpers ----------
function useAsync<T>(make: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setState((s) => ({ data: s.data, loading: true }));
    make().then(
      (data) => live && setState({ data, loading: false }),
      (e: unknown) => live && setState({ error: e instanceof Error ? e.message : String(e), loading: false }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { ...state, retry: () => setN((x) => x + 1) };
}

export function WebCover({ url, label, round, className = '' }: { url?: string; label?: string; round?: boolean; className?: string }) {
  const [bad, setBad] = useState(false);
  return (
    <div className={`cover ${round ? 'round' : ''} ${className}`}>
      {url && !bad ? (
        <img src={url} alt="" draggable={false} loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />
      ) : (
        <div className="cover-ph" data-seed={seed(label)}><Icon.Note size={22} /></div>
      )}
    </div>
  );
}

function seed(s = '') {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h) % 6;
}

function Loading({ what }: { what?: string }) {
  return <div className="dc-state"><span className="spinner" />{what ?? tr('Loading…', '载入中…')}</div>;
}

function Failed({ retry, msg, title }: { retry: () => void; msg?: string; title?: string }) {
  return (
    <div className="dc-state col">
      <span>{title ?? tr("Couldn't load this. Check the connection.", '载入失败，请检查网络。')}</span>
      {msg && <span className="muted small">{msg}</span>}
      <button className="pill" onClick={retry}>{tr('Try again', '重试')}</button>
    </div>
  );
}

function Title({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return <div className="dc-title"><h2>{children}</h2>{right}</div>;
}

function fmtDate(d: string) {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(tr('en-US', 'zh-CN'), { year: 'numeric', month: 'short', day: 'numeric' });
}

function toMade(t: DzTrack): MadeSong {
  return { id: t.id, title: t.title, artist: t.artist.name, album: t.album.title, cover: t.album.cover_medium, duration: t.duration, ...(t.aka?.length ? { aka: t.aka } : {}) };
}

/** The user's own tracks by match key, for "in your library" marks. */
function useLibraryIndex() {
  const { tracks } = useLibrary();
  return useMemo(() => indexLibrary(tracks), [tracks]);
}

function MoveBadge({ m, big }: { m: Move; big?: boolean }) {
  const cls = `dc-move ${m.kind} ${big ? 'big' : ''}`;
  switch (m.kind) {
    case 'new': return <span className={cls}>{tr('NEW', '新')}</span>;
    case 're': return <span className={cls}>{tr('RE', '回')}</span>;
    case 'up': return <span className={cls} aria-label={tr(`up ${m.by}`, `上升 ${m.by}`)}>▲{m.by}</span>;
    case 'down': return <span className={cls} aria-label={tr(`down ${m.by}`, `下降 ${m.by}`)}>▼{m.by}</span>;
    default: return <span className={cls} aria-label={tr('no change', '持平')}>–</span>;
  }
}

function moveText(e: ChartEntry): string {
  const m = movement(e);
  switch (m.kind) {
    case 'new': return tr('Debuts this week', '本周首次上榜');
    case 're': return tr('Back on the chart this week', '本周重回榜单');
    case 'up': return tr(`Up ${m.by} from No. ${e.lastWeek}`, `比上周第 ${e.lastWeek} 名上升 ${m.by} 位`);
    case 'down': return tr(`Down ${m.by} from No. ${e.lastWeek}`, `比上周第 ${e.lastWeek} 名下降 ${m.by} 位`);
    default: return tr('Same place as last week', '与上周持平');
  }
}

// ---------- Discover (tab root) ----------
export function DiscoverScreen() {
  const { push } = useShell();
  const made = useMade();
  const chart = useAsync(() => loadChart(), []);
  const c = chart.data ?? cachedChart();
  return (
    <div className="screen">
      <Header title={tr('Discover', '发现')} large />
      <section className="dc-card">
        <Title right={<button className="text-btn" onClick={() => push({ name: 'chart' })}>{tr('All 100', '全部 100')}</button>}>
          Billboard Hot 100
        </Title>
        <p className="muted small dc-pad">{c ? tr(`Chart week of ${fmtDate(c.date)}`, `${fmtDate(c.date)} 当周榜单`) : tr("This week's top songs in the US", '美国本周热门单曲')}</p>
        {c ? (
          <div className="list">
            {c.entries.slice(0, 5).map((e) => <ChartRow key={e.rank} e={e} date={c.date} />)}
          </div>
        ) : chart.error ? <Failed retry={chart.retry} /> : <Loading />}
      </section>

      <section className="dc-card">
        <Title>{tr('Playlist Maker', '歌单工坊')}</Title>
        <p className="muted small dc-pad">{tr('Pick a genre, choose singers, then their best-known songs.', '选一个曲风，挑歌手，再挑他们的代表作，做成歌单。')}</p>
        <div className="dc-pad dc-actions">
          <button className="pill accent" onClick={() => push({ name: 'maker' })}><Icon.Plus size={18} />{made.draft.length ? tr('Continue', '继续') : tr('Start', '开始')}</button>
          {made.draft.length > 0 && <button className="pill" onClick={() => push({ name: 'makerDraft' })}>{tr(`${made.draft.length} songs`, `已选 ${made.draft.length} 首`)}</button>}
        </div>
      </section>

      {made.saved.length > 0 && (
        <section>
          <div className="section-title">{tr('Your made lists', '做好的歌单')}</div>
          <div className="list">
            {made.saved.map((l) => (
              <button key={l.id} className="row" onClick={() => push({ name: 'madeList', id: l.id })}>
                <div className="dc-mosaic">{l.songs.slice(0, 4).map((s) => <WebCover key={s.id} url={s.cover} label={s.album} />)}</div>
                <div className="row-text">
                  <div className="row-title">{l.name}</div>
                  <div className="row-sub">{[l.genre, tr(`${l.songs.length} songs`, `${l.songs.length} 首`)].filter(Boolean).join(' · ')}</div>
                </div>
                <Icon.ChevronRight size={18} className="muted" />
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ---------- Hot 100 ----------
type ChartFilter = 'all' | 'top10' | 'up' | 'down' | 'new';
let lastFilter: ChartFilter = 'all';

function ChartRow({ e, date }: { e: ChartEntry; date: string }) {
  const { push } = useShell();
  return (
    <button className="row dc-chart-row" onClick={() => push({ name: 'chartSong', song: e.song, artist: e.artist, date })}>
      <span className="dc-rank">{e.rank}</span>
      <MoveBadge m={movement(e)} />
      <div className="row-text">
        <div className="row-title">{e.song}</div>
        <div className="row-sub">{e.artist}</div>
      </div>
      <div className="dc-stat">
        <span>{tr(`Peak ${e.peak}`, `最高 ${e.peak}`)}</span>
        <span>{tr(`${e.weeks} wk${e.weeks === 1 ? '' : 's'}`, `${e.weeks} 周`)}</span>
      </div>
    </button>
  );
}

export function ChartScreen({ date }: { date?: string }) {
  const { push, pop } = useShell();
  const chart = useAsync(() => loadChart(date), [date]);
  const dates = useAsync(() => loadDates(), []);
  const [filter, setFilterState] = useState<ChartFilter>(lastFilter);
  const setFilter = (f: ChartFilter) => {
    lastFilter = f;
    setFilterState(f);
  };
  const c = chart.data;
  const hl = useMemo(() => (c ? highlights(c.entries) : null), [c]);
  const shown = useMemo(() => {
    if (!c) return [];
    const m = (e: ChartEntry) => movement(e);
    switch (filter) {
      case 'top10': return c.entries.slice(0, 10);
      case 'up': return c.entries.filter((e) => m(e).kind === 'up').sort((a, b) => (b.lastWeek! - b.rank) - (a.lastWeek! - a.rank));
      case 'down': return c.entries.filter((e) => m(e).kind === 'down').sort((a, b) => (a.lastWeek! - a.rank) - (b.lastWeek! - b.rank));
      case 'new': return c.entries.filter((e) => ['new', 're'].includes(m(e).kind));
      default: return c.entries;
    }
  }, [c, filter]);

  const prev = c && dates.data ? neighbour(dates.data, c.date, -1) : undefined;
  const next = c && dates.data ? neighbour(dates.data, c.date, 1) : undefined;
  // Moving between weeks replaces this page rather than stacking up history.
  const go = (d: string) => {
    pop();
    setTimeout(() => push({ name: 'chart', date: d }), 0);
  };
  const filters: [ChartFilter, string][] = [
    ['all', tr('All', '全部')], ['top10', tr('Top 10', '前十')], ['up', tr('Climbing', '上升')], ['down', tr('Falling', '下降')], ['new', tr('New & back', '新上榜')],
  ];

  return (
    <div className="screen">
      <Header title="Hot 100" />
      <div className="dc-week">
        <button className="icon-btn" disabled={!prev} aria-label={tr('Previous week', '上一周')} onClick={() => prev && go(prev)}><Icon.Back size={20} /></button>
        <span>{c ? tr(`Week of ${fmtDate(c.date)}`, `${fmtDate(c.date)} 当周`) : '…'}</span>
        <button className="icon-btn" disabled={!next} aria-label={tr('Next week', '下一周')} onClick={() => next && go(next)}><Icon.ChevronRight size={20} /></button>
      </div>
      {!c ? (chart.error ? <Failed retry={chart.retry} msg={chart.error} /> : <Loading />) : (
        <>
          {hl && (
            <div className="dc-highlights">
              <Highlight label={tr('No. 1', '第一名')} e={c.entries[0]} date={c.date} note={c.entries[0] && moveText(c.entries[0])} />
              {hl.biggestGain && <Highlight label={tr('Biggest jump', '最大升幅')} e={hl.biggestGain} date={c.date} note={`▲${hl.biggestGain.lastWeek! - hl.biggestGain.rank} → No. ${hl.biggestGain.rank}`} />}
              {hl.topDebut && <Highlight label={tr('Top debut', '最高新上榜')} e={hl.topDebut} date={c.date} note={tr(`New at No. ${hl.topDebut.rank} · ${hl.debuts} debuts`, `新上榜第 ${hl.topDebut.rank} 名 · 本周共 ${hl.debuts} 首新歌`)} />}
              {hl.biggestFall && <Highlight label={tr('Biggest drop', '最大跌幅')} e={hl.biggestFall} date={c.date} note={`▼${hl.biggestFall.rank - hl.biggestFall.lastWeek!} → No. ${hl.biggestFall.rank}`} />}
              {hl.longest && <Highlight label={tr('Longest run', '在榜最久')} e={hl.longest} date={c.date} note={tr(`${hl.longest.weeks} weeks on the chart`, `在榜 ${hl.longest.weeks} 周`)} />}
            </div>
          )}
          <div className="segmented">
            {filters.map(([f, label]) => (
              <button key={f} className={filter === f ? 'on' : ''} aria-pressed={filter === f} onClick={() => setFilter(f)}>{label}</button>
            ))}
          </div>
          <div className="list">
            {shown.map((e) => <ChartRow key={e.rank} e={e} date={c.date} />)}
            {!shown.length && <p className="muted pad center">{tr('Nothing here this week.', '本周没有。')}</p>}
          </div>
          <p className="muted small pad center">{tr('Chart data: Billboard, via the open billboard-hot-100 archive.', '榜单数据：Billboard（经开源 billboard-hot-100 存档）。')}</p>
        </>
      )}
    </div>
  );
}

function Highlight({ label, e, date, note }: { label: string; e: ChartEntry; date: string; note?: string }) {
  const { push } = useShell();
  return (
    <button className="dc-hl" onClick={() => push({ name: 'chartSong', song: e.song, artist: e.artist, date })}>
      <span className="dc-hl-label">{label}</span>
      <b>{e.song}</b>
      <span className="muted small ellipsis">{e.artist}</span>
      {note && <span className="dc-hl-note">{note}</span>}
    </button>
  );
}

// ---------- one chart song ----------
export function ChartSongScreen({ song, artist, date }: { song: string; artist: string; date: string }) {
  const { push } = useShell();
  const lib = useLibraryIndex();
  const made = useMade();
  const chart = useAsync(() => loadChart(date), [date]);
  const entry = chart.data?.entries.find((e) => e.song === song && e.artist === artist);
  const dz = useAsync(() => findSong(song, leadArtist(artist)), [song, artist]);
  const albumInfo = useAsync(async () => (dz.data ? loadAlbum(dz.data.album.id) : null), [dz.data?.album.id]);
  const wiki = useAsync(() => wikiSummary(song, 'song'), [song]);
  const history = useAsync(async () => {
    const all = await loadDates();
    const i = all.indexOf(date);
    const weeks = all.slice(Math.max(0, i - 15), i + 1);
    return rankHistory(song, artist, weeks);
  }, [song, artist, date]);
  const mine = findInLibrary(lib, { title: song, artist });
  const inDraft = dz.data ? made.draft.some((s) => s.id === dz.data!.id) : false;

  return (
    <div className="screen">
      <Header title={tr('Song', '单曲')} />
      <div className="hero">
        <WebCover url={dz.data?.album.cover_big} label={song} className="hero-cover" />
        <h1 className="hero-title">{song}</h1>
        <div className="dc-artists">
          {splitArtists(artist).map((a) => (
            <button key={a} className="dc-chip" onClick={() => push({ name: 'webArtist', artist: a })}>{a}<Icon.ChevronRight size={14} /></button>
          ))}
        </div>
      </div>

      {entry && (
        <>
          <div className="dc-move-line"><MoveBadge m={movement(entry)} big /><span>{moveText(entry)}</span></div>
          <div className="dc-stats">
            <Stat v={`#${entry.rank}`} k={tr('This week', '本周')} />
            <Stat v={entry.lastWeek ? `#${entry.lastWeek}` : '–'} k={tr('Last week', '上周')} />
            <Stat v={`#${entry.peak}`} k={tr('Peak', '最高')} />
            <Stat v={String(entry.weeks)} k={tr('Weeks on', '在榜周数')} />
          </div>
        </>
      )}

      <Title>{tr('Rank over recent weeks', '近期排名走势')}</Title>
      {history.data ? <RankChart points={history.data} /> : history.error ? <Failed retry={history.retry} /> : <Loading />}

      <Title>{tr('About the song', '关于这首歌')}</Title>
      <div className="dc-kv">
        {dz.loading && !dz.data && <Loading />}
        {dz.data && (
          <>
            <KV k={tr('Album', '专辑')} v={dz.data.album.title} />
            <KV k={tr('Length', '时长')} v={formatTime(dz.data.duration)} />
            {albumInfo.data?.release_date && <KV k={tr('Released', '发行')} v={albumInfo.data.release_date} />}
            {albumInfo.data?.label && <KV k={tr('Label', '厂牌')} v={albumInfo.data.label} />}
            {!!albumInfo.data?.genres?.data.length && <KV k={tr('Genre', '曲风')} v={albumInfo.data.genres.data.map((g) => g.name).join(', ')} />}
            {dz.data.explicit_lyrics && <KV k={tr('Lyrics', '歌词')} v={tr('Explicit', '含不雅内容')} />}
          </>
        )}
        {!dz.loading && !dz.data && <p className="muted small">{tr('No album details found.', '没找到专辑信息。')}</p>}
      </div>
      {wiki.data && <Bio w={wiki.data} />}

      <div className="dc-pad dc-actions" style={{ paddingTop: 16 }}>
        {mine && <button className="pill accent" onClick={() => player.playTracks([mine.id], 0, { shuffle: false })}><Icon.Play size={18} />{tr('Play from your library', '播放音乐库里的这首')}</button>}
        {dz.data && (
          <button className="pill" onClick={() => toggleDraft(toMade(dz.data!))}>
            {inDraft ? <><Icon.HeartFill size={16} />{tr('In your new list', '已加入新歌单')}</> : <><Icon.Plus size={18} />{tr('Add to Playlist Maker', '加入歌单工坊')}</>}
          </button>
        )}
      </div>
    </div>
  );
}

function Stat({ v, k }: { v: string; k: string }) {
  return <div className="dc-stat-box"><b>{v}</b><span>{k}</span></div>;
}

function KV({ k, v }: { k: string; v: string }) {
  return <div className="dc-kv-row"><span>{k}</span><span className="lead" aria-hidden="true" /><span>{v}</span></div>;
}

function Bio({ w }: { w: { extract: string; url: string; description?: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="dc-bio">
      {w.description && <div className="muted small">{w.description}</div>}
      <p className={open ? '' : 'clamp'} onClick={() => setOpen(!open)}>{w.extract}</p>
      <a className="small muted" href={w.url} target="_blank" rel="noreferrer">{tr('From Wikipedia', '来自维基百科')}</a>
    </div>
  );
}

/** Rank line: No. 1 at the top, No. 100 at the bottom; gaps where the song was off the chart. */
function RankChart({ points }: { points: { date: string; rank: number | null }[] }) {
  const W = 320;
  const H = 120;
  const pad = { l: 28, r: 10, t: 10, b: 20 };
  const x = (i: number) => pad.l + (points.length < 2 ? 0 : (i * (W - pad.l - pad.r)) / (points.length - 1));
  const y = (r: number) => pad.t + ((r - 1) / 99) * (H - pad.t - pad.b);
  const segs: string[] = [];
  let cur = '';
  points.forEach((p, i) => {
    if (p.rank == null) {
      if (cur) segs.push(cur);
      cur = '';
    } else cur += `${cur ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.rank).toFixed(1)}`;
  });
  if (cur) segs.push(cur);
  const on = points.filter((p) => p.rank != null);
  if (!on.length) return <p className="muted small dc-pad">{tr('Not on the chart in recent weeks.', '近期不在榜上。')}</p>;
  const best = Math.min(...on.map((p) => p.rank!));
  return (
    <div className="dc-pad">
      <svg className="dc-rankchart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr(`Rank over ${points.length} weeks, best No. ${best}`, `${points.length} 周排名走势，最高第 ${best} 名`)}>
        {[1, 25, 50, 75, 100].map((r) => (
          <g key={r}>
            <line x1={pad.l} x2={W - pad.r} y1={y(r)} y2={y(r)} className="grid" />
            <text x={pad.l - 6} y={y(r) + 3} textAnchor="end">{r}</text>
          </g>
        ))}
        {segs.map((d, i) => <path key={i} d={d} className="line" />)}
        {points.map((p, i) => p.rank != null && <circle key={i} cx={x(i)} cy={y(p.rank)} r={i === points.length - 1 ? 4 : 2.5} className={i === points.length - 1 ? 'dot last' : 'dot'}><title>{`${p.date}: #${p.rank}`}</title></circle>)}
        <text x={pad.l} y={H - 4}>{points[0].date.slice(5)}</text>
        <text x={W - pad.r} y={H - 4} textAnchor="end">{points[points.length - 1].date.slice(5)}</text>
      </svg>
    </div>
  );
}

// ---------- an artist from the web ----------
export function WebArtistScreen({ artist: name, id }: { artist: string; id?: number }) {
  const { push } = useShell();
  const made = useMade();
  const a = useAsync(async () => (id ? loadArtist(id) : (await findArtist(name)) ?? null), [name, id]);
  const top = useAsync(async () => (a.data ? topSongs(a.data.id, a.data.name) : []), [a.data?.id]);
  const wiki = useAsync(() => wikiSummary(a.data?.name ?? name), [a.data?.name ?? name]);
  const chart = useAsync(() => loadChart(), []);
  const onChart = useMemo(() => {
    const n = (a.data?.name ?? name).toLowerCase();
    return chart.data?.entries.filter((e) => splitArtists(e.artist).some((x) => x.toLowerCase() === n)) ?? [];
  }, [chart.data, a.data?.name, name]);
  const draftIds = new Set(made.draft.map((s) => s.id));

  return (
    <div className="screen">
      <Header title={a.data?.name ?? name} />
      <div className="hero">
        <WebCover url={a.data?.picture_big} label={name} round className="hero-cover dc-artist-pic" />
        <h1 className="hero-title">{a.data?.name ?? name}</h1>
        {a.data && (
          <div className="muted small">
            {[a.data.nb_fan != null && tr(`${compactNumber(a.data.nb_fan)} fans on Deezer`, `Deezer 粉丝 ${compactNumber(a.data.nb_fan)}`), a.data.nb_album != null && tr(`${a.data.nb_album} albums`, `${a.data.nb_album} 张专辑`)].filter(Boolean).join(' · ')}
          </div>
        )}
        {a.data && <button className="pill accent" style={{ marginTop: 10 }} onClick={() => push({ name: 'makerArtist', id: a.data!.id, artist: a.data!.name })}><Icon.Plus size={18} />{tr('Make a list from this singer', '用这位歌手做歌单')}</button>}
      </div>
      {a.loading && !a.data && <Loading />}
      {a.error && <Failed retry={a.retry} />}
      {wiki.data && <Bio w={wiki.data} />}

      {onChart.length > 0 && chart.data && (
        <>
          <Title>{tr(`On this week's Hot 100 (${onChart.length})`, `本周 Hot 100 上榜（${onChart.length}）`)}</Title>
          <div className="list">{onChart.map((e) => <ChartRow key={e.rank} e={e} date={chart.data!.date} />)}</div>
        </>
      )}

      {!!top.data?.length && (
        <>
          <Title>{tr('Most popular songs', '最热门的歌')}</Title>
          <div className="list">
            {top.data.slice(0, 10).map((t, i) => <SongPick key={t.id} t={t} n={i + 1} on={draftIds.has(t.id)} />)}
          </div>
        </>
      )}
    </div>
  );
}

/** `inAlbum`: on an album's own page, where the cover and album name would repeat on every row. */
function SongPick({ t, n, on, fresh, inAlbum }: { t: DzTrack; n?: number; on: boolean; fresh?: boolean; inAlbum?: boolean }) {
  return (
    <button className={`row dc-pick ${on ? 'on' : ''} ${fresh ? 'fresh' : ''}`} aria-pressed={on} onClick={() => toggleDraft(toMade(t))}>
      {n != null && <span className="row-num">{n}</span>}
      {!inAlbum && <WebCover url={t.album.cover_medium} label={t.album.title} className="row-cover" />}
      <div className="row-text">
        <div className="row-title">{t.title}</div>
        <div className="row-sub">{[inAlbum ? t.artist.name : t.album.title, t.duration > 0 && formatTime(t.duration)].filter(Boolean).join(' · ')}</div>
      </div>
      <span className="dc-check" aria-hidden="true">{on ? '✓' : <Icon.Plus size={18} />}</span>
    </button>
  );
}

// ---------- Playlist Maker ----------
let lastSingerQuery = '';

export function MakerScreen() {
  const { push } = useShell();
  const made = useMade();
  const [input, setInput] = useState(made.draftGenre);
  const genre = made.draftGenre;
  const picked = matchQqGenre(genre);
  const found = useAsync(async () => (genre ? artistsForGenre(genre) : null), [genre]);
  const [q, setQState] = useState(lastSingerQuery);
  const [sq, setSq] = useState(lastSingerQuery);
  const setQ = (v: string) => {
    lastSingerQuery = v;
    setQState(v);
  };
  const singers = useAsync(async () => (sq.trim() ? searchSingers(sq.trim()) : []), [sq]);
  const submit = (g: string) => {
    const v = g.trim();
    setInput(v);
    setDraftGenre(v);
  };

  return (
    <div className="screen dc-has-bar">
      <Header title={tr('Playlist Maker', '歌单工坊')} />
      <Title>{tr('1 · Genre', '1 · 曲风')}</Title>
      <form className="search-box" onSubmit={(e) => { e.preventDefault(); submit(input); (document.activeElement as HTMLElement)?.blur(); }}>
        <Icon.Search size={18} />
        <input
          type="search"
          placeholder={tr('Type a genre: rock, 粤语, shoegaze…', '输入曲风：摇滚、粤语、city pop…')}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          enterKeyHint="search"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label={tr('Genre', '曲风')}
        />
        {input && <button type="button" className="icon-btn dim" aria-label={tr('Clear', '清除')} onClick={() => setInput('')}><Icon.Close size={16} /></button>}
      </form>
      <div className="segmented dc-wrap">
        {GENRE_BUTTONS.map((g) => <button key={g} className={genre === g || (!!picked && genreLabel(picked) === g) ? 'on' : ''} onClick={() => submit(g)}>{g}</button>)}
      </div>

      {genre && (
        <>
          <Title>{tr(`2 · Popular singers in ${genre}`, `2 · ${genre} 的热门歌手`)}</Title>
          {found.loading ? <Loading what={tr('Finding singers…', '正在找歌手…')} /> : found.error ? <Failed retry={found.retry} msg={found.error} /> : found.data && (
            <>
              <p className="muted small dc-pad">
                {found.data.via.kind === 'genre'
                  ? tr(`Most played ${found.data.via.name} artists on ${found.data.via.source} right now.`, `${found.data.via.source} 上 ${found.data.via.name} 目前最热门的歌手。`)
                  : tr(`Who shows up most in the top “${genre}” playlists on ${found.data.via.source}.`, `在 ${found.data.via.source} 的“${genre}”热门歌单里出现最多的歌手。`)}
              </p>
              {found.data.artists.length ? (
                <div className="dc-grid">
                  {found.data.artists.map((a) => <ArtistTile key={a.id} a={a} onClick={() => push({ name: 'makerArtist', id: a.id, artist: a.name })} count={made.draft.filter((s) => s.artist === a.name || s.aka?.includes(a.name)).length} />)}
                </div>
              ) : <p className="muted pad center">{tr('No singers found for that genre. Try another word.', '没找到这个曲风的歌手，换个词试试。')}</p>}
            </>
          )}
        </>
      )}

      <Title>{genre ? tr('Not on the list? Type a singer', '没在列表里？直接输入歌手') : tr('Or start from a singer', '或者从歌手开始')}</Title>
      <form className="search-box" onSubmit={(e) => { e.preventDefault(); setSq(q); (document.activeElement as HTMLElement)?.blur(); }}>
        <Icon.User size={18} />
        <input
          type="search"
          placeholder={tr('Singer name', '歌手名字')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          enterKeyHint="search"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label={tr('Singer name', '歌手名字')}
        />
        <button type="submit" className="text-btn">{tr('Find', '查找')}</button>
      </form>
      {sq.trim() && (singers.loading && !singers.data ? <Loading /> : singers.error ? <Failed retry={singers.retry} /> : (
        <div className="list">
          {singers.data?.map((a) => (
            <button key={a.id} className="row" onClick={() => push({ name: 'makerArtist', id: a.id, artist: a.name })}>
              <WebCover url={a.picture_medium} label={a.name} round className="row-cover" />
              <div className="row-text">
                <div className="row-title">{a.name}</div>
                {a.nb_fan != null && <div className="row-sub">{tr(`${compactNumber(a.nb_fan)} fans`, `粉丝 ${compactNumber(a.nb_fan)}`)}</div>}
              </div>
              <Icon.ChevronRight size={18} className="muted" />
            </button>
          ))}
          {singers.data?.length === 0 && <p className="muted pad center">{tr(`No singer called “${sq}”.`, `没找到“${sq}”。`)}</p>}
        </div>
      ))}
      <AlbumFinder />
      <DraftBar />
    </div>
  );
}

let lastAlbumQuery = '';

/** Find albums by show, game or album name; soundtracks missing elsewhere come from MusicBrainz. */
function AlbumFinder() {
  const [q, setQ] = useState(lastAlbumQuery);
  const [asked, setAsked] = useState(lastAlbumQuery);
  const submit = () => {
    lastAlbumQuery = q.trim();
    setAsked(q.trim());
    (document.activeElement as HTMLElement)?.blur();
  };
  return (
    <>
      <Title>{tr('Or find an album, show or game', '或者找专辑、剧集、游戏')}</Title>
      <form className="search-box" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Icon.Search size={18} />
        <input
          type="search"
          placeholder={tr('Zelda, 甄嬛传, Attack on Titan…', '塞尔达传说、甄嬛传、进击的巨人…')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          enterKeyHint="search"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label={tr('Album, show or game', '专辑、剧集或游戏')}
        />
        <button type="submit" className="text-btn">{tr('Find', '查找')}</button>
      </form>
      {asked && <AlbumResults key={asked} q={asked} />}
    </>
  );
}

function AlbumResults({ q }: { q: string }) {
  const r = useAsync(() => searchAlbums(q), [q]);
  const [more, setMore] = useState(false);
  if (r.loading) return <Loading what={tr('Finding albums…', '正在找专辑…')} />;
  const soundtracks = more || !r.data?.found;
  return (
    <>
      {soundtracks && <Soundtracks q={q} />}
      {r.error ? <Failed retry={r.retry} /> : !!r.data?.albums.length && (
        <>
          {soundtracks && <p className="muted small dc-pad">{tr('Other albums', '其他专辑')}</p>}
          <div className="list">{r.data.albums.map((a) => <AlbumRow key={a.source + a.id} a={a} />)}</div>
        </>
      )}
      {!soundtracks && (
        <div className="dc-pad dc-actions" style={{ paddingTop: 12 }}>
          <button className="pill" onClick={() => setMore(true)}>{tr('Look for soundtracks on MusicBrainz', '在 MusicBrainz 找原声')}</button>
        </div>
      )}
    </>
  );
}

function Soundtracks({ q }: { q: string }) {
  const r = useAsync(() => searchSoundtracks(q), [q]);
  if (r.loading) return <Loading what={tr('Looking for soundtracks on MusicBrainz…', '正在 MusicBrainz 找原声…')} />;
  if (r.error) return <Failed retry={r.retry} title={/busy/.test(r.error) ? tr('MusicBrainz is busy right now. Try again in a moment, or search the Chinese name.', 'MusicBrainz 正忙，请稍后再试，或用中文名搜索。') : undefined} />;
  if (!r.data?.length) return <p className="muted small dc-pad">{tr(`No soundtrack called “${q}” on MusicBrainz.`, `MusicBrainz 上没有“${q}”的原声。`)}</p>;
  return (
    <>
      <p className="muted small dc-pad">{tr('Soundtracks', '原声')}</p>
      <div className="list">{r.data.map((a) => <AlbumRow key={a.id} a={a} />)}</div>
    </>
  );
}

function albumFacts(a: WebAlbum): string {
  return [a.artist, a.year, a.tracks != null && tr(`${a.tracks} song${a.tracks === 1 ? '' : 's'}`, `${a.tracks} 首`), a.source].filter(Boolean).join(' · ');
}

function AlbumRow({ a }: { a: WebAlbum }) {
  const { push } = useShell();
  return (
    <button className="row dc-album" onClick={() => push({ name: 'makerAlbum', album: a })}>
      <WebCover url={a.cover} label={a.title} className="row-cover" />
      <div className="row-text">
        <div className="row-title">{a.title}</div>
        <div className="row-sub">{albumFacts(a)}</div>
      </div>
      <Icon.ChevronRight size={18} className="muted" />
    </button>
  );
}

export function MakerAlbumScreen({ album: a }: { album: WebAlbum }) {
  const made = useMade();
  const songs = useAsync(() => albumSongs(a), [a.source, a.id]);
  const draftIds = new Set(made.draft.map((s) => s.id));
  const all = songs.data ?? [];
  const allAdded = all.length > 0 && all.every((t) => draftIds.has(t.id));
  return (
    <div className="screen dc-has-bar">
      <Header title={a.title} />
      <div className="dc-artist-head">
        <WebCover url={a.cover} label={a.title} className="dc-artist-sm" />
        <div>
          <b>{a.title}</b>
          <div className="muted small">{albumFacts({ ...a, tracks: all.length || a.tracks })}</div>
        </div>
      </div>
      {songs.loading && !songs.data ? <Loading what={tr('Loading songs…', '正在读取歌曲…')} /> : songs.error ? <Failed retry={songs.retry} title={/busy/.test(songs.error) ? tr('MusicBrainz is busy right now. Try again in a moment.', 'MusicBrainz 正忙，请稍后再试。') : undefined} /> : !all.length ? (
        <p className="muted pad center">{tr('No song list for this album.', '这张专辑没有曲目。')}</p>
      ) : (
        <>
          <div className="dc-pad dc-actions">
            <button className="pill" onClick={() => setInDraft(all.map(toMade), !allAdded)}>
              {allAdded ? tr(`Remove all ${all.length}`, `移除全部 ${all.length} 首`) : <><Icon.Plus size={18} />{tr(`Add all ${all.length}`, `全部加入（${all.length} 首）`)}</>}
            </button>
          </div>
          <div className="list">{all.map((t, i) => <SongPick key={t.id} t={t} n={i + 1} on={draftIds.has(t.id)} inAlbum />)}</div>
        </>
      )}
      <DraftBar />
    </div>
  );
}

function ArtistTile({ a, onClick, count }: { a: DzArtist; onClick: () => void; count: number }) {
  return (
    <button className="dc-artist" onClick={onClick}>
      <WebCover url={a.picture_medium} label={a.name} round />
      <span className="ellipsis">{a.name}</span>
      {count > 0 && <span className="dc-count">{count}</span>}
    </button>
  );
}

/** How many songs one round suggests. */
const ROUND = 5;

export function MakerArtistScreen({ id, artist: name }: { id: number; artist: string }) {
  const { push } = useShell();
  const made = useMade();
  const songs = useAsync(() => topSongs(id, name), [id, name]);
  const info = useAsync(() => loadArtist(id), [id]);
  const [shown, setShown] = useState(ROUND);
  const freshFrom = useRef(0);
  const draftIds = new Set(made.draft.map((s) => s.id));
  const all = songs.data ?? [];
  const visible = all.slice(0, shown);
  const allAdded = visible.length > 0 && visible.every((t) => draftIds.has(t.id));
  const more = shown < all.length;

  // Once every suggested song is in the list, suggest the next few.
  useEffect(() => {
    if (allAdded && more) {
      freshFrom.current = shown;
      setShown((s) => s + ROUND);
    }
  }, [allAdded, more, shown]);

  const addAll = () => visible.filter((t) => !draftIds.has(t.id)).forEach((t) => toggleDraft(toMade(t)));

  return (
    <div className="screen dc-has-bar">
      <Header title={name} right={<button className="icon-btn" aria-label={tr('About this singer', '歌手信息')} onClick={() => push({ name: 'webArtist', artist: name, id })}><Icon.User size={20} /></button>} />
      <div className="dc-artist-head">
        <WebCover url={info.data?.picture_medium} label={name} round className="dc-artist-sm" />
        <div>
          <b>{name}</b>
          <div className="muted small">{tr('Their best-known songs, most popular first. Add every one shown and more appear.', '按热门程度排列的代表作。把列出的都加上，就会出现更多。')}</div>
        </div>
      </div>
      {songs.loading && !songs.data ? <Loading what={tr('Finding songs…', '正在找歌…')} /> : songs.error ? <Failed retry={songs.retry} msg={songs.error} /> : (
        <>
          <div className="list">
            {visible.map((t, i) => <SongPick key={t.id} t={t} n={i + 1} on={draftIds.has(t.id)} fresh={i >= freshFrom.current && freshFrom.current > 0} />)}
          </div>
          <div className="dc-pad dc-actions" style={{ paddingTop: 12 }}>
            {!allAdded && <button className="pill" onClick={addAll}><Icon.Plus size={18} />{tr('Add all shown', '全部加入')}</button>}
            {more && <button className="pill" onClick={() => { freshFrom.current = shown; setShown((s) => s + ROUND); }}>{tr('Show more songs', '更多歌曲')}</button>}
            {!more && all.length > 0 && <span className="muted small">{tr(`That's all ${all.length} of their top songs.`, `这是他们全部 ${all.length} 首热门歌曲。`)}</span>}
          </div>
        </>
      )}
      <DraftBar />
    </div>
  );
}

function DraftBar() {
  const { push } = useShell();
  const { draft } = useMade();
  if (!draft.length) return null;
  const mins = Math.round(draft.reduce((s, t) => s + t.duration, 0) / 60);
  return (
    <div className="dc-bar">
      <div className="dc-mosaic sm">{draft.slice(-4).map((s) => <WebCover key={s.id} url={s.cover} label={s.album} />)}</div>
      <span className="dc-bar-txt"><b>{tr(`${draft.length} song${draft.length === 1 ? '' : 's'}`, `已选 ${draft.length} 首`)}</b><small>{tr(`about ${mins} min`, `约 ${mins} 分钟`)}</small></span>
      <button className="pill accent" onClick={() => push({ name: 'makerDraft' })}>{tr('Review', '查看')}</button>
    </div>
  );
}

export function MakerDraftScreen() {
  const { pop, push, toast } = useShell();
  const made = useMade();
  const lib = useLibraryIndex();
  const [name, setName] = useState(() => (made.draftGenre ? tr(`My ${made.draftGenre} mix`, `我的${made.draftGenre}歌单`) : tr('My new list', '我的新歌单')));
  const d = made.draft;
  const save = () => {
    if (!d.length) return;
    const id = saveDraft(name.trim() || tr('My new list', '我的新歌单'));
    toast(tr('List saved', '歌单已保存'));
    pop();
    setTimeout(() => push({ name: 'madeList', id }), 0);
  };
  return (
    <div className="screen">
      <Header title={tr('New list', '新歌单')} right={d.length ? <button className="text-btn" onClick={() => confirm(tr('Remove all songs from this list?', '清空这个歌单？')) && clearDraft()}>{tr('Clear', '清空')}</button> : undefined} />
      {!d.length ? (
        <div className="empty">
          <h2>{tr('No songs yet', '还没有歌')}</h2>
          <p className="muted">{tr('Pick a genre and singers to add songs.', '选曲风和歌手来加歌。')}</p>
          <button className="pill accent" onClick={() => push({ name: 'maker' })}>{tr('Open Playlist Maker', '打开歌单工坊')}</button>
        </div>
      ) : (
        <>
          <div className="dc-pad">
            <label className="dc-name">
              <span className="muted small">{tr('Name', '名称')}</span>
              <input value={name} onChange={(e) => setName(e.target.value)} aria-label={tr('List name', '歌单名称')} />
            </label>
          </div>
          <div className="list">
            {d.map((s, i) => (
              <div key={s.id} className="row">
                <WebCover url={s.cover} label={s.album} className="row-cover" />
                <div className="row-text">
                  <div className="row-title">{s.title}</div>
                  <div className="row-sub">{s.artist} · {formatTime(s.duration)}{findInLibrary(lib, s) ? tr(' · in library', ' · 库中有') : ''}</div>
                </div>
                <button className="icon-btn dim" disabled={i === 0} aria-label={tr('Move up', '上移')} onClick={() => moveInDraft(i, i - 1)}><Icon.ChevronDown size={18} style={{ transform: 'rotate(180deg)' }} /></button>
                <button className="icon-btn dim" aria-label={tr(`Remove ${s.title}`, `移除 ${s.title}`)} onClick={() => removeFromDraft(s.id)}><Icon.Close size={18} /></button>
              </div>
            ))}
          </div>
          <div className="dc-pad dc-actions" style={{ paddingTop: 16 }}>
            <button className="pill accent" onClick={save}>{tr('Save list', '保存歌单')}</button>
            <button className="pill" onClick={() => push({ name: 'maker' })}><Icon.Plus size={18} />{tr('Add more', '继续加歌')}</button>
          </div>
        </>
      )}
    </div>
  );
}

export function MadeListScreen({ id }: { id: string }) {
  const { pop, push, toast } = useShell();
  const made = useMade();
  const lib = useLibraryIndex();
  const { playlists } = useLibrary();
  const l = made.saved.find((x) => x.id === id);
  if (!l) {
    return <div className="screen"><Header title={tr('List', '歌单')} /><p className="muted pad center">{tr('This list was deleted.', '这个歌单已删除。')}</p></div>;
  }
  const matches = l.songs.map((s) => findInLibrary(lib, s)).filter((t): t is Track => !!t);
  const linked = l.playlistId ? playlists.find((p) => p.id === l.playlistId) : undefined;
  const mins = Math.round(l.songs.reduce((s, t) => s + t.duration, 0) / 60);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(listAsText(l));
      toast(tr('Copied', '已复制'));
    } catch {
      toast(tr("Couldn't copy", '复制失败'));
    }
  };
  const toLibrary = async () => {
    const pid = await createLinkedPlaylist(l.name, l.songs);
    linkPlaylist(l.id, pid);
    const missing = l.songs.length - matches.length;
    toast(missing ? tr(`Playlist made · ${missing} missing, added when you import them`, `歌单已建好 · 缺 ${missing} 首，导入后自动补上`) : tr('Playlist made', '歌单已建好'));
    push({ name: 'playlist', id: pid });
  };
  return (
    <div className="screen">
      <Header title={l.name} />
      <div className="hero">
        <div className="dc-mosaic big">{l.songs.slice(0, 4).map((s) => <WebCover key={s.id} url={s.cover} label={s.album} />)}</div>
        <h1 className="hero-title">{l.name}</h1>
        <div className="muted small">{[l.genre, tr(`${l.songs.length} songs`, `${l.songs.length} 首`), tr(`${mins} min`, `${mins} 分钟`), new Date(l.createdAt).toLocaleDateString()].filter(Boolean).join(' · ')}</div>
      </div>
      <div className="dc-pad dc-actions">
        {linked ? (
          <button className="pill accent" onClick={() => push({ name: 'playlist', id: linked.id })}>{tr(`Open playlist (${matches.length} of ${l.songs.length} ready)`, `打开歌单（已有 ${matches.length}/${l.songs.length} 首）`)}</button>
        ) : (
          <button className="pill accent" onClick={() => void toLibrary()}>{tr(`Make playlist (${matches.length} of ${l.songs.length} in library)`, `建成歌单（库里有 ${matches.length}/${l.songs.length} 首）`)}</button>
        )}
        <button className="pill" onClick={() => void copy()}>{tr('Copy as text', '复制文字')}</button>
        <button className="pill" onClick={() => { const n = prompt(tr('List name', '歌单名称'), l.name); if (n?.trim()) renameList(l.id, n.trim()); }}>{tr('Rename', '重命名')}</button>
        <button className="pill danger" onClick={() => { if (confirm(tr(`Delete “${l.name}”?`, `删除“${l.name}”？`))) { deleteList(l.id); pop(); } }}>{tr('Delete', '删除')}</button>
      </div>
      <div className="list">
        {l.songs.map((s, i) => {
          const mine = findInLibrary(lib, s);
          return (
            <div key={s.id} className="row">
              <span className="row-num">{i + 1}</span>
              <WebCover url={s.cover} label={s.album} className="row-cover" />
              <div className="row-text" onClick={() => mine && player.playTracks([mine.id], 0, { shuffle: false })} role={mine ? 'button' : undefined}>
                <div className="row-title">{s.title}</div>
                <div className="row-sub">{s.artist} · {formatTime(s.duration)}{mine ? tr(' · in library', ' · 库中有') : ''}</div>
              </div>
              <button className="icon-btn dim" aria-label={tr(`Remove ${s.title}`, `移除 ${s.title}`)} onClick={() => removeFromList(l.id, s.id)}><Icon.Close size={18} /></button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

