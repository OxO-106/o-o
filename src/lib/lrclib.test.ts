import { describe, expect, it } from 'vitest';
import { defaultQuery, hitToLyrics, rankHits, type LrclibHit } from './lrclib';

const hit = (p: Partial<LrclibHit>): LrclibHit => ({
  id: 1, trackName: 'Yellow', artistName: 'Coldplay', albumName: 'Parachutes', duration: 269,
  instrumental: false, plainLyrics: null, syncedLyrics: null, ...p,
});

describe('rankHits', () => {
  it('drops empty hits, puts synced first, then closest duration', () => {
    const r = rankHits(
      [
        hit({ id: 1, plainLyrics: 'plain', duration: 269 }),
        hit({ id: 2, syncedLyrics: '[00:01.00]a', duration: 300 }),
        hit({ id: 3 }),
        hit({ id: 4, syncedLyrics: '[00:01.00]b', duration: 270 }),
      ],
      { title: 'Yellow', artist: 'Coldplay', duration: 269 },
    );
    expect(r.map((h) => h.id)).toEqual([4, 2, 1]);
  });
});

describe('hitToLyrics', () => {
  it('prefers synced lyrics and keeps the plain text', () => {
    const r = hitToLyrics(hit({ syncedLyrics: '[00:01.00]Look at the stars\n[00:04.00]', plainLyrics: 'Look at the stars' }));
    expect(r).toEqual({ text: 'Look at the stars', synced: [{ t: 1, text: 'Look at the stars' }, { t: 4, text: '' }] });
  });

  it('falls back to plain lyrics, then instrumental, then nothing', () => {
    expect(hitToLyrics(hit({ plainLyrics: 'a\r\nb' }))).toEqual({ text: 'a\nb' });
    expect(hitToLyrics(hit({ instrumental: true }))).toEqual({ text: '♪ Instrumental ♪' });
    expect(hitToLyrics(hit({}))).toBeNull();
  });
});

describe('defaultQuery', () => {
  it('leaves out an unknown artist', () => {
    expect(defaultQuery({ title: 'Yellow', artist: 'Coldplay' })).toBe('Yellow Coldplay');
    expect(defaultQuery({ title: 'Track 1', artist: 'Unknown Artist' })).toBe('Track 1');
  });
});
