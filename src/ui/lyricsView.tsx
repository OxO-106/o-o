// Lyrics in Now Playing: plain text, or time-synced lines that follow the song.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { setCantonese } from '../lib/actions';
import { db, type Lyrics } from '../lib/db';
import type { Track } from '../lib/library';
import { currentLine } from '../lib/lrc';
import { defaultQuery, hitToLyrics, rankHits, searchLrclib, type LrclibHit } from '../lib/lrclib';
import { formatTime } from '../lib/text';
import { romanLine } from '../lib/pronounce/japanese';
import type { Lang, Token } from '../lib/pronounce/model';
import { player } from '../player/player';
import { usePlayerTime } from './hooks';
import { useShell } from './shell';
import { useLook } from './look';
import * as Icon from './icons';

/** How long auto-scroll waits after the user scrolls the lyrics themselves. */
const MANUAL_SCROLL_PAUSE_MS = 4000;

// ---------- pronunciation (from the uwu project) ----------
const PRONOUNCE_KEY = 'o-o:pronounce';
function readPronounce(): boolean {
  try {
    return localStorage.getItem(PRONOUNCE_KEY) !== '0';
  } catch {
    return true;
  }
}

interface Pronunciation {
  lang: Lang;
  on: boolean;
  toggle: () => void;
  tokens: Token[][] | null;
  loading: boolean;
  error: string;
}

/**
 * Readings for each line: Cantonese (Jyutping-style) or Japanese furigana + romaji.
 * Japanese readings follow one app-wide switch. Chinese lyrics may be Mandarin or Cantonese,
 * so Cantonese readings are off until turned on for that song (`cantonese` + `setCantonese`).
 */
function usePronunciation(
  lines: string[],
  cantonese: boolean,
  setCantonese: (on: boolean) => void,
): Pronunciation {
  const text = lines.join('\n');
  const [jaOn, setJaOn] = useState(readPronounce);
  const [lang, setLang] = useState<Lang>('other');
  const [state, setState] = useState<{ tokens: Token[][] | null; loading: boolean; error: string }>({
    tokens: null, loading: false, error: '',
  });

  useEffect(() => {
    let alive = true;
    void import('../lib/pronounce/model').then(({ detectLanguage }) => alive && setLang(detectLanguage(text)));
    return () => {
      alive = false;
    };
  }, [text]);

  const on = lang === 'yue' ? cantonese : jaOn;

  useEffect(() => {
    if (!on || lang === 'other') {
      setState({ tokens: null, loading: false, error: '' });
      return;
    }
    let alive = true;
    setState({ tokens: null, loading: true, error: '' });
    import('../lib/pronounce')
      .then(({ annotateLines }) => annotateLines(text.split('\n'), lang))
      .then((tokens) => alive && setState({ tokens, loading: false, error: '' }))
      .catch(() => {
        if (alive) {
          setState({
            tokens: null,
            loading: false,
            error: navigator.onLine ? "Couldn't load the pronunciation data" : 'Connect once to download the Japanese dictionary',
          });
        }
      });
    return () => {
      alive = false;
    };
  }, [text, lang, on]);

  const toggle = () => {
    if (lang === 'yue') {
      setCantonese(!cantonese);
      return;
    }
    setJaOn((v) => {
      try {
        localStorage.setItem(PRONOUNCE_KEY, v ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !v;
    });
  };

  return { lang, on, toggle, ...state };
}

const LANG_LABEL: Record<Lang, string> = { yue: 'Cantonese', ja: 'Japanese', other: '' };

const SOURCE_LABEL: Record<NonNullable<Lyrics['source']>, string> = {
  embedded: "From the song's file",
  lrc: 'From a .lrc file',
  online: 'From LRCLIB',
};

/** Labels for the Paper look, which is in Simplified Chinese. */
const ZH = {
  none: '这首歌没有歌词。',
  noneHint: '歌曲文件里带的歌词，或同名的 .lrc 文件，会显示在这里。',
  search: '网上搜索',
  synced: ' · 同步',
  source: { embedded: '来自歌曲文件', lrc: '来自 .lrc 文件', online: '来自 LRCLIB' } as Record<NonNullable<Lyrics['source']>, string>,
  yue: '粤语读音 · 只对本曲',
  ja: '日语读音 · 假名 + 罗马字',
  loading: ' · 加载中…',
  loadingDict: ' · 正在下载词典…',
};

export function LyricsPanel({ lyrics, track }: { lyrics: Lyrics | null | undefined; track: Track }) {
  const ref = useRef<HTMLDivElement>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [lyrics?.id, lyrics?.text]);
  useEffect(() => setSearching(false), [track.id]);

  const lineTexts = useMemo(
    () => (lyrics ? (lyrics.synced?.length ? lyrics.synced.map((l) => l.text) : lyrics.text.split('\n')) : []),
    [lyrics],
  );
  const pron = usePronunciation(lineTexts, !!track.cantonese, (on) => void setCantonese(track.id, on));
  const paper = useLook() === 'paper';

  if (searching) return <LyricsSearch track={track} onClose={() => setSearching(false)} />;
  if (lyrics === undefined) return <div className="now-lyrics" ref={ref} />;
  if (!lyrics) {
    return (
      <div className="now-lyrics" ref={ref}>
        <div className="lyrics-empty">
          <Icon.Lyrics size={32} />
          <p>{paper ? ZH.none : 'No lyrics for this song.'}</p>
          <p className="small">{paper ? ZH.noneHint : "Lyrics show up here when they're in the song's file or in a matching .lrc file."}</p>
          <button className="pill" onClick={() => setSearching(true)}><Icon.Search size={18} /> {paper ? ZH.search : 'Search online'}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="now-lyrics" ref={ref}>
      {lyrics.synced?.length ? (
        <SyncedLyrics lines={lyrics.synced} container={ref} tokens={pron.tokens} lang={pron.lang} columns={paper} />
      ) : (
        <div className="lyrics-plain">
          {lineTexts.map((line, i) => (
            <LyricLine key={i} text={line} tokens={pron.tokens?.[i]} lang={pron.lang} columns={paper} />
          ))}
        </div>
      )}
      <div className="lyrics-foot">
        {lyrics.source && <span>{(paper ? ZH.source : SOURCE_LABEL)[lyrics.source]}{lyrics.synced?.length ? (paper ? ZH.synced : ' · synced') : ''}</span>}
        <button className="text-btn" onClick={() => setSearching(true)}>{paper ? ZH.search + ' →' : 'Search online'}</button>
      </div>
      {pron.lang !== 'other' && paper && (
        <div className="lyrics-foot">
          <span>
            {pron.lang === 'yue' ? ZH.yue : ZH.ja}
            {pron.loading && (pron.lang === 'ja' ? ZH.loadingDict : ZH.loading)}
            {pron.error && ` · ${pron.error}`}
          </span>
          <button className={`pp-key ${pron.on ? '' : 'ghost'}`} aria-pressed={pron.on} onClick={pron.toggle}>
            {pron.lang === 'yue' ? (pron.on ? '关闭' : '开启') : pron.on ? '隐藏' : '显示'}
          </button>
        </div>
      )}
      {pron.lang !== 'other' && !paper && (
        <div className="lyrics-foot">
          <span>
            {pron.lang === 'yue' ? 'Cantonese readings for this song' : `${LANG_LABEL[pron.lang]} pronunciation`}
            {pron.loading && (pron.lang === 'ja' ? ' · loading dictionary…' : ' · loading…')}
            {pron.error && ` · ${pron.error}`}
          </span>
          <button className="text-btn" aria-pressed={pron.on} onClick={pron.toggle}>
            {pron.lang === 'yue' ? (pron.on ? 'Turn off' : 'Turn on') : pron.on ? 'Hide' : 'Show'}
          </button>
        </div>
      )}
    </div>
  );
}

/** Find lyrics on LRCLIB and save the chosen result to this song. */
function LyricsSearch({ track, onClose }: { track: Track; onClose: () => void }) {
  const { toast } = useShell();
  const [query, setQuery] = useState(() => defaultQuery(track));
  const [state, setState] = useState<{ loading: boolean; hits: LrclibHit[]; error: string; done: boolean }>({
    loading: false, hits: [], error: '', done: false,
  });
  const ctrl = useRef<AbortController | null>(null);

  const run = async (q: string) => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setState({ loading: true, hits: [], error: '', done: false });
    try {
      const hits = rankHits(await searchLrclib(q, c.signal), { title: track.title, artist: track.artist, duration: track.duration });
      setState({ loading: false, hits, error: '', done: true });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setState({ loading: false, hits: [], error: (e as Error).message, done: true });
    }
  };

  useEffect(() => {
    void run(query);
    return () => ctrl.current?.abort();
    // search once on open with the song's title and artist
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = async (hit: LrclibHit) => {
    const data = hitToLyrics(hit);
    if (!data) return;
    await db.lyrics.put({ id: track.id, ...data, source: 'online' });
    toast(data.synced ? 'Saved synced lyrics' : 'Saved lyrics');
    onClose();
  };

  return (
    <div className="now-lyrics lyrics-search">
      <form
        className="search-box"
        onSubmit={(e) => {
          e.preventDefault();
          (document.activeElement as HTMLElement | null)?.blur();
          void run(query);
        }}
      >
        <Icon.Search size={18} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Song title and artist"
          enterKeyHint="search"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <button type="button" className="icon-btn dim" aria-label="Close search" onClick={onClose}><Icon.Close size={16} /></button>
      </form>
      {state.loading && <div className="row-flex pad"><span className="spinner small" /><span className="small">Searching LRCLIB…</span></div>}
      {state.error && <p className="danger small pad">{state.error}</p>}
      {state.done && !state.error && !state.hits.length && <p className="small pad lyrics-dim">No lyrics found. Try different words.</p>}
      <div className="list">
        {state.hits.slice(0, 20).map((h) => (
          <button key={h.id} className="row lyrics-hit" onClick={() => void choose(h)}>
            <div className="row-text">
              <div className="row-title">{h.trackName}</div>
              <div className="row-sub">{[h.artistName, h.albumName, formatTime(h.duration)].filter(Boolean).join(' · ')}</div>
            </div>
            <span className={`badge-pill ${h.syncedLyrics ? 'on' : ''}`}>{h.syncedLyrics ? 'Synced' : h.instrumental ? 'Instr.' : 'Plain'}</span>
          </button>
        ))}
      </div>
      <p className="small pad lyrics-dim">Searches lrclib.net with the words above. Chosen lyrics are saved to this song and work offline.</p>
    </div>
  );
}

function SyncedLyrics({ lines, container, tokens, lang, columns }: {
  lines: { t: number; text: string }[];
  container: React.RefObject<HTMLDivElement | null>;
  tokens: Token[][] | null;
  lang: Lang;
  columns?: boolean;
}) {
  const { position } = usePlayerTime();
  const active = currentLine(lines, position);
  const lastManual = useRef(0);

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const mark = () => {
      lastManual.current = Date.now();
    };
    el.addEventListener('touchmove', mark, { passive: true });
    el.addEventListener('wheel', mark, { passive: true });
    return () => {
      el.removeEventListener('touchmove', mark);
      el.removeEventListener('wheel', mark);
    };
  }, [container]);

  useEffect(() => {
    const el = container.current;
    if (!el || Date.now() - lastManual.current < MANUAL_SCROLL_PAUSE_MS) return;
    const line = el.querySelector<HTMLElement>(`[data-line="${Math.max(active, 0)}"]`);
    if (!line) return;
    const top = line.offsetTop - el.clientHeight / 2 + line.clientHeight / 2;
    el.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, [active, container]);

  return (
    <div className="lyrics-synced">
      {lines.map((l, i) => (
        <button
          key={i}
          data-line={i}
          className={`synced-line ${i === active ? 'active' : i < active ? 'past' : ''}`}
          onClick={() => {
            lastManual.current = 0;
            player.seek(l.t);
            if (!player.getState().playing) player.play();
          }}
        >
          {l.text ? <LyricLine text={l.text} tokens={tokens?.[i]} lang={lang} columns={columns} /> : <span className="lyric-gap">♪</span>}
        </button>
      ))}
    </div>
  );
}

/** One line of lyrics, with readings when available. Memoized: synced view re-renders on every time tick. */
const LyricLine = memo(function LyricLine({ text, tokens, lang, columns }: { text: string; tokens?: Token[]; lang?: Lang; columns?: boolean }) {
  if (!text) return <div className="lyric-line blank" />;
  if (!tokens?.length) return <div className="lyric-line">{text}</div>;
  if (columns) return <ColumnLine tokens={tokens} roman={lang === 'ja'} />;
  return (
    <>
      <div className="lyric-line has-ruby">
        {tokens.map((t, i) =>
          t.ruby ? (
            <span key={i}>
              {t.prefix}
              <ruby>
                {t.text}
                <rt>{t.ruby}</rt>
              </ruby>
              {t.suffix}
            </span>
          ) : (
            <span key={i}>{(t.prefix ?? '') + t.text + (t.suffix ?? '')}</span>
          ),
        )}
      </div>
      {lang === 'ja' && <div className="lyric-roman">{romanLine(tokens)}</div>}
    </>
  );
});

/**
 * Paper look: every word is its own column (reading over the characters it belongs to, romaji under
 * the word), so readings can never slide away from their characters the way ruby text sometimes does.
 */
function ColumnLine({ tokens, roman }: { tokens: Token[]; roman: boolean }) {
  const plain = (s: string, key: string) =>
    [...s].map((ch, j) =>
      /\s/.test(ch) ? <span key={`${key}-${j}`} className="pp-sp" /> : <span key={`${key}-${j}`} className="pp-ch"><i /><b>{ch}</b></span>,
    );
  return (
    <div className="lyric-line pp-ln">
      {tokens.map((t, i) => {
        const hasWord = t.ruby || t.roman;
        if (!hasWord) {
          // punctuation, spaces, English: plain characters (with an empty romaji slot to keep the baseline)
          if (!roman) return <span key={i} className="pp-base">{plain(t.text, String(i))}</span>;
          if (!t.text.trim()) return <span key={i} className="pp-sp" />;
          return <span key={i} className="pp-wd"><span className="pp-base">{plain(t.text, String(i))}</span><u>{' '}</u></span>;
        }
        return (
          <span key={i} className="pp-wd">
            <span className="pp-base">
              {plain(t.prefix ?? '', `${i}p`)}
              {t.ruby ? <span className="pp-ch"><i>{t.ruby}</i><b>{t.text}</b></span> : plain(t.text, `${i}t`)}
              {plain(t.suffix ?? '', `${i}s`)}
            </span>
            {roman && <u>{t.roman ?? ' '}</u>}
          </span>
        );
      })}
    </div>
  );
}
