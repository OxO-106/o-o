import { describe, expect, it } from 'vitest';
import { mainArtistSongs, storeFor } from './musicInfo';

describe('storeFor', () => {
  it('picks the store from the script', () => {
    expect(storeFor('YOASOBI 夜に駆ける')).toBe('JP');
    expect(storeFor('아이유 밤편지')).toBe('KR');
    expect(storeFor('Jay Chou 晴天')).toBe('TW');
    expect(storeFor('Taylor Swift Blank Space')).toBe('US');
  });
});

describe('mainArtistSongs', () => {
  it('keeps the main artist, one version each, in order', () => {
    const r = mainArtistSongs([
      { artistId: 1, trackName: '晴天' },
      { artistId: 2, trackName: 'Other' },
      { artistId: 1, trackName: '七里香' },
      { artistId: 1, trackName: '晴天 (Live)' },
      { artistId: 1, trackName: '龍捲風 (Instrumental)' },
      { artistId: 1, trackName: '抱一抱 (Live版伴奏)' },
    ]);
    expect(r.map((t) => t.trackName)).toEqual(['晴天', '七里香']);
  });

  it('prefers the given artist over the most common one', () => {
    const r = mainArtistSongs([{ artistId: 2, trackName: 'A' }, { artistId: 2, trackName: 'B' }, { artistId: 1, trackName: 'C' }], 1);
    expect(r.map((t) => t.trackName)).toEqual(['C']);
  });
});
