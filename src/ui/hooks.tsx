import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Playlist } from '../lib/db';
import { groupAlbums, groupArtists, type Album, type Artist, type Track } from '../lib/library';
import { player } from '../player/player';

// ---------- player ----------
export function usePlayer() {
  return useSyncExternalStore(player.subscribe, player.getState);
}
export function usePlayerTime() {
  return useSyncExternalStore(player.subscribeTime, player.getTime);
}

// ---------- library ----------
interface LibraryData {
  loaded: boolean;
  tracks: Track[];
  byId: Map<string, Track>;
  albums: Album[];
  artists: Artist[];
  playlists: Playlist[];
}

const LibraryCtx = createContext<LibraryData | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const tracks = useLiveQuery(() => db.tracks.toArray(), []);
  const playlists = useLiveQuery(() => db.playlists.orderBy('updatedAt').reverse().toArray(), []);
  const value = useMemo<LibraryData>(() => {
    const t = tracks ?? [];
    const albums = groupAlbums(t);
    return {
      loaded: tracks !== undefined,
      tracks: t,
      byId: new Map(t.map((x) => [x.id, x])),
      albums,
      artists: groupArtists(t, albums),
      playlists: playlists ?? [],
    };
  }, [tracks, playlists]);
  return <LibraryCtx.Provider value={value}>{children}</LibraryCtx.Provider>;
}

export function useLibrary(): LibraryData {
  const v = useContext(LibraryCtx);
  if (!v) throw new Error('LibraryProvider missing');
  return v;
}

// ---------- covers ----------
const coverCache = new Map<string, string>();
const coverLoads = new Map<string, Promise<string>>();

function loadCover(id: string, size: 'thumb' | 'full'): Promise<string> {
  const k = `${id}:${size}`;
  const hit = coverCache.get(k);
  if (hit) return Promise.resolve(hit);
  let p = coverLoads.get(k);
  if (!p) {
    p = db.covers.get(id).then((c) => {
      const url = c ? URL.createObjectURL(c[size]) : '';
      coverCache.set(k, url);
      coverLoads.delete(k);
      return url;
    });
    coverLoads.set(k, p);
  }
  return p;
}

export function useCoverUrl(id: string | undefined, size: 'thumb' | 'full' = 'thumb'): string {
  const k = id ? `${id}:${size}` : '';
  const [url, setUrl] = useState(() => (k ? coverCache.get(k) ?? '' : ''));
  useEffect(() => {
    if (!id) {
      setUrl('');
      return;
    }
    const cached = coverCache.get(`${id}:${size}`);
    if (cached !== undefined) {
      setUrl(cached);
      return;
    }
    let alive = true;
    void loadCover(id, size).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [id, size]);
  return url;
}

// ---------- accent color ----------
export const ACCENTS = ['#1ed760', '#4ade80', '#38bdf8', '#a78bfa', '#f472b6', '#fb923c', '#facc15', '#f87171'];

export function applyAccent(color: string) {
  document.documentElement.style.setProperty('--classic-accent', color);
  try {
    localStorage.setItem('o-o:accent', color);
  } catch {
    /* ignore */
  }
}

export function loadAccent() {
  try {
    const c = localStorage.getItem('o-o:accent');
    if (c) document.documentElement.style.setProperty('--classic-accent', c);
  } catch {
    /* ignore */
  }
}
