import { describe, expect, it } from 'vitest';
import { currentLine, hasTimestamps, matchLrc, parseLrc, seekTimeForLine, type MatchCandidate } from './lrc';

describe('parseLrc', () => {
  it('parses timed lines, metadata and keeps file order for plain text', () => {
    const r = parseLrc('﻿[ti:Yellow]\r\n[ar:Coldplay]\r\n[00:01.50]Look at the stars\r\n[00:05.00]Look how they shine');
    expect(r.meta).toEqual({ ti: 'Yellow', ar: 'Coldplay' });
    expect(r.lines).toEqual([
      { t: 1.5, text: 'Look at the stars' },
      { t: 5, text: 'Look how they shine' },
    ]);
    expect(r.text).toBe('Look at the stars\nLook how they shine');
  });

  it('expands repeated timestamps and sorts by time', () => {
    const r = parseLrc('[00:10.00][00:30.00]Chorus\n[00:20.00]Verse');
    expect(r.lines.map((l) => `${l.t}:${l.text}`)).toEqual(['10:Chorus', '20:Verse', '30:Chorus']);
  });

  it('handles 1-3 digit fractions, colon fractions and word-level tags', () => {
    const r = parseLrc('[01:02.5]a\n[01:02.250]b\n[00:03:10]c\n[00:04.00]<00:04.00>Hello <00:04.50>world');
    expect(r.lines.map((l) => l.t)).toEqual([3.1, 4, 62.25, 62.5]);
    expect(r.lines[1].text).toBe('Hello world');
  });

  it('applies [offset] (positive = earlier) without going below zero', () => {
    expect(parseLrc('[offset:+500]\n[00:02.00]x\n[00:00.20]y').lines.map((l) => l.t)).toEqual([0, 1.5]);
    expect(parseLrc('[offset:-1000]\n[00:02.00]x').lines[0].t).toBe(3);
  });

  it('keeps empty timed lines as gaps and bracketed words as lyrics', () => {
    const r = parseLrc('[00:01.00]Sing\n[00:04.00]\n[00:06.00][Chorus] again');
    expect(r.lines.map((l) => l.text)).toEqual(['Sing', '', '[Chorus] again']);
  });

  it('detects whether text carries timestamps', () => {
    expect(hasTimestamps('plain\nwords')).toBe(false);
    expect(hasTimestamps('intro\n[00:12.34] line')).toBe(true);
  });
});

describe('seekTimeForLine', () => {
  const lines = [{ t: 0.2, text: 'a' }, { t: 10, text: 'b' }, { t: 10.25, text: 'c' }];
  it('starts a little before the tapped line', () => {
    expect(seekTimeForLine(lines, 1)).toBeCloseTo(9.6);
  });
  it('never goes before the previous line or below zero', () => {
    expect(seekTimeForLine(lines, 2)).toBe(10);
    expect(seekTimeForLine(lines, 0)).toBe(0);
  });
});

describe('currentLine', () => {
  const lines = [{ t: 2, text: 'a' }, { t: 5, text: 'b' }, { t: 9, text: 'c' }];
  it('finds the line being sung, with a small lead', () => {
    expect(currentLine(lines, 0)).toBe(-1);
    expect(currentLine(lines, 1.9)).toBe(0);
    expect(currentLine(lines, 6)).toBe(1);
    expect(currentLine(lines, 100)).toBe(2);
    expect(currentLine([], 3)).toBe(-1);
  });
});

describe('matchLrc', () => {
  const tracks: MatchCandidate[] = [
    { id: 'a', title: 'Yellow', artist: 'Coldplay', srcName: '01 yellow' },
    { id: 'b', title: 'Clocks', artist: 'Coldplay' },
    { id: 'c', title: 'Intro', artist: 'Band One' },
    { id: 'd', title: 'Intro', artist: 'Band Two' },
  ];

  it('prefers a same-named song from the same import', () => {
    expect(matchLrc('Song', {}, tracks, new Map([['song', 'z']]))).toBe('z');
  });

  it('matches the original file name of an earlier import', () => {
    expect(matchLrc('01 Yellow', {}, tracks, new Map())).toBe('a');
  });

  it('uses [ti]/[ar] tags, with artist breaking title ties', () => {
    expect(matchLrc('whatever', { ti: 'clocks' }, tracks, new Map())).toBe('b');
    expect(matchLrc('x', { ti: 'Intro', ar: 'Band Two' }, tracks, new Map())).toBe('d');
  });

  it('parses "Artist - Title" and numbered file names', () => {
    expect(matchLrc('Coldplay - Clocks', {}, tracks, new Map())).toBe('b');
    expect(matchLrc('07. Clocks', {}, tracks, new Map())).toBe('b');
  });

  it('refuses ambiguous or unknown matches', () => {
    expect(matchLrc('Intro', {}, tracks, new Map())).toBeNull();
    expect(matchLrc('Nothing Like It', {}, tracks, new Map())).toBeNull();
  });
});
