import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { player } from '../player/player';
import { fillPlaylists } from '../lib/actions';
import { ActionSheet, Toasts } from './components';
import { LibraryProvider } from './hooks';
import { ImportScreen, SettingsScreen } from './manage';
import {
  ChartScreen, ChartSongScreen, DiscoverScreen, MadeListScreen, MakerAlbumScreen, MakerArtistScreen, MakerDraftScreen, MakerScreen, WebArtistScreen,
} from './discover';
import { MiniPlayer, NowPlaying, QueueSheet } from './playerViews';
import {
  AddToPlaylistScreen, AlbumScreen, AlbumsScreen, ArtistScreen, ArtistsScreen, HomeScreen, LibraryScreen,
  LikedScreen, PlaylistScreen, PlaylistsScreen, RecentScreen, SearchScreen, SongsScreen,
} from './screens';
import { ShellProvider, useShell, type Route, type Tab } from './shell';
import { tr, useLook } from './look';
import { PaperAlbum, PaperHome, PaperLibrary, PaperMini, PaperNowPlaying, PaperSearch, PaperTabBar } from './paper';
import * as Icon from './icons';

function Screen({ route, paper }: { route: Route; paper: boolean }) {
  if (paper) {
    if (route.name === 'home') return <PaperHome />;
    if (route.name === 'search') return <PaperSearch />;
    if (route.name === 'library') return <PaperLibrary />;
    if (route.name === 'album') return <PaperAlbum albumKey={route.key} />;
  }
  switch (route.name) {
    case 'home': return <HomeScreen />;
    case 'search': return <SearchScreen />;
    case 'library': return <LibraryScreen />;
    case 'songs': return <SongsScreen />;
    case 'albums': return <AlbumsScreen />;
    case 'album': return <AlbumScreen albumKey={route.key} />;
    case 'artists': return <ArtistsScreen />;
    case 'artist': return <ArtistScreen name={route.artist} />;
    case 'playlists': return <PlaylistsScreen />;
    case 'playlist': return <PlaylistScreen id={route.id} />;
    case 'addToPlaylist': return <AddToPlaylistScreen id={route.id} />;
    case 'liked': return <LikedScreen />;
    case 'recent': return <RecentScreen />;
    case 'import': return <ImportScreen />;
    case 'settings': return <SettingsScreen />;
    case 'discover': return <DiscoverScreen />;
    case 'chart': return <ChartScreen date={route.date} />;
    case 'chartSong': return <ChartSongScreen song={route.song} artist={route.artist} date={route.date} />;
    case 'webArtist': return <WebArtistScreen artist={route.artist} id={route.id} />;
    case 'maker': return <MakerScreen />;
    case 'makerArtist': return <MakerArtistScreen id={route.id} artist={route.artist} />;
    case 'makerAlbum': return <MakerAlbumScreen album={route.album} />;
    case 'makerDraft': return <MakerDraftScreen />;
    case 'madeList': return <MadeListScreen id={route.id} />;
  }
}

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'home', label: 'Home', icon: <Icon.Home /> },
  { id: 'discover', label: 'Discover', icon: <Icon.Chart /> },
  { id: 'search', label: 'Search', icon: <Icon.Search /> },
  { id: 'library', label: 'Library', icon: <Icon.Library /> },
];

function UpdateBanner() {
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW();
  if (!needRefresh) return null;
  return (
    <div className="update-banner">
      <span>{tr('A new version of o-o is ready.', 'o-o 有新版本了。')}</span>
      <button className="pill accent" onClick={() => void updateServiceWorker(true)}>{tr('Reload', '更新')}</button>
    </div>
  );
}

function Frame() {
  const { tab, setTab, stack, toast } = useShell();
  const paper = useLook() === 'paper';
  const route = stack[stack.length - 1];

  useEffect(() => {
    player.onError = toast;
  }, [toast]);

  // Songs that arrived some other way (a restore, an older version's import) still fill their playlists.
  useEffect(() => {
    void fillPlaylists().catch(() => {});
  }, []);

  return (
    <div className="app">
      <UpdateBanner />
      <main className="main" key={`${tab}-${stack.length}`}>
        <Screen route={route} paper={paper} />
      </main>
      {paper ? (
        <>
          <PaperMini />
          <PaperTabBar />
          <PaperNowPlaying />
        </>
      ) : (
        <>
          <MiniPlayer />
          <nav className="tabbar">
            {TABS.map((t) => (
              <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </nav>
          <NowPlaying />
        </>
      )}
      <QueueSheet />
      <ActionSheet />
      <Toasts />
    </div>
  );
}

export function App() {
  return (
    <LibraryProvider>
      <ShellProvider>
        <Frame />
      </ShellProvider>
    </LibraryProvider>
  );
}
