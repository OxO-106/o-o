// Turns the lyrics tags a file carries into display data: plain text, plus timed lines when available.
import { hasTimestamps, parseLrc, type SyncedLine } from './lrc';

export interface LyricsData {
  text: string;
  /** Present when the lyrics are time-synced. */
  synced?: SyncedLine[];
}

export interface LyricsTagLike {
  text?: string;
  /** music-metadata TimestampFormat: 2 = milliseconds. */
  timeStampFormat?: number;
  syncText?: { text: string; timestamp?: number }[];
}

const MILLISECONDS = 2;

function clean(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function fromSyncText(tag: LyricsTagLike): LyricsData | null {
  if (tag.timeStampFormat !== MILLISECONDS) return null;
  const timed = (tag.syncText ?? []).filter((l) => typeof l.timestamp === 'number');
  if (!timed.some((l) => l.text.trim())) return null;
  const synced = timed
    .map((l) => ({ t: l.timestamp! / 1000, text: l.text.trim() }))
    .sort((a, b) => a.t - b.t);
  const text = clean(tag.text ?? '') || clean(synced.map((l) => l.text).join('\n'));
  return { text, synced };
}

/** First lyrics in the file that have words. Synced lyrics win over plain ones. */
export function extractLyrics(tags: LyricsTagLike[] | undefined): LyricsData | null {
  const list = tags ?? [];
  for (const tag of list) {
    const synced = fromSyncText(tag);
    if (synced) return synced;
  }
  for (const tag of list) {
    const raw = tag.text ?? '';
    if (hasTimestamps(raw)) {
      const lrc = parseLrc(raw);
      if (lrc.lines.some((l) => l.text)) return { text: lrc.text, synced: lrc.lines };
      if (lrc.text) return { text: lrc.text };
      continue;
    }
    const plain = clean(raw);
    if (plain) return { text: plain };
    // Unsynced fallback: lines with no usable timing.
    const lines = clean((tag.syncText ?? []).map((l) => l.text).join('\n'));
    if (lines) return { text: lines };
  }
  return null;
}
