import { describe, expect, it } from 'vitest';
import { interleave, rankAcross } from './qqMusic';
import { GENRE_BUTTONS, matchQqGenre, matchWesternGenre, mergeSingers, namesIn, studioSongs } from './musicInfo';

const a = (id: number, name: string) => ({ id, name });

describe('QQ Music genres', () => {
  it('knows them by English, Simplified and Traditional names', () => {
    expect(matchQqGenre('C-pop')?.en).toBe('Mandopop');
    expect(matchQqGenre('華語')?.en).toBe('Mandopop');
    expect(matchQqGenre('Cantopop')?.en).toBe('Cantopop');
    expect(matchQqGenre('粵語')?.en).toBe('Cantopop');
    expect(matchQqGenre('Chinese R&B')?.en).toBe('Chinese R&B');
    expect(matchQqGenre('说唱')?.en).toBe('Chinese hip-hop');
    expect(matchQqGenre('kpop')?.en).toBe('K-pop');
    expect(matchQqGenre('韓流')?.en).toBe('K-pop');
    expect(matchQqGenre('J-pop')?.en).toBe('J-pop');
  });
  it('knows the Western ones by Deezer name or alias', () => {
    expect(matchWesternGenre('Rap/Hip Hop')?.en).toBe('Rap/Hip Hop');
    expect(matchWesternGenre('hip hop')?.en).toBe('Rap/Hip Hop');
    expect(matchWesternGenre('rnb')?.en).toBe('R&B');
    expect(matchWesternGenre('爵士')?.en).toBe('Jazz');
    for (const g of ['Metal', 'Reggae', 'Asian Music', 'Soul & Funk', 'shoegaze', '']) expect(matchWesternGenre(g)).toBeUndefined();
  });
  it('does not take a Western genre for an East Asian one', () => {
    for (const g of ['Pop', 'Rock', 'R&B', 'Folk', 'Asian Music', '爵士', '']) expect(matchQqGenre(g)).toBeUndefined();
  });
  it('labels Chinese genres in Chinese, and every button finds its own genre', () => {
    expect(GENRE_BUTTONS.slice(0, 9)).toEqual(['华语流行', '粤语', '中文说唱', '民谣', '华语摇滚', '华语 R&B', '古风', '闽南语', 'J-pop']);
    expect(GENRE_BUTTONS).not.toContain('K-pop');
    expect(GENRE_BUTTONS.slice(0, 9).map((g) => matchQqGenre(g)?.en)).toEqual(['Mandopop', 'Cantopop', 'Chinese hip-hop', 'Chinese folk', 'Chinese rock', 'Chinese R&B', 'Gufeng', 'Taiwanese', 'J-pop']);
    expect(GENRE_BUTTONS.slice(9).some((g) => matchQqGenre(g))).toBe(false);
  });
  it('ranks by number of playlists before number of songs', () => {
    expect(rankAcross([[a(1, 'x'), a(1, 'x'), a(1, 'x'), a(2, 'y')], [a(2, 'y')]]).map((s) => s.id)).toEqual([2, 1]);
  });
  it('interleaves lists of different lengths', () => {
    expect(interleave([[1, 2, 3], [4]])).toEqual([1, 4, 2, 3]);
    expect(interleave([])).toEqual([]);
  });
});

describe('mergeSingers', () => {
  const ids = (dz: { id: number; name: string }[], qq: { id: number; name: string }[]) => mergeSingers(dz, qq).map((s) => s.id);
  it('puts QQ Music first and shows a singer both have once', () => {
    expect(ids([a(5, '陳粒'), a(6, '周深')], [a(-1, '陈粒'), a(-2, '粒粒')])).toEqual([-1, -2, 6]);
    expect(ids([a(5, 'Taylor Swift'), a(6, 'Taylor')], [a(-1, 'Taylor Swift')])).toEqual([-1, 6]);
  });
  it("puts QQ Music's long shots last", () => {
    expect(ids([a(5, 'Taylor Dayne')], [a(-1, 'Taylor Swift'), a(-2, 'Taylor Swift Tribute Band')])).toEqual([-1, 5, -2]);
  });
  it('works with either source missing', () => {
    expect(ids([a(5, 'X')], [])).toEqual([5]);
    expect(ids([], [a(-1, 'X'), a(-2, 'Y')])).toEqual([-1, -2]);
  });
  it('keeps two singers of one name from the same source', () => {
    expect(ids([a(5, 'Blue'), a(6, 'Blue')], [])).toEqual([5, 6]);
  });
});

describe('namesIn', () => {
  it('splits mixed names', () => {
    expect(namesIn('G.E.M. 邓紫棋')).toEqual(['G.E.M. 邓紫棋', '邓紫棋', 'G.E.M.']);
    expect(namesIn('陈粒')).toEqual(['陈粒']);
  });
});

describe('studioSongs', () => {
  it('keeps one studio version of each song, in order', () => {
    const t = ['空空', '走马', '空空', '走马 (Live)', '带我去找夜生活', '带我去找夜生活 - 健康版', '晴天 (DJ版)', '小半 (伴奏)', '日日 (Days)', '虚拟 (电影版)'];
    expect(studioSongs(t.map((title) => ({ title }))).map((s) => s.title)).toEqual(['空空', '走马', '带我去找夜生活', '日日 (Days)', '虚拟 (电影版)']);
  });
});
