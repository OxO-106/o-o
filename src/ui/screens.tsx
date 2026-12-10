import { useMemo, useState } from 'react';
import { player } from '../player/player';
import { createPlaylist, deletePlaylist, deleteTracks, renamePlaylist, setPlaylistTracks } from '../lib/actions';
import { byTitle, search, type Album, type Track } from '../lib/library';
import { formatTime, sortName } from '../lib/text';
import { Cover, Empty, Header, PlayBar, SortableList, TrackList, TrackRow, usePlaylistPicker, useTrackMenu } from './components';
import { useLibrary } from './hooks';
import { useShell, type Route } from './shell';
import * as Icon from './icons';
import { DownloadsBadge, OnlineResults } from './online';
import { hasOnlineSource, useDownloads } from '../online/service';

// ---------- shared bits ----------
function AlbumTile({ album }: { album: Album }) {
  const { push } = useShell();
  return (
    <button className="tile" onClick={() => push({ name: 'album', key: album.key })}>
      <Cover id={album.coverId} label={album.name} />
      <div className="tile-title">{album.name}</div>
      <div className="tile-sub">{album.artist}</div>
    </button>
  );
}

function Shelf({ title, children, onMore }: { title: string; children: React.ReactNode; onMore?: () => void }) {
  return (
    <section className="shelf">
      <div className="shelf-head">
        <h2>{title}</h2>
        {onMore && <button className="text-btn" onClick={onMore}>See all</button>}
      </div>
      <div className="shelf-row">{children}</div>
    </section>
  );
}

function NavRow({ icon, label, count, to }: { icon: React.ReactNode; label: string; count?: number; to: Route }) {
  const { push } = useShell();
  return (
    <button className="nav-row" onClick={() => push(to)}>
      <span className="nav-icon">{icon}</span>
      <span className="nav-label">{label}</span>
      {count !== undefined && <span className="muted">{count}</span>}
      <Icon.ChevronRight size={18} className="muted" />
    </button>
  );
}

function totalTime(tracks: Track[]) {
  const s = tracks.reduce((a, t) => a + (t.duration || 0), 0);
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h} hr ${m} min` : `${m} min`;
}

function NeedsMusic() {
  const { push } = useShell();
  return (
    <Empty icon={<Icon.Note size={40} />} title="No music yet">
      <p className="muted">Import songs from the Files app — audio files, .zip archives or whole folders.</p>
      <button className="pill accent" onClick={() => push({ name: 'import' })}><Icon.Import size={18} /> Import music</button>
    </Empty>
  );
}

// ---------- Home ----------
export function HomeScreen() {
  const { tracks, albums, playlists, loaded } = useLibrary();
  const { push } = useShell();
  const recent = useMemo(() => tracks.filter((t) => t.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt), [tracks]);
  const recentAlbums = useMemo(() => {
    const seen = new Set<string>();
    const out: Album[] = [];
    const albumOf = new Map<string, Album>();
    for (const a of albums) for (const t of a.tracks) albumOf.set(t.id, a);
    for (const t of recent) {
      const a = albumOf.get(t.id);
      if (a && !seen.has(a.key)) {
        seen.add(a.key);
        out.push(a);
      }
      if (out.length >= 10) break;
    }
    return out;
  }, [recent, albums]);
  const added = useMemo(() => albums.slice().sort((a, b) => b.addedAt - a.addedAt).slice(0, 12), [albums]);
  const liked = tracks.filter((t) => t.liked).length;
  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="screen">
      <Header title={greeting} large right={<button className="icon-btn" aria-label="Settings" onClick={() => push({ name: 'settings' })}><Icon.Settings /></button>} />
      {loaded && !tracks.length ? (
        <NeedsMusic />
      ) : (
        <>
          <div className="quick-grid">
            <button className="quick" onClick={() => push({ name: 'liked' })}>
              <span className="quick-art liked-art"><Icon.HeartFill size={20} /></span>
              <span>Liked Songs<br /><small className="muted">{liked} songs</small></span>
            </button>
            <button className="quick" onClick={() => player.playTracks(tracks.map((t) => t.id), Math.floor(Math.random() * tracks.length), { shuffle: true })}>
              <span className="quick-art"><Icon.Shuffle size={20} /></span>
              <span>Shuffle all<br /><small className="muted">{tracks.length} songs</small></span>
            </button>
            {playlists.slice(0, 4).map((p) => (
              <button key={p.id} className="quick" onClick={() => push({ name: 'playlist', id: p.id })}>
                <span className="quick-art"><Icon.ListIcon size={20} /></span>
                <span>{p.name}<br /><small className="muted">{p.trackIds.length} songs</small></span>
              </button>
            ))}
          </div>
          {recentAlbums.length > 0 && (
            <Shelf title="Recently played" onMore={() => push({ name: 'recent' })}>
              {recentAlbums.map((a) => <AlbumTile key={a.key} album={a} />)}
            </Shelf>
          )}
          {added.length > 0 && (
            <Shelf title="Recently added" onMore={() => push({ name: 'albums' })}>
              {added.map((a) => <AlbumTile key={a.key} album={a} />)}
            </Shelf>
          )}
        </>
      )}
    </div>
  );
}

// ---------- Search ----------
let lastQuery = ''; // survives navigating away and back

export function SearchScreen() {
  const { tracks, albums, artists } = useLibrary();
  const { push } = useShell();
  const [q, setQState] = useState(lastQuery);
  const setQ = (v: string) => {
    lastQuery = v;
    setQState(v);
  };
  const r = useMemo(() => search(q, tracks, albums, artists), [q, tracks, albums, artists]);
  const ids = r.tracks.map((t) => t.id);
  return (
    <div className="screen">
      <Header title="Search" large right={<DownloadsBadge />} />
      <div className="search-box">
        <Icon.Search size={18} />
        <input
          type="search"
          placeholder="Songs, albums, artists"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        {q && <button className="icon-btn dim" aria-label="Clear" onClick={() => setQ('')}><Icon.Close size={16} /></button>}
      </div>
      {!q.trim() ? (
        <p className="muted pad center">Search your {tracks.length} songs{hasOnlineSource() ? ' and the web' : ''}.</p>
      ) : !r.tracks.length && !r.albums.length && !r.artists.length ? (
        <p className="muted pad center">Nothing in your library matches “{q}”.</p>
      ) : (
        <>
          {r.artists.length > 0 && (
            <Shelf title="Artists">
              {r.artists.slice(0, 12).map((a) => (
                <button key={a.name} className="tile" onClick={() => push({ name: 'artist', artist: a.name })}>
                  <Cover id={a.coverId} round label={a.name} />
                  <div className="tile-title center">{a.name}</div>
                </button>
              ))}
            </Shelf>
          )}
          {r.albums.length > 0 && <Shelf title="Albums">{r.albums.slice(0, 12).map((a) => <AlbumTile key={a.key} album={a} />)}</Shelf>}
          {r.tracks.length > 0 && (
            <section>
              <div className="section-title">Songs</div>
              <div className="list">
                {r.tracks.map((t, i) => <TrackRow key={t.id} track={t} onPlay={() => player.playTracks(ids, i, { shuffle: false })} />)}
              </div>
            </section>
          )}
        </>
      )}
      {q.trim() && <OnlineResults query={q} />}
    </div>
  );
}

// ---------- Library ----------
export function LibraryScreen() {
  const { tracks, albums, artists, playlists, loaded } = useLibrary();
  const downloadCount = useDownloads().length;
  const { push } = useShell();
  return (
    <div className="screen">
      <Header title="Library" large right={<button className="icon-btn" aria-label="Import" onClick={() => push({ name: 'import' })}><Icon.Import /></button>} />
      <div className="nav-list">
        <NavRow icon={<Icon.ListIcon />} label="Playlists" count={playlists.length} to={{ name: 'playlists' }} />
        <NavRow icon={<Icon.HeartFill className="accent" />} label="Liked Songs" count={tracks.filter((t) => t.liked).length} to={{ name: 'liked' }} />
        <NavRow icon={<Icon.Clock />} label="Recently Played" to={{ name: 'recent' }} />
        <NavRow icon={<Icon.Note />} label="Songs" count={tracks.length} to={{ name: 'songs' }} />
        <NavRow icon={<Icon.Disc />} label="Albums" count={albums.length} to={{ name: 'albums' }} />
        <NavRow icon={<Icon.User />} label="Artists" count={artists.length} to={{ name: 'artists' }} />
        <NavRow icon={<Icon.Import />} label="Import music" to={{ name: 'import' }} />
        <NavRow icon={<Icon.Download />} label="Downloads" count={downloadCount || undefined} to={{ name: 'downloads' }} />
        <NavRow icon={<Icon.Settings />} label="Settings & backup" to={{ name: 'settings' }} />
      </div>
      {loaded && !tracks.length && <NeedsMusic />}
      {albums.length > 0 && (
        <Shelf title="Recently added" onMore={() => push({ name: 'albums' })}>
          {albums.slice().sort((a, b) => b.addedAt - a.addedAt).slice(0, 12).map((a) => <AlbumTile key={a.key} album={a} />)}
        </Shelf>
      )}
    </div>
  );
}

type SongSort = 'title' | 'artist' | 'added';
export function SongsScreen() {
  const { tracks } = useLibrary();
  const [sort, setSort] = useState<SongSort>(() => (localStorage.getItem('o-o:songSort') as SongSort) || 'title');
  const sorted = useMemo(() => {
    const t = tracks.slice();
    if (sort === 'title') t.sort(byTitle);
    else if (sort === 'artist') t.sort((a, b) => sortName(a.artist).localeCompare(sortName(b.artist)) || sortName(a.album).localeCompare(sortName(b.album)) || a.discNo - b.discNo || a.trackNo - b.trackNo);
    else t.sort((a, b) => b.addedAt - a.addedAt);
    return t;
  }, [tracks, sort]);
  const choose = (s: SongSort) => {
    setSort(s);
    try { localStorage.setItem('o-o:songSort', s); } catch { /* ignore */ }
  };
  return (
    <div className="screen">
      <Header title="Songs" />
      <PlayBar ids={sorted.map((t) => t.id)} />
      <div className="segmented">
        {(['title', 'artist', 'added'] as SongSort[]).map((s) => (
          <button key={s} className={sort === s ? 'on' : ''} onClick={() => choose(s)}>{s === 'added' ? 'Recently added' : s[0].toUpperCase() + s.slice(1)}</button>
        ))}
      </div>
      <TrackList tracks={sorted} />
    </div>
  );
}

export function AlbumsScreen() {
  const { albums } = useLibrary();
  const [sort, setSort] = useState<'name' | 'artist' | 'added'>('name');
  const sorted = useMemo(() => {
    const a = albums.slice();
    if (sort === 'artist') a.sort((x, y) => sortName(x.artist).localeCompare(sortName(y.artist)) || (x.year - y.year));
    else if (sort === 'added') a.sort((x, y) => y.addedAt - x.addedAt);
    return a;
  }, [albums, sort]);
  return (
    <div className="screen">
      <Header title="Albums" />
      <div className="segmented">
        {(['name', 'artist', 'added'] as const).map((s) => (
          <button key={s} className={sort === s ? 'on' : ''} onClick={() => setSort(s)}>{s === 'added' ? 'Recently added' : s[0].toUpperCase() + s.slice(1)}</button>
        ))}
      </div>
      {!albums.length && <p className="muted pad center">No albums yet.</p>}
      <div className="grid">{sorted.map((a) => <AlbumTile key={a.key} album={a} />)}</div>
    </div>
  );
}

export function AlbumScreen({ albumKey }: { albumKey: string }) {
  const { albums } = useLibrary();
  const { push, openSheet, pop, toast } = useShell();
  const pick = usePlaylistPicker();
  const album = albums.find((a) => a.key === albumKey);
  if (!album) return <div className="screen"><Header title="" /><p className="muted pad center">Album not found.</p></div>;
  const ids = album.tracks.map((t) => t.id);
  const more = () =>
    openSheet({
      title: album.name,
      subtitle: album.artist,
      coverId: album.coverId,
      actions: [
        { label: 'Play next', icon: <Icon.Queue />, onClick: () => { player.playNext(ids); toast('Playing next'); } },
        { label: 'Add to queue', icon: <Icon.ListIcon />, onClick: () => { player.addToQueue(ids); toast('Added to queue'); } },
        { label: 'Add to playlist…', icon: <Icon.Plus />, onClick: () => pick(ids) },
        { label: 'Go to artist', icon: <Icon.User />, onClick: () => push({ name: 'artist', artist: album.artist }) },
        {
          label: 'Delete album from library', icon: <Icon.Trash />, danger: true,
          onClick: () => {
            if (confirm(`Delete all ${ids.length} songs of "${album.name}" from this phone?`)) {
              pop();
              void deleteTracks(ids).then(() => toast('Album deleted'));
            }
          },
        },
      ],
    });
  return (
    <div className="screen">
      <Header title="" right={<button className="icon-btn" aria-label="More" onClick={more}><Icon.More /></button>} />
      <div className="hero">
        <Cover id={album.coverId} size="full" label={album.name} className="hero-cover" />
        <h1 className="hero-title">{album.name}</h1>
        <button className="hero-sub link" onClick={() => push({ name: 'artist', artist: album.artist })}>{album.artist}</button>
        <div className="muted small">{[album.year || null, `${album.tracks.length} songs`, totalTime(album.tracks)].filter(Boolean).join(' · ')}</div>
      </div>
      <PlayBar ids={ids} />
      <TrackList tracks={album.tracks} showCover={false} numbered />
    </div>
  );
}

export function ArtistsScreen() {
  const { artists } = useLibrary();
  const { push } = useShell();
  return (
    <div className="screen">
      <Header title="Artists" />
      <div className="list">
        {artists.map((a) => (
          <button key={a.name} className="row" onClick={() => push({ name: 'artist', artist: a.name })}>
            <Cover id={a.coverId} round label={a.name} className="row-cover" />
            <div className="row-text"><div className="row-title">{a.name}</div><div className="row-sub">{a.tracks.length} songs</div></div>
            <Icon.ChevronRight size={18} className="muted" />
          </button>
        ))}
      </div>
    </div>
  );
}

export function ArtistScreen({ name }: { name: string }) {
  const { artists } = useLibrary();
  const artist = artists.find((a) => a.name.toLowerCase() === name.toLowerCase());
  if (!artist) return <div className="screen"><Header title="" /><p className="muted pad center">Artist not found.</p></div>;
  const ids = artist.tracks.map((t) => t.id);
  return (
    <div className="screen">
      <Header title="" />
      <div className="hero">
        <Cover id={artist.coverId} size="full" round label={artist.name} className="hero-cover round" />
        <h1 className="hero-title">{artist.name}</h1>
        <div className="muted small">{artist.albums.length} albums · {artist.tracks.length} songs</div>
      </div>
      <PlayBar ids={ids} />
      {artist.albums.length > 0 && <Shelf title="Albums">{artist.albums.map((a) => <AlbumTile key={a.key} album={a} />)}</Shelf>}
      <div className="section-title">Songs</div>
      <TrackList tracks={artist.tracks} />
    </div>
  );
}

export function LikedScreen() {
  const { tracks } = useLibrary();
  const liked = useMemo(() => tracks.filter((t) => t.liked).sort((a, b) => b.likedAt - a.likedAt), [tracks]);
  return (
    <div className="screen">
      <Header title="Liked Songs" />
      <div className="hero">
        <div className="hero-cover liked-art big"><Icon.HeartFill size={64} /></div>
        <div className="muted small">{liked.length} songs · {totalTime(liked)}</div>
      </div>
      <PlayBar ids={liked.map((t) => t.id)} />
      {!liked.length && <p className="muted pad center">Tap the heart on any song to add it here.</p>}
      <TrackList tracks={liked} />
    </div>
  );
}

export function RecentScreen() {
  const { tracks } = useLibrary();
  const recent = useMemo(() => tracks.filter((t) => t.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 200), [tracks]);
  return (
    <div className="screen">
      <Header title="Recently Played" />
      {!recent.length && <p className="muted pad center">Songs you play show up here.</p>}
      <TrackList tracks={recent} />
    </div>
  );
}

// ---------- playlists ----------
export function PlaylistsScreen() {
  const { playlists, byId } = useLibrary();
  const { push } = useShell();
  const create = async () => {
    const name = prompt('Playlist name', 'New Playlist');
    if (name === null) return;
    const id = await createPlaylist(name);
    push({ name: 'playlist', id });
  };
  return (
    <div className="screen">
      <Header title="Playlists" right={<button className="icon-btn" aria-label="New playlist" onClick={create}><Icon.Plus /></button>} />
      <div className="list">
        <button className="row" onClick={create}>
          <span className="row-cover add-art"><Icon.Plus /></span>
          <div className="row-text"><div className="row-title">New playlist</div></div>
        </button>
        {playlists.map((p) => {
          const first = p.trackIds.map((id) => byId.get(id)).find((t) => t?.coverId);
          return (
            <button key={p.id} className="row" onClick={() => push({ name: 'playlist', id: p.id })}>
              <Cover id={first?.coverId} label={p.name} className="row-cover" />
              <div className="row-text"><div className="row-title">{p.name}</div><div className="row-sub">{p.trackIds.length} songs</div></div>
              <Icon.ChevronRight size={18} className="muted" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function PlaylistScreen({ id }: { id: string }) {
  const { playlists, byId } = useLibrary();
  const { openSheet, pop, push, toast } = useShell();
  const menu = useTrackMenu();
  const [editing, setEditing] = useState(false);
  const p = playlists.find((x) => x.id === id);
  if (!p) return <div className="screen"><Header title="" /><p className="muted pad center">Playlist not found.</p></div>;
  const tracks = p.trackIds.map((tid) => byId.get(tid)).filter((t): t is Track => !!t);
  const ids = tracks.map((t) => t.id);
  const cover = tracks.find((t) => t.coverId)?.coverId;
  const removeAt = (i: number) => setPlaylistTracks(p.id, ids.filter((_, k) => k !== i));

  const more = () =>
    openSheet({
      title: p.name,
      subtitle: `${tracks.length} songs`,
      coverId: cover ?? '',
      actions: [
        { label: 'Add songs', icon: <Icon.Plus />, onClick: () => push({ name: 'addToPlaylist', id: p.id }) },
        { label: 'Edit order', icon: <Icon.Edit />, onClick: () => setEditing(true) },
        { label: 'Rename', icon: <Icon.Edit />, onClick: () => { const n = prompt('Rename playlist', p.name); if (n !== null) void renamePlaylist(p.id, n); } },
        { label: 'Play next', icon: <Icon.Queue />, onClick: () => { player.playNext(ids); toast('Playing next'); } },
        { label: 'Add to queue', icon: <Icon.ListIcon />, onClick: () => { player.addToQueue(ids); toast('Added to queue'); } },
        { label: 'Delete playlist', icon: <Icon.Trash />, danger: true, onClick: () => { if (confirm(`Delete playlist "${p.name}"? Songs stay in your library.`)) { pop(); void deletePlaylist(p.id); } } },
      ],
    });

  return (
    <div className="screen">
      <Header
        title={editing ? p.name : ''}
        right={editing ? <button className="text-btn accent" onClick={() => setEditing(false)}>Done</button> : <button className="icon-btn" aria-label="More" onClick={more}><Icon.More /></button>}
      />
      {!editing && (
        <>
          <div className="hero">
            <Cover id={cover} size="full" label={p.name} className="hero-cover" />
            <h1 className="hero-title">{p.name}</h1>
            <div className="muted small">{tracks.length} songs · {totalTime(tracks)}</div>
          </div>
          <PlayBar ids={ids} />
          <button className="row add-row" onClick={() => push({ name: 'addToPlaylist', id: p.id })}>
            <span className="row-cover add-art"><Icon.Plus /></span>
            <div className="row-text"><div className="row-title">Add songs</div></div>
          </button>
          <TrackList
            tracks={tracks}
            extraActions={(_, i) => [{ label: 'Remove from this playlist', icon: <Icon.Close />, onClick: () => void removeAt(i) }]}
          />
        </>
      )}
      {editing && (
        <SortableList
          items={tracks}
          keyOf={(t, i) => `${t.id}-${i}`}
          onMove={(from, to) => {
            const next = ids.slice();
            const [x] = next.splice(from, 1);
            next.splice(to, 0, x);
            void setPlaylistTracks(p.id, next);
          }}
          render={(t, i, handle) => (
            <div className="row">
              <button className="icon-btn danger" aria-label="Remove" onClick={() => void removeAt(i)}><Icon.Close size={18} /></button>
              <div className="row-text"><div className="row-title">{t.title}</div><div className="row-sub">{t.artist}</div></div>
              <button className="icon-btn dim" aria-label="More" onClick={() => menu(t)}><Icon.More size={20} /></button>
              {handle}
            </div>
          )}
        />
      )}
    </div>
  );
}

export function AddToPlaylistScreen({ id }: { id: string }) {
  const { playlists, tracks, albums, artists } = useLibrary();
  const { toast } = useShell();
  const [q, setQ] = useState('');
  const p = playlists.find((x) => x.id === id);
  const list = useMemo(() => (q.trim() ? search(q, tracks, albums, artists, 200).tracks : tracks.slice().sort(byTitle)), [q, tracks, albums, artists]);
  if (!p) return null;
  const inList = new Set(p.trackIds);
  const add = (t: Track) => {
    void setPlaylistTracks(p.id, [...p.trackIds, t.id]);
    toast(`Added “${t.title}”`);
  };
  return (
    <div className="screen">
      <Header title={`Add to ${p.name}`} />
      <div className="search-box">
        <Icon.Search size={18} />
        <input type="search" placeholder="Search songs" value={q} onChange={(e) => setQ(e.target.value)} autoCorrect="off" autoCapitalize="off" spellCheck={false} />
      </div>
      <div className="list">
        {list.map((t) => (
          <div key={t.id} className="row" onClick={() => add(t)}>
            <Cover id={t.coverId} label={t.album} className="row-cover" />
            <div className="row-text"><div className="row-title">{t.title}</div><div className="row-sub">{t.artist} · {formatTime(t.duration)}</div></div>
            <span className={`icon-btn ${inList.has(t.id) ? 'accent' : 'dim'}`}>{inList.has(t.id) ? '✓' : <Icon.Plus size={20} />}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
