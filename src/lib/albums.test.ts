import { describe, expect, it } from 'vitest';
import { isExact, isSoundtrack, mbQuery, rankAlbums, type WebAlbum } from './albums';

const al = (title: string, artist = 'X', tracks: number | undefined = 20, source: WebAlbum['source'] = 'Deezer'): WebAlbum => ({ source, id: title + artist, title, artist, tracks });

describe('isSoundtrack', () => {
  it('knows official soundtracks in several languages', () => {
    for (const t of ['The Legend of Zelda: Tears of the Kingdom Original Soundtrack', 'TVアニメ「進撃の巨人」オリジナルサウンドトラック', '「進撃の巨人」Season3 オリジナル・サウンドトラック', '甄嬛传影视音乐原声大碟', '庆余年第二季 影视原声带', 'Game of Thrones: Season 8 (Music from the HBO Series)', 'Arcane League of Legends (Soundtrack from the Animated Series)', '"Attack on Titan" Season 3 Original Soundtrack']) {
      expect(isSoundtrack(al(t)), t).toBe(true);
    }
  });
  it('is not fooled by covers, singles and spoken albums', () => {
    expect(isSoundtrack(al('Zelda: Tears of the Kingdom (Orchestrated Game Soundtrack)'))).toBe(false);
    expect(isSoundtrack(al('Frieren - Piano (Original Soundtrack 葬送のフリーレン)'))).toBe(false);
    expect(isSoundtrack(al('Vogel im Käfig (Attack on Titan Original Soundtrack)', 'X', 1))).toBe(false);
    expect(isSoundtrack(al('庆余年（全三季合集）', '多人有声剧'))).toBe(false);
    expect(isSoundtrack(al('Lost in the Woods'))).toBe(false);
  });
});

describe('rankAlbums', () => {
  it('puts the soundtrack first and covers last, each album once', () => {
    const r = rankAlbums('attack on titan', [
      [al('Attack on Titan Covers'), al('Attack on Titan Original Soundtrack', 'Sawano'), al('Shingeki no Kiseki')],
      [al('Attack on Titan Original Soundtrack', '澤野弘之', 16, 'Apple')],
    ]);
    expect(r.map((a) => a.title)).toEqual(['Attack on Titan Original Soundtrack', 'Shingeki no Kiseki', 'Attack on Titan Covers']);
  });
  it('puts an exact title first for an ordinary album, and keeps namesakes', () => {
    expect(rankAlbums('范特西', [[al('范特西 Plus', '周杰伦'), al('范特西', '周杰伦'), al('范特西', '别人')]]).map((a) => a.title + a.artist)).toEqual(['范特西周杰伦', '范特西别人', '范特西 Plus周杰伦']);
  });
  it('knows the album when the artist is typed too', () => {
    const lists = [[al('1989 (Taylor Swift)', 'Glenn Darby', 1), al('1989 (Deluxe Edition)', 'Taylor Swift', 19), al('1989', 'Taylor Swift', 13)]];
    expect(rankAlbums('1989 Taylor Swift', lists)[0].title).toBe('1989');
    expect(isExact(al('1989', 'Taylor Swift'), 'taylor swift 1989')).toBe(true);
    expect(isExact(al('Tears of the Kingdom Covers'), 'tears of the kingdom covers')).toBe(true);
    expect(isExact(al('Zelda', 'Piano Covers'), 'zelda')).toBe(false);
  });
  it('does not demote what the user asked for', () => {
    expect(rankAlbums('zelda piano', [[al('Other'), al('Zelda Piano Collection')]])[0].title).toBe('Zelda Piano Collection');
  });
});

describe('mbQuery', () => {
  it('needs every word and drops search syntax', () => {
    expect(mbQuery('zelda: tears (kingdom)')).toBe('release:("zelda" AND "tears" AND "kingdom") AND secondarytype:soundtrack');
  });
});
