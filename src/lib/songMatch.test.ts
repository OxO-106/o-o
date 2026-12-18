import { describe, expect, it } from 'vitest';
import { fillWanted } from './actions';
import type { Track } from './library';
import { findInLibrary, indexLibrary, libraryKey, simplify } from './songMatch';

let n = 0;
function track(p: Partial<Track>): Track {
  n++;
  return {
    id: `t${n}`, title: `Song ${n}`, artist: 'A', album: 'X', albumArtist: '', trackNo: 0, discNo: 0, year: 0,
    duration: 100, size: 1000, ext: 'mp3', fileName: 'f.mp3', coverId: '', dupKey: '', addedAt: n,
    liked: 0, likedAt: 0, playCount: 0, lastPlayedAt: 0, ...p,
  };
}

describe('songMatch', () => {
  it('treats Traditional and Simplified as the same', () => {
    expect(simplify('告白氣球')).toBe('告白气球');
    expect(libraryKey('告白氣球', '周杰倫')).toBe(libraryKey('告白气球', '周杰伦'));
  });
  it('ignores brackets and featured artists', () => {
    expect(libraryKey('等你下課 (with 楊瑞代)', '周杰倫')).toBe(libraryKey('等你下课', '周杰伦 & 杨瑞代'));
  });
  it('finds a song under another name of the artist, or by album artist', () => {
    const qt = track({ title: '晴天', artist: '周杰倫' });
    const by = track({ title: 'Yellow', artist: 'Someone feat. X', albumArtist: 'Coldplay' });
    const idx = indexLibrary([qt, by]);
    expect(findInLibrary(idx, { title: '晴天', artist: 'Jay Chou' })).toBeUndefined();
    expect(findInLibrary(idx, { title: '晴天', artist: 'Jay Chou', aka: ['周杰倫'] })).toBe(qt);
    expect(findInLibrary(idx, { title: 'Yellow', artist: 'Coldplay' })).toBe(by);
  });
});

describe('fillWanted', () => {
  const a = track({ title: 'A', artist: 'S' });
  const b = track({ title: 'B', artist: 'S' });
  const c = track({ title: 'C', artist: 'S' });
  const want = (title: string, trackId?: string) => ({ title, artist: 'S', trackId });

  it('leaves a playlist alone when nothing new is found', () => {
    const p = { trackIds: [a.id], wanted: [want('A', a.id), want('B')] };
    expect(fillWanted(p, indexLibrary([a]))).toBe(p);
  });
  it('puts a found song in its place in the list', () => {
    const p = { trackIds: [a.id, c.id, 'mine'], wanted: [want('A', a.id), want('B'), want('C', c.id)] };
    const r = fillWanted(p, indexLibrary([a, b, c]));
    expect(r.trackIds).toEqual([a.id, b.id, c.id, 'mine']);
    expect(r.wanted?.[1].trackId).toBe(b.id);
  });
  it('goes before the next song when nothing before it is in the playlist', () => {
    const p = { trackIds: [c.id], wanted: [want('A'), want('C', c.id)] };
    expect(fillWanted(p, indexLibrary([a, c])).trackIds).toEqual([a.id, c.id]);
  });
  it("doesn't bring back a song the user took out", () => {
    const p = { trackIds: [], wanted: [want('A', a.id)] };
    expect(fillWanted(p, indexLibrary([a]))).toBe(p);
  });
});
