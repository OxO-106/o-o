import { describe, expect, it } from 'vitest';
import { groupAlbums, groupArtists, search, type Track } from './library';
import { dupKey, formatBytes, formatTime, isAudioName, normalize } from './text';

let n = 0;
function track(p: Partial<Track>): Track {
  n++;
  return {
    id: `t${n}`, title: `Song ${n}`, artist: 'A', album: 'X', albumArtist: '', trackNo: 0, discNo: 0, year: 0,
    duration: 100, size: 1000, ext: 'mp3', fileName: 'f.mp3', coverId: '', dupKey: '', addedAt: n,
    liked: 0, likedAt: 0, playCount: 0, lastPlayedAt: 0, ...p,
  };
}

describe('text helpers', () => {
  it('normalizes accents, case and punctuation', () => {
    expect(normalize('  Beyoncé — Halo! ')).toBe('beyonce halo');
  });
  it('dupKey ignores case but includes size', () => {
    const a = dupKey({ title: 'Halo', artist: 'Beyoncé', album: 'I Am', size: 5 });
    expect(a).toBe(dupKey({ title: 'halo', artist: 'beyonce', album: 'i am', size: 5 }));
    expect(a).not.toBe(dupKey({ title: 'halo', artist: 'beyonce', album: 'i am', size: 6 }));
  });
  it('recognizes audio names', () => {
    expect(isAudioName('a/b/Song.FLAC')).toBe(true);
    expect(isAudioName('cover.jpg')).toBe(false);
    expect(isAudioName('x.ogg')).toBe(false);
  });
  it('formats time and bytes', () => {
    expect(formatTime(65)).toBe('1:05');
    expect(formatTime(3725)).toBe('1:02:05');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });
});

describe('library grouping', () => {
  it('groups albums by album artist and sorts tracks by disc/track', () => {
    const t1 = track({ album: 'Hits', artist: 'A', trackNo: 2 });
    const t2 = track({ album: 'Hits', artist: 'A feat. B', albumArtist: 'A', trackNo: 1 });
    const t3 = track({ album: 'Hits', artist: 'C' });
    const albums = groupAlbums([t1, t2, t3]);
    expect(albums).toHaveLength(2);
    const a = albums.find((x) => x.artist === 'A')!;
    expect(a.tracks.map((t) => t.id)).toEqual([t2.id, t1.id]);
    const artists = groupArtists([t1, t2, t3], albums);
    expect(artists.map((x) => x.name)).toEqual(['A', 'A feat. B', 'C']);
  });

  it('search matches all words across fields', () => {
    const t1 = track({ title: 'Yellow', artist: 'Coldplay', album: 'Parachutes' });
    const t2 = track({ title: 'Clocks', artist: 'Coldplay', album: 'A Rush of Blood' });
    const albums = groupAlbums([t1, t2]);
    const artists = groupArtists([t1, t2], albums);
    const r = search('coldplay yel', [t1, t2], albums, artists);
    expect(r.tracks.map((t) => t.title)).toEqual(['Yellow']);
    expect(search('COLD', [t1, t2], albums, artists).artists).toHaveLength(1);
    expect(search('   ', [t1, t2], albums, artists).tracks).toHaveLength(0);
  });
});
