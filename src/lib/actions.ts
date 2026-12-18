// Everything that changes the library, in one place.
import { db, type Playlist, type WantedSong } from './db';
import { deleteAudio } from './audioStore';
import type { Track } from './library';
import { findInLibrary, indexLibrary, type LibraryIndex } from './songMatch';

export async function toggleLike(id: string): Promise<void> {
  const t = await db.tracks.get(id);
  if (!t) return;
  await db.tracks.update(id, t.liked ? { liked: 0, likedAt: 0 } : { liked: 1, likedAt: Date.now() });
}

export async function recordPlay(id: string): Promise<void> {
  const at = Date.now();
  await db.transaction('rw', db.tracks, db.plays, async () => {
    const t = await db.tracks.get(id);
    if (!t) return;
    await db.tracks.update(id, { playCount: t.playCount + 1, lastPlayedAt: at });
    await db.plays.add({ trackId: id, at });
  });
}

export async function fixDuration(id: string, duration: number): Promise<void> {
  if (Number.isFinite(duration) && duration > 0) await db.tracks.update(id, { duration });
}

const deleteListeners = new Set<(ids: Set<string>) => void>();
export function onTracksDeleted(fn: (ids: Set<string>) => void): () => void {
  deleteListeners.add(fn);
  return () => deleteListeners.delete(fn);
}

export async function deleteTracks(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const idSet = new Set(ids);
  const tracks = (await db.tracks.bulkGet(ids)).filter((t): t is Track => !!t);
  await db.transaction('rw', [db.tracks, db.plays, db.playlists, db.covers, db.lyrics], async () => {
    await db.tracks.bulkDelete(ids);
    await db.plays.where('trackId').anyOf(ids).delete();
    await db.lyrics.bulkDelete(ids);
    const playlists = await db.playlists.toArray();
    for (const p of playlists) {
      const kept = p.trackIds.filter((t) => !idSet.has(t));
      // A Playlist Maker song whose file is deleted is missing again (unless it had already been taken out of the playlist).
      const inList = new Set(p.trackIds);
      const wanted = p.wanted?.map((w) => (w.trackId && idSet.has(w.trackId) && inList.has(w.trackId) ? { ...w, trackId: undefined } : w));
      if (kept.length !== p.trackIds.length) await db.playlists.update(p.id, { trackIds: kept, ...(wanted ? { wanted } : {}), updatedAt: Date.now() });
    }
    // Drop covers no remaining track uses.
    const coverIds = [...new Set(tracks.map((t) => t.coverId).filter(Boolean))];
    for (const c of coverIds) {
      if ((await db.tracks.filter((t) => t.coverId === c).count()) === 0) await db.covers.delete(c);
    }
  });
  for (const fn of deleteListeners) fn(idSet);
  for (const t of tracks) await deleteAudio(t.fileName);
}

// ---------- playlists ----------

export async function createPlaylist(name: string, trackIds: string[] = []): Promise<string> {
  const id = crypto.randomUUID();
  const now = Date.now();
  await db.playlists.add({ id, name: name.trim() || 'New Playlist', trackIds, createdAt: now, updatedAt: now });
  return id;
}

/** A playlist from a Playlist Maker list: songs in the library go in now, the rest as they're imported. */
export async function createLinkedPlaylist(name: string, songs: Omit<WantedSong, 'trackId'>[]): Promise<string> {
  const id = crypto.randomUUID();
  const now = Date.now();
  const wanted: WantedSong[] = songs.map((s) => ({ title: s.title, artist: s.artist, aka: s.aka, album: s.album, cover: s.cover, duration: s.duration }));
  const filled = fillWanted({ trackIds: [], wanted }, indexLibrary(await db.tracks.toArray()));
  await db.playlists.add({ id, name: name.trim() || 'New Playlist', trackIds: filled.trackIds, wanted: filled.wanted, createdAt: now, updatedAt: now });
  return id;
}

/**
 * Put every newly found missing song into its playlist, in the place it had in the list
 * (after the song before it, or before the song after it). Returns how many were added.
 */
export async function fillPlaylists(): Promise<number> {
  const playlists = (await db.playlists.toArray()).filter((p) => p.wanted?.some((w) => !w.trackId));
  if (!playlists.length) return 0;
  const index = indexLibrary(await db.tracks.toArray());
  let added = 0;
  await db.transaction('rw', db.playlists, async () => {
    for (const p of playlists) {
      const before = p.trackIds.length;
      const next = fillWanted(p, index);
      if (next.wanted === p.wanted) continue;
      added += next.trackIds.length - before;
      await db.playlists.update(p.id, { trackIds: next.trackIds, wanted: next.wanted, updatedAt: Date.now() });
    }
  });
  return added;
}

/** Fill the missing songs of a playlist that are now in the library. Pure: returns the same objects when nothing changed. */
export function fillWanted<P extends { trackIds: string[]; wanted?: WantedSong[] }>(p: P, index: LibraryIndex): { trackIds: string[]; wanted?: WantedSong[] } {
  if (!p.wanted) return p;
  let wanted = p.wanted;
  const ids = p.trackIds.slice();
  wanted.forEach((w, i) => {
    if (w.trackId) return;
    const t = findInLibrary(index, w);
    if (!t) return;
    if (wanted === p.wanted) wanted = wanted.slice();
    wanted[i] = { ...w, trackId: t.id };
    if (ids.includes(t.id)) return;
    let at = -1;
    for (let j = i - 1; j >= 0 && at < 0; j--) {
      const k = wanted[j].trackId ? ids.indexOf(wanted[j].trackId!) : -1;
      if (k >= 0) at = k + 1;
    }
    for (let j = i + 1; j < wanted.length && at < 0; j++) {
      const k = wanted[j].trackId ? ids.indexOf(wanted[j].trackId!) : -1;
      if (k >= 0) at = k;
    }
    ids.splice(at < 0 ? ids.length : at, 0, t.id);
  });
  return wanted === p.wanted ? p : { trackIds: ids, wanted };
}

/** Stop waiting for a missing song. */
export async function dropWanted(id: string, index: number): Promise<void> {
  const p = await db.playlists.get(id);
  if (!p?.wanted?.[index] || p.wanted[index].trackId) return;
  await db.playlists.update(id, { wanted: p.wanted.filter((_, i) => i !== index), updatedAt: Date.now() });
}

export async function renamePlaylist(id: string, name: string): Promise<void> {
  await db.playlists.update(id, { name: name.trim() || 'Untitled', updatedAt: Date.now() });
}

export async function deletePlaylist(id: string): Promise<void> {
  await db.playlists.delete(id);
}

export async function addToPlaylist(id: string, trackIds: string[]): Promise<number> {
  const p = await db.playlists.get(id);
  if (!p) return 0;
  await db.playlists.update(id, { trackIds: [...p.trackIds, ...trackIds], updatedAt: Date.now() });
  return trackIds.length;
}

export async function setPlaylistTracks(id: string, trackIds: string[]): Promise<void> {
  await db.playlists.update(id, { trackIds, updatedAt: Date.now() });
}

/** Turn Cantonese readings on or off for one song. */
export async function setCantonese(id: string, on: boolean) {
  await db.tracks.update(id, { cantonese: on });
}

// ---------- backup ----------

interface BackupV1 {
  app: 'o-o';
  version: 1;
  exportedAt: string;
  tracks: { key: string; title: string; artist: string; album: string; liked: number; likedAt: number; playCount: number; lastPlayedAt: number; cantonese?: boolean }[];
  playlists: { name: string; createdAt: number; tracks: string[]; wanted?: (Omit<WantedSong, 'trackId'> & { track?: string })[] }[];
  plays: { key: string; at: number }[];
}

export async function exportBackup(): Promise<Blob> {
  const [tracks, playlists, plays] = await Promise.all([db.tracks.toArray(), db.playlists.toArray(), db.plays.toArray()]);
  const keyOf = new Map(tracks.map((t) => [t.id, t.dupKey]));
  const data: BackupV1 = {
    app: 'o-o',
    version: 1,
    exportedAt: new Date().toISOString(),
    tracks: tracks.map((t) => ({
      key: t.dupKey, title: t.title, artist: t.artist, album: t.album,
      liked: t.liked, likedAt: t.likedAt, playCount: t.playCount, lastPlayedAt: t.lastPlayedAt,
      ...(t.cantonese ? { cantonese: true } : {}),
    })),
    playlists: playlists.map((p: Playlist) => ({
      name: p.name, createdAt: p.createdAt, tracks: p.trackIds.map((id) => keyOf.get(id)).filter((k): k is string => !!k),
      ...(p.wanted ? { wanted: p.wanted.map(({ trackId, ...w }) => ({ ...w, track: trackId ? keyOf.get(trackId) : undefined })) } : {}),
    })),
    plays: plays.map((p) => ({ key: keyOf.get(p.trackId) ?? '', at: p.at })).filter((p) => p.key),
  };
  return new Blob([JSON.stringify(data)], { type: 'application/json' });
}

export interface RestoreResult {
  matched: number;
  missing: number;
  playlists: number;
}

/** Merge a backup into the current library. Songs are matched by title/artist/album/size. */
export async function restoreBackup(file: Blob): Promise<RestoreResult> {
  const data = JSON.parse(await file.text()) as BackupV1;
  if (data?.app !== 'o-o' || data.version !== 1) throw new Error('Not an o-o backup file');
  const tracks = await db.tracks.toArray();
  const byKey = new Map(tracks.map((t) => [t.dupKey, t]));
  let matched = 0;
  let missing = 0;
  let playlistCount = 0;
  await db.transaction('rw', db.tracks, db.playlists, db.plays, async () => {
    for (const b of data.tracks) {
      const t = byKey.get(b.key);
      if (!t) {
        missing++;
        continue;
      }
      matched++;
      await db.tracks.update(t.id, {
        liked: t.liked || b.liked ? 1 : 0,
        likedAt: Math.max(t.likedAt, b.likedAt),
        playCount: Math.max(t.playCount, b.playCount),
        lastPlayedAt: Math.max(t.lastPlayedAt, b.lastPlayedAt),
        ...(b.cantonese ? { cantonese: true } : {}),
      });
    }
    const existing = await db.playlists.toArray();
    for (const p of data.playlists) {
      const ids = p.tracks.map((k) => byKey.get(k)?.id).filter((x): x is string => !!x);
      // A song found before the backup but not in this library is missing again.
      const wanted = p.wanted?.map(({ track, ...w }) => ({ ...w, trackId: track ? byKey.get(track)?.id : undefined }));
      const same = existing.find((e) => e.name === p.name);
      if (same) await db.playlists.update(same.id, { trackIds: ids, ...(wanted ? { wanted } : {}), updatedAt: Date.now() });
      else await db.playlists.add({ id: crypto.randomUUID(), name: p.name, trackIds: ids, ...(wanted ? { wanted } : {}), createdAt: p.createdAt, updatedAt: Date.now() });
      playlistCount++;
    }
    const seen = new Set((await db.plays.toArray()).map((p) => `${p.trackId}@${p.at}`));
    const newPlays = data.plays
      .map((p) => ({ trackId: byKey.get(p.key)?.id ?? '', at: p.at }))
      .filter((p) => p.trackId && !seen.has(`${p.trackId}@${p.at}`));
    await db.plays.bulkAdd(newPlays);
  });
  await fillPlaylists();
  return { matched, missing, playlists: playlistCount };
}

/** Hand a file to the user: iOS share sheet ("Save to Files") when possible, download otherwise. */
export async function saveFile(blob: Blob, name: string): Promise<void> {
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
