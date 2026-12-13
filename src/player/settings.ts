// Playback preferences, kept on this phone (localStorage), with a tiny subscribe API for React.
import { useSyncExternalStore } from 'react';

/**
 * How one song hands over to the next.
 * - plain: one audio element, the next song starts after the last one ends (the original behaviour)
 * - gapless: the next song waits ready in a second audio element and starts the moment the last one ends
 * - crossfade: the songs overlap and fade, over `crossfade` seconds (needs Web Audio)
 */
export type Transition = 'plain' | 'gapless' | 'crossfade';

export interface PlaybackSettings {
  transition: Transition;
  crossfade: number;
  /** Bring every song to the same loudness (needs Web Audio). */
  normalize: boolean;
}

export const CROSSFADE_CHOICES = [3, 6, 10];

const KEY = 'o-o:playback';
const DEFAULTS: PlaybackSettings = { transition: 'gapless', crossfade: 6, normalize: false };
const listeners = new Set<() => void>();
let current: PlaybackSettings = read();

function read(): PlaybackSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<PlaybackSettings>;
    return {
      transition: raw.transition === 'plain' || raw.transition === 'crossfade' ? raw.transition : DEFAULTS.transition,
      crossfade: CROSSFADE_CHOICES.includes(raw.crossfade ?? 0) ? raw.crossfade! : DEFAULTS.crossfade,
      normalize: raw.normalize === true,
    };
  } catch {
    return DEFAULTS;
  }
}

export function getPlayback(): PlaybackSettings {
  return current;
}

export function setPlayback(p: Partial<PlaybackSettings>) {
  current = { ...current, ...p };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode: keep for this session */
  }
  listeners.forEach((l) => l());
}

export function subscribePlayback(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function usePlayback(): PlaybackSettings {
  return useSyncExternalStore(subscribePlayback, () => current);
}

/** Whether these settings route sound through Web Audio. */
export function needsWebAudio(p: PlaybackSettings): boolean {
  return p.normalize || p.transition === 'crossfade';
}
