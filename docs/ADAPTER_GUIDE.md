# Writing a source adapter

An adapter teaches o-o how to search one website and download songs from it. It's one file. The download queue, importer and UI already exist; you only describe the site.

## 1. Look at the site (10 min)

Open the site in a desktop browser, open DevTools → **Network**, then search for a song and click download. Write down:

| Question | Where to look |
|---|---|
| What URL does the search call? | Network tab while searching (filter **Fetch/XHR**). If nothing shows up, the results arrive in the HTML page itself. |
| Is the answer JSON or HTML? | Click the request → **Response** tab. |
| Which fields hold the title, artist, album, cover and duration? | The JSON keys, or the CSS classes in the HTML. |
| Where is the audio file URL? | The request made when you click download. It's either already in the search results or on the song's own page. |
| What format are the files? | The download's URL or `Content-Type` (mp3, m4a…). |

That gives you one of three cases:
- **A, JSON API:** easiest.
- **B, HTML search page:** parse it with `DOMParser`.
- **C, link on the song page:** `download()` makes one extra request to find the real link.

## 2. Check whether the site allows other apps to read it (CORS)

Run `npm run dev` and open `http://localhost:5173/o-o/`. In the DevTools console, run:

```js
await fetch('https://SITE/the/search/url?q=test').then(r => r.status)
```

- **You get a number (200):** no proxy needed.
- **You get a CORS error:** you need the proxy from step 6. Steps 3–5 stay the same either way.

## 3. Write the adapter

Create `src/online/sources/mysite.ts`. Keep **parsing** separate from **fetching**, so it can be tested without the network:

```ts
import { getBlob, getJson, getText } from '../fetcher';
import type { OnlineResult, OnlineSource } from '../source';

const BASE = 'https://SITE';

// Pure: site response → results. This is what you test.
export function parseSearch(json: any): OnlineResult[] {
  return json.songs.map((s: any) => ({
    id: String(s.id),
    title: s.title,
    artist: s.artist,
    album: s.album || undefined,
    duration: s.duration || undefined,                       // seconds
    coverUrl: s.cover ? new URL(s.cover, BASE).href : undefined,
    data: { url: new URL(s.download, BASE).href },           // whatever download() needs
  }));
}

export const mySite: OnlineSource = {
  id: 'mysite',          // never change this once you've used it
  name: 'My Site',
  async search(q, signal) {
    return parseSearch(await getJson(`${BASE}/api/search?q=${encodeURIComponent(q)}`, signal));
  },
  async download(result, onProgress, signal) {
    const { url } = result.data as { url: string };
    const blob = await getBlob(url, onProgress, signal);
    const ext = new URL(url).pathname.split('.').pop()?.toLowerCase() || 'mp3';
    return { blob, ext };
  },
};
```

**Case B (HTML):** use `getText` and parse with the browser's built-in parser:
```ts
export function parseSearch(html: string): OnlineResult[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('.song-item')].map((el) => ({
    id: el.getAttribute('data-id')!,
    title: el.querySelector('.title')!.textContent!.trim(),
    artist: el.querySelector('.artist')!.textContent!.trim(),
    data: { page: new URL(el.querySelector('a')!.getAttribute('href')!, BASE).href },
  }));
}
```

**Case C (link on the song page):** in `download()`, first `getText(result.data.page)`, find the file link in that page, then `getBlob(link, …)`.

Rules:
- Always use `getJson`, `getText` and `getBlob` from `../fetcher`, never plain `fetch`. They handle the proxy, error messages and download progress.
- Pass `signal` through to every request, so cancel works.
- `ext` must be one the importer accepts: `mp3 m4a aac mp4 wav flac aif aiff caf`.

## 4. Register it

In `src/online/sources/index.ts`:

```ts
import { mySite } from './mysite';
export const sources: OnlineSource[] = [mySite, ...(import.meta.env.DEV ? [demoSource] : [])];
```

The first source in the list is the one Search uses.

## 5. Test it

**Unit test:** save one real search response as `src/online/sources/fixtures/mysite-search.json` (or `.html`), then write `mysite.test.ts`:

```ts
import { expect, it } from 'vitest';
import fixture from './fixtures/mysite-search.json';
import { parseSearch } from './mysite';

it('parses search results', () => {
  const r = parseSearch(fixture);
  expect(r.length).toBeGreaterThan(0);
  expect(r[0]).toMatchObject({ title: expect.any(String), artist: expect.any(String) });
});
```

For HTML (case B), add `// @vitest-environment happy-dom` as the first line of the test, and run `npm i -D happy-dom`.

**In the app:** run `npm run dev`, search, and download a song. Check that it shows up in Library with the right title and artist, and that it plays.

When the site changes its layout later, this test fails and points at the parser.

## 6. Proxy, only if step 2 showed a CORS error

The proxy is a free Cloudflare Worker that fetches the site for the app and adds the header the browser wants. Lock it to the one site, so it can't be used as an open proxy:

```js
// Cloudflare dashboard → Workers → Create → paste → Deploy
const SITE = 'SITE';                                      // e.g. 'music.example.com'
const ORIGINS = ['https://oxo-106.github.io', 'http://localhost:5173'];

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin') || '';
    const target = new URL(req.url).searchParams.get('url');
    if (!target || new URL(target).hostname !== SITE) return new Response('Forbidden', { status: 403 });
    const res = await fetch(target, { headers: { 'User-Agent': req.headers.get('User-Agent') || '' } });
    const out = new Response(res.body, res);
    out.headers.set('Access-Control-Allow-Origin', ORIGINS.includes(origin) ? origin : ORIGINS[0]);
    out.headers.set('Access-Control-Expose-Headers', 'Content-Length, Content-Type');
    return out;
  },
};
```

Then in o-o, go to **Settings → Online source**, paste the Worker URL (`https://xxx.workers.dev/`) and tap Save. No code change is needed. The free tier allows 100k requests a day.

## 7. Ship it

```
npm test
npm run build
git add -A && git commit -m "Add mysite source" && git push
```

GitHub Actions deploys it. On the phone, tap **Reload** on the update banner.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| "Could not reach the site…" | CORS: set up the proxy (step 6). |
| "Site answered 403" | The site wants a header (Referer, cookie) or blocks automated requests. Stop and reconsider. Don't work around protections. |
| Download finishes, but "failed" or the song won't play | Wrong `ext`, or the URL returned an HTML page instead of audio. Check the `Content-Type`. |
| Wrong or "Unknown" artist | The file has no tags. Fix the `title`/`artist` mapping in `parseSearch`; those fill the gaps. |
| No download progress | The site doesn't send `Content-Length` (or the proxy hides it); downloading still works. |
