// Which look the app wears: "paper" (京华老宋体, ivory paper and receipts) or "classic" (the original dark UI).
// Stored on this phone only; switching is instant and can be done any time in Settings.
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

const THEME_COLOR: Record<Look, string> = { paper: '#FFFEF8', classic: '#0b0b0d' };

/** Put the look on <html> so CSS can follow it, and load the font it needs. */
export function applyLook() {
  const root = document.documentElement;
  root.dataset.look = current;
  root.lang = current === 'paper' ? 'zh-Hans' : 'en';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[current]);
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
