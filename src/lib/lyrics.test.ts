import { describe, expect, it } from 'vitest';
import { extractLyrics } from './lyrics';

describe('extractLyrics', () => {
  it('returns null when the file has no lyrics', () => {
    expect(extractLyrics(undefined)).toBeNull();
    expect(extractLyrics([])).toBeNull();
    expect(extractLyrics([{ text: '   ', syncText: [] }])).toBeNull();
  });

  it('uses plain lyrics text, normalizing line endings and blank runs', () => {
    expect(extractLyrics([{ text: '\r\nLine one\r\nLine two\r\n\r\n\r\n\r\nChorus\r\n', syncText: [] }])).toEqual({
      text: 'Line one\nLine two\n\nChorus',
    });
  });

  it('keeps timing from millisecond synced lyrics (e.g. ID3 SYLT)', () => {
    const r = extractLyrics([
      { timeStampFormat: 2, syncText: [{ text: 'Second', timestamp: 2500 }, { text: 'First', timestamp: 1000 }] },
    ]);
    expect(r).toEqual({ text: 'First\nSecond', synced: [{ t: 1, text: 'First' }, { t: 2.5, text: 'Second' }] });
  });

  it('treats synced lines without millisecond timing as plain text', () => {
    expect(extractLyrics([{ timeStampFormat: 1, syncText: [{ text: 'Frames', timestamp: 90 }] }])).toEqual({ text: 'Frames' });
  });

  it('prefers synced lyrics over an earlier plain entry', () => {
    const r = extractLyrics([
      { text: 'plain words', syncText: [] },
      { timeStampFormat: 2, syncText: [{ text: 'timed', timestamp: 0 }] },
    ]);
    expect(r?.synced).toEqual([{ t: 0, text: 'timed' }]);
  });

  it('turns LRC text pasted into a plain lyrics tag into synced lyrics', () => {
    const lrc = '[ar:Someone]\n[ti:Song]\n[00:12.34]Hello there\n[00:15.00][01:15.00]Repeat me\n[length: 3:20]';
    const r = extractLyrics([{ text: lrc, syncText: [] }]);
    expect(r?.text).toBe('Hello there\nRepeat me');
    expect(r?.synced?.map((l) => l.t)).toEqual([12.34, 15, 75]);
  });

  it('keeps bracketed words that are not timestamps', () => {
    expect(extractLyrics([{ text: '[Chorus]\nSing along', syncText: [] }])).toEqual({ text: '[Chorus]\nSing along' });
  });
});
