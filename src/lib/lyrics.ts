// Turns the lyrics tags a file carries into plain display text.

export interface LyricsTagLike {
  text?: string;
  syncText?: { text: string; timestamp?: number }[];
}

const TIMESTAMP = /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g;
const LRC_HEADER = /^\[(ar|ti|al|au|by|re|ve|length|offset|la|id|#)\s*:[^\]]*\]$/i;

function clean(raw: string): string {
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((l) => !LRC_HEADER.test(l.trim()))
    .map((l) => l.replace(TIMESTAMP, '').trimEnd());
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** First non-empty lyrics in the file: plain text preferred, synced lines as fallback. */
export function extractLyrics(tags: LyricsTagLike[] | undefined): string {
  for (const tag of tags ?? []) {
    const plain = clean(tag.text ?? '');
    if (plain) return plain;
    const synced = clean((tag.syncText ?? []).map((l) => l.text).join('\n'));
    if (synced) return synced;
  }
  return '';
}
