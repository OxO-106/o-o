// The playback engine: one <audio> element driven by the pure queue model.
// The next track's file is resolved ahead of time so the switch on "ended"
// happens synchronously — iOS may refuse to start audio in the background
// if we await storage first.
import { db } from '../lib/db';
import { tr } from '../ui/look';
import { getAudio } from '../lib/audioStore';
import { fixDuration, onTracksDeleted, recordPlay } from '../lib/actions';
import { mimeFor } from '../lib/text';
import type { Track } from '../lib/library';
import * as Q from './queue';

export interface PlayerState {
  queue: Q.QueueState;
  playing: boolean;
  track: Track | null;
}

export interface TimeState {
  position: number;
  duration: number;
}

const STORAGE_KEY = 'o-o:player';

type Listener = () => void;

type AirPlayAudio = HTMLAudioElement & {
  webkitShowPlaybackTargetPicker?: () => void;
  webkitCurrentPlaybackTargetIsWireless?: boolean;
};

class Player {
  private audio: HTMLAudioElement;
  private state: PlayerState = { queue: Q.emptyQueue, playing: false, track: null };
  private time: TimeState = { position: 0, duration: 0 };
  private listeners = new Set<Listener>();
  private timeListeners = new Set<Listener>();
  private loadedKey = '';
  private url = '';
  private pre: { key: string; url: string; track: Track } | null = null;
  private counted = false;
  private loadSeq = 0;
  private lastSave = 0;
  private coverUrl = '';
  onError: (msg: string) => void = () => {};

  constructor() {
    this.audio = document.createElement('audio');
    this.audio.preload = 'auto';
    this.audio.setAttribute('playsinline', '');
    this.audio.setAttribute('x-webkit-airplay', 'allow');
    document.body.appendChild(this.audio);

    this.audio.addEventListener('play', () => this.set({ playing: true }));
    this.audio.addEventListener('pause', () => {
      this.set({ playing: false });
      this.save(true);
    });
    this.audio.addEventListener('ended', () => this.advance(true));
    this.audio.addEventListener('timeupdate', () => this.onTime());
    this.audio.addEventListener('durationchange', () => this.onTime());
    this.audio.addEventListener('loadedmetadata', () => {
      const t = this.state.track;
      if (t && Number.isFinite(this.audio.duration) && Math.abs(t.duration - this.audio.duration) > 1) {
        void fixDuration(t.id, this.audio.duration);
      }
    });
    this.audio.addEventListener('error', () => {
      if (!this.audio.src) return;
      this.onError(tr(`Can't play "${this.state.track?.title ?? 'track'}"`, `无法播放“${this.state.track?.title ?? '这首歌'}”`));
      if (this.state.playing || !this.audio.paused) this.advance(false);
    });
    document.addEventListener('visibilitychange', () => this.save(true));
    window.addEventListener('pagehide', () => this.save(true));

    onTracksDeleted((ids) => this.handleDeleted(ids));
    this.setupMediaSession();
    void this.restore();
  }

  // ---------- subscription ----------
  getState = () => this.state;
  getTime = () => this.time;
  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  subscribeTime = (fn: Listener) => {
    this.timeListeners.add(fn);
    return () => this.timeListeners.delete(fn);
  };
  private set(p: Partial<PlayerState>) {
    this.state = { ...this.state, ...p };
    this.listeners.forEach((f) => f());
  }
  private onTime() {
    const d = this.audio.duration;
    this.time = {
      position: this.audio.currentTime,
      duration: Number.isFinite(d) && d > 0 ? d : this.state.track?.duration ?? 0,
    };
    this.timeListeners.forEach((f) => f());
    if (!this.counted && this.state.track && (this.time.position >= 30 || (this.time.duration > 0 && this.time.position >= this.time.duration * 0.9))) {
      this.counted = true;
      void recordPlay(this.state.track.id);
    }
    this.save(false);
    this.updatePositionState();
  }

  // ---------- loading ----------
  private async resolve(trackId: string): Promise<{ url: string; track: Track } | null> {
    const track = await db.tracks.get(trackId);
    if (!track) return null;
    const file = await getAudio(track.fileName);
    if (!file) return null;
    // Copy the bytes into memory. iOS Safari streams a blob URL that points at an OPFS file without
    // range support, so setting currentTime (scrubbing, tapping a lyric) was silently ignored there.
    const bytes = await file.arrayBuffer();
    const blob = new Blob([bytes], { type: file.type || mimeFor(track.ext) });
    return { url: URL.createObjectURL(blob), track };
  }

  /** Load the queue's current entry. Uses the preloaded file when it matches. */
  private async load(play: boolean, startAt = 0): Promise<void> {
    const entry = Q.current(this.state.queue);
    const seq = ++this.loadSeq;
    if (!entry) {
      this.unload();
      return;
    }
    let res: { url: string; track: Track } | null;
    if (this.pre && this.pre.key === entry.key) {
      res = this.pre;
      this.pre = null;
    } else {
      res = await this.resolve(entry.trackId);
      if (seq !== this.loadSeq) {
        if (res) URL.revokeObjectURL(res.url);
        return;
      }
    }
    if (!res) {
      this.onError(tr('Song file is missing — skipping', '歌曲文件不见了，已跳过'));
      // Drop the broken entry and load whatever comes next (terminates: the queue shrinks).
      const { state } = Q.removeTracks(this.state.queue, new Set([entry.trackId]));
      this.set({ queue: state });
      return this.load(play);
    }
    this.swapUrl(res.url);
    this.loadedKey = entry.key;
    this.counted = false;
    this.audio.src = res.url;
    if (startAt > 0) {
      const seekWhenReady = () => {
        this.audio.currentTime = Math.min(startAt, Math.max(0, (this.audio.duration || startAt) - 1));
      };
      this.audio.addEventListener('loadedmetadata', seekWhenReady, { once: true });
    }
    this.set({ track: res.track });
    this.time = { position: startAt, duration: res.track.duration };
    this.timeListeners.forEach((f) => f());
    void this.updateMediaMetadata(res.track);
    if (play) await this.safePlay();
    this.save(true);
    void this.preloadNext();
  }

  private swapUrl(url: string) {
    if (this.url && this.url !== url) URL.revokeObjectURL(this.url);
    this.url = url;
  }

  private unload() {
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.swapUrl('');
    this.loadedKey = '';
    this.set({ track: null, playing: false });
    this.time = { position: 0, duration: 0 };
    this.timeListeners.forEach((f) => f());
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
    this.save(true);
  }

  private async preloadNext() {
    const q = this.state.queue;
    const peek = Q.next(q, true);
    const entry = peek.stop ? undefined : Q.current(peek.state);
    if (!entry || entry.key === this.loadedKey) return;
    if (this.pre?.key === entry.key) return;
    if (this.pre) URL.revokeObjectURL(this.pre.url);
    this.pre = null;
    const res = await this.resolve(entry.trackId);
    if (!res) return;
    // Queue may have changed meanwhile; only keep if still the upcoming entry.
    const again = Q.next(this.state.queue, true);
    if (!again.stop && Q.current(again.state)?.key === entry.key) this.pre = { key: entry.key, ...res };
    else URL.revokeObjectURL(res.url);
  }

  private async safePlay() {
    try {
      await this.audio.play();
    } catch (e) {
      if ((e as Error).name !== 'AbortError') this.set({ playing: false });
    }
  }

  private advance(auto: boolean) {
    const step = Q.next(this.state.queue, auto);
    const sameEntry = Q.current(step.state)?.key === this.loadedKey;
    this.set({ queue: step.state });
    if (step.stop) {
      void this.load(false);
      return;
    }
    if (sameEntry) {
      this.audio.currentTime = 0;
      this.counted = false;
      void this.safePlay();
      return;
    }
    void this.load(true);
  }

  // ---------- public controls ----------
  playTracks(trackIds: string[], start = 0, opts: { shuffle?: boolean; from?: string } = {}) {
    if (!trackIds.length) return;
    this.set({ queue: Q.playList(this.state.queue, trackIds, start, opts) });
    this.dropPreload();
    void this.load(true);
  }

  /** Safari can show the AirPlay picker for the audio element; other browsers can't choose an output. */
  canPickOutput(): boolean {
    return typeof (this.audio as AirPlayAudio).webkitShowPlaybackTargetPicker === 'function';
  }

  pickOutput() {
    (this.audio as AirPlayAudio).webkitShowPlaybackTargetPicker?.();
  }

  /** True while the audio plays on an AirPlay device rather than this phone. */
  isWireless(): boolean {
    return !!(this.audio as AirPlayAudio).webkitCurrentPlaybackTargetIsWireless;
  }

  toggle() {
    if (this.audio.paused) this.play();
    else this.audio.pause();
  }

  play() {
    if (!Q.current(this.state.queue)) return;
    if (!this.audio.src || this.loadedKey !== Q.current(this.state.queue)?.key) void this.load(true, this.time.position);
    else void this.safePlay();
  }

  pause() {
    this.audio.pause();
  }

  next() {
    this.advance(false);
  }

  prev() {
    if (this.audio.currentTime > 3 || this.state.queue.index === 0 && this.state.queue.repeat === 'off') {
      this.seek(0);
      return;
    }
    this.set({ queue: Q.prev(this.state.queue) });
    this.dropPreload();
    void this.load(!this.audio.paused || this.state.playing);
  }

  seek(t: number) {
    t = Math.max(0, t);
    if (!this.audio.src) {
      // Nothing loaded yet (e.g. paused after relaunch): remember it so Play starts there.
      this.time = { ...this.time, position: t };
      this.timeListeners.forEach((f) => f());
      return;
    }
    if (this.audio.seekable.length === 0 && this.audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
      // The browser can't jump inside this source; reload it starting at the new position.
      this.dropPreload();
      void this.load(!this.audio.paused, t);
      return;
    }
    this.audio.currentTime = t;
    this.onTime();
  }

  jumpTo(i: number) {
    this.set({ queue: Q.jumpTo(this.state.queue, i) });
    this.dropPreload();
    void this.load(true);
  }

  setShuffle(on: boolean) {
    this.set({ queue: Q.setShuffle(this.state.queue, on) });
    this.afterQueueEdit();
  }

  cycleRepeat() {
    this.set({ queue: Q.cycleRepeat(this.state.queue) });
    this.afterQueueEdit();
  }

  playNext(ids: string[]) {
    const wasEmpty = this.state.queue.index < 0;
    this.set({ queue: Q.playNext(this.state.queue, ids) });
    if (wasEmpty) void this.load(true);
    else this.afterQueueEdit();
  }

  addToQueue(ids: string[]) {
    const wasEmpty = this.state.queue.index < 0;
    this.set({ queue: Q.addToQueue(this.state.queue, ids) });
    if (wasEmpty) void this.load(true);
    else this.afterQueueEdit();
  }

  removeAt(i: number) {
    this.set({ queue: Q.removeAt(this.state.queue, i) });
    this.afterQueueEdit();
  }

  move(from: number, to: number) {
    this.set({ queue: Q.move(this.state.queue, from, to) });
    this.afterQueueEdit();
  }

  clearUpcoming() {
    const q = this.state.queue;
    const cur = Q.current(q);
    if (!cur) return;
    this.set({ queue: { ...q, items: [cur], original: [cur], index: 0 } });
    this.afterQueueEdit();
  }

  private afterQueueEdit() {
    this.dropPreload();
    this.save(true);
    void this.preloadNext();
  }

  private dropPreload() {
    if (this.pre) URL.revokeObjectURL(this.pre.url);
    this.pre = null;
  }

  private handleDeleted(ids: Set<string>) {
    const { state, currentRemoved } = Q.removeTracks(this.state.queue, ids);
    const wasPlaying = !this.audio.paused;
    this.set({ queue: state });
    this.dropPreload();
    if (currentRemoved) void this.load(wasPlaying);
    else this.afterQueueEdit();
  }

  // ---------- persistence ----------
  private save(force: boolean) {
    const now = Date.now();
    if (!force && now - this.lastSave < 5000) return;
    this.lastSave = now;
    try {
      const q = this.state.queue;
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ q, position: this.audio.src ? this.audio.currentTime : this.time.position }),
      );
    } catch {
      /* storage unavailable */
    }
  }

  private async restore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const { q, position } = JSON.parse(raw) as { q: Q.QueueState; position: number };
      if (!q?.items?.length) return;
      const existing = new Set((await db.tracks.bulkGet(q.items.map((e) => e.trackId))).filter(Boolean).map((t) => t!.id));
      const missing = new Set(q.items.map((e) => e.trackId).filter((id) => !existing.has(id)));
      const { state } = Q.removeTracks(q, missing);
      this.set({ queue: state });
      await this.load(false, position || 0);
    } catch {
      /* ignore broken saved state */
    }
  }

  // ---------- lock screen / control center ----------
  private setupMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const on = (a: MediaSessionAction, h: MediaSessionActionHandler) => {
      try {
        ms.setActionHandler(a, h);
      } catch {
        /* unsupported action */
      }
    };
    on('play', () => this.play());
    on('pause', () => this.pause());
    on('nexttrack', () => this.next());
    on('previoustrack', () => this.prev());
    on('seekto', (d) => d.seekTime != null && this.seek(d.seekTime));
    // Not setting seekbackward/seekforward: on iOS they would replace the next/previous buttons.
  }

  private async updateMediaMetadata(t: Track) {
    if (!('mediaSession' in navigator)) return;
    let artwork: MediaImage[] = [];
    if (t.coverId) {
      const c = await db.covers.get(t.coverId);
      if (c) {
        if (this.coverUrl) URL.revokeObjectURL(this.coverUrl);
        this.coverUrl = URL.createObjectURL(c.full);
        artwork = [{ src: this.coverUrl, sizes: '1000x1000', type: c.full.type || 'image/jpeg' }];
      }
    }
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist, album: t.album, artwork });
  }

  private updatePositionState() {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    const { position, duration } = this.time;
    if (!duration || position > duration) return;
    try {
      navigator.mediaSession.setPositionState({ duration, position, playbackRate: this.audio.playbackRate || 1 });
    } catch {
      /* ignore */
    }
  }
}

export const player = new Player();
