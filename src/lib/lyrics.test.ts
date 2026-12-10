import { describe, expect, it } from 'vitest';
import { extractLyrics } from './lyrics';

describe('extractLyrics', () => {
  it('returns empty when the file has no lyrics', () => {
    expect(extractLyrics(undefined)).toBe('');
    expect(extractLyrics([])).toBe('');
    expect(extractLyrics([{ text: '   ', syncText: [] }])).toBe('');
  });

  it('uses plain lyrics text, normalizing line endings and blank runs', () => {
    expect(extractLyrics([{ text: '\r\nLine one\r\nLine two\r\n\r\n\r\n\r\nChorus\r\n', syncText: [] }])).toBe(
      'Line one\nLine two\n\nChorus',
    );
  });

  it('falls back to synchronized lines when there is no plain text', () => {
    expect(
      extractLyrics([{ syncText: [{ text: 'First', timestamp: 1000 }, { text: 'Second', timestamp: 2000 }] }]),
    ).toBe('First\nSecond');
  });

  it('skips empty entries and takes the first with words', () => {
    expect(extractLyrics([{ text: '', syncText: [] }, { text: 'Real words', syncText: [] }])).toBe('Real words');
  });

  it('strips LRC timestamps and header tags pasted into the plain field', () => {
    const lrc = '[ar:Someone]\n[ti:Song]\n[00:12.34]Hello there\n[00:15.00][01:15.00]Repeat me\n[length: 3:20]';
    expect(extractLyrics([{ text: lrc, syncText: [] }])).toBe('Hello there\nRepeat me');
  });

  it('keeps bracketed words that are not timestamps', () => {
    expect(extractLyrics([{ text: '[Chorus]\nSing along', syncText: [] }])).toBe('[Chorus]\nSing along');
  });
});
