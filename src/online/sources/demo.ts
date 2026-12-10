// Development-only stand-in source. It "finds" songs for any query and
// synthesizes short tagged WAV files, so the whole pipeline can be exercised
// without the network. Never shipped in production builds.
import type { OnlineResult, OnlineSource } from '../source';

const NOTES = [261.6, 293.7, 329.6, 349.2, 392, 440, 493.9, 523.3];

function hash(s: string) {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

function wav(freq: number, secs: number, tags: Record<string, string>): Blob {
  const enc = new TextEncoder();
  const rate = 8000;
  const n = rate * secs;
  const info: Uint8Array[] = [];
  for (const [id, val] of Object.entries(tags)) {
    let b = enc.encode(`${val}\0`);
    if (b.length % 2) b = new Uint8Array([...b, 0]);
    const h = new Uint8Array(8);
    h.set(enc.encode(id));
    new DataView(h.buffer).setUint32(4, b.length, true);
    info.push(h, b);
  }
  const infoLen = 4 + info.reduce((a, x) => a + x.length, 0);
  const list = new Uint8Array(8 + infoLen);
  list.set(enc.encode('LIST'));
  new DataView(list.buffer).setUint32(4, infoLen, true);
  list.set(enc.encode('INFO'), 8);
  let o = 12;
  for (const x of info) {
    list.set(x, o);
    o += x.length;
  }
  const data = new Int16Array(n);
  for (let i = 0; i < n; i++) data[i] = Math.sin((2 * Math.PI * freq * i) / rate) * 6000 * Math.min(1, (n - i) / 800);
  const hdr = new ArrayBuffer(44);
  const v = new DataView(hdr);
  const w = (p: number, s: string) => new Uint8Array(hdr).set(enc.encode(s), p);
  w(0, 'RIFF');
  v.setUint32(4, 36 + list.length + data.byteLength, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, data.byteLength, true);
  // fmt chunk, then LIST, then data
  return new Blob([hdr.slice(0, 36), list, hdr.slice(36), data.buffer], { type: 'audio/wav' });
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(t);
      rej(new DOMException('Aborted', 'AbortError'));
    });
  });

export const demoSource: OnlineSource = {
  id: 'demo',
  name: 'Demo (dev only)',
  async search(query, signal) {
    await sleep(300, signal);
    const q = query.trim();
    if (!q) return [];
    const word = q[0].toUpperCase() + q.slice(1);
    return Array.from({ length: 6 }, (_, i): OnlineResult => ({
      id: `${q.toLowerCase()}-${i}`,
      title: `${word} ${['Sunrise', 'Drive', 'Echoes', 'Lullaby', 'Pulse', 'Horizon'][i]}`,
      artist: i % 2 ? 'Demo Duo' : 'The Demo Band',
      album: `${word} Sessions`,
      duration: 5,
      data: { freq: NOTES[(hash(q) + i) % NOTES.length] },
    }));
  },
  async download(result, onProgress, signal) {
    for (let p = 1; p <= 5; p++) {
      await sleep(150, signal);
      onProgress(p / 5);
    }
    if (result.title.toLowerCase().includes('fail')) throw new Error('Demo failure');
    const freq = (result.data as { freq: number }).freq;
    return {
      blob: wav(freq, result.duration ?? 5, { INAM: result.title, IART: result.artist, IPRD: result.album ?? '' }),
      ext: 'wav',
    };
  },
};
