import { describe, expect, it } from 'vitest';
import kuromoji from 'kuromoji';
import { annotateCantoneseLine, jyutpingToEasy } from './cantonese';
import { annotateJapaneseLine, kanaToRomaji, kanaToSyllables, makeToken, romanLine, splitOkurigana, type MorphToken } from './japanese';
import { detectLanguage } from './model';

describe('detectLanguage', () => {
  it('treats kana as Japanese, other Han as Cantonese', () => {
    expect(detectLanguage('今日は晴れです')).toBe('ja');
    expect(detectLanguage('我愛你 永遠都愛你')).toBe('yue');
    expect(detectLanguage('Look at the stars')).toBe('other');
    // a stray kana in a long Chinese text isn't enough
    expect(detectLanguage('の' + '我'.repeat(20))).toBe('yue');
  });
});

describe('jyutpingToEasy (uwu rules)', () => {
  it.each([
    ['ngo5', 'ngo'], ['oi3', 'oi'], ['nei5', 'nei'], ['zoeng1', 'joeng'], ['jyu5', 'yu'],
    ['syu1', 'xu'], ['seoi3', 'xoey'], ['gaau3', 'gao'], ['ng5', 'ng'], ['m4', 'm'],
    ['gwong2', 'gwong'], ['zi1', 'ji'], ['cin4', 'qin'], ['zau6', 'zao'], ['hyun1', 'hün'],
  ])('%s → %s', (jp, easy) => expect(jyutpingToEasy(jp)).toBe(easy));
});

describe('annotateCantoneseLine', () => {
  it('puts readings on characters and keeps other text together', () => {
    expect(annotateCantoneseLine('我愛你 hi!')).toEqual([
      { text: '我', ruby: 'ngo', roman: 'ngo' },
      { text: '愛', ruby: 'oi', roman: 'oi' },
      { text: '你', ruby: 'nei', roman: 'nei' },
      { text: ' hi!' },
    ]);
  });
});

describe('Japanese helpers (uwu rules)', () => {
  it.each([
    ['キャッチ', 'kyatchi'], ['コンヤ', "kon'ya"], ['ラーメン', 'raamen'], ['がっこう', 'gakkou'],
    ['シンブン', 'shinbun'], ['ありがとう', 'arigatou'],
  ])('kanaToRomaji %s → %s', (kana, romaji) => expect(kanaToRomaji(kana)).toBe(romaji));

  it('splits romaji into syllables', () => {
    expect(kanaToSyllables('きみ')).toEqual(['ki', 'mi']);
    expect(kanaToSyllables('みた')).toEqual(['mi', 'ta']);
    expect(kanaToSyllables('ずっと')).toEqual(['zu', 'tto']);
    expect(kanaToSyllables('ラーメン')).toEqual(['raa', 'me', 'n']);
    expect(kanaToSyllables('きょう')).toEqual(['kyo', 'u']);
    expect(makeToken('見た', 'ミタ').syllables).toEqual(['mi', 'ta']);
  });

  it('splits okurigana so ruby sits on the kanji', () => {
    expect(splitOkurigana('会い', 'あい')).toEqual(['', '会', 'あ', 'い']);
    expect(splitOkurigana('お茶', 'おちゃ')).toEqual(['お', '茶', 'ちゃ', '']);
    expect(splitOkurigana('今日', 'きょう')).toEqual(['', '今日', 'きょう', '']);
  });

  it('reads particles は/へ/を as wa/e/o', () => {
    expect(makeToken('は', 'ハ', true)).toEqual({ text: 'は', roman: 'wa', syllables: ['wa'] });
    expect(makeToken('は', 'ハ', false)).toEqual({ text: 'は', roman: 'ha', syllables: ['ha'] });
    expect(makeToken('Love', undefined)).toEqual({ text: 'Love' });
  });
});

describe('annotateJapaneseLine with kuromoji', () => {
  const tokenizer = new Promise<kuromoji.Tokenizer<kuromoji.IpadicFeatures>>((resolve, reject) =>
    kuromoji.builder({ dicPath: 'node_modules/kuromoji/dict' }).build((err, t) => (err ? reject(err) : resolve(t))),
  );
  const tokenize = async () => {
    const t = await tokenizer;
    return (s: string) => t.tokenize(s) as MorphToken[];
  };

  it('gives furigana over kanji, song readings, particles and romaji', async () => {
    const tokens = annotateJapaneseLine('私は明日君に会いたい', await tokenize());
    const ruby = tokens.filter((t) => t.ruby).map((t) => `${t.text}:${t.ruby}`);
    expect(ruby).toEqual(['私:わたし', '明日:あした', '君:きみ', '会:あ']);
    expect(tokens.find((t) => t.text === '会')).toMatchObject({ suffix: 'い' });
    expect(romanLine(tokens)).toBe('watashi wa ashita kimi ni ai tai');
  }, 20000);

  it('keeps English and spaces as plain text', async () => {
    const tokens = annotateJapaneseLine('Baby 愛してる', await tokenize());
    expect(tokens.map((t) => (t.prefix ?? '') + t.text + (t.suffix ?? '')).join('')).toBe('Baby 愛してる');
    expect(tokens.find((t) => t.ruby)).toMatchObject({ text: '愛', ruby: 'あい', suffix: 'し' });
  }, 20000);

  it('re-joins song words the dictionary splits', async () => {
    const tokens = annotateJapaneseLine('一人じゃない', await tokenize());
    expect(tokens[0]).toMatchObject({ text: '一人', ruby: 'ひとり', roman: 'hitori' });
  }, 20000);
});
