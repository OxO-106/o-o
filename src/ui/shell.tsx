// App-wide UI state: tab navigation stacks, action sheet, toasts, player overlays.
import type { WebAlbum } from '../lib/albums';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

export type Route =
  | { name: 'home' }
  | { name: 'search' }
  | { name: 'library' }
  | { name: 'songs' }
  | { name: 'albums' }
  | { name: 'album'; key: string }
  | { name: 'artists' }
  | { name: 'artist'; artist: string }
  | { name: 'playlists' }
  | { name: 'playlist'; id: string }
  | { name: 'addToPlaylist'; id: string }
  | { name: 'liked' }
  | { name: 'recent' }
  | { name: 'import' }
  | { name: 'settings' }
  | { name: 'discover' }
  | { name: 'chart'; date?: string }
  | { name: 'chartSong'; song: string; artist: string; date: string }
  | { name: 'webArtist'; artist: string; id?: number }
  | { name: 'maker' }
  | { name: 'makerArtist'; id: number; artist: string }
  | { name: 'makerAlbum'; album: WebAlbum }
  | { name: 'makerDraft' }
  | { name: 'madeList'; id: string };

export type Tab = 'home' | 'discover' | 'search' | 'library';

export interface SheetAction {
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  /** Short text on the right, e.g. where audio plays now. */
  detail?: string;
  onClick: () => void;
}

export interface SheetSpec {
  title: string;
  subtitle?: string;
  /** A second, quieter line under the subtitle. */
  note?: string;
  coverId?: string;
  actions: SheetAction[];
}

interface Shell {
  tab: Tab;
  stack: Route[];
  setTab: (t: Tab) => void;
  push: (r: Route) => void;
  pop: () => void;
  /** Navigate from anywhere (e.g. Now Playing): switches to Library tab when needed. */
  goTo: (r: Route) => void;
  sheet: SheetSpec | null;
  openSheet: (s: SheetSpec) => void;
  closeSheet: () => void;
  toasts: { id: number; msg: string }[];
  toast: (msg: string) => void;
  nowPlaying: boolean;
  setNowPlaying: (v: boolean) => void;
  queueOpen: boolean;
  setQueueOpen: (v: boolean) => void;
}

const Ctx = createContext<Shell | null>(null);

const roots: Record<Tab, Route> = { home: { name: 'home' }, discover: { name: 'discover' }, search: { name: 'search' }, library: { name: 'library' } };

export function ShellProvider({ children }: { children: ReactNode }) {
  const [tab, setTabState] = useState<Tab>('home');
  const [stacks, setStacks] = useState<Record<Tab, Route[]>>({
    home: [roots.home],
    discover: [roots.discover],
    search: [roots.search],
    library: [roots.library],
  });
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);
  const [nowPlaying, setNowPlaying] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const toastId = useRef(0);
  const tabRef = useRef<Tab>('home');

  const setTab = useCallback((t: Tab) => {
    // Tapping the active tab pops to its root, like iOS apps.
    if (tabRef.current === t) setStacks((s) => ({ ...s, [t]: [roots[t]] }));
    tabRef.current = t;
    setTabState(t);
  }, []);

  const push = useCallback((r: Route) => {
    const t = tabRef.current;
    setStacks((s) => ({ ...s, [t]: [...s[t], r] }));
  }, []);

  const pop = useCallback(() => {
    const t = tabRef.current;
    setStacks((s) => (s[t].length > 1 ? { ...s, [t]: s[t].slice(0, -1) } : s));
  }, []);

  const goTo = useCallback(
    (r: Route) => {
      setNowPlaying(false);
      setQueueOpen(false);
      push(r);
    },
    [push],
  );

  const toast = useCallback((msg: string) => {
    const id = ++toastId.current;
    setToasts((ts) => [...ts.slice(-2), { id, msg }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 2600);
  }, []);

  const value = useMemo<Shell>(
    () => ({
      tab,
      stack: stacks[tab],
      setTab,
      push,
      pop,
      goTo,
      sheet,
      openSheet: setSheet,
      closeSheet: () => setSheet(null),
      toasts,
      toast,
      nowPlaying,
      setNowPlaying,
      queueOpen,
      setQueueOpen,
    }),
    [tab, stacks, setTab, push, pop, goTo, sheet, toasts, toast, nowPlaying, queueOpen],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShell(): Shell {
  const v = useContext(Ctx);
  if (!v) throw new Error('ShellProvider missing');
  return v;
}
