// Lyrics in Now Playing: plain text, or time-synced lines that follow the song.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { setCantonese } from '../lib/actions';
import { db, type Lyrics } from '../lib/db';
import type { Track } from '../lib/library';
import { currentLine, seekTimeForLine } from '../lib/lrc';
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
const KANA_KEY = 'o-o:kana';
const ROMAJI_KEY = 'o-o:romaji';
function readFlag(key: string): boolean {
  try {
    // The old single switch turned both off; respect it for the two new ones.
    return localStorage.getItem(key) !== '0' && localStorage.getItem(PRONOUNCE_KEY) !== '0';
  } catch {
    return true;
  }
}
function saveFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? '1' : '0');
    localStorage.removeItem(PRONOUNCE_KEY);
  } catch {
    /* ignore */
  }
}

interface Pronunciation {
  lang: Lang;
  on: boolean;
  /** Japanese: show the kana over the characters, and the romaji under each word. */
  kana: boolean;
  romaji: boolean;
  toggle: () => void;
  toggleKana: () => void;
  toggleRomaji: () => void;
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
  const [kana, setKana] = useState(() => readFlag(KANA_KEY));
  const [romaji, setRomaji] = useState(() => readFlag(ROMAJI_KEY));
  const jaOn = kana || romaji;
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
            error: navigator.onLine ? "Couldn't load the readings" : 'Needs a connection once to download the Japanese dictionary',
          });
        }
      });
    return () => {
      alive = false;
    };
  }, [text, lang, on]);

  const setBoth = (k: boolean, r: boolean) => {
    setKana(k);
    setRomaji(r);
    saveFlag(KANA_KEY, k);
    saveFlag(ROMAJI_KEY, r);
  };
  /** One switch for everything (Classic, and Cantonese). */
  const toggle = () => {
    if (lang === 'yue') setCantonese(!cantonese);
    else setBoth(!jaOn, !jaOn);
  };
  const toggleKana = () => setBoth(!kana, romaji);
  const toggleRomaji = () => setBoth(kana, !romaji);

  return { lang, on, kana: lang === 'ja' ? kana : true, romaji: lang === 'ja' && romaji, toggle, toggleKana, toggleRomaji, ...state };
}



const L = {
  none: 'No lyrics for this song.',
  noneHint: 'Lyrics inside the song file, or a .lrc file with the same name, show up here.',
  search: 'Search online',
  synced: ' · synced',
  source: { embedded: 'From the song file', lrc: '.lrc file', online: 'LRCLIB' } as Record<NonNullable<Lyrics['source']>, string>,
  yue: 'Cantonese readings · this song only',
  ja: 'Japanese readings · kana + romaji',
  loading: ' · loading…',
  loadingDict: ' · downloading the dictionary…',
};

/**
 * `searchRequest`: bump it to open the online lyrics search from outside (the Paper header has the button).
 */
export function LyricsPanel({ lyrics, track, searchRequest = 0 }: { lyrics: Lyrics | null | undefined; track: Track; searchRequest?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    if (searchRequest) setSearching(true);
  }, [searchRequest]);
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
          <p>{L.none}</p>
          <p className="small">{L.noneHint}</p>
          <button className="pill" onClick={() => setSearching(true)}><Icon.Search size={18} /> {L.search}</button>
        </div>
      </div>
    );
  }
  const lines = lyrics.synced?.length ? (
    <SyncedLyrics lines={lyrics.synced} container={ref} tokens={pron.tokens} lang={pron.lang} kana={pron.kana} romaji={pron.romaji} />
  ) : (
    <div className="lyrics-plain">
      {lineTexts.map((line, i) => (
        <LyricLine key={i} text={line} tokens={pron.tokens?.[i]} lang={pron.lang} kana={pron.kana} romaji={pron.romaji} />
      ))}
    </div>
  );
  if (paper) {
    // Paper: the lines scroll on the receipt; source and the reading switch stay put underneath.
    return (
      <>
        <div className="now-lyrics" ref={ref}>{lines}</div>
        <div className="pp-ly-foot">
          <span>
            {lyrics.source ? L.source[lyrics.source] : ''}{lyrics.synced?.length ? L.synced : ''}
            {pron.loading && (pron.lang === 'ja' ? L.loadingDict : L.loading)}
            {pron.error && ` · ${pron.error}`}
          </span>
          {pron.lang === 'ja' && (
            <span className="pp-chips" role="group" aria-label="Readings">
              <button className={`pp-chip ${pron.kana ? 'on' : ''}`} aria-pressed={pron.kana} onClick={pron.toggleKana}>Kana</button>
              <button className={`pp-chip ${pron.romaji ? 'on' : ''}`} aria-pressed={pron.romaji} onClick={pron.toggleRomaji}>Romaji</button>
            </span>
          )}
          {pron.lang === 'yue' && (
            <button className={`pp-chip ${pron.on ? 'on' : ''}`} aria-pressed={pron.on} onClick={pron.toggle}>Jyutping</button>
          )}
        </div>
      </>
    );
  }
  // Classic: column readings too, with one switch for them.
  return (
    <div className="now-lyrics" ref={ref}>
      {lyrics.synced?.length ? (
        <SyncedLyrics lines={lyrics.synced} container={ref} tokens={pron.tokens} lang={pron.lang} kana={pron.kana} romaji={pron.romaji} />
      ) : (
        <div className="lyrics-plain">
          {lineTexts.map((line, i) => (
            <LyricLine key={i} text={line} tokens={pron.tokens?.[i]} lang={pron.lang} kana={pron.kana} romaji={pron.romaji} />
          ))}
        </div>
      )}
      <div className="lyrics-foot">
        {lyrics.source && <span>{L.source[lyrics.source]}{lyrics.synced?.length ? L.synced : ''}</span>}
        <button className="text-btn" onClick={() => setSearching(true)}>{L.search} →</button>
      </div>
      {pron.lang !== 'other' && (
        <div className="lyrics-foot">
          <span>
            {pron.lang === 'yue' ? L.yue : L.ja}
            {pron.loading && (pron.lang === 'ja' ? L.loadingDict : L.loading)}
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
          placeholder="Song and artist"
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
            <span className={`badge-pill ${h.syncedLyrics ? 'on' : ''}`}>{h.syncedLyrics ? 'Synced' : h.instrumental ? 'Instrumental' : 'Plain'}</span>
          </button>
        ))}
      </div>
      <p className="small pad lyrics-dim">Searches lrclib.net with the words above. The lyrics you pick are saved to this song and work offline.</p>
    </div>
  );
}

function SyncedLyrics({ lines, container, tokens, lang, kana, romaji }: {
  lines: { t: number; text: string }[];
  container: React.RefObject<HTMLDivElement | null>;
  tokens: Token[][] | null;
  lang: Lang;
  kana: boolean;
  romaji: boolean;
}) {
  const { position } = usePlayerTime();
  // A tapped line starts a little early (see seekTimeForLine); keep it highlighted during that lead-in
  // instead of flashing the previous line, until the song reaches it or moves somewhere else.
  const [tapped, setTapped] = useState<number | null>(null);
  const tappedLine = tapped != null ? lines[tapped] : undefined;
  const leadIn = tappedLine && position < tappedLine.t && position > seekTimeForLine(lines, tapped!) - 1;
  const active = leadIn ? tapped! : currentLine(lines, position);
  useEffect(() => {
    if (tapped != null && !leadIn && position > 0) setTapped(null);
  }, [tapped, leadIn, position]);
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
            setTapped(i);
            player.seek(seekTimeForLine(lines, i));
            if (!player.getState().playing) player.play();
          }}
        >
          {l.text ? <LyricLine text={l.text} tokens={tokens?.[i]} lang={lang} kana={kana} romaji={romaji} /> : <span className="lyric-gap">♪</span>}
        </button>
      ))}
    </div>
  );
}

/** One line of lyrics, with readings when available. Memoized: synced view re-renders on every time tick. */
const LyricLine = memo(function LyricLine({ text, tokens, lang, kana = true, romaji = true, columns = true }: {
  text: string;
  tokens?: Token[];
  lang?: Lang;
  kana?: boolean;
  romaji?: boolean;
  columns?: boolean;
}) {
  if (!text) return <div className="lyric-line blank" />;
  if (!tokens?.length) return <div className="lyric-line">{text}</div>;
  if (columns) return <ColumnLine tokens={tokens} roman={lang === 'ja' && romaji} ja={lang === 'ja'} kana={kana} />;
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
function ColumnLine({ tokens, roman, ja, kana }: { tokens: Token[]; roman: boolean; ja: boolean; kana: boolean }) {
  const plain = (s: string, key: string) =>
    [...s].map((ch, j) =>
      /\s/.test(ch) ? <span key={`${key}-${j}`} className="pp-sp" /> : <span key={`${key}-${j}`} className="pp-ch"><i /><b>{ch}</b></span>,
    );
  return (
    <div className={`lyric-line pp-ln ${ja ? 'ja' : ''} ${kana ? '' : 'no-kana'}`}>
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
            {roman && <u>{(t.syllables ?? (t.roman ? [t.roman] : [' '])).map((s, k) => <span key={k}>{s}</span>)}</u>}
          </span>
        );
      })}
    </div>
  );
}
