// Small pure helpers shared by importer, search and UI.

export const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'mp4', 'm4b', 'wav', 'flac', 'aif', 'aiff', 'caf'] as const;

export function extOf(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name;
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(i + 1).toLowerCase() : '';
}

export function baseName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name;
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(0, i) : base;
}

export function isAudioName(name: string): boolean {
  return (AUDIO_EXTENSIONS as readonly string[]).includes(extOf(name));
}

export function isLrcName(name: string): boolean {
  return extOf(name) === 'lrc';
}

export function isZipName(name: string): boolean {
  return extOf(name) === 'zip';
}

/** Lowercase, strip accents and punctuation, collapse whitespace. */
export function normalize(s: string | undefined | null): string {
  return (s ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function dupKey(t: { title: string; artist: string; album: string; size: number }): string {
  return [normalize(t.title), normalize(t.artist), normalize(t.album), t.size].join('|');
}

export function albumKey(album: string, albumArtist: string): string {
  return `${normalize(albumArtist)}\u0000${normalize(album)}`;
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[u]}`;
}

/** Compare for sorting names: ignores leading "The ", case and accents. */
export function sortName(s: string): string {
  return normalize(s).replace(/^the /, '');
}

const MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  m4b: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  flac: 'audio/flac',
  aif: 'audio/aiff',
  aiff: 'audio/aiff',
  caf: 'audio/x-caf',
};

export function mimeFor(ext: string): string {
  return MIME[ext] ?? 'application/octet-stream';
}

