import { describe, expect, it } from 'vitest';
import { change, computeInsights, periodStart } from './insights';
import type { Track } from './library';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function track(id: string, artist: string, album: string, duration = 200): Track {
  return {
    id, title: id, artist, album, albumArtist: '', trackNo: 0, discNo: 0, year: 0, duration, size: 1, ext: 'mp3',
    fileName: '', coverId: '', dupKey: id, addedAt: 0, liked: 0, likedAt: 0, playCount: 0, lastPlayedAt: 0,
  };
}

// Wednesday 10 June 2026, 15:00 local time.
const now = new Date(2026, 5, 10, 15, 0).getTime();
const tracks = [track('a', 'Ado', 'Kyougen'), track('b', 'Ado', 'Kyougen', 100), track('c', 'Eason', 'U87', 300)];
const byId = new Map(tracks.map((t) => [t.id, t]));

describe('periodStart', () => {
  it('starts 7 days at midnight six days ago, months and years on the 1st', () => {
    expect(new Date(periodStart('7d', now))).toEqual(new Date(2026, 5, 4));
    expect(new Date(periodStart('month', now))).toEqual(new Date(2026, 5, 1));
    expect(new Date(periodStart('year', now))).toEqual(new Date(2026, 0, 1));
  });
});

describe('computeInsights', () => {
  const plays = [
    { trackId: 'a', at: now - 1 * HOUR }, // today 14:00
    { trackId: 'a', at: now - 2 * HOUR }, // today 13:00
    { trackId: 'b', at: now - DAY }, // yesterday
    { trackId: 'c', at: now - 2 * DAY }, // Monday
    { trackId: 'c', at: now - 12 * DAY }, // 29 May
    { trackId: 'gone', at: now - HOUR }, // deleted song: ignored
  ];

  it('counts plays, time, songs and artists in the period', () => {
    const r = computeInsights(plays, byId, 'month', now);
    expect(r.plays).toBe(4);
    expect(r.seconds).toBe(200 + 200 + 100 + 300);
    expect(r.songs).toBe(3);
    expect(r.artists).toBe(2);
    expect(r.activeDays).toBe(3);
  });

  it('ranks songs, artists and albums by plays', () => {
    const r = computeInsights(plays, byId, 'month', now);
    // Ties on plays go to the one listened to longer (c is 300 s, b is 100 s).
    expect(r.topTracks.map((x) => [x.item.id, x.plays])).toEqual([['a', 2], ['c', 1], ['b', 1]]);
    expect(r.topArtists[0]).toMatchObject({ item: { name: 'Ado' }, plays: 3, seconds: 500 });
    expect(r.topAlbums[0].item.name).toBe('Kyougen');
  });

  it('spreads plays over hours and weekdays (Monday first)', () => {
    const r = computeInsights(plays, byId, '7d', now);
    expect(r.hours[14]).toBe(1);
    expect(r.hours[13]).toBe(1);
    expect(r.weekdays[2]).toBe(2); // Wednesday
    expect(r.weekdays[0]).toBe(1); // Monday
  });

  it('compares with the same span just before', () => {
    // 7d: 4 June 00:00 → now, so the span before is 28 May 09:00 → 4 June. Month: 1 June → now, before is 22 May 09:00 → 1 June.
    // The play on 29 May falls in both.
    expect(computeInsights(plays, byId, '7d', now).prevSeconds).toBe(300);
    expect(computeInsights(plays, byId, 'month', now).prevSeconds).toBe(300);
    expect(computeInsights(plays, byId, 'all', now).prevSeconds).toBeNull();
  });

  it('counts the day streak back from today', () => {
    expect(computeInsights(plays, byId, '7d', now).streak).toBe(3);
    const noToday = plays.filter((p) => p.at < now - 12 * HOUR);
    expect(computeInsights(noToday, byId, '7d', now).streak).toBe(2);
  });

  it('counts first listens and lyrics languages', () => {
    const r = computeInsights(plays, byId, '7d', now, (id) => (id === 'c' ? 'zh' : 'ja'));
    expect(r.firstListens).toBe(2); // a and b; c was first played on 29 May
    expect(r.langs).toEqual({ ja: 3, zh: 1, other: 0, none: 0 });
  });

  it('is empty without plays', () => {
    const r = computeInsights([], byId, 'year', now);
    expect(r.plays).toBe(0);
    expect(r.topTracks).toEqual([]);
    expect(r.streak).toBe(0);
  });
});

describe('change', () => {
  it('is a rounded percentage, or null with nothing before', () => {
    expect(change(150, 100)).toBe(50);
    expect(change(50, 100)).toBe(-50);
    expect(change(50, 0)).toBeNull();
    expect(change(50, null)).toBeNull();
  });
});
