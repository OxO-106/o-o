import { describe, expect, it } from 'vitest';
import { highlights, leadArtist, movement, neighbour, parseChart, splitArtists, type ChartEntry } from './billboard';
import { dedupeSongs, matchGenre, playlistWords, songKey, type DzTrack } from './musicInfo';
import { libraryKey, listAsText } from './madeLists';

const e = (rank: number, lastWeek: number | null, weeks: number, peak = rank): ChartEntry => ({ song: `S${rank}`, artist: 'A', rank, lastWeek, peak, weeks });

describe('billboard', () => {
  it('parses and sorts the archive format', () => {
    const c = parseChart({ date: '2026-12-12', data: [
      { song: 'B', artist: 'Y', this_week: 2, last_week: 1, peak_position: 1, weeks_on_chart: 5 },
      { song: 'A', artist: 'X', this_week: 1, last_week: null, peak_position: 1, weeks_on_chart: 1 },
    ] });
    expect(c.entries.map((x) => x.song)).toEqual(['A', 'B']);
    expect(c.entries[0].lastWeek).toBeNull();
  });

  it('tells debuts, re-entries and moves apart', () => {
    expect(movement(e(5, null, 1))).toEqual({ kind: 'new' });
    expect(movement(e(5, null, 9))).toEqual({ kind: 're' });
    expect(movement(e(5, 12, 3))).toEqual({ kind: 'up', by: 7 });
    expect(movement(e(12, 5, 3))).toEqual({ kind: 'down', by: 7 });
    expect(movement(e(5, 5, 3))).toEqual({ kind: 'same' });
  });

  it('finds the week highlights', () => {
    const h = highlights([e(1, 1, 30), e(2, 40, 4), e(3, null, 1), e(50, 10, 8), e(9, null, 1)]);
    expect(h.biggestGain?.rank).toBe(2);
    expect(h.biggestFall?.rank).toBe(50);
    expect(h.topDebut?.rank).toBe(3);
    expect(h.debuts).toBe(2);
    expect(h.longest?.rank).toBe(1);
  });

  it('splits artist credits', () => {
    expect(splitArtists('Drake Featuring 21 Savage & Future')).toEqual(['Drake', '21 Savage', 'Future']);
    expect(splitArtists('Lil Nas X Featuring Jack Harlow')).toEqual(['Lil Nas X', 'Jack Harlow']);
    expect(leadArtist('Tyler, The Creator Featuring Kali Uchis')).toBe('Tyler, The Creator');
  });

  it('steps between weeks', () => {
    const all = ['2026-11-28', '2026-12-05', '2026-12-12'];
    expect(neighbour(all, '2026-12-05', -1)).toBe('2026-11-28');
    expect(neighbour(all, '2026-12-12', 1)).toBeUndefined();
  });
});

describe('musicInfo', () => {
  const list = [{ id: 132, name: 'Pop' }, { id: 116, name: 'Rap/Hip Hop' }, { id: 165, name: 'R&B' }, { id: 16, name: 'Asian Music' }, { id: 169, name: 'Soul & Funk' }];
  it('matches typed genres to Deezer genres', () => {
    expect(matchGenre('pop', list)?.id).toBe(132);
    expect(matchGenre('Hip-Hop', list)?.id).toBe(116);
    expect(matchGenre('rnb', list)?.id).toBe(165);
    expect(matchGenre('K-pop', list)?.id).toBe(16);
    expect(matchGenre('funk', list)?.id).toBe(169);
    expect(matchGenre('说唱', list)?.id).toBe(116);
    expect(matchGenre('shoegaze', list)).toBeUndefined();
  });

  it('searches playlists with words people use', () => {
    expect(playlistWords('Asian Music', list)).toBe('Asian pop');
    expect(playlistWords('funk', list)).toBe('Soul funk');
    expect(playlistWords('Metal', [{ id: 464, name: 'Metal' }])).toBe('Metal');
    expect(playlistWords('shoegaze', list)).toBe('shoegaze');
  });

  it('treats versions of a song as one', () => {
    expect(songKey('Bohemian Rhapsody (Remastered 2011)')).toBe(songKey('Bohemian Rhapsody'));
    expect(songKey('Yesterday - Remastered 2009')).toBe('yesterday');
    expect(songKey('(I Can’t Get No) Satisfaction')).not.toBe('');
    const t = (id: number, title: string) => ({ id, title } as DzTrack);
    expect(dedupeSongs([t(1, 'Hello'), t(2, 'Hello (Live)'), t(3, 'Someone Like You')]).map((x) => x.id)).toEqual([1, 3]);
  });
});

describe('madeLists', () => {
  it('matches library songs loosely', () => {
    expect(libraryKey('Blinding Lights (Radio Edit)', 'The Weeknd')).toBe(libraryKey('Blinding Lights', 'The Weeknd feat. Someone'));
  });
  it('prints a list as text', () => {
    expect(listAsText({ name: 'Mix', songs: [{ id: 1, title: 'A', artist: 'X', album: '', duration: 1 }] })).toBe('Mix\n\n1. A — X');
  });
});
