import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { player } from '../player/player';
import { toggleLike } from '../lib/actions';
import { db } from '../lib/db';
import { albumKey, formatTime } from '../lib/text';
import { Cover, SortableList, useTrackMenu } from './components';
import { useLibrary, usePlayer, usePlayerTime } from './hooks';
import { useShell } from './shell';
import * as Icon from './icons';

export function MiniPlayer() {
  const { track, playing } = usePlayer();
  const { position, duration } = usePlayerTime();
  const { byId } = useLibrary();
  const { setNowPlaying } = useShell();
  if (!track) return null;
  const live = byId.get(track.id) ?? track;
  const pct = duration ? (position / duration) * 100 : 0;
  return (
    <div className="mini" onClick={() => setNowPlaying(true)}>
      <Cover id={live.coverId} label={live.album} className="mini-cover" />
      <div className="row-text">
        <div className="row-title">{live.title}</div>
        <div className="row-sub">{live.artist}</div>
      </div>
      <button className="icon-btn" aria-label="Like" onClick={(e) => { e.stopPropagation(); void toggleLike(live.id); }}>
        {live.liked ? <Icon.HeartFill className="accent" /> : <Icon.Heart />}
      </button>
      <button className="icon-btn" aria-label={playing ? 'Pause' : 'Play'} onClick={(e) => { e.stopPropagation(); player.toggle(); }}>
        {playing ? <Icon.Pause /> : <Icon.Play />}
      </button>
      <div className="mini-progress"><div style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function Scrubber() {
  const { position, duration } = usePlayerTime();
  const [scrub, setScrub] = useState<number | null>(null);
  const shown = scrub ?? position;
  const pct = duration ? (shown / duration) * 100 : 0;
  return (
    <div className="scrubber">
      <input
        type="range"
        min={0}
        max={duration || 1}
        step={0.1}
        value={Math.min(shown, duration || 1)}
        style={{ ['--pct' as string]: `${pct}%` }}
        onChange={(e) => setScrub(Number(e.target.value))}
        onPointerUp={() => { if (scrub != null) player.seek(scrub); setScrub(null); }}
        onTouchEnd={() => { if (scrub != null) player.seek(scrub); setScrub(null); }}
        onKeyUp={() => { if (scrub != null) player.seek(scrub); setScrub(null); }}
        aria-label="Seek"
      />
      <div className="times"><span>{formatTime(shown)}</span><span>-{formatTime(Math.max(0, duration - shown))}</span></div>
    </div>
  );
}

export function NowPlaying() {
  const { nowPlaying, setNowPlaying, setQueueOpen, goTo } = useShell();
  const { track, playing, queue } = usePlayer();
  const { byId } = useLibrary();
  const menu = useTrackMenu();
  const [dy, setDy] = useState(0);
  const start = useRef<number | null>(null);

  useEffect(() => {
    if (!nowPlaying) setDy(0);
  }, [nowPlaying]);

  const live = track ? byId.get(track.id) ?? track : null;
  // undefined while loading, '' when the file has no lyrics
  const lyrics = useLiveQuery(async () => (track ? (await db.lyrics.get(track.id))?.text ?? '' : ''), [track?.id]);
  const [showLyrics, setShowLyrics] = useState(() => readFlag(LYRICS_KEY));
  const toggleLyrics = () => {
    setShowLyrics((v) => {
      writeFlag(LYRICS_KEY, !v);
      return !v;
    });
  };

  const onTouchStart = (e: React.TouchEvent) => {
    start.current = e.touches[0].clientY;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (start.current == null) return;
    setDy(Math.max(0, e.touches[0].clientY - start.current));
  };
  const onTouchEnd = () => {
    if (dy > 120) setNowPlaying(false);
    else setDy(0);
    start.current = null;
  };

  return (
    <div className={`now ${nowPlaying ? 'open' : ''}`} style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}>
      {live && (
        <>
          <div className="now-bg"><Cover id={live.coverId} size="thumb" label={live.album} /></div>
          <div className="now-grab" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
            <button className="icon-btn" aria-label="Close" onClick={() => setNowPlaying(false)}><Icon.ChevronDown size={28} /></button>
            <div className="now-context">Now Playing</div>
            <button className="icon-btn" aria-label="More" onClick={() => menu(live)}><Icon.More /></button>
          </div>
          {showLyrics ? (
            <LyricsPanel text={lyrics} />
          ) : (
            <div className="now-art" onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
              <Cover id={live.coverId} size="full" label={live.album} className={playing ? 'playing' : ''} />
            </div>
          )}
          <div className="now-meta">
            <div className="row-text">
              <div className="now-title">{live.title}</div>
              <button className="now-artist" onClick={() => goTo({ name: 'artist', artist: live.artist })}>{live.artist}</button>
              <button className="now-album" onClick={() => goTo({ name: 'album', key: albumKey(live.album, live.albumArtist || live.artist) })}>{live.album}</button>
            </div>
            <button className="icon-btn big" aria-label="Like" onClick={() => void toggleLike(live.id)}>
              {live.liked ? <Icon.HeartFill size={28} className="accent" /> : <Icon.Heart size={28} />}
            </button>
          </div>
          <Scrubber />
          <div className="controls">
            <button className={`icon-btn ${queue.shuffle ? 'on' : ''}`} aria-label="Shuffle" onClick={() => player.setShuffle(!queue.shuffle)}><Icon.Shuffle /></button>
            <button className="icon-btn big" aria-label="Previous" onClick={() => player.prev()}><Icon.Prev size={36} /></button>
            <button className="play-circle" aria-label={playing ? 'Pause' : 'Play'} onClick={() => player.toggle()}>{playing ? <Icon.Pause size={34} /> : <Icon.Play size={34} />}</button>
            <button className="icon-btn big" aria-label="Next" onClick={() => player.next()}><Icon.Next size={36} /></button>
            <button className={`icon-btn ${queue.repeat !== 'off' ? 'on' : ''}`} aria-label={`Repeat ${queue.repeat}`} onClick={() => player.cycleRepeat()}>
              {queue.repeat === 'one' ? <Icon.RepeatOne /> : <Icon.Repeat />}
            </button>
          </div>
          <div className="now-foot">
            <button
              className={`icon-btn ${showLyrics ? 'on' : lyrics ? '' : 'dim'}`}
              aria-label={showLyrics ? 'Hide lyrics' : 'Show lyrics'}
              aria-pressed={showLyrics}
              onClick={() => toggleLyrics()}
            >
              <Icon.Lyrics />
            </button>
            <button className="icon-btn" aria-label="Queue" onClick={() => setQueueOpen(true)}><Icon.Queue /></button>
          </div>
        </>
      )}
    </div>
  );
}

// Whether lyrics are shown is remembered across songs and launches, like Apple Music.
const LYRICS_KEY = 'o-o:showLyrics';
function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
function writeFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? '1' : '0');
  } catch {
    /* ignore */
  }
}

function LyricsPanel({ text }: { text: string | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: 0 });
  }, [text]);
  return (
    <div className="now-lyrics" ref={ref}>
      {text === undefined ? null : text ? (
        <p className="lyrics-text">{text}</p>
      ) : (
        <div className="lyrics-empty">
          <Icon.Lyrics size={32} />
          <p>No lyrics in this song's file.</p>
          <p className="small">Lyrics show up here when they're embedded in the file's tags.</p>
        </div>
      )}
    </div>
  );
}

export function QueueSheet() {
  const { queueOpen, setQueueOpen } = useShell();
  const { queue, track } = usePlayer();
  const { byId } = useLibrary();
  if (!queueOpen) return null;
  const upcoming = queue.items.slice(queue.index + 1);
  const base = queue.index + 1;
  return (
    <div className="queue-view">
      <header className="page-header">
        <button className="icon-btn" aria-label="Close" onClick={() => setQueueOpen(false)}><Icon.ChevronDown size={28} /></button>
        <h1>Queue</h1>
        <div className="header-right">
          {upcoming.length > 0 && <button className="text-btn" onClick={() => player.clearUpcoming()}>Clear</button>}
        </div>
      </header>
      <div className="scroll">
        {track && (
          <>
            <div className="section-title">Now playing</div>
            <div className="row active">
              <Cover id={track.coverId} label={track.album} className="row-cover" />
              <div className="row-text"><div className="row-title">{track.title}</div><div className="row-sub">{track.artist}</div></div>
            </div>
          </>
        )}
        <div className="section-title">Next up {queue.shuffle && '· shuffled'}{queue.repeat !== 'off' && ` · repeat ${queue.repeat}`}</div>
        {upcoming.length === 0 && <p className="muted pad">Nothing queued.</p>}
        <SortableList
          items={upcoming}
          keyOf={(e) => e.key}
          onMove={(from, to) => player.move(base + from, base + to)}
          render={(e, i, handle) => {
            const t = byId.get(e.trackId);
            if (!t) return null;
            return (
              <div className="row" onClick={() => player.jumpTo(base + i)}>
                <Cover id={t.coverId} label={t.album} className="row-cover" />
                <div className="row-text"><div className="row-title">{t.title}</div><div className="row-sub">{t.artist}</div></div>
                <button className="icon-btn dim" aria-label="Remove" onClick={(ev) => { ev.stopPropagation(); player.removeAt(base + i); }}><Icon.Close size={18} /></button>
                {handle}
              </div>
            );
          }}
        />
      </div>
    </div>
  );
}
