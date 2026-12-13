// The playback engine, driven by the pure queue model.
//
// Two <audio> elements take turns: the active one plays, the standby one holds the next song,
// already loaded, so it can start the moment the current one ends (gapless) or overlap it (crossfade).
// If iOS ever refuses to start the standby element, the song is loaded into the element that was
// playing instead — the original one-element behaviour.
//
// Web Audio is used only when crossfade or "Even out volume" is on: it is the only way to change
// volume on iOS (audio.volume is read-only there). Once created, the graph stays until the app reloads.
//
// The next track's file is resolved ahead of time so the switch on "ended" happens synchronously —
// iOS may refuse to start audio in the background if we await storage first.
import { db } from '../lib/db';
import { tr } from '../ui/look';
import { getAudio } from '../lib/audioStore';
import { fixDuration, onTracksDeleted, recordPlay } from '../lib/actions';
import { dbToGain, gainFor, measureLoudness } from '../lib/loudness';
import { formatTime, mimeFor } from '../lib/text';
import type { Track } from '../lib/library';
import { getPlayback, needsWebAudio, subscribePlayback } from './settings';
import * as Q from './queue';

export type Sleep = { mode: 'time'; at: number } | { mode: 'track' } | null;

export interface PlayerState {
  queue: Q.QueueState;
  playing: boolean;
  track: Track | null;
  /** Sleep timer: pause at a time, or when the current song ends. */
  sleep: Sleep;
}

export interface TimeState {
  position: number;
  duration: number;
}

const STORAGE_KEY = 'o-o:player';
/** Songs at least this long (mixes, live sets, audiobooks) remember where you stopped. */
const LONG_TRACK = 20 * 60;
const RESUME_KEY = 'o-o:resume';
/** Loudness is measured by decoding the whole song; skip very long ones to spare memory. */
const MAX_MEASURE = 15 * 60;
const SLEEP_FADE = 6;

type Listener = () => void;
type Loaded = { key: string; url: string; track: Track };

interface Graph {
  ctx: AudioContext;
  /** Per element: loudness correction, then the crossfade/sleep fade. */
  norm: GainNode[];
  fade: GainNode[];
}

class Player {
  private els: HTMLAudioElement[];
  private active = 0;
  /** Blob URL each element is playing, so URLs are revoked only when nothing uses them. */
  private urls = ['', ''];
  /** Track id on each element, for loudness updates. */
  private elTrack = ['', ''];
  /** Elements iOS has let play at least once. */
  private unlocked = [false, false];
  private standbyKey = '';
  private graph: Graph | null = null;
  /** The element still fading out after a crossfade. */
  private fading: { index: number; timer: ReturnType<typeof setTimeout> } | null = null;
  private xfStarting = false;
  private xfBlockedKey = '';
  private sleepTimer: ReturnType<typeof setInterval> | null = null;
  private sleepFadeUntil = 0;

  private state: PlayerState = { queue: Q.emptyQueue, playing: false, track: null, sleep: null };
  private time: TimeState = { position: 0, duration: 0 };
  private listeners = new Set<Listener>();
  private timeListeners = new Set<Listener>();
  private loadedKey = '';
  private pre: Loaded | null = null;
  private counted = false;
  private loadSeq = 0;
  private lastSave = 0;
  private coverUrl = '';
  private measuring = new Set<string>();
  private measureChain: Promise<void> = Promise.resolve();
  onError: (msg: string) => void = () => {};
  onNotice: (msg: string) => void = () => {};

  private get audio(): HTMLAudioElement {
    return this.els[this.active];
  }

  constructor() {
    this.els = [0, 1].map(() => {
      const el = document.createElement('audio');
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      document.body.appendChild(el);
      return el;
    });
    this.els.forEach((el, i) => this.wire(el, i));
    document.addEventListener('visibilitychange', () => {
      this.save(true);
      if (document.visibilityState === 'visible') this.wakeGraph();
    });
    window.addEventListener('pagehide', () => this.save(true));

    onTracksDeleted((ids) => this.handleDeleted(ids));
    subscribePlayback(() => this.onSettings());
    this.setupMediaSession();
    void this.restore();
  }

  private wire(el: HTMLAudioElement, i: number) {
    const isActive = () => el === this.audio;
    el.addEventListener('play', () => {
      if (!isActive()) return;
      this.set({ playing: true });
      this.setSessionState('playing');
    });
    el.addEventListener('pause', () => {
      if (!isActive()) return;
      this.set({ playing: false });
      this.setSessionState('paused');
      this.save(true);
    });
    el.addEventListener('ended', () => {
      if (this.fading?.index === i) return this.finishFade();
      if (isActive()) this.advance(true);
    });
    el.addEventListener('timeupdate', () => isActive() && this.onTime());
    el.addEventListener('durationchange', () => isActive() && this.onTime());
    el.addEventListener('loadedmetadata', () => {
      const t = this.state.track;
      if (!isActive() || !t) return;
      if (Number.isFinite(el.duration) && Math.abs(t.duration - el.duration) > 1) void fixDuration(t.id, el.duration);
    });
    el.addEventListener('error', () => {
      if (!el.getAttribute('src')) return;
      if (!isActive()) {
        // The standby copy failed to load: forget it; the song will load the ordinary way.
        if (this.fading?.index !== i) this.clearEl(i);
        this.standbyKey = '';
        return;
      }
      this.onError(tr(`Can't play "${this.state.track?.title ?? 'track'}"`, `无法播放“${this.state.track?.title ?? '这首歌'}”`));
      if (this.state.playing || !el.paused) this.advance(false);
    });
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
  private notifyTime() {
    this.timeListeners.forEach((f) => f());
  }
  private onTime() {
    const d = this.audio.duration;
    this.time = {
      position: this.audio.currentTime,
      duration: Number.isFinite(d) && d > 0 ? d : this.state.track?.duration ?? 0,
    };
    this.notifyTime();
    if (!this.counted && this.state.track && (this.time.position >= 30 || (this.time.duration > 0 && this.time.position >= this.time.duration * 0.9))) {
      this.counted = true;
      void recordPlay(this.state.track.id);
    }
    this.save(false);
    this.updatePositionState();
    this.checkSleep();
    this.maybeCrossfade();
  }

  // ---------- elements ----------
  private release(url: string) {
    if (url && !this.urls.includes(url) && this.pre?.url !== url) URL.revokeObjectURL(url);
  }

  private setSrc(i: number, url: string, trackId: string) {
    const old = this.urls[i];
    this.urls[i] = url;
    this.elTrack[i] = trackId;
    this.els[i].src = url;
    this.release(old);
  }

  private clearEl(i: number) {
    const el = this.els[i];
    el.pause();
    if (el.getAttribute('src')) {
      el.removeAttribute('src');
      el.load();
    }
    const old = this.urls[i];
    this.urls[i] = '';
    this.elTrack[i] = '';
    this.release(old);
    this.setFade(i, 1);
  }

  /** Put the preloaded next song into the standby element. */
  private attachStandby() {
    const p = this.pre;
    if (!p || getPlayback().transition === 'plain' || this.fading || this.standbyKey === p.key) return;
    const sb = 1 - this.active;
    this.setSrc(sb, p.url, p.track.id);
    this.standbyKey = p.key;
    this.setFade(sb, 1);
    this.applyNorm(sb, p.track, false);
  }

  private dropStandby() {
    if (!this.standbyKey) return;
    this.standbyKey = '';
    if (!this.fading) this.clearEl(1 - this.active);
  }

  /**
   * iOS lets an audio element start on its own (e.g. when a song ends on the lock screen) only after
   * it has played once from a tap. Called from taps: give the standby element that first play, muted.
   */
  private unlockStandby() {
    if (getPlayback().transition === 'plain') return;
    const i = 1 - this.active;
    if (this.unlocked[i] || this.fading) return;
    const el = this.els[i];
    const hadSrc = !!el.getAttribute('src');
    if (!hadSrc) el.src = silentUrl();
    el.muted = true;
    el.play().then(
      () => {
        this.unlocked[i] = true;
        el.pause();
        el.muted = false;
        if (hadSrc) el.currentTime = 0;
        else if (this.els[i].src === silentUrl()) {
          el.removeAttribute('src');
          el.load();
          this.attachStandby();
        }
      },
      () => {
        el.muted = false;
      },
    );
  }

  // ---------- Web Audio (crossfade, loudness) ----------
  private ensureGraph() {
    if (this.graph || !needsWebAudio(getPlayback())) return;
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx({ latencyHint: 'playback' });
      const norm: GainNode[] = [];
      const fade: GainNode[] = [];
      for (const el of this.els) {
        const src = ctx.createMediaElementSource(el);
        const n = ctx.createGain();
        const f = ctx.createGain();
        src.connect(n).connect(f).connect(ctx.destination);
        norm.push(n);
        fade.push(f);
      }
      ctx.addEventListener('statechange', () => {
        if (ctx.state !== 'running' && !this.audio.paused) void ctx.resume().catch(() => {});
      });
      this.graph = { ctx, norm, fade };
      this.els.forEach((_, i) => {
        const t = this.elTrack[i] ? (i === this.active ? this.state.track : this.pre?.track) : null;
        if (t) this.applyNorm(i, t, false);
      });
    } catch {
      this.graph = null;
    }
  }

  private wakeGraph() {
    const c = this.graph?.ctx;
    if (c && c.state !== 'running') void c.resume().catch(() => {});
  }

  private setFade(i: number, v: number) {
    const g = this.graph;
    if (!g) return;
    const p = g.fade[i].gain;
    p.cancelScheduledValues(0);
    p.setValueAtTime(v, g.ctx.currentTime);
  }

  /** Set an element's loudness correction for its song; measure the song first if needed. */
  private applyNorm(i: number, t: Track, smooth: boolean) {
    const g = this.graph;
    if (!g) return;
    const s = getPlayback();
    const v = s.normalize && t.loudness != null ? dbToGain(gainFor({ lufs: t.loudness, peak: t.peak ?? 1 })) : 1;
    const p = g.norm[i].gain;
    p.cancelScheduledValues(0);
    if (smooth) p.setTargetAtTime(v, g.ctx.currentTime, 0.4);
    else p.setValueAtTime(v, g.ctx.currentTime);
    if (s.normalize && t.loudness == null && this.urls[i]) this.measure(t, this.urls[i]);
  }

  /** Measure a song's loudness in the background, save it, and apply it if the song is loaded. */
  private measure(t: Track, url: string) {
    if (this.measuring.has(t.id) || (t.duration && t.duration > MAX_MEASURE)) return;
    this.measuring.add(t.id);
    // Read the bytes now, while the URL is surely alive; decode one song at a time.
    const bytes = fetch(url).then((r) => r.arrayBuffer());
    this.measureChain = this.measureChain.then(async () => {
      try {
        const ctx = this.graph?.ctx;
        if (!ctx) return;
        const audio = await ctx.decodeAudioData(await bytes);
        const chans = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c));
        const l = measureLoudness(chans, audio.sampleRate);
        if (!l) return;
        await db.tracks.update(t.id, { loudness: l.lufs, peak: l.peak });
        const upd = { ...t, loudness: l.lufs, peak: l.peak };
        if (this.state.track?.id === t.id) this.set({ track: upd });
        if (this.pre?.track.id === t.id) this.pre = { ...this.pre, track: upd };
        this.elTrack.forEach((id, i) => id === t.id && this.applyNorm(i, upd, true));
      } catch {
        /* undecodable here: play it as it is */
      } finally {
        this.measuring.delete(t.id);
      }
    });
  }

  private onSettings() {
    const s = getPlayback();
    if (s.transition === 'plain') this.dropStandby();
    else this.attachStandby();
    if (needsWebAudio(s)) this.ensureGraph();
    if (this.graph) {
      if (this.state.track && this.elTrack[this.active] === this.state.track.id) this.applyNorm(this.active, this.state.track, true);
      if (this.pre && this.standbyKey === this.pre.key) this.applyNorm(1 - this.active, this.pre.track, true);
    }
  }

  // ---------- crossfade ----------
  private maybeCrossfade() {
    const s = getPlayback();
    const g = this.graph;
    if (s.transition !== 'crossfade' || !g || this.fading || this.xfStarting || this.audio.paused) return;
    if (this.state.sleep || this.xfBlockedKey === this.loadedKey) return;
    const { position, duration } = this.time;
    if (!duration || duration < 30) return;
    const len = Math.min(s.crossfade, duration / 4);
    if (duration - position > len) return;
    const p = this.pre;
    if (!p || this.standbyKey !== p.key) return;
    const step = Q.next(this.state.queue, true);
    if (step.stop || Q.current(step.state)?.key !== p.key) return;
    void this.startCrossfade(p, step.state, Math.max(0.5, duration - position));
  }

  private async startCrossfade(p: Loaded, queue: Q.QueueState, len: number) {
    const g = this.graph!;
    const oldI = this.active;
    const newI = 1 - oldI;
    const fromKey = this.loadedKey;
    this.xfStarting = true;
    this.setFade(newI, 0);
    let ok = false;
    try {
      await this.els[newI].play();
      ok = true;
      this.unlocked[newI] = true;
    } catch {
      /* not allowed: let the song end and switch the ordinary way */
    }
    this.xfStarting = false;
    if (!ok || this.loadedKey !== fromKey || this.pre !== p) {
      this.els[newI].pause();
      this.setFade(newI, 1);
      if (!ok) this.xfBlockedKey = fromKey;
      return;
    }
    // Equal-power curves keep the overall level steady through the overlap.
    const now = g.ctx.currentTime;
    const steps = 32;
    const up = new Float32Array(steps);
    const down = new Float32Array(steps);
    for (let k = 0; k < steps; k++) {
      const x = k / (steps - 1);
      up[k] = Math.sin((x * Math.PI) / 2);
      down[k] = Math.cos((x * Math.PI) / 2);
    }
    g.fade[newI].gain.cancelScheduledValues(0);
    g.fade[newI].gain.setValueCurveAtTime(up, now, len);
    g.fade[oldI].gain.cancelScheduledValues(0);
    g.fade[oldI].gain.setValueCurveAtTime(down, now, len);

    this.pre = null;
    this.standbyKey = '';
    this.active = newI;
    this.fading = { index: oldI, timer: setTimeout(() => this.finishFade(), (len + 1) * 1000) };
    this.forgetResume(this.elTrack[oldI]);
    this.set({ queue, playing: true });
    this.commit(p.key, p.track, 0);
    this.save(true);
    void this.preloadNext();
  }

  private finishFade() {
    const f = this.fading;
    if (!f) return;
    clearTimeout(f.timer);
    this.fading = null;
    this.clearEl(f.index);
    this.attachStandby();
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

  /** Load the queue's current entry. Uses the preloaded file (and standby element) when it matches. */
  private async load(play: boolean, startAt = 0): Promise<void> {
    const entry = Q.current(this.state.queue);
    const seq = ++this.loadSeq;
    this.finishFade();
    if (!entry) {
      this.unload();
      return;
    }
    let res: Loaded | null;
    let fromStandby = false;
    if (this.pre && this.pre.key === entry.key) {
      res = this.pre;
      fromStandby = this.standbyKey === entry.key;
      this.pre = null;
    } else {
      const r = await this.resolve(entry.trackId);
      if (seq !== this.loadSeq) {
        if (r) URL.revokeObjectURL(r.url);
        return;
      }
      res = r && { key: entry.key, ...r };
    }
    if (!res) {
      this.onError(tr('Song file is missing — skipping', '歌曲文件不见了，已跳过'));
      // Drop the broken entry and load whatever comes next (terminates: the queue shrinks).
      const { state } = Q.removeTracks(this.state.queue, new Set([entry.trackId]));
      this.set({ queue: state });
      return this.load(play);
    }
    if (!startAt) startAt = this.resumePoint(res.track);

    const prev = this.active;
    this.standbyKey = '';
    if (fromStandby) {
      this.active = 1 - prev;
      this.clearEl(prev);
    } else {
      this.clearEl(1 - prev);
      this.setSrc(prev, res.url, res.track.id);
    }
    this.setFade(this.active, 1);
    this.applyNorm(this.active, res.track, false);
    if (startAt > 0) this.seekWhenReady(this.audio, startAt);
    this.commit(entry.key, res.track, startAt);
    if (play) {
      const ok = await this.safePlay();
      if (!ok && fromStandby && seq === this.loadSeq) {
        // iOS wouldn't start the standby element: play the song in the element that was playing.
        this.active = prev;
        this.setSrc(prev, res.url, res.track.id);
        this.clearEl(1 - prev);
        this.applyNorm(prev, res.track, false);
        if (startAt > 0) this.seekWhenReady(this.audio, startAt);
        await this.safePlay();
      }
    }
    this.save(true);
    void this.preloadNext();
  }

  private seekWhenReady(el: HTMLAudioElement, t: number) {
    const go = () => {
      el.currentTime = Math.min(t, Math.max(0, (el.duration || t) - 1));
    };
    if (el.readyState >= HTMLMediaElement.HAVE_METADATA) go();
    else el.addEventListener('loadedmetadata', go, { once: true });
  }

  /** The newly current song is on the active element: tell everyone. */
  private commit(key: string, track: Track, startAt: number) {
    this.loadedKey = key;
    this.counted = false;
    this.xfBlockedKey = '';
    this.set({ track });
    this.time = { position: startAt, duration: track.duration };
    this.notifyTime();
    void this.updateMediaMetadata(track);
    if (startAt > 0 && track.duration >= LONG_TRACK) {
      this.onNotice(tr(`Resuming at ${formatTime(startAt)}`, `从 ${formatTime(startAt)} 接着播放`));
    }
  }

  private unload() {
    this.finishFade();
    this.clearEl(0);
    this.clearEl(1);
    this.dropPreload();
    this.loadedKey = '';
    this.set({ track: null, playing: false });
    this.time = { position: 0, duration: 0 };
    this.notifyTime();
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
    this.save(true);
  }

  private async preloadNext() {
    const q = this.state.queue;
    const peek = Q.next(q, true);
    const entry = peek.stop ? undefined : Q.current(peek.state);
    if (!entry || entry.key === this.loadedKey) return;
    if (this.pre?.key === entry.key) return this.attachStandby();
    this.dropPreload();
    const res = await this.resolve(entry.trackId);
    if (!res) return;
    // Queue may have changed meanwhile; only keep if still the upcoming entry.
    const again = Q.next(this.state.queue, true);
    if (!again.stop && Q.current(again.state)?.key === entry.key && !this.pre) {
      this.pre = { key: entry.key, ...res };
      this.attachStandby();
    } else URL.revokeObjectURL(res.url);
  }

  private dropPreload() {
    this.dropStandby();
    const p = this.pre;
    this.pre = null;
    if (p) this.release(p.url);
  }

  /** Start the active element. False when the browser refused (not when a newer load interrupted). */
  private async safePlay(): Promise<boolean> {
    this.wakeGraph();
    try {
      await this.audio.play();
      this.unlocked[this.active] = true;
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return true;
      this.set({ playing: false });
      return false;
    }
  }

  private advance(auto: boolean) {
    const sleepNow = auto && this.state.sleep?.mode === 'track';
    if (auto) this.forgetResume(this.state.track?.id);
    const step = Q.next(this.state.queue, auto);
    const sameEntry = Q.current(step.state)?.key === this.loadedKey;
    this.set({ queue: step.state });
    if (sleepNow) this.setSleep(null);
    if (step.stop) {
      void this.load(false);
      return;
    }
    if (sameEntry) {
      this.audio.currentTime = 0;
      this.counted = false;
      if (!sleepNow) void this.safePlay();
      return;
    }
    void this.load(!sleepNow);
  }

  // ---------- public controls (called from taps, so they also unlock audio) ----------
  private fromTap() {
    this.ensureGraph();
    this.wakeGraph();
    this.unlockStandby();
  }

  playTracks(trackIds: string[], start = 0, opts: { shuffle?: boolean } = {}) {
    if (!trackIds.length) return;
    this.fromTap();
    this.set({ queue: Q.playList(this.state.queue, trackIds, start, opts) });
    this.dropPreload();
    void this.load(true);
  }

  toggle() {
    if (this.audio.paused) this.play();
    else this.pause();
  }

  play() {
    if (!Q.current(this.state.queue)) return;
    this.fromTap();
    if (this.sleepFadeUntil) this.setSleep(null); // playing again during the sleep fade-out cancels it
    if (!this.audio.getAttribute('src') || this.loadedKey !== Q.current(this.state.queue)?.key) void this.load(true, this.time.position);
    else void this.safePlay();
  }

  pause() {
    this.finishFade();
    this.audio.pause();
  }

  next() {
    this.fromTap();
    this.advance(false);
  }

  prev() {
    this.fromTap();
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
    if (!this.audio.getAttribute('src')) {
      // Nothing loaded yet (e.g. paused after relaunch): remember it so Play starts there.
      this.time = { ...this.time, position: t };
      this.notifyTime();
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
    this.fromTap();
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
    // Keep the standby song if it is still the one that plays next.
    const peek = Q.next(this.state.queue, true);
    const nextKey = peek.stop ? '' : Q.current(peek.state)?.key;
    if (this.pre && this.pre.key !== nextKey) this.dropPreload();
    this.save(true);
    void this.preloadNext();
  }

  private handleDeleted(ids: Set<string>) {
    const { state, currentRemoved } = Q.removeTracks(this.state.queue, ids);
    const wasPlaying = !this.audio.paused;
    this.set({ queue: state });
    this.dropPreload();
    if (currentRemoved) void this.load(wasPlaying);
    else this.afterQueueEdit();
  }

  // ---------- sleep timer ----------
  /** Pause after `minutes`, at the end of the current song ('track'), or cancel (null). */
  setSleep(when: number | 'track' | null) {
    if (this.sleepTimer) clearInterval(this.sleepTimer);
    this.sleepTimer = null;
    this.endSleepFade();
    if (when === null) {
      this.set({ sleep: null });
      return;
    }
    if (when === 'track') {
      this.set({ sleep: { mode: 'track' } });
      return;
    }
    this.set({ sleep: { mode: 'time', at: Date.now() + when * 60_000 } });
    // Checked on every time update too, since timers may be slowed while the phone is locked.
    this.sleepTimer = setInterval(() => this.checkSleep(), 1000);
  }

  private checkSleep() {
    const s = this.state.sleep;
    const now = Date.now();
    if (this.sleepFadeUntil) {
      if (now >= this.sleepFadeUntil) {
        this.audio.pause();
        this.setSleep(null);
      }
      return;
    }
    if (s?.mode !== 'time' || now < s.at) return;
    if (this.audio.paused) return this.setSleep(null);
    if (this.graph) {
      // Fade out gently, then pause.
      const g = this.graph;
      const p = g.fade[this.active].gain;
      p.cancelScheduledValues(0);
      p.setValueAtTime(p.value, g.ctx.currentTime);
      p.linearRampToValueAtTime(0, g.ctx.currentTime + SLEEP_FADE);
      this.sleepFadeUntil = now + SLEEP_FADE * 1000;
    } else {
      this.audio.pause();
      this.setSleep(null);
    }
  }

  private endSleepFade() {
    if (!this.sleepFadeUntil) return;
    this.sleepFadeUntil = 0;
    this.setFade(this.active, 1);
  }

  // ---------- resume points for long songs ----------
  private readResume(): Record<string, number> {
    try {
      return JSON.parse(localStorage.getItem(RESUME_KEY) ?? '{}') as Record<string, number>;
    } catch {
      return {};
    }
  }

  private writeResume(m: Record<string, number>) {
    try {
      const ids = Object.keys(m);
      // Keep the 50 most recent.
      for (const id of ids.slice(0, Math.max(0, ids.length - 50))) delete m[id];
      localStorage.setItem(RESUME_KEY, JSON.stringify(m));
    } catch {
      /* ignore */
    }
  }

  private resumePoint(t: Track): number {
    if (t.duration < LONG_TRACK) return 0;
    const pos = this.readResume()[t.id] ?? 0;
    return pos > 30 && pos < t.duration - 30 ? pos : 0;
  }

  private rememberResume() {
    const t = this.state.track;
    if (!t || this.time.duration < LONG_TRACK || !this.audio.getAttribute('src')) return;
    const m = this.readResume();
    const pos = this.audio.currentTime;
    delete m[t.id];
    if (pos > 30 && pos < this.time.duration - 30) m[t.id] = pos;
    this.writeResume(m);
  }

  private forgetResume(id: string | undefined) {
    if (!id) return;
    const m = this.readResume();
    if (id in m) {
      delete m[id];
      this.writeResume(m);
    }
  }

  // ---------- persistence ----------
  private save(force: boolean) {
    const now = Date.now();
    if (!force && now - this.lastSave < 5000) return;
    this.lastSave = now;
    this.rememberResume();
    try {
      const q = this.state.queue;
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ q, position: this.audio.getAttribute('src') ? this.audio.currentTime : this.time.position }),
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

  /** Say so explicitly, so the standby element's muted unlock play never shows on the lock screen. */
  private setSessionState(s: MediaSessionPlaybackState) {
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = s;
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

/** A tenth of a second of silence, used to unlock the standby element. */
let silent = '';
function silentUrl(): string {
  if (silent) return silent;
  const rate = 8000;
  const n = rate / 10;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, rate, true);
  v.setUint32(28, rate, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true); // 8-bit
  str(36, 'data');
  v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128); // 8-bit silence is the midpoint
  silent = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return silent;
}

export const player = new Player();
