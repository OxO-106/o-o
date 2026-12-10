import Dexie, { type EntityTable } from 'dexie';
import type { Track } from './library';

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

export const db = new Dexie('o-o') as Dexie & {
  tracks: EntityTable<Track, 'id'>;
  covers: EntityTable<Cover, 'id'>;
  playlists: EntityTable<Playlist, 'id'>;
  plays: EntityTable<Play, 'id'>;
  blobs: EntityTable<StoredBlob, 'id'>;
};

db.version(1).stores({
  tracks: 'id, &dupKey, addedAt, lastPlayedAt, liked',
  covers: 'id',
  playlists: 'id, updatedAt',
  plays: '++id, trackId, at',
  blobs: 'id',
});
