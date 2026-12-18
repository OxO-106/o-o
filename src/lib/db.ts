import Dexie, { type EntityTable } from 'dexie';
import type { Track } from './library';
import type { SyncedLine } from './lrc';

export interface Cover {
  id: string; // sha-1 of the original image bytes
  thumb: Blob; // ~320px JPEG for lists and grids
  full: Blob; // original image for Now Playing
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
  updatedAt: number;
  /**
   * For a playlist made in the Playlist Maker: every song it was made with, in order.
   * A song with a trackId has been found in the library and put in the playlist (once:
   * removing it from the playlist doesn't bring it back). One without is missing, and is
   * added in its place as soon as a matching song is imported.
   */
  wanted?: WantedSong[];
}

export interface WantedSong {
  title: string;
  artist: string;
  aka?: string[];
  album?: string;
  cover?: string;
  duration?: number;
  trackId?: string;
}

export interface Play {
  id?: number;
  trackId: string;
  at: number;
}

/** Fallback audio storage when OPFS is unavailable. */
export interface StoredBlob {
  id: string;
  blob: Blob;
}

/** Lyrics embedded in a song's file. Kept apart from tracks so the library list stays light. */
export interface Lyrics {
  id: string; // track id
  text: string;
  /** Time-synced lines, when available. */
  synced?: SyncedLine[];
  /** Where they came from: the song's tags, a .lrc file, or an online search. */
  source?: 'embedded' | 'lrc' | 'online';
}

export const db = new Dexie('o-o') as Dexie & {
  tracks: EntityTable<Track, 'id'>;
  covers: EntityTable<Cover, 'id'>;
  playlists: EntityTable<Playlist, 'id'>;
  plays: EntityTable<Play, 'id'>;
  blobs: EntityTable<StoredBlob, 'id'>;
  lyrics: EntityTable<Lyrics, 'id'>;
};

db.version(1).stores({
  tracks: 'id, &dupKey, addedAt, lastPlayedAt, liked',
  covers: 'id',
  playlists: 'id, updatedAt',
  plays: '++id, trackId, at',
  blobs: 'id',
});

db.version(2).stores({
  lyrics: 'id',
});
