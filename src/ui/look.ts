// Which look the app wears: "paper" (京华老宋体 on light paper, receipts for the player) or "classic"
// (the original dark UI), and which palette Paper uses. Stored on this phone only; switching is instant.
import { useSyncExternalStore } from 'react';

export type Look = 'paper' | 'classic';

const KEY = 'o-o:look';
const listeners = new Set<() => void>();
let current: Look = read();

function read(): Look {
  try {
    return localStorage.getItem(KEY) === 'classic' ? 'classic' : 'paper';
  } catch {
    return 'paper';
  }
}

export function getLook(): Look {
  return current;
}

export function setLook(look: Look) {
  current = look;
  try {
    localStorage.setItem(KEY, look);
  } catch {
    /* private mode: still switch for this session */
  }
  applyLook();
  listeners.forEach((l) => l());
}

export function useLook(): Look {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

export type Palette = 'graphite' | 'slate' | 'sage';
export const PALETTES: { id: Palette; name: string; blurb: string; page: string; ink: string; accent: string }[] = [
  { id: 'graphite', name: 'Graphite', blurb: 'Pure greys, no colour at all.', page: '#FAFAFA', ink: '#3A3A3A', accent: '#3A3A3A' },
  { id: 'slate', name: 'Slate', blurb: "Cool greys with a soft grey-blue accent for what's playing, liked and active.", page: '#F8F9FA', ink: '#383E44', accent: '#4A6680' },
  { id: 'sage', name: 'Sage', blurb: "Greys with a soft grey-green accent for what's playing, liked and active.", page: '#F8F9F8', ink: '#363C39', accent: '#55705F' },
];

const PALETTE_KEY = 'o-o:palette';
let palette: Palette = readPalette();

function readPalette(): Palette {
  try {
    const v = localStorage.getItem(PALETTE_KEY);
    return v === 'graphite' || v === 'slate' ? v : 'sage';
  } catch {
    return 'sage';
  }
}

export function setPalette(p: Palette) {
  palette = p;
  try {
    localStorage.setItem(PALETTE_KEY, p);
  } catch {
    /* private mode: still switch for this session */
  }
  applyLook();
  listeners.forEach((l) => l());
}

export function usePalette(): Palette {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => palette,
  );
}

const CLASSIC_THEME = '#0b0b0d';

/**
 * Interface text. Both looks are in English now; the Chinese strings are kept beside each English one
 * so a Chinese interface can come back without hunting for them.
 */
export function tr(en: string, _zh: string): string {
  return en;
}

/** Album/artist names as shown (the placeholders for missing tags read the same in both looks). */
export function disp(name: string): string {
  return name;
}

/** Put the look on <html> so CSS can follow it, and load the font it needs. */
export function applyLook() {
  const root = document.documentElement;
  root.dataset.look = current;
  root.dataset.palette = palette;
  root.lang = 'en';
  const theme = current === 'paper' ? PALETTES.find((p) => p.id === palette)!.page : CLASSIC_THEME;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme);
  if (current === 'paper') loadPaperFont();
}

let fontLinked = false;
function loadPaperFont() {
  if (fontLinked) return;
  fontLinked = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `${import.meta.env.BASE_URL}fonts/kinghwa/kinghwa.css`;
  document.head.appendChild(link);
  link.addEventListener('load', () => void cacheWholeFont(link.href));
}

/**
 * The browser fetches only the font pieces a page uses. To keep every character available offline,
 * fetch the rest once in the background; the service worker keeps them (see vite.config.ts).
 */
async function cacheWholeFont(cssUrl: string) {
  const DONE = 'o-o:fontCached';
  try {
    // Without a controlling service worker nothing would be kept, so wait for a later launch.
    if (localStorage.getItem(DONE) === '1' || !navigator.onLine || !navigator.serviceWorker?.controller) return;
    const css = await (await fetch(cssUrl)).text();
    const urls = [...css.matchAll(/url\("\.\/([^"]+)"\)/g)].map((m) => new URL(m[1], cssUrl).href);
    for (const u of urls) {
      const r = await fetch(u);
      if (!r.ok) return;
      await r.arrayBuffer();
    }
    localStorage.setItem(DONE, '1');
  } catch {
    /* try again next launch */
  }
}
