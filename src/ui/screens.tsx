import { useMemo, useState } from 'react';
import { player } from '../player/player';
import { disp, tr } from './look';
import { createPlaylist, deletePlaylist, deleteTracks, dropWanted, renamePlaylist, setPlaylistTracks } from '../lib/actions';
import { WebCover } from './discover';
import { byTitle, search, type Album, type Track } from '../lib/library';
import { formatTime, sortName } from '../lib/text';
import { Cover, Empty, Header, PlayBar, SortableList, TrackList, TrackRow, usePlaylistPicker, useTrackMenu } from './components';
import { useLibrary } from './hooks';
import { useShell, type Route } from './shell';
import * as Icon from './icons';

// ---------- shared bits ----------
function AlbumTile({ album }: { album: Album }) {
  const { push } = useShell();
  return (
    <button className="tile" onClick={() => push({ name: 'album', key: album.key })}>
      <Cover id={album.coverId} label={album.name} />
      <div className="tile-title">{disp(album.name)}</div>
      <div className="tile-sub">{disp(album.artist)}</div>
    </button>
  );
}

function Shelf({ title, children, onMore }: { title: string; children: React.ReactNode; onMore?: () => void }) {
  return (
    <section className="shelf">
      <div className="shelf-head">
        <h2>{title}</h2>
        {onMore && <button className="text-btn" onClick={onMore}>{tr('See all', '全部')}</button>}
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
  return h ? tr(`${h} hr ${m} min`, `${h} 小时 ${m} 分钟`) : tr(`${m} min`, `${m} 分钟`);
}

function NeedsMusic() {
  const { push } = useShell();
  return (
    <Empty icon={<Icon.Note size={40} />} title={tr('No music yet', '还没有音乐')}>
      <p className="muted">{tr('Import songs from the Files app — audio files, .zip archives or whole folders.', '从“文件”App 导入歌曲、.zip 压缩包或整个文件夹。')}</p>
      <button className="pill accent" onClick={() => push({ name: 'import' })}><Icon.Import size={18} /> {tr('Import music', '导入音乐')}</button>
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
      <Header title="Search" large />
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
        <p className="muted pad center">Search across {tracks.length} songs in your library.</p>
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
    </div>
  );
}

// ---------- Library ----------
export function LibraryScreen() {
  const { tracks, albums, artists, playlists, loaded } = useLibrary();
  const { push } = useShell();
  return (
    <div className="screen">
      <Header title="Library" large right={<button className="icon-btn" aria-label="Import" onClick={() => push({ name: 'import' })}><Icon.Import /></button>} />
      <div className="nav-list">
        <NavRow icon={<Icon.ListIcon />} label={tr('Playlists', '歌单')} count={playlists.length} to={{ name: 'playlists' }} />
        <NavRow icon={<Icon.HeartFill className="accent" />} label={tr('Liked Songs', '喜欢的歌')} count={tracks.filter((t) => t.liked).length} to={{ name: 'liked' }} />
        <NavRow icon={<Icon.Clock />} label={tr('Recently Played', '最近播放')} to={{ name: 'recent' }} />
        <NavRow icon={<Icon.Note />} label={tr('Songs', '歌曲')} count={tracks.length} to={{ name: 'songs' }} />
        <NavRow icon={<Icon.Disc />} label={tr('Albums', '专辑')} count={albums.length} to={{ name: 'albums' }} />
        <NavRow icon={<Icon.User />} label={tr('Artists', '歌手')} count={artists.length} to={{ name: 'artists' }} />
        <NavRow icon={<Icon.Import />} label={tr('Import music', '导入音乐')} to={{ name: 'import' }} />
        <NavRow icon={<Icon.Settings />} label={tr('Settings & backup', '设置与备份')} to={{ name: 'settings' }} />
      </div>
      {loaded && !tracks.length && <NeedsMusic />}
      {albums.length > 0 && (
        <Shelf title={tr('Recently added', '最近加入')} onMore={() => push({ name: 'albums' })}>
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
      <Header title={tr('Songs', '歌曲')} />
      <PlayBar ids={sorted.map((t) => t.id)} />
      <div className="segmented">
        {(['title', 'artist', 'added'] as SongSort[]).map((s) => (
          <button key={s} className={sort === s ? 'on' : ''} onClick={() => choose(s)}>{s === 'added' ? tr('Recently added', '最近加入') : s === 'title' ? tr('Title', '歌名') : tr('Artist', '歌手')}</button>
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
      <Header title={tr('Albums', '专辑')} />
      <div className="segmented">
        {(['name', 'artist', 'added'] as const).map((s) => (
          <button key={s} className={sort === s ? 'on' : ''} onClick={() => setSort(s)}>{s === 'added' ? tr('Recently added', '最近加入') : s === 'name' ? tr('Name', '名称') : tr('Artist', '歌手')}</button>
        ))}
      </div>
      {!albums.length && <p className="muted pad center">{tr('No albums yet.', '还没有专辑。')}</p>}
      <div className="grid">{sorted.map((a) => <AlbumTile key={a.key} album={a} />)}</div>
    </div>
  );
}

/** The ⋯ menu of an album page (both looks). */
export function useAlbumMenu() {
  const { push, openSheet, pop, toast } = useShell();
  const pick = usePlaylistPicker();
  return (album: Album) => {
    const ids = album.tracks.map((t) => t.id);
    openSheet({
      title: album.name,
      subtitle: album.artist,
      coverId: album.coverId,
      actions: [
        { label: tr('Play next', '下一首播放'), icon: <Icon.Queue />, onClick: () => { player.playNext(ids); toast(tr('Playing next', '将在下一首播放')); } },
        { label: tr('Add to queue', '加入队列'), icon: <Icon.ListIcon />, onClick: () => { player.addToQueue(ids); toast(tr('Added to queue', '已加入队列')); } },
        { label: tr('Add to playlist…', '加入歌单…'), icon: <Icon.Plus />, onClick: () => pick(ids) },
        { label: tr('Go to artist', '查看歌手'), icon: <Icon.User />, onClick: () => push({ name: 'artist', artist: album.artist }) },
        {
          label: tr('Delete album from library', '从音乐库删除专辑'), icon: <Icon.Trash />, danger: true,
          onClick: () => {
            if (confirm(tr(`Delete all ${ids.length} songs of "${album.name}" from this phone?`, `从这台手机删除《${album.name}》的全部 ${ids.length} 首歌？`))) {
              pop();
              void deleteTracks(ids).then(() => toast(tr('Album deleted', '专辑已删除')));
            }
          },
        },
      ],
    });
  };
}

export function AlbumScreen({ albumKey }: { albumKey: string }) {
  const { albums } = useLibrary();
  const { push } = useShell();
  const albumMenu = useAlbumMenu();
  const album = albums.find((a) => a.key === albumKey);
  if (!album) return <div className="screen"><Header title="" /><p className="muted pad center">{tr('Album not found.', '找不到这张专辑。')}</p></div>;
  const ids = album.tracks.map((t) => t.id);
  const more = () => albumMenu(album);
  return (
    <div className="screen">
      <Header title="" right={<button className="icon-btn" aria-label="More" onClick={more}><Icon.More /></button>} />
      <div className="hero">
        <Cover id={album.coverId} size="full" label={album.name} className="hero-cover" />
        <h1 className="hero-title">{disp(album.name)}</h1>
        <button className="hero-sub link" onClick={() => push({ name: 'artist', artist: album.artist })}>{disp(album.artist)}</button>
        <div className="muted small">{[album.year || null, tr(`${album.tracks.length} songs`, `${album.tracks.length} 首`), totalTime(album.tracks)].filter(Boolean).join(' · ')}</div>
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
      <Header title={tr('Artists', '歌手')} />
      <div className="list">
        {artists.map((a) => (
          <button key={a.name} className="row" onClick={() => push({ name: 'artist', artist: a.name })}>
            <Cover id={a.coverId} round label={a.name} className="row-cover" />
            <div className="row-text"><div className="row-title">{disp(a.name)}</div><div className="row-sub">{tr(`${a.tracks.length} songs`, `${a.tracks.length} 首`)}</div></div>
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
  if (!artist) return <div className="screen"><Header title="" /><p className="muted pad center">{tr('Artist not found.', '找不到这位歌手。')}</p></div>;
  const ids = artist.tracks.map((t) => t.id);
  return (
    <div className="screen">
      <Header title="" />
      <div className="hero">
        <Cover id={artist.coverId} size="full" round label={artist.name} className="hero-cover round" />
        <h1 className="hero-title">{disp(artist.name)}</h1>
        <div className="muted small">{tr(`${artist.albums.length} albums · ${artist.tracks.length} songs`, `${artist.albums.length} 张专辑 · ${artist.tracks.length} 首`)}</div>
      </div>
      <PlayBar ids={ids} />
      {artist.albums.length > 0 && <Shelf title={tr('Albums', '专辑')}>{artist.albums.map((a) => <AlbumTile key={a.key} album={a} />)}</Shelf>}
      <div className="section-title">{tr('Songs', '歌曲')}</div>
      <TrackList tracks={artist.tracks} />
    </div>
  );
}

export function LikedScreen() {
  const { tracks } = useLibrary();
  const liked = useMemo(() => tracks.filter((t) => t.liked).sort((a, b) => b.likedAt - a.likedAt), [tracks]);
  return (
    <div className="screen">
      <Header title={tr('Liked Songs', '喜欢的歌')} />
      <div className="hero">
        <div className="hero-cover liked-art big"><Icon.HeartFill size={64} /></div>
        <div className="muted small">{tr(`${liked.length} songs`, `${liked.length} 首`)} · {totalTime(liked)}</div>
      </div>
      <PlayBar ids={liked.map((t) => t.id)} />
      {!liked.length && <p className="muted pad center">{tr('Tap the heart on any song to add it here.', '点歌曲旁的心，就会收进这里。')}</p>}
      <TrackList tracks={liked} />
    </div>
  );
}

export function RecentScreen() {
  const { tracks } = useLibrary();
  const recent = useMemo(() => tracks.filter((t) => t.lastPlayedAt).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt).slice(0, 200), [tracks]);
  return (
    <div className="screen">
      <Header title={tr('Recently Played', '最近播放')} />
      {!recent.length && <p className="muted pad center">{tr('Songs you play show up here.', '播放过的歌会出现在这里。')}</p>}
      <TrackList tracks={recent} />
    </div>
  );
}

// ---------- playlists ----------
export function PlaylistsScreen() {
  const { playlists, byId } = useLibrary();
  const { push } = useShell();
  const create = async () => {
    const name = prompt(tr('Playlist name', '歌单名称'), tr('New Playlist', '新歌单'));
    if (name === null) return;
    const id = await createPlaylist(name);
    push({ name: 'playlist', id });
  };
  return (
    <div className="screen">
      <Header title={tr('Playlists', '歌单')} right={<button className="icon-btn" aria-label={tr('New playlist', '新建歌单')} onClick={create}><Icon.Plus /></button>} />
      <div className="list">
        <button className="row" onClick={create}>
          <span className="row-cover add-art"><Icon.Plus /></span>
          <div className="row-text"><div className="row-title">{tr('New playlist', '新建歌单')}</div></div>
        </button>
        {playlists.map((p) => {
          const first = p.trackIds.map((id) => byId.get(id)).find((t) => t?.coverId);
          return (
            <button key={p.id} className="row" onClick={() => push({ name: 'playlist', id: p.id })}>
              <Cover id={first?.coverId} label={p.name} className="row-cover" />
              <div className="row-text"><div className="row-title">{p.name}</div><div className="row-sub">{tr(`${p.trackIds.length} songs`, `${p.trackIds.length} 首`)}</div></div>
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
  if (!p) return <div className="screen"><Header title="" /><p className="muted pad center">{tr('Playlist not found.', '找不到这个歌单。')}</p></div>;
  const tracks = p.trackIds.map((tid) => byId.get(tid)).filter((t): t is Track => !!t);
  const ids = tracks.map((t) => t.id);
  const cover = tracks.find((t) => t.coverId)?.coverId;
  const removeAt = (i: number) => setPlaylistTracks(p.id, ids.filter((_, k) => k !== i));
  // Playlist Maker songs not in the library yet; they're added in place when imported.
  const missing = (p.wanted ?? []).map((w, i) => ({ w, i })).filter(({ w }) => !w.trackId);

  const more = () =>
    openSheet({
      title: p.name,
      subtitle: tr(`${tracks.length} songs`, `${tracks.length} 首`),
      coverId: cover ?? '',
      actions: [
        { label: tr('Add songs', '添加歌曲'), icon: <Icon.Plus />, onClick: () => push({ name: 'addToPlaylist', id: p.id }) },
        { label: tr('Edit order', '调整顺序'), icon: <Icon.Edit />, onClick: () => setEditing(true) },
        { label: tr('Rename', '重命名'), icon: <Icon.Edit />, onClick: () => { const n = prompt(tr('Rename playlist', '重命名歌单'), p.name); if (n !== null) void renamePlaylist(p.id, n); } },
        { label: tr('Play next', '下一首播放'), icon: <Icon.Queue />, onClick: () => { player.playNext(ids); toast(tr('Playing next', '将在下一首播放')); } },
        { label: tr('Add to queue', '加入队列'), icon: <Icon.ListIcon />, onClick: () => { player.addToQueue(ids); toast(tr('Added to queue', '已加入队列')); } },
        { label: tr('Delete playlist', '删除歌单'), icon: <Icon.Trash />, danger: true, onClick: () => { if (confirm(tr(`Delete playlist "${p.name}"? Songs stay in your library.`, `删除歌单“${p.name}”？歌曲仍保留在音乐库里。`))) { pop(); void deletePlaylist(p.id); } } },
      ],
    });

  return (
    <div className="screen">
      <Header
        title={editing ? p.name : ''}
        right={editing ? <button className="text-btn accent" onClick={() => setEditing(false)}>{tr('Done', '完成')}</button> : <button className="icon-btn" aria-label="More" onClick={more}><Icon.More /></button>}
      />
      {!editing && (
        <>
          <div className="hero">
            <Cover id={cover} size="full" label={p.name} className="hero-cover" />
            <h1 className="hero-title">{p.name}</h1>
            <div className="muted small">{tr(`${tracks.length} songs`, `${tracks.length} 首`)} · {totalTime(tracks)}{missing.length ? tr(` · ${missing.length} missing`, ` · 缺 ${missing.length} 首`) : ''}</div>
          </div>
          <PlayBar ids={ids} from={p.id} />
          <button className="row add-row" onClick={() => push({ name: 'addToPlaylist', id: p.id })}>
            <span className="row-cover add-art"><Icon.Plus /></span>
            <div className="row-text"><div className="row-title">{tr('Add songs', '添加歌曲')}</div></div>
          </button>
          <TrackList
            tracks={tracks}
            from={p.id}
            extraActions={(_, i) => [{ label: tr('Remove from this playlist', '从这个歌单移除'), icon: <Icon.Close />, onClick: () => void removeAt(i) }]}
          />
          {missing.length > 0 && (
            <>
              <h2 className="section-title">{tr(`Missing (${missing.length})`, `还缺 ${missing.length} 首`)}</h2>
              <p className="muted small" style={{ padding: '0 16px 8px' }}>{tr('Not in your library yet. Import them and they go into this playlist in their place.', '音乐库里还没有。导入后会自动放进这个歌单的原位置。')}</p>
              <div className="list missing-list">
                {missing.map(({ w, i }) => (
                  <div key={`${i}-${w.title}`} className="row missing">
                    <WebCover url={w.cover} label={w.album} className="row-cover" />
                    <div className="row-text">
                      <div className="row-title">{w.title}</div>
                      <div className="row-sub">{w.artist}{w.duration ? ` · ${formatTime(w.duration)}` : ''} · {tr('missing', '缺')}</div>
                    </div>
                    <button className="icon-btn dim" aria-label={tr(`Stop waiting for ${w.title}`, `不再等 ${w.title}`)} onClick={() => void dropWanted(p.id, i)}><Icon.Close size={18} /></button>
                  </div>
                ))}
              </div>
            </>
          )}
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
    toast(tr(`Added “${t.title}”`, `已添加“${t.title}”`));
  };
  return (
    <div className="screen">
      <Header title={tr(`Add to ${p.name}`, `添加到“${p.name}”`)} />
      <div className="search-box">
        <Icon.Search size={18} />
        <input type="search" placeholder={tr('Search songs', '搜索歌曲')} value={q} onChange={(e) => setQ(e.target.value)} autoCorrect="off" autoCapitalize="off" spellCheck={false} />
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
