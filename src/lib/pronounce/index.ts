// Browser entry for the pronunciation helper. Loads the heavy pieces only when needed:
// Cantonese data (~1 MB, ships with the app) and the Japanese dictionary (~12 MB download,
// fetched the first time Japanese lyrics are shown, then cached for offline use).
import type { MorphToken } from './japanese';
import { detectLanguage, type Lang, type Token } from './model';

export { detectLanguage, type Lang, type Token };

type Tokenize = (s: string) => MorphToken[];
let jaTokenizer: Promise<Tokenize> | null = null;

function loadJapanese(): Promise<Tokenize> {
  jaTokenizer ??= (async () => {
    // The prebuilt browser bundle avoids kuromoji's Node-only imports.
    const mod = (await import('kuromoji/build/kuromoji.js')) as unknown as { default?: KuromojiLike } & KuromojiLike;
    const kuromoji = mod.default ?? mod;
    const tokenizer = await new Promise<{ tokenize: Tokenize }>((resolve, reject) => {
      // kuromoji throws some load errors outside its callback (from XHR handlers), which
      // would otherwise leave this hanging forever. Catch those, and give up after a while.
      const onError = (e: ErrorEvent) => {
        if (/file signature|dictionary|incorrect header|invalid/i.test(e.message)) fail(new Error(e.message));
      };
      const timer = setTimeout(() => fail(new Error('Dictionary download timed out')), 180_000);
      const done = () => {
        clearTimeout(timer);
        window.removeEventListener('error', onError);
      };
      const fail = (err: Error) => {
        done();
        reject(err);
      };
      window.addEventListener('error', onError);
      kuromoji.builder({ dicPath: `${import.meta.env.BASE_URL}kuromoji/` }).build((err, t) => {
        if (err) return fail(err);
        done();
        resolve(t);
      });
    });
    return (s: string) => tokenizer.tokenize(s);
  })();
  // Let a failed download be retried next time.
  jaTokenizer.catch(() => {
    jaTokenizer = null;
  });
  return jaTokenizer;
}

interface KuromojiLike {
  builder(opts: { dicPath: string }): { build(cb: (err: Error | null, t: { tokenize: Tokenize }) => void): void };
}

const cache = new Map<string, Token[][]>();

/** Pronunciation tokens for each line, or null when the language has no helper. */
export async function annotateLines(lines: string[], lang: Lang): Promise<Token[][] | null> {
  if (lang === 'other') return null;
  const key = `${lang}\u0000${lines.join('\n')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let result: Token[][];
  if (lang === 'yue') {
    const { annotateCantoneseLine } = await import('./cantonese');
    result = lines.map((l) => (l ? annotateCantoneseLine(l) : []));
  } else {
    const [{ annotateJapaneseLine }, tokenize] = await Promise.all([import('./japanese'), loadJapanese()]);
    result = lines.map((l) => (l ? annotateJapaneseLine(l, tokenize) : []));
  }
  if (cache.size > 30) cache.clear();
  cache.set(key, result);
  return result;
}
