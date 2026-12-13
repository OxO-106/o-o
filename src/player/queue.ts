// Pure queue model. No DOM, no audio: easy to test.

export type Repeat = 'off' | 'all' | 'one';

export interface Entry {
  key: string; // unique per queue slot (same track can appear twice)
  trackId: string;
}

export interface QueueState {
  items: Entry[]; // current play order
  original: Entry[]; // order before shuffling (same entries)
  index: number; // -1 when empty
  shuffle: boolean;
  repeat: Repeat;
  /** The playlist this queue was started from, if any (offers "Remove from playlist" while playing). */
  from?: string;
}

export const emptyQueue: QueueState = { items: [], original: [], index: -1, shuffle: false, repeat: 'off' };

let keySeq = 0;
export function makeEntry(trackId: string): Entry {
  keySeq += 1;
  return { key: `${Date.now().toString(36)}-${keySeq}`, trackId };
}

export type Rng = () => number;

function shuffled<T>(arr: T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function current(s: QueueState): Entry | undefined {
  return s.index >= 0 ? s.items[s.index] : undefined;
}

/** Replace the queue with a list, starting at `start`. */
export function playList(
  s: QueueState,
  trackIds: string[],
  start: number,
  opts: { shuffle?: boolean; rng?: Rng; from?: string } = {},
): QueueState {
  const entries = trackIds.map(makeEntry);
  const from = opts.from;
  if (entries.length === 0) return { ...s, items: [], original: [], index: -1, from: undefined };
  const shuffle = opts.shuffle ?? s.shuffle;
  const startAt = Math.min(Math.max(start, 0), entries.length - 1);
  if (!shuffle) return { ...s, items: entries, original: entries, index: startAt, shuffle: false, from };
  const first = entries[startAt];
  const rest = shuffled(entries.filter((e) => e !== first), opts.rng ?? Math.random);
  return { ...s, items: [first, ...rest], original: entries, index: 0, shuffle: true, from };
}

export interface Step {
  state: QueueState;
  /** true when playback should stop (end of queue reached). */
  stop: boolean;
}

/** Advance. `auto` = the track ended on its own (repeat-one applies). */
export function next(s: QueueState, auto: boolean): Step {
  if (s.items.length === 0) return { state: s, stop: true };
  if (auto && s.repeat === 'one') return { state: s, stop: false };
  if (s.index < s.items.length - 1) return { state: { ...s, index: s.index + 1 }, stop: false };
  if (s.repeat === 'all' || s.repeat === 'one') return { state: { ...s, index: 0 }, stop: false };
  return { state: { ...s, index: 0 }, stop: true };
}

/** Go back one track (callers restart the current track instead if >3s in). */
export function prev(s: QueueState): QueueState {
  if (s.items.length === 0) return s;
  if (s.index > 0) return { ...s, index: s.index - 1 };
  if (s.repeat !== 'off') return { ...s, index: s.items.length - 1 };
  return s;
}

export function jumpTo(s: QueueState, index: number): QueueState {
  if (index < 0 || index >= s.items.length) return s;
  return { ...s, index };
}

export function setRepeat(s: QueueState, repeat: Repeat): QueueState {
  return { ...s, repeat };
}

export function cycleRepeat(s: QueueState): QueueState {
  const order: Repeat[] = ['off', 'all', 'one'];
  return { ...s, repeat: order[(order.indexOf(s.repeat) + 1) % order.length] };
}

export function setShuffle(s: QueueState, on: boolean, rng: Rng = Math.random): QueueState {
  if (on === s.shuffle) return s;
  const cur = current(s);
  if (on) {
    if (!cur) return { ...s, shuffle: true };
    const upcoming = shuffled(s.items.filter((e) => e !== cur), rng);
    return { ...s, items: [cur, ...upcoming], index: 0, shuffle: true };
  }
  // Restore original order, keeping any entries added while shuffled.
  const present = new Set(s.items.map((e) => e.key));
  const restored = s.original.filter((e) => present.has(e.key));
  const known = new Set(restored.map((e) => e.key));
  const extra = s.items.filter((e) => !known.has(e.key));
  const items = [...restored, ...extra];
  const index = cur ? items.findIndex((e) => e.key === cur.key) : -1;
  return { ...s, items, original: items, index, shuffle: false };
}

/** Insert right after the current track. */
export function playNext(s: QueueState, trackIds: string[]): QueueState {
  const entries = trackIds.map(makeEntry);
  if (s.index < 0) return { ...s, items: entries, original: entries, index: entries.length ? 0 : -1 };
  const items = [...s.items.slice(0, s.index + 1), ...entries, ...s.items.slice(s.index + 1)];
  const cur = current(s)!;
  const oi = s.original.findIndex((e) => e.key === cur.key);
  const original = [...s.original.slice(0, oi + 1), ...entries, ...s.original.slice(oi + 1)];
  return { ...s, items, original };
}

export function addToQueue(s: QueueState, trackIds: string[]): QueueState {
  const entries = trackIds.map(makeEntry);
  const items = [...s.items, ...entries];
  return { ...s, items, original: [...s.original, ...entries], index: s.index < 0 && items.length ? 0 : s.index };
}

export function removeAt(s: QueueState, i: number): QueueState {
  if (i < 0 || i >= s.items.length || i === s.index) return s;
  const gone = s.items[i];
  const items = s.items.filter((_, k) => k !== i);
  const original = s.original.filter((e) => e.key !== gone.key);
  return { ...s, items, original, index: i < s.index ? s.index - 1 : s.index };
}

export function move(s: QueueState, from: number, to: number): QueueState {
  if (from === to || from < 0 || to < 0 || from >= s.items.length || to >= s.items.length) return s;
  const items = s.items.slice();
  const [e] = items.splice(from, 1);
  items.splice(to, 0, e);
  const cur = current(s);
  const index = cur ? items.findIndex((x) => x.key === cur.key) : -1;
  return { ...s, items, original: s.shuffle ? s.original : items, index };
}

/** Drop every entry whose track no longer exists. */
export function removeTracks(s: QueueState, trackIds: Set<string>): { state: QueueState; currentRemoved: boolean } {
  const cur = current(s);
  const currentRemoved = !!cur && trackIds.has(cur.trackId);
  const items = s.items.filter((e) => !trackIds.has(e.trackId));
  const original = s.original.filter((e) => !trackIds.has(e.trackId));
  let index: number;
  if (!items.length) index = -1;
  else if (cur && !currentRemoved) index = items.findIndex((e) => e.key === cur.key);
  else {
    // next surviving entry after the old current position
    const after = s.items.slice(s.index + 1).find((e) => !trackIds.has(e.trackId));
    index = after ? items.findIndex((e) => e.key === after.key) : 0;
  }
  return { state: { ...s, items, original, index }, currentRemoved };
}
