// App-wide online wiring: the download manager instance and React hooks.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { DownloadManager } from './downloads';
import { getBlob } from './fetcher';
import type { OnlineResult } from './source';
import { getSource, sources } from './sources';

export const downloads = new DownloadManager({
  getSource,
  concurrency: 2,
  importDownloaded: async (file, result) => {
    const { importOne } = await import('../lib/importer');
    let cover: Blob | undefined;
    if (result.coverUrl) {
      try {
        cover = await getBlob(result.coverUrl, () => {}, new AbortController().signal);
      } catch {
        /* cover is optional */
      }
    }
    const name = `${result.artist} - ${result.title}.${file.ext}`;
    return importOne(file.blob, file.ext, name, { title: result.title, artist: result.artist, album: result.album, cover });
  },
});

export function useDownloads() {
  return useSyncExternalStore(downloads.subscribe, downloads.getItems);
}

export interface OnlineSearchState {
  sourceId: string;
  loading: boolean;
  results: OnlineResult[];
  error: string;
}

/** Debounced search against the first configured source. */
export function useOnlineSearch(query: string, delay = 450): OnlineSearchState | null {
  const source = sources[0];
  const [state, setState] = useState<OnlineSearchState | null>(null);
  useEffect(() => {
    const q = query.trim();
    if (!source || q.length < 2) {
      setState(null);
      return;
    }
    const ctrl = new AbortController();
    setState((s) => ({ sourceId: source.id, loading: true, results: s?.results ?? [], error: '' }));
    const t = setTimeout(() => {
      source
        .search(q, ctrl.signal)
        .then((results) => setState({ sourceId: source.id, loading: false, results, error: '' }))
        .catch((e: Error) => {
          if (e.name !== 'AbortError') setState({ sourceId: source.id, loading: false, results: [], error: e.message });
        });
    }, delay);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, source, delay]);
  return state;
}

export const hasOnlineSource = () => sources.length > 0;
export const onlineSourceName = () => sources[0]?.name ?? '';
