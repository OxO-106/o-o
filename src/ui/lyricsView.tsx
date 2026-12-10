// Lyrics in Now Playing: plain text, or time-synced lines that follow the song.
import { memo, useEffect, useRef, useState } from 'react';
import { db, type Lyrics } from '../lib/db';
import type { Track } from '../lib/library';
import { currentLine } from '../lib/lrc';
import { defaultQuery, hitToLyrics, rankHits, searchLrclib, type LrclibHit } from '../lib/lrclib';
import { formatTime } from '../lib/text';
import { player } from '../player/player';
import { usePlayerTime } from './hooks';
import { useShell } from './shell';
import * as Icon from './icons';

/** How long auto-scroll waits after the user scrolls the lyrics themselves. */
const MANUAL_SCROLL_PAUSE_MS = 4000;

const SOURCE_LABEL: Record<NonNullable<Lyrics['source']>, string> = {
  embedded: "From the song's file",
  lrc: 'From a .lrc file',
  online: 'From LRCLIB',
};

export function LyricsPanel({ lyrics, track }: { lyrics: Lyrics | null | undefined; track: Track }) {
  const ref = useRef<HTMLDivElement>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [lyrics?.id, lyrics?.text]);
  useEffect(() => setSearching(false), [track.id]);

  if (searching) return <LyricsSearch track={track} onClose={() => setSearching(false)} />;
  if (lyrics === undefined) return <div className="now-lyrics" ref={ref} />;
  if (!lyrics) {
    return (
      <div className="now-lyrics" ref={ref}>
        <div className="lyrics-empty">
          <Icon.Lyrics size={32} />
          <p>No lyrics for this song.</p>
          <p className="small">Lyrics show up here when they're in the song's file or in a matching .lrc file.</p>
          <button className="pill" onClick={() => setSearching(true)}><Icon.Search size={18} /> Search online</button>
        </div>
      </div>
    );
  }
  return (
    <div className="now-lyrics" ref={ref}>
      {lyrics.synced?.length ? (
        <SyncedLyrics lines={lyrics.synced} container={ref} />
      ) : (
        <div className="lyrics-plain">
          {lyrics.text.split('\n').map((line, i) => (
            <LyricLine key={i} text={line} />
          ))}
        </div>
      )}
      <div className="lyrics-foot">
        {lyrics.source && <span>{SOURCE_LABEL[lyrics.source]}{lyrics.synced?.length ? ' · synced' : ''}</span>}
        <button className="text-btn" onClick={() => setSearching(true)}>Search online</button>
      </div>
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

function SyncedLyrics({ lines, container }: { lines: { t: number; text: string }[]; container: React.RefObject<HTMLDivElement | null> }) {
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
          {l.text ? <LyricLine text={l.text} /> : <span className="lyric-gap">♪</span>}
        </button>
      ))}
    </div>
  );
}

/** One line of lyrics. Memoized: synced view re-renders on every time tick. */
const LyricLine = memo(function LyricLine({ text }: { text: string }) {
  if (!text) return <div className="lyric-line blank" />;
  return <div className="lyric-line">{text}</div>;
});
