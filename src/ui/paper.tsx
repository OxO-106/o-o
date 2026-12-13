// The "Paper" look (v4): 京华老宋体 on light paper in one of three palettes (see look.ts and paper.css).
// One set of parts — header, section, row, shelf, dock — is shared by Home, Search, Library and albums;
// the receipt is kept for Now Playing and Lyrics. Other deeper screens reuse the classic components in
// Paper colours.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { player } from '../player/player';
import { createPlaylist, deleteTracks, setPlaylistTracks, toggleLike } from '../lib/actions';
import { db } from '../lib/db';
import { search, type Album, type Track } from '../lib/library';
import { currentLine } from '../lib/lrc';
import { albumKey, formatTime } from '../lib/text';
import { Cover, usePlaylistPicker, useTrackMenu } from './components';
import { useLibrary, usePlayer, usePlayerTime } from './hooks';
import { LyricsPanel } from './lyricsView';
import { useAlbumMenu } from './screens';
import { useShell, type Route, type Tab } from './shell';

// ---------- icons: one family, 24 grid, 1.6 stroke ----------
const S = (d: ReactNode, s = 22, w = 1.6) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const F = (d: ReactNode, s = 22) => <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{d}</svg>;
const HEART = 'M12 20.2s-7.6-4.7-9.3-9.7C1.6 7.2 3.6 4 7 4c2.1 0 3.6 1.1 5 3 1.4-1.9 2.9-3 5-3 3.4 0 5.4 3.2 4.3 6.5-1.7 5-9.3 9.7-9.3 9.7z';
const BUBBLE = <><path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" /><path d="M7.5 9.5h9M7.5 13h6" /></>;
const I = {
  home: () => S(<path d="M4 10.5 12 4l8 6.5V20h-5v-5.5H9V20H4z" />),
  search: (s = 22) => S(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>, s),
  lib: () => S(<path d="M5 4v16M10 4v16M14.5 4.5l4.5 15.2" />),
  chart: () => S(<path d="M5 19V11M11 19V5M17 19v-6M3 19.5h18" />),
  gear: () => S(<><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /><circle cx="12" cy="12" r="3" /></>, 22, 1.5),
  import: () => S(<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14" />, 20),
  down: () => S(<path d="m6 9 6 6 6-6" />, 24, 1.7),
  back: () => S(<path d="m15 5-7 7 7 7" />, 24, 1.7),
  close: () => S(<path d="M6 6l12 12M18 6 6 18" />, 18),
  more: (s = 22) => F(<><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></>, s),
  heart: (s = 20) => S(<path d={HEART} />, s),
  heartFill: (s = 24) => F(<path d={HEART} />, s),
  shuffle: (s = 20) => S(<path d="M16 4h4v4M4 19 20 4M20 16v4h-4M14.5 14.5 20 20M4 5l5 5" />, s),
  repeat: () => S(<path d="m17 3 3 3-3 3M4 11v-1a4 4 0 0 1 4-4h12M7 21l-3-3 3-3M20 13v1a4 4 0 0 1-4 4H4" />, 20),
  bubble: (s = 20) => S(BUBBLE, s),
  clock: () => S(<><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></>, 20),
  note: () => S(<><path d="M9 18V5.5l10-2V16" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></>, 20),
  disc: () => S(<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="2" /></>, 20),
  user: () => S(<><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" /></>, 20),
  plus: () => S(<path d="M12 5v14M5 12h14" />, 20),
  trash: () => S(<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3" />, 20),
  airplay: () => S(<><path d="M6 17H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-2" /><path d="m12 14 5 6H7z" /></>, 20),
  listMinus: () => S(<path d="M4 6h16M4 12h16M4 18h8M15 18h6" />, 20),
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

const PLAYING = <span className="n" aria-label="Now playing">▸</span>;

/** One row: a number (▸ when playing), an icon or a cover, the title, and details on the right. */
function Row({ n, icon, title, meta, onClick, on, coverId, coverLabel }: {
  n?: string;
  icon?: ReactNode;
  title: string;
  meta: ReactNode;
  onClick: () => void;
  on?: boolean;
  coverId?: string;
  coverLabel?: string;
}) {
  const withCover = coverLabel !== undefined;
  return (
    <button className={`pp-row ${on ? 'on' : ''} ${withCover ? 'cov' : ''} ${icon ? 'ic' : ''}`} onClick={onClick} aria-current={on || undefined}>
      {on && n !== undefined ? PLAYING : n !== undefined && <span className="n">{n}</span>}
      {icon && <span className="ic" aria-hidden="true">{icon}</span>}
      {withCover && <Cover id={coverId} label={coverLabel} />}
      <span className="ti">{title}</span>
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

const has = (text: string, q: string) => !!q.trim() && text.toLowerCase().includes(q.trim().toLowerCase());
const n2 = (i: number) => String(i).padStart(2, '0');
const songs = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'song' : 'songs'}`;

function playList(tracks: Track[], i: number) {
  player.playTracks(tracks.map((t) => t.id), i, { shuffle: false });
}

function NeedsMusic() {
  const { push } = useShell();
  return (
    <div className="pp-empty">
      <h2>No music yet</h2>
      <p>Import songs, a .zip or a whole folder from the Files app.</p>
      <button className="pp-btn pri" onClick={() => push({ name: 'import' })}>{I.import()}Import music</button>
    </div>
  );
}

function SettingsButton() {
  const { push } = useShell();
  return <button className="pp-ibtn" aria-label="Settings" onClick={() => push({ name: 'settings' })}>{I.gear()}</button>;
}

// ---------- Home ----------
export function PaperHome() {
  const { tracks, albums, loaded } = useLibrary();
  const { push } = useShell();
  const { track: current } = usePlayer();
  const recent = useMemo(() => tracks.filter((t) => t.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 12), [tracks]);
  const top = useMemo(() => tracks.filter((t) => t.playCount > 0).sort((a, b) => b.playCount - a.playCount || b.lastPlayedAt - a.lastPlayedAt).slice(0, 5), [tracks]);
  const addedAlbums = useMemo(() => albums.slice().sort((a, b) => b.addedAt - a.addedAt).slice(0, 12), [albums]);
  const liked = tracks.filter((t) => t.liked).length;

  if (loaded && !tracks.length) {
    return <div className="pp-page"><Header title="o-o" right={<SettingsButton />} /><NeedsMusic /></div>;
  }
  return (
    <div className="pp-page">
      <Header title="o-o" right={<SettingsButton />} />
      <div className="pp-tiles">
        <button className="pp-btn sec pp-tile" onClick={() => push({ name: 'liked' })}>
          <span><b>Liked Songs</b><small>{songs(liked)}</small></span>{I.heart()}
        </button>
        <button className="pp-btn pri pp-tile" onClick={() => tracks.length && player.playTracks(tracks.map((t) => t.id), Math.floor(Math.random() * tracks.length), { shuffle: true })}>
          <span><b>Shuffle</b><small>{songs(tracks.length)}</small></span>{I.shuffle()}
        </button>
      </div>
      {recent.length > 0 && (
        <Section title="Recently Played" right={<button className="more" onClick={() => push({ name: 'recent' })}>See all</button>}>
          <div className="pp-shelf">
            {recent.map((t, i) => (
              <button key={t.id} className="pp-card" aria-current={current?.id === t.id || undefined} onClick={() => playList(recent, i)}>
                <Cover id={t.coverId} label={t.album} />
                <b>{current?.id === t.id && <span className="mk" aria-label="Now playing">▸</span>}{t.title}</b>
                <small>{t.artist}</small>
              </button>
            ))}
          </div>
        </Section>
      )}
      {top.length > 0 && (
        <Section title="Most Played">
          {top.map((t, i) => (
            <Row key={t.id} n={n2(i + 1)} title={t.title} meta={`${t.artist} · ${t.playCount} ${t.playCount === 1 ? 'play' : 'plays'}`} on={current?.id === t.id} onClick={() => playList(top, i)} />
          ))}
        </Section>
      )}
      {addedAlbums.length > 0 && (
        <Section title="Recently Added" right={<button className="more" onClick={() => push({ name: 'albums' })}>See all</button>}>
          <div className="pp-shelf">
            {addedAlbums.map((a) => (
              <button key={a.key} className="pp-card" onClick={() => push({ name: 'album', key: a.key })}>
                <Cover id={a.coverId} label={a.name} />
                <b>{a.name}</b>
                <small>{a.artist}</small>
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
const FILTERS: [Filter, string][] = [['all', 'All'], ['songs', 'Songs'], ['albums', 'Albums'], ['artists', 'Artists']];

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
      <Header title="Search" />
      <div className="pp-sec">
        <label className="pp-query">
          {I.search(20)}
          <input
            type="search"
            placeholder="Songs, albums, artists"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            aria-label="Search songs, albums and artists"
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
          {q ? <button className="pp-ibtn dim" aria-label="Clear search" onClick={() => setQ('')}>{I.close()}</button> : <span className="pp-cap" style={{ paddingRight: 10 }}>{songs(tracks.length)}</span>}
        </label>
        <div className="pp-chips" role="group" aria-label="Filter">
          {FILTERS.map(([f, label]) => (
            <button key={f} className={`pp-chip ${filter === f ? 'on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>{label}</button>
          ))}
        </div>
      </div>
      {!q.trim() ? (
        <p className="pp-hint">Type a song, album or artist.</p>
      ) : !count ? (
        <p className="pp-hint">Nothing in your library matches "{q}".</p>
      ) : (
        <>
          {show('songs') && r.tracks.length > 0 && (
            <Section title={`Songs · ${r.tracks.length}`}>
              {r.tracks.slice(0, cap(12)).map((t, i) => {
                // Say where it matched when the title and artist alone don't explain it.
                const albumOnly = !has(t.title, q) && !has(t.artist, q) && has(t.album, q);
                return (
                  <button key={t.id} className="pp-hit" aria-current={current?.id === t.id || undefined} onClick={() => playList(r.tracks, i)}>
                    {current?.id === t.id && PLAYING}
                    <span className="tx">
                      <span className="ti"><Mark text={t.title} q={q} /></span>
                      <span className="su"><Mark text={t.artist} q={q} /> · {albumOnly ? 'Album: ' : ''}<Mark text={t.album} q={q} /></span>
                    </span>
                    <span className="me">{formatTime(t.duration)}</span>
                  </button>
                );
              })}
            </Section>
          )}
          {show('albums') && r.albums.length > 0 && (
            <Section title={`Albums · ${r.albums.length}`}>
              {r.albums.slice(0, cap(6)).map((a) => (
                <button key={a.key} className="pp-hit" onClick={() => push({ name: 'album', key: a.key })}>
                  <Cover id={a.coverId} label={a.name} />
                  <span className="tx">
                    <span className="ti"><Mark text={a.name} q={q} /></span>
                    <span className="su"><Mark text={a.artist} q={q} /> · {songs(a.tracks.length)}</span>
                  </span>
                </button>
              ))}
            </Section>
          )}
          {show('artists') && r.artists.length > 0 && (
            <Section title={`Artists · ${r.artists.length}`}>
              {r.artists.slice(0, cap(6)).map((a) => (
                <button key={a.name} className="pp-hit" onClick={() => push({ name: 'artist', artist: a.name })}>
                  <span className="tx">
                    <span className="ti"><Mark text={a.name} q={q} /></span>
                    <span className="su">{songs(a.tracks.length)}</span>
                  </span>
                </button>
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
  const { tracks, albums, artists, playlists, byId } = useLibrary();
  const { push } = useShell();
  const index: [ReactNode, string, string, Route][] = [
    [I.heart(), 'Liked Songs', tracks.filter((t) => t.liked).length.toLocaleString(), { name: 'liked' }],
    [I.clock(), 'Recently Played', '›', { name: 'recent' }],
    [I.note(), 'Songs', tracks.length.toLocaleString(), { name: 'songs' }],
    [I.disc(), 'Albums', albums.length.toLocaleString(), { name: 'albums' }],
    [I.user(), 'Artists', artists.length.toLocaleString(), { name: 'artists' }],
  ];
  const newPlaylist = async () => {
    const name = prompt('Playlist name', 'New Playlist');
    if (name === null) return;
    push({ name: 'playlist', id: await createPlaylist(name) });
  };
  const coverOf = (ids: string[]) => ids.map((id) => byId.get(id)?.coverId).find(Boolean);
  return (
    <div className="pp-page">
      <Header
        title="Library"
        right={<>
          <button className="pp-ibtn" aria-label="Import music" onClick={() => push({ name: 'import' })}>{I.import()}</button>
          <SettingsButton />
        </>}
      />
      {!tracks.length && <NeedsMusic />}
      <Section title="Browse" right={<span className="count">{songs(tracks.length)}</span>}>
        {index.map(([icon, label, meta, to]) => <Row key={label} icon={icon} title={label} meta={meta} onClick={() => push(to)} />)}
      </Section>
      <Section title={`Playlists · ${playlists.length}`} right={<button className="more" onClick={() => void newPlaylist()}>+ New</button>}>
        {playlists.length ? (
          playlists.map((p) => <Row key={p.id} title={p.name} meta={songs(p.trackIds.length)} coverId={coverOf(p.trackIds)} coverLabel={p.name} onClick={() => push({ name: 'playlist', id: p.id })} />)
        ) : (
          <p className="pp-cap" style={{ padding: '14px 0' }}>No playlists yet.</p>
        )}
      </Section>
    </div>
  );
}

// ---------- Album: a printed track list ----------
export function PaperAlbum({ albumKey: key }: { albumKey: string }) {
  const { albums } = useLibrary();
  const { push, pop } = useShell();
  const { track: current } = usePlayer();
  const albumMenu = useAlbumMenu();
  const trackMenu = useTrackMenu();
  const album: Album | undefined = albums.find((a) => a.key === key);
  const bar = (
    <div className="pp-bar">
      <button className="pp-ibtn" aria-label="Back" onClick={pop}>{I.back()}</button>
      {album && <button className="pp-ibtn" aria-label="More" onClick={() => albumMenu(album)}>{I.more()}</button>}
    </div>
  );
  if (!album) return <div className="pp-page">{bar}<p className="pp-hint">Album not found.</p></div>;
  const ids = album.tracks.map((t) => t.id);
  const total = album.tracks.reduce((s, t) => s + (t.duration || 0), 0);
  return (
    <div className="pp-page">
      {bar}
      <div className="pp-hero">
        <Cover id={album.coverId} size="full" label={album.name} />
        <div>
          <span className="pp-label">Album</span>
          <h1>{album.name}</h1>
          <button onClick={() => push({ name: 'artist', artist: album.artist })}>{album.artist} ›</button>
          {album.year > 0 && <span className="pp-cap">{album.year}</span>}
        </div>
      </div>
      <div className="pp-btns">
        <button className="pp-btn pri" onClick={() => player.playTracks(ids, 0, { shuffle: false })}>{I.play(18)}Play</button>
        <button className="pp-btn sec" onClick={() => player.playTracks(ids, Math.floor(Math.random() * ids.length), { shuffle: true })}>{I.shuffle(18)}Shuffle</button>
      </div>
      <Section title="Tracks">
        {album.tracks.map((t, i) => (
          <div key={t.id} className="pp-trow">
            <Row
              n={n2(t.trackNo || i + 1)}
              title={t.title}
              meta={<>{t.liked ? <span className="heart" aria-label="Liked">{I.heartFill(10)}</span> : null}{formatTime(t.duration)}</>}
              on={current?.id === t.id}
              onClick={() => player.playTracks(ids, i, { shuffle: false })}
            />
            <button className="pp-rmore" aria-label={`More: ${t.title}`} onClick={() => trackMenu(t)}>{I.more(18)}</button>
          </div>
        ))}
        <div className="pp-total"><span>Total</span><span>{songs(album.tracks.length)} · {formatTime(total)}</span></div>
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
      <button className="pp-mini-open" aria-label={`Open Now Playing: ${live.title}`} onClick={() => setNowPlaying(true)}>
        <Cover id={live.coverId} label={live.album} />
        <span className="pp-mini-txt"><b>{live.title}</b><small>{live.artist}</small></span>
      </button>
      <button className="pp-ibtn" aria-label={playing ? 'Pause' : 'Play'} onClick={() => player.toggle()}>
        {playing ? I.pauseThin() : I.play(22)}
      </button>
    </div>
  );
}

const TABS: { id: Tab; label: string; icon: () => ReactNode }[] = [
  { id: 'home', label: 'Home', icon: I.home },
  { id: 'discover', label: 'Discover', icon: I.chart },
  { id: 'search', label: 'Search', icon: () => I.search() },
  { id: 'library', label: 'Library', icon: I.lib },
];

export function PaperTabBar() {
  const { tab, setTab } = useShell();
  return (
    <nav className="pp-tabbar" aria-label="Main">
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
    <div>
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
          aria-label="Position"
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

/** The line being sung, one at a time; it rolls up to the next line as the song plays. */
function LyricLine({ lines, onOpen }: { lines: { t: number; text: string }[]; onOpen: () => void }) {
  const { position } = usePlayerTime();
  let i = currentLine(lines, position);
  while (i > 0 && !lines[i].text) i--; // keep the last sung line through instrumental gaps
  const text = i >= 0 ? lines[i].text : '';
  return (
    <button className="pp-lyl" aria-label={text ? `Current lyric: ${text}. Open lyrics` : 'Open lyrics'} onClick={onOpen}>
      {text && <span key={i}>{text}</span>}
    </button>
  );
}

/** The ⋯ menu on Now Playing: things to do with the song that's playing. */
function useNowMenu() {
  const { openSheet, goTo, toast } = useShell();
  const { playlists } = useLibrary();
  const pickPlaylist = usePlaylistPicker();
  return (t: Track, from: string | undefined) => {
    const list = from ? playlists.find((p) => p.id === from && p.trackIds.includes(t.id)) : undefined;
    openSheet({
      title: t.title,
      subtitle: `${t.artist} · ${t.album}`,
      note: list ? `Playing from ${list.name}` : undefined,
      coverId: t.coverId,
      actions: [
        ...(player.canPickOutput() ? [{ label: 'Play on…', icon: I.airplay(), detail: player.isWireless() ? 'AirPlay' : 'This phone', onClick: () => player.pickOutput() }] : []),
        ...(t.liked ? [{ label: 'Remove from Liked Songs', icon: I.heartFill(20), onClick: () => void toggleLike(t.id) }] : []),
        { label: 'Add to playlist…', icon: I.plus(), onClick: () => pickPlaylist([t.id]) },
        ...(list ? [{
          label: `Remove from ${list.name}`,
          icon: I.listMinus(),
          onClick: () => {
            const at = list.trackIds.indexOf(t.id);
            void setPlaylistTracks(list.id, list.trackIds.filter((_, k) => k !== at)).then(() => toast(`Removed from ${list.name}`));
          },
        }] : []),
        { label: 'Go to album', icon: I.disc(), onClick: () => goTo({ name: 'album', key: albumKey(t.album, t.albumArtist || t.artist) }) },
        { label: 'Go to artist', icon: I.user(), onClick: () => goTo({ name: 'artist', artist: t.artist }) },
        {
          label: 'Delete from library',
          icon: I.trash(),
          danger: true,
          onClick: () => {
            if (confirm(`Delete "${t.title}" from this phone?`)) void deleteTracks([t.id]).then(() => toast('Deleted'));
          },
        },
      ],
    });
  };
}

export function PaperNowPlaying() {
  const { nowPlaying, setNowPlaying, setQueueOpen, goTo } = useShell();
  const { track, playing, queue } = usePlayer();
  const { byId } = useLibrary();
  const menu = useNowMenu();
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
    <button className={`pp-play ${sm ? 'sm' : ''}`} aria-label={playing ? 'Pause' : 'Play'} onClick={() => player.toggle()}>
      {playing ? I.pause() : I.play()}
    </button>
  );

  return (
    <div className={`pp-now ${nowPlaying ? 'open' : ''}`} style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}>
      {live && (showLyrics ? (
        <div className="pp-now-in">
          <div className="pp-phdr" {...drag}>
            <button className="pp-ibtn" aria-label="Back to Now Playing" onClick={() => toggleLyrics(false)}>{I.back()}</button>
            <span className="pp-label">Lyrics</span>
            <button className="pp-ibtn" aria-label="Search lyrics online" onClick={() => setSearchReq((n) => n + 1)}>{I.search()}</button>
          </div>
          <div className="pp-ly">
            <div className="pp-sheet">
              <Tear />
              <div className="pp-sheet-in">
                <div className="pp-ly-song">
                  <Cover id={live.coverId} label={live.album} />
                  <span><b>{live.title}</b><span className="pp-cap">{live.artist}</span></span>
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
            <Scrub />
            <button className="pp-ibtn" aria-label="Previous" onClick={() => player.prev()}>{I.prev()}</button>
            {playBtn(true)}
            <button className="pp-ibtn" aria-label="Next" onClick={() => player.next()}>{I.next()}</button>
          </div>
        </div>
      ) : (
        <div className="pp-now-in">
          <div className="pp-phdr" {...drag}>
            <button className="pp-ibtn" aria-label="Close" onClick={() => setNowPlaying(false)}>{I.down()}</button>
            <span className="pp-label">Now Playing · {queue.index + 1} / {queue.items.length}</span>
            <button className="pp-ibtn" aria-label="More" onClick={() => menu(live, queue.from)}>{I.more()}</button>
          </div>
          <div className="pp-sheet">
            <Tear />
            <div className="pp-sheet-in">
              <button className="pp-np-cover" aria-label={`Cover of ${live.album}. Show lyrics`} onClick={() => toggleLyrics(true)}>
                <Cover id={live.coverId} size="full" label={live.album} />
                <span className="tag" aria-hidden="true">{I.bubble()}</span>
              </button>
              <div className="pp-np-head">
                <h1 className="pp-np-title">{live.title}</h1>
                <button className="pp-like" aria-label="Like" aria-pressed={!!live.liked} onClick={() => void toggleLike(live.id)}>
                  {live.liked ? I.heartFill() : I.heart(24)}
                </button>
              </div>
              <div className="pp-np-sub">
                <button onClick={() => goTo({ name: 'artist', artist: live.artist })}>{live.artist}</button>
                {live.album && <><span aria-hidden="true">·</span><button onClick={() => goTo({ name: 'album', key: albumKey(live.album, live.albumArtist || live.artist) })}>{live.album}</button></>}
                {live.year > 0 && <><span aria-hidden="true">·</span><span>{live.year}</span></>}
                {live.playCount > 0 && <><span aria-hidden="true">·</span><span>{live.playCount} {live.playCount === 1 ? 'play' : 'plays'}</span></>}
              </div>
              {lyrics?.synced?.length ? <LyricLine lines={lyrics.synced} onOpen={() => toggleLyrics(true)} /> : null}
              <Scrub />
              <div className="pp-rule" style={{ marginTop: 10 }} />
              <button className="pp-kv" onClick={() => setQueueOpen(true)}>
                <span>Up Next</span><span className="v">{next ? `${next.title} · ${next.artist} ›` : 'Nothing ›'}</span>
              </button>
            </div>
            <Tear flip />
          </div>
          <div className="pp-grow" />
          <div className="pp-transport">
            <button className={`pp-ibtn ${queue.shuffle ? 'on' : 'dim'}`} aria-label={`Shuffle: ${queue.shuffle ? 'on' : 'off'}`} aria-pressed={queue.shuffle} onClick={() => player.setShuffle(!queue.shuffle)}>{I.shuffle()}</button>
            <button className="pp-ibtn" aria-label="Previous" onClick={() => player.prev()}>{I.prev()}</button>
            {playBtn()}
            <button className="pp-ibtn" aria-label="Next" onClick={() => player.next()}>{I.next()}</button>
            <button className={`pp-ibtn ${queue.repeat !== 'off' ? 'on' : 'dim'}`} aria-label={`Repeat: ${queue.repeat}`} onClick={() => player.cycleRepeat()}>
              {I.repeat()}{queue.repeat === 'one' && <span className="badge">1</span>}
            </button>
          </div>
          <div className="pp-grow" />
          <div style={{ height: 'calc(var(--safe-bottom) + 8px)', flex: 'none' }} />
        </div>
      ))}
    </div>
  );
}
