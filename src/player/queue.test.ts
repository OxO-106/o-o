import { describe, expect, it } from 'vitest';
import * as Q from './queue';

const ids = (s: Q.QueueState) => s.items.map((e) => e.trackId);
const cur = (s: Q.QueueState) => Q.current(s)?.trackId;
// deterministic "rng" that reverses order
const rev: Q.Rng = () => 0;

describe('queue', () => {
  it('plays a list from a start index', () => {
    const s = Q.playList(Q.emptyQueue, ['a', 'b', 'c'], 1);
    expect(cur(s)).toBe('b');
    expect(ids(s)).toEqual(['a', 'b', 'c']);
  });

  it('shuffled play keeps the chosen track first', () => {
    const s = Q.playList(Q.emptyQueue, ['a', 'b', 'c', 'd'], 2, { shuffle: true, rng: rev });
    expect(cur(s)).toBe('c');
    expect(s.index).toBe(0);
    expect(ids(s).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('stops at the end with repeat off, wraps with repeat all', () => {
    let s = Q.playList(Q.emptyQueue, ['a', 'b'], 1);
    let step = Q.next(s, true);
    expect(step.stop).toBe(true);
    expect(cur(step.state)).toBe('a');
    s = Q.setRepeat(s, 'all');
    step = Q.next(s, true);
    expect(step.stop).toBe(false);
    expect(cur(step.state)).toBe('a');
  });

  it('repeat one repeats on auto-advance but skips on manual next', () => {
    const s = Q.setRepeat(Q.playList(Q.emptyQueue, ['a', 'b'], 0), 'one');
    expect(cur(Q.next(s, true).state)).toBe('a');
    expect(cur(Q.next(s, false).state)).toBe('b');
  });

  it('prev stays on first track with repeat off', () => {
    const s = Q.playList(Q.emptyQueue, ['a', 'b'], 0);
    expect(cur(Q.prev(s))).toBe('a');
    expect(cur(Q.prev(Q.setRepeat(s, 'all')))).toBe('b');
  });

  it('play next inserts after current, add to queue appends', () => {
    let s = Q.playList(Q.emptyQueue, ['a', 'b', 'c'], 0);
    s = Q.playNext(s, ['x']);
    s = Q.addToQueue(s, ['z']);
    expect(ids(s)).toEqual(['a', 'x', 'b', 'c', 'z']);
  });

  it('turning shuffle off restores original order and keeps current', () => {
    let s = Q.playList(Q.emptyQueue, ['a', 'b', 'c', 'd'], 0);
    s = Q.next(s, false).state; // b
    s = Q.setShuffle(s, true, rev);
    expect(cur(s)).toBe('b');
    s = Q.addToQueue(s, ['e']);
    s = Q.setShuffle(s, false);
    expect(ids(s)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(cur(s)).toBe('b');
  });

  it('move keeps the current track selected', () => {
    let s = Q.playList(Q.emptyQueue, ['a', 'b', 'c'], 1);
    s = Q.move(s, 0, 2);
    expect(ids(s)).toEqual(['b', 'c', 'a']);
    expect(cur(s)).toBe('b');
  });

  it('removeAt never removes the current track', () => {
    let s = Q.playList(Q.emptyQueue, ['a', 'b', 'c'], 1);
    expect(Q.removeAt(s, 1)).toBe(s);
    s = Q.removeAt(s, 0);
    expect(ids(s)).toEqual(['b', 'c']);
    expect(cur(s)).toBe('b');
  });

  it('removeTracks moves on to the next surviving track', () => {
    const s = Q.playList(Q.emptyQueue, ['a', 'b', 'c'], 1);
    const r = Q.removeTracks(s, new Set(['b']));
    expect(r.currentRemoved).toBe(true);
    expect(cur(r.state)).toBe('c');
  });

  it('cycles repeat off → all → one → off', () => {
    let s = Q.emptyQueue;
    s = Q.cycleRepeat(s);
    expect(s.repeat).toBe('all');
    s = Q.cycleRepeat(s);
    expect(s.repeat).toBe('one');
    s = Q.cycleRepeat(s);
    expect(s.repeat).toBe('off');
  });
});

describe('playing from a playlist', () => {
  it('remembers the playlist through queue edits and forgets it for the next list', () => {
    let s = Q.playList(Q.emptyQueue, ['a', 'b', 'c'], 0, { from: 'p1' });
    expect(s.from).toBe('p1');
    s = Q.addToQueue(s, ['d']);
    s = Q.next(s, false).state;
    expect(s.from).toBe('p1');
    s = Q.playList(s, ['x', 'y'], 0);
    expect(s.from).toBeUndefined();
  });
});
