// Japanese furigana (hiragana over kanji) and Hepburn romaji (ported from uwu's japanese.py).
// The word splitter is kuromoji here (uwu used MeCab + UniDic, which is too big for a phone).

import type { Token } from './model';

const KANJI = /[一-鿿㐀-䶿々〆ヶ]/;
const KANA = /[぀-ヿ]/;

export const hasKanji = (s: string) => KANJI.test(s);

export function kataToHira(s: string): string {
  return [...s].map((c) => (c >= 'ァ' && c <= 'ヶ' ? String.fromCharCode(c.charCodeAt(0) - 0x60) : c)).join('');
}

export function hiraToKata(s: string): string {
  return [...s].map((c) => (c >= 'ぁ' && c <= 'ゖ' ? String.fromCharCode(c.charCodeAt(0) + 0x60) : c)).join('');
}

const DIGRAPHS: Record<string, string> = {
  キャ: 'kya', キュ: 'kyu', キョ: 'kyo', シャ: 'sha', シュ: 'shu', ショ: 'sho',
  チャ: 'cha', チュ: 'chu', チョ: 'cho', ニャ: 'nya', ニュ: 'nyu', ニョ: 'nyo',
  ヒャ: 'hya', ヒュ: 'hyu', ヒョ: 'hyo', ミャ: 'mya', ミュ: 'myu', ミョ: 'myo',
  リャ: 'rya', リュ: 'ryu', リョ: 'ryo', ギャ: 'gya', ギュ: 'gyu', ギョ: 'gyo',
  ジャ: 'ja', ジュ: 'ju', ジョ: 'jo', ヂャ: 'ja', ヂュ: 'ju', ヂョ: 'jo',
  ビャ: 'bya', ビュ: 'byu', ビョ: 'byo', ピャ: 'pya', ピュ: 'pyu', ピョ: 'pyo',
  シェ: 'she', ジェ: 'je', チェ: 'che', ティ: 'ti', ディ: 'di', トゥ: 'tu',
  ドゥ: 'du', ファ: 'fa', フィ: 'fi', フェ: 'fe', フォ: 'fo', ウィ: 'wi',
  ウェ: 'we', ウォ: 'wo', ヴァ: 'va', ヴィ: 'vi', ヴェ: 've', ヴォ: 'vo',
  ツァ: 'tsa', ツィ: 'tsi', ツェ: 'tse', ツォ: 'tso', デュ: 'dyu', テュ: 'tyu',
  イェ: 'ye', クァ: 'kwa',
};

const MONO_KANA =
  'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヰヱヲン' +
  'ガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポヴァィゥェォャュョヮ';
const MONO_ROMAJI = (
  'a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ' +
  'ma mi mu me mo ya yu yo ra ri ru re ro wa i e o n ga gi gu ge go za ji zu ze zo da ji zu ' +
  'de do ba bi bu be bo pa pi pu pe po vu a i u e o ya yu yo wa'
).split(' ');
const MONO: Record<string, string> = Object.fromEntries([...MONO_KANA].map((k, i) => [k, MONO_ROMAJI[i]]));

/** Katakana or hiragana → Hepburn romaji (spelled per kana, so ou stays ou). */
/** Romaji for a kana reading, one entry per syllable: きみ → [ki, mi], ずっと → [zu, tto], ラーメン → [raa, me, n]. */
export function kanaToSyllables(kana: string): string[] {
  const s = [...hiraToKata(kana)];
  const out: string[] = [];
  let i = 0;
  let geminate = false;
  while (i < s.length) {
    const one = s[i];
    const two = one + (s[i + 1] ?? '');
    let syl: string;
    if (one === 'ッ') {
      geminate = true;
      i += 1;
      continue;
    }
    if (DIGRAPHS[two]) {
      syl = DIGRAPHS[two];
      i += 2;
    } else if (MONO[one]) {
      syl = MONO[one];
      i += 1;
    } else if (one === 'ー') {
      const prev = out[out.length - 1];
      if (prev) out[out.length - 1] = prev + prev[prev.length - 1]; // long vowel joins its syllable
      i += 1;
      continue;
    } else {
      syl = one;
      i += 1;
    }
    if (geminate && /^[a-z]/i.test(syl)) syl = syl.startsWith('ch') ? 't' + syl : syl[0] + syl;
    geminate = false;
    out.push(syl);
  }
  return out;
}

export function kanaToRomaji(kana: string): string {
  const out = kanaToSyllables(kana);
  // ン before a vowel or y is written n' to keep syllables readable (e.g. kon'ya)
  let res = '';
  out.forEach((syl, j) => {
    res += syl;
    if (syl === 'n' && j + 1 < out.length && 'aiueoy'.includes(out[j + 1][0] ?? '')) res += "'";
  });
  return res;
}

/** Everyday/song readings where the dictionary's first choice is too formal. */
export const SONG_READINGS: Record<string, string> = {
  私: 'ワタシ', 貴方: 'アナタ', 貴女: 'アナタ', 明日: 'アシタ', 今日: 'キョウ',
  一人: 'ヒトリ', 二人: 'フタリ', 昨日: 'キノウ', 大人: 'オトナ', 今: 'イマ',
  何処: 'ドコ', 何時: 'イツ', 此処: 'ココ', 其処: 'ソコ', 一つ: 'ヒトツ',
  // Added for kuromoji/IPADIC, which reads these the non-song way:
  君: 'キミ', // not くん ("明日君" = "Mr. Ashita")
  愛し: 'アイシ', // 愛してる, not いとし(い)
};

/** Particles pronounced differently from their kana. */
const PARTICLES: Record<string, string> = { ハ: 'wa', ヘ: 'e', ヲ: 'o' };

/** Split matching kana off both ends so ruby only sits over the kanji. */
export function splitOkurigana(surface: string, reading: string): [string, string, string, string] {
  const sf = [...surface];
  const hs = [...kataToHira(surface)];
  const rd = [...reading];
  let pre = 0;
  while (pre < hs.length && pre < rd.length && hs[pre] === rd[pre] && !hasKanji(sf[pre])) pre++;
  let suf = 0;
  while (
    suf < hs.length - pre &&
    suf < rd.length - pre &&
    hs[hs.length - 1 - suf] === rd[rd.length - 1 - suf] &&
    !hasKanji(sf[sf.length - 1 - suf])
  ) suf++;
  const core = sf.slice(pre, sf.length - suf).join('');
  const coreReading = rd.slice(pre, rd.length - suf).join('');
  if (!core || !coreReading) return ['', surface, reading, ''];
  return [sf.slice(0, pre).join(''), core, coreReading, sf.slice(sf.length - suf).join('')];
}

/** Token from a surface form and its katakana/hiragana reading. */
export function makeToken(surface: string, kana: string | undefined, isParticle = false): Token {
  if (!kana || !KANA.test(surface + kana)) return { text: surface };
  const kataSurface = hiraToKata(surface);
  const particle = isParticle && PARTICLES[kataSurface];
  const roman = particle || kanaToRomaji(kana);
  const syllables = particle ? [particle] : kanaToSyllables(kana);
  if (!hasKanji(surface)) return { text: surface, roman, syllables };
  const [prefix, core, coreReading, suffix] = splitOkurigana(surface, kataToHira(kana));
  return { text: core, ruby: coreReading, roman, syllables, prefix, suffix };
}

/** The bits of a kuromoji token this module needs. */
export interface MorphToken {
  surface_form: string;
  reading?: string;
  pos: string;
}

/** Re-join words the tokenizer split but SONG_READINGS knows whole (一/人 → 一人). */
function mergeSongWords(words: MorphToken[]): MorphToken[] {
  const out: MorphToken[] = [];
  for (let i = 0; i < words.length; i++) {
    const next = words[i + 1];
    const joined = next ? words[i].surface_form + next.surface_form : '';
    if (next && SONG_READINGS[joined] && !SONG_READINGS[words[i].surface_form]) {
      out.push({ surface_form: joined, reading: SONG_READINGS[joined], pos: '名詞' });
      i++;
    } else out.push(words[i]);
  }
  return out;
}

export function annotateJapaneseLine(line: string, tokenize: (s: string) => MorphToken[]): Token[] {
  const tokens: Token[] = [];
  let pos = 0;
  for (const w of mergeSongWords(tokenize(line))) {
    const start = line.indexOf(w.surface_form, pos);
    if (start > pos) tokens.push({ text: line.slice(pos, start) }); // keep whitespace the tokenizer drops
    if (start >= 0) pos = start + w.surface_form.length;
    const kana = w.reading && w.reading !== '*' ? w.reading : undefined;
    if (!kana || !KANA.test(w.surface_form + kana)) {
      tokens.push({ text: w.surface_form }); // English, numbers, symbols, unknown words
      continue;
    }
    tokens.push(makeToken(w.surface_form, SONG_READINGS[w.surface_form] ?? kana, w.pos === '助詞'));
  }
  if (pos < line.length) tokens.push({ text: line.slice(pos) });
  return tokens;
}

/** Romaji line under a Japanese lyric: token readings joined by spaces, other text kept. */
export function romanLine(tokens: Token[]): string {
  return tokens
    .map((t) => t.roman ?? ((t.prefix ?? '') + t.text + (t.suffix ?? '')).trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+([,.!?、。！？])/g, '$1');
}
