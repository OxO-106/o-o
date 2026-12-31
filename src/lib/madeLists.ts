// Song lists made with the Playlist Maker: song facts only (title, artist, album, cover), no audio.
// The list being built and the saved lists live in localStorage on this phone.
import { useSyncExternalStore } from 'react';

export interface MadeSong {
  id: number; // Deezer track id
  title: string;
  artist: string;
  album: string;
  cover?: string;
  duration: number;
  /** Other names the artist goes by (Jay Chou / 周杰倫), for finding the song in the library. */
  aka?: string[];
}

export interface MadeList {
  id: string;
  name: string;
  genre?: string;
  songs: MadeSong[];
  createdAt: number;
  /** The library playlist made from this list, which fills in as its songs are imported. */
  playlistId?: string;
}

interface State {
  draft: MadeSong[];
  draftGenre: string;
  saved: MadeList[];
}

const KEY = 'o-o:madeLists';
const listeners = new Set<() => void>();
let state: State = load();

function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<State>;
    return { draft: s.draft ?? [], draftGenre: s.draftGenre ?? '', saved: s.saved ?? [] };
  } catch {
    return { draft: [], draftGenre: '', saved: [] };
  }
}

function set(next: Partial<State>) {
  state = { ...state, ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* private mode: keep for this session */
  }
  listeners.forEach((l) => l());
}

export function useMade(): State {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}

export function getMade(): State {
  return state;
}

export function setDraftGenre(genre: string) {
  set({ draftGenre: genre });
}

export function toggleDraft(song: MadeSong) {
  const has = state.draft.some((s) => s.id === song.id);
  set({ draft: has ? state.draft.filter((s) => s.id !== song.id) : [...state.draft, song] });
}

/** Put several songs in the draft at once, or take them out. */
export function setInDraft(songs: MadeSong[], on: boolean) {
  const ids = new Set(songs.map((s) => s.id));
  const have = new Set(state.draft.map((s) => s.id));
  set({ draft: on ? [...state.draft, ...songs.filter((s) => !have.has(s.id))] : state.draft.filter((s) => !ids.has(s.id)) });
}

export function removeFromDraft(id: number) {
  set({ draft: state.draft.filter((s) => s.id !== id) });
}

export function moveInDraft(from: number, to: number) {
  const d = state.draft.slice();
  const [x] = d.splice(from, 1);
  d.splice(to, 0, x);
  set({ draft: d });
}

export function clearDraft() {
  set({ draft: [] });
}

/** Save the draft as a list and start a fresh draft. */
export function saveDraft(name: string): string {
  const id = `m${Date.now().toString(36)}`;
  set({ saved: [{ id, name, genre: state.draftGenre || undefined, songs: state.draft, createdAt: Date.now() }, ...state.saved], draft: [] });
  return id;
}

export function deleteList(id: string) {
  set({ saved: state.saved.filter((l) => l.id !== id) });
}

export function renameList(id: string, name: string) {
  set({ saved: state.saved.map((l) => (l.id === id ? { ...l, name } : l)) });
}

export function linkPlaylist(id: string, playlistId: string) {
  set({ saved: state.saved.map((l) => (l.id === id ? { ...l, playlistId } : l)) });
}

export function removeFromList(id: string, songId: number) {
  set({ saved: state.saved.map((l) => (l.id === id ? { ...l, songs: l.songs.filter((s) => s.id !== songId) } : l)) });
}

export { libraryKey } from './songMatch';

/** Plain text of a list, one song per line, for copying elsewhere. */
export function listAsText(l: { name: string; songs: MadeSong[] }): string {
  return [l.name, '', ...l.songs.map((s, i) => `${i + 1}. ${s.title} — ${s.artist}`)].join('\n');
}
