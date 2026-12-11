// Shared shapes for the pronunciation helper (ported from the uwu / "Rubi" project).

/** A piece of a lyric line. `ruby` sits above `text`; `roman` is the romanized reading. */
export interface Token {
  text: string;
  ruby?: string;
  roman?: string;
  /** The romaji split by syllable (ki · mi), for layouts that space them out. */
  syllables?: string[];
  /** Kana before/after the kanji that the ruby belongs to (e.g. い in 会い). */
  prefix?: string;
  suffix?: string;
}

export type Lang = 'ja' | 'yue' | 'other';

export const HAN = /[一-鿿㐀-䶿豈-﫿]/;
const HAN_G = /[一-鿿㐀-䶿豈-﫿]/g;
const KANA_G = /[぀-ヿ]/g;

/** Any real amount of kana means Japanese; otherwise Chinese characters default to Cantonese. */
export function detectLanguage(text: string): Lang {
  const kana = text.match(KANA_G)?.length ?? 0;
  const han = text.match(HAN_G)?.length ?? 0;
  if (kana >= 5 || (kana > 0 && kana * 10 >= han)) return 'ja';
  if (han) return 'yue';
  return 'other';
}
