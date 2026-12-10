// Cantonese in a pinyin-style spelling without tones (ported from uwu's chinese.py).
// Keeps Cantonese sounds (ng-, -m, -p/-t/-k, oe, ü) but uses pinyin letter habits
// (j/q/x before i and ü, y for Jyutping's j, ao for aau…), so it reads easily for pinyin readers.
import { getJyutpingList } from 'to-jyutping';
import { HAN, type Token } from './model';

const INITIALS = ['ng', 'gw', 'kw', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'w', 'z', 'c', 's', 'j'];

const FINALS: Record<string, string> = {
  // long aa -> a (the long/short distinction doesn't matter for singing)
  aa: 'a', aai: 'ai', aau: 'ao', aam: 'am', aan: 'an', aang: 'ang', aap: 'ap', aat: 'at', aak: 'ak',
  ai: 'ai', au: 'ao', am: 'am', an: 'an', ang: 'ang', ap: 'ap', at: 'at', ak: 'ak',
  e: 'e', ei: 'ei', eu: 'eu', em: 'em', eng: 'eng', ep: 'ep', ek: 'ek',
  i: 'i', iu: 'iu', im: 'im', in: 'in', ing: 'ing', ip: 'ip', it: 'it', ik: 'ik',
  o: 'o', oi: 'oi', ou: 'ou', on: 'on', ong: 'ong', ot: 'ot', ok: 'ok',
  u: 'u', ui: 'ui', un: 'un', ung: 'ung', ut: 'ut', uk: 'uk',
  oe: 'oe', oeng: 'oeng', oek: 'oek', oet: 'oet',
  eoi: 'oey', eon: 'oen', eot: 'oet',
  yu: 'ü', yun: 'ün', yut: 'üt',
};

const SYLLABLE = /^([a-z]+?)([1-6])?$/;

/** One Jyutping syllable (e.g. "zoeng1") → pinyin-style spelling ("joeng"). */
export function jyutpingToEasy(jp: string): string {
  const m = SYLLABLE.exec(jp.trim().toLowerCase());
  if (!m) return jp;
  const body = m[1];
  if (['m', 'ng', 'hm', 'hng'].includes(body)) return body;
  const initial = INITIALS.find((i) => body.startsWith(i) && body.slice(i.length) in FINALS) ?? '';
  const final = body.slice(initial.length);
  if (!(final in FINALS)) return body;
  let easyFinal = FINALS[final];
  const palatal = final[0] === 'i' || final.startsWith('yu') || final.startsWith('oe') || final.startsWith('eo');
  let easyInitial = initial;
  if (initial === 'j') {
    easyInitial = 'y';
    if (final.startsWith('yu')) easyFinal = easyFinal.replace('ü', 'u'); // jyu -> yu, like pinyin
  } else if (palatal && (initial === 'z' || initial === 'c' || initial === 's')) {
    easyInitial = { z: 'j', c: 'q', s: 'x' }[initial];
    if (final.startsWith('yu')) easyFinal = easyFinal.replace('ü', 'u'); // pinyin writes ju/qu/xu for ü
  }
  return easyInitial + easyFinal;
}

/** Ruby over each Chinese character; runs of other characters (English, spaces) stay plain. */
export function annotateCantoneseLine(line: string): Token[] {
  const tokens: Token[] = [];
  for (const [ch, jp] of getJyutpingList(line)) {
    if (jp && HAN.test(ch)) {
      const easy = jyutpingToEasy(jp);
      tokens.push({ text: ch, ruby: easy, roman: easy });
    } else {
      const last = tokens[tokens.length - 1];
      if (last && last.ruby === undefined) last.text += ch;
      else tokens.push({ text: ch });
    }
  }
  return tokens;
}
