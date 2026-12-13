// Turns user-picked files (audio files, .zip archives, folders) into library tracks.
import { Unzip, UnzipInflate, unzip as unzipAll } from 'fflate';
import { parseBlob } from 'music-metadata';
import { fromReplayGain } from './loudness';
import { db } from './db';
import { getAudio, putAudio, requestPersist } from './audioStore';
import { extractLyrics } from './lyrics';
import { matchLrc, parseLrc } from './lrc';
import type { Track } from './library';
import { UNKNOWN_ALBUM, UNKNOWN_ARTIST } from './library';
import { baseName, dupKey, extOf, isAudioName, isLrcName, isZipName, mimeFor, normalize } from './text';

export interface ImportProgress {
  processed: number;
  added: number;
  current: string;
}

export interface ImportResult {
  added: number;
  duplicates: number;
  unsupported: string[];
  failed: { name: string; error: string }[];
  /** .lrc files attached to a song. */
  lyricsMatched: number;
  /** .lrc files with no single matching song. */
  lyricsUnmatched: string[];
}

interface Item {
  name: string;
  blob: Blob;
}


const OTHER_AUDIO = ['ogg', 'oga', 'opus', 'wma', 'ape', 'wv', 'mka', 'dsf', 'dff', 'webm', 'mid', 'midi'];

const probe = typeof document !== 'undefined' ? document.createElement('audio') : null;
function browserCanPlay(ext: string): boolean {
  if (!probe) return true;
  // Some browsers answer "" for types they actually play (e.g. caf); only reject clear no's for exotic ones.
  const answer = probe.canPlayType(mimeFor(ext));
  if (answer) return true;
  return ['mp3', 'm4a', 'mp4', 'aac', 'wav'].includes(ext);
}

function skipName(name: string): boolean {
  const parts = name.split('/');
  return parts.some((p) => p === '__MACOSX' || p.startsWith('._')) || name.endsWith('/');
}

/** Stream entries out of a zip one by one so a big archive never sits in memory at once. */
async function* zipEntries(file: File): AsyncGenerator<Item> {
  const ready: Item[] = [];
  let failure: Error | null = null;
  const uz = new Unzip((entry) => {
    if (skipName(entry.name)) return;
    if (!isAudioName(entry.name) && !isLrcName(entry.name)) {
      // Report audio we can't play (ogg, wma…); silently ignore covers, text files, etc.
      if (OTHER_AUDIO.includes(extOf(entry.name))) ready.push({ name: entry.name, blob: new Blob([]) });
      return; // not started → not decompressed
    }
    const chunks: Uint8Array[] = [];
    entry.ondata = (err, data, final) => {
      if (err) {
        failure = err;
        return;
      }
      chunks.push(data);
      if (final) ready.push({ name: entry.name, blob: new Blob(chunks as BlobPart[], { type: mimeFor(extOf(entry.name)) }) });
    };
    entry.start();
  });
  uz.register(UnzipInflate);

  const reader = file.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    uz.push(done ? new Uint8Array(0) : value, done);
    if (failure) throw failure;
    while (ready.length) yield ready.shift()!;
    if (done) break;
  }
}

async function* zipEntriesFallback(file: File): AsyncGenerator<Item> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const files = await new Promise<Record<string, Uint8Array>>((res, rej) =>
    unzipAll(buf, { filter: (f) => !skipName(f.name) && (isAudioName(f.name) || isLrcName(f.name)) }, (err, out) => (err ? rej(err) : res(out))),
  );
  for (const [name, data] of Object.entries(files)) {
    yield { name, blob: new Blob([data as BlobPart], { type: mimeFor(extOf(name)) }) };
  }
}

async function* expand(files: File[], onError: (name: string, e: unknown) => void): AsyncGenerator<Item> {
  for (const f of files) {
    const name = f.webkitRelativePath || f.name;
    if (isZipName(f.name)) {
      let count = 0;
      try {
        for await (const it of zipEntries(f)) {
          count++;
          yield it;
        }
      } catch (e) {
        if (count === 0) {
          // Streaming can fail on some zip layouts; retry fully in memory.
          try {
            for await (const it of zipEntriesFallback(f)) yield it;
          } catch (e2) {
            onError(name, e2);
          }
        } else onError(name, e);
      }
    } else {
      yield { name, blob: f };
    }
  }
}

async function sha1(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function resizeImage(blob: Blob, max: number): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  if (scale === 1 && blob.size < 400_000) {
    bmp.close();
    return blob;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((res) => canvas.toBlob((b) => res(b ?? blob), 'image/jpeg', 0.86));
}

async function saveCover(data: Uint8Array, format: string): Promise<string> {
  const id = await sha1(data);
  if (await db.covers.get(id)) return id;
  const original = new Blob([data as BlobPart], { type: format || 'image/jpeg' });
  try {
    const [thumb, full] = await Promise.all([resizeImage(original, 320), resizeImage(original, 1000)]);
    await db.covers.put({ id, thumb, full });
    return id;
  } catch {
    return ''; // undecodable image: just go without a cover
  }
}

function probeDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const a = document.createElement('audio');
    const url = URL.createObjectURL(blob);
    const done = (v: number) => {
      URL.revokeObjectURL(url);
      a.src = '';
      resolve(Number.isFinite(v) ? v : 0);
    };
    const timer = setTimeout(() => done(0), 8000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => {
      clearTimeout(timer);
      done(a.duration);
    };
    a.onerror = () => {
      clearTimeout(timer);
      done(0);
    };
    a.src = url;
  });
}

export async function importFiles(files: File[], onProgress: (p: ImportProgress) => void): Promise<ImportResult> {
  const result: ImportResult = {
    added: 0, duplicates: 0, unsupported: [], failed: [], lyricsMatched: 0, lyricsUnmatched: [],
  };
  let processed = 0;
  void requestPersist();
  // Songs in this import by normalized file name, so "Song.lrc" finds "Song.flac".
  const sameImport = new Map<string, string>();
  const lrcFiles: Item[] = [];

  for await (const item of expand(files, (name, e) => result.failed.push({ name, error: String(e) }))) {
    processed++;
    const short = item.name.split('/').pop() ?? item.name;
    onProgress({ processed, added: result.added, current: short });
    if (isLrcName(item.name)) {
      lrcFiles.push(item);
      continue;
    }
    const ext = extOf(item.name);
    if (!isAudioName(item.name) || !browserCanPlay(ext)) {
      if (!skipName(item.name)) result.unsupported.push(short);
      continue;
    }
    try {
      const { status, id } = await importOne(item.blob, ext, short);
      sameImport.set(normalize(baseName(short)), id);
      if (status === 'added') result.added++;
      else result.duplicates++;
    } catch (e) {
      result.failed.push({ name: short, error: e instanceof Error ? e.message : String(e) });
    }
  }

  if (lrcFiles.length) {
    const tracks = await db.tracks.toArray();
    for (const item of lrcFiles) {
      const short = item.name.split('/').pop() ?? item.name;
      try {
        const lrc = parseLrc(await item.blob.text());
        const id = matchLrc(baseName(short), lrc.meta, tracks, sameImport);
        if (!id || !lrc.text) {
          result.lyricsUnmatched.push(short);
          continue;
        }
        await db.lyrics.put({ id, text: lrc.text, synced: lrc.lines.length ? lrc.lines : undefined, source: 'lrc' });
        result.lyricsMatched++;
      } catch (e) {
        result.failed.push({ name: short, error: e instanceof Error ? e.message : String(e) });
      }
    }
  }

  onProgress({ processed, added: result.added, current: '' });
  return result;
}

/** Store one audio file as a track, reading its tags; missing tags fall back to the file name. */
async function importOne(blob: Blob, ext: string, name: string): Promise<{ status: 'added' | 'duplicate'; id: string }> {
  const meta = await parseBlob(blob, { skipPostHeaders: true });
  const c = meta.common;
  const title = c.title?.trim() || baseName(name);
  const artist = c.artist?.trim() || c.albumArtist?.trim() || UNKNOWN_ARTIST;
  const album = c.album?.trim() || UNKNOWN_ALBUM;
  const key = dupKey({ title, artist, album, size: blob.size });
  const existing = await db.tracks.where('dupKey').equals(key).first();
  if (existing) return { status: 'duplicate', id: existing.id };

  const pic = c.picture?.[0];
  const coverId = pic ? await saveCover(pic.data, pic.format) : '';
  const rg = c.replayGainTrackGain ? fromReplayGain(c.replayGainTrackGain.dB, c.replayGainTrackPeak?.ratio) : null;
  let duration = meta.format.duration ?? 0;
  if (!duration) duration = await probeDuration(blob);

  const id = crypto.randomUUID();
  const fileName = `${id}.${ext}`;
  await putAudio(fileName, blob);
  void requestPersist();
  const track: Track = {
    id,
    title,
    artist,
    album,
    albumArtist: c.albumArtist?.trim() || '',
    trackNo: c.trackNumber ?? 0,
    discNo: c.discNumber ?? 0,
    year: c.year ?? 0,
    duration,
    size: blob.size,
    ext,
    fileName,
    coverId,
    dupKey: key,
    addedAt: Date.now(),
    liked: 0,
    likedAt: 0,
    playCount: 0,
    lastPlayedAt: 0,
    srcName: normalize(baseName(name)),
    ...(rg ? { loudness: rg.lufs, peak: rg.peak } : {}),
  };
  await db.tracks.add(track);
  const lyrics = extractLyrics(c.lyrics);
  if (lyrics) await db.lyrics.put({ id, ...lyrics, source: 'embedded' });
  return { status: 'added', id };
}

export interface LyricsScanResult {
  scanned: number;
  found: number;
}

/** Read embedded lyrics from songs imported before lyrics were supported (or re-check all). */
export async function scanLyrics(onProgress: (done: number, total: number) => void): Promise<LyricsScanResult> {
  const tracks = await db.tracks.toArray();
  const have = new Set(await db.lyrics.toCollection().primaryKeys());
  const todo = tracks.filter((t) => !have.has(t.id));
  let found = 0;
  for (let i = 0; i < todo.length; i++) {
    onProgress(i, todo.length);
    const t = todo[i];
    try {
      const blob = await getAudio(t.fileName);
      if (!blob) continue;
      const meta = await parseBlob(blob, { skipCovers: true, skipPostHeaders: true });
      const lyrics = extractLyrics(meta.common.lyrics);
      if (lyrics) {
        await db.lyrics.put({ id: t.id, ...lyrics, source: 'embedded' });
        found++;
      }
    } catch {
      /* unreadable file: skip */
    }
  }
  onProgress(todo.length, todo.length);
  return { scanned: todo.length, found };
}