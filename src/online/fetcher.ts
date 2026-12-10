// HTTP helpers for sources. Optionally routes requests through a CORS proxy,
// because a web app can only read another site's responses if that site allows it.

const PROXY_KEY = 'o-o:proxy';

export function getProxy(): string {
  try {
    return localStorage.getItem(PROXY_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setProxy(url: string) {
  try {
    if (url.trim()) localStorage.setItem(PROXY_KEY, url.trim());
    else localStorage.removeItem(PROXY_KEY);
  } catch {
    /* ignore */
  }
}

/** Proxy convention: GET {proxy}?url={encoded target}. */
export function proxied(url: string, proxy = getProxy()): string {
  if (!proxy) return url;
  const sep = proxy.includes('?') ? '&' : '?';
  return `${proxy}${sep}url=${encodeURIComponent(url)}`;
}

export class FetchError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
  }
}

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(proxied(url), init);
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new FetchError(
      navigator.onLine
        ? 'Could not reach the site (it may block apps like this one — a proxy can be set in Settings)'
        : 'You are offline',
    );
  }
  if (!res.ok) throw new FetchError(`Site answered ${res.status}`, res.status);
  return res;
}

export async function getText(url: string, signal: AbortSignal): Promise<string> {
  return (await request(url, { signal })).text();
}


export async function getJson<T>(
  url: string,
  signal: AbortSignal
): Promise<T> {
  const response = await request(url, {
    signal,
    headers: {
      Accept: 'application/json',
    },
  });

  const body = await response.text();

  try {
    return JSON.parse(body) as T;
  } catch {
    const contentType =
      response.headers.get('content-type') || 'unknown';

    const preview = body
      .replace(/\s+/g, ' ')
      .slice(0, 180);

    throw new FetchError(
      `Monochrome returned invalid JSON. ` +
      `Content-Type: ${contentType}. ` +
      `Response: ${preview}`
    );
  }
}


/** Download with progress. */
export async function getBlob(url: string, onProgress: (f: number) => void, signal: AbortSignal): Promise<Blob> {
  const res = await request(url, { signal });
  const total = Number(res.headers.get('content-length')) || 0;
  const type = res.headers.get('content-type') ?? '';
  if (!res.body) return res.blob();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.byteLength;
    if (total) onProgress(Math.min(1, got / total));
  }
  onProgress(1);
  return new Blob(chunks as BlobPart[], { type });
}
