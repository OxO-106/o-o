// Online search results, download buttons, the Downloads screen and source settings.
import { useMemo, useState } from 'react';
import { keyOf, type DownloadItem } from '../online/downloads';
import { getProxy, setProxy } from '../online/fetcher';
import { downloads, hasOnlineSource, onlineSourceName, useDownloads, useOnlineSearch } from '../online/service';
import type { OnlineResult } from '../online/source';
import { formatTime, normalize } from '../lib/text';
import { Header } from './components';
import { useLibrary } from './hooks';
import { useShell } from './shell';
import * as Icon from './icons';

const songKey = (title: string, artist: string) => `${normalize(title)}|${normalize(artist)}`;

function RemoteCover({ url }: { url?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="cover row-cover">
      {url && !broken ? (
        <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      ) : (
        <div className="cover-ph" data-seed="3"><Icon.Globe size={22} /></div>
      )}
    </div>
  );
}

function Ring({ value }: { value: number }) {
  const c = 2 * Math.PI * 9;
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" className="ring" aria-label={`${Math.round(value * 100)}%`}>
      <circle cx="12" cy="12" r="9" fill="none" stroke="var(--bg-3)" strokeWidth="3" />
      <circle cx="12" cy="12" r="9" fill="none" stroke="var(--accent)" strokeWidth="3" strokeDasharray={c} strokeDashoffset={c * (1 - value)} transform="rotate(-90 12 12)" strokeLinecap="round" />
    </svg>
  );
}

function DownloadButton({ item, inLibrary, onDownload }: { item?: DownloadItem; inLibrary: boolean; onDownload: () => void }) {
  const s = item?.status;
  if (s === 'done' || s === 'duplicate' || (inLibrary && !s)) {
    return <span className="icon-btn accent" aria-label="In library"><Icon.Check size={22} /></span>;
  }
  if (s === 'queued') return <span className="icon-btn dim" aria-label="Queued"><Ring value={0} /></span>;
  if (s === 'downloading') {
    return (
      <button className="icon-btn" aria-label="Cancel download" onClick={(e) => { e.stopPropagation(); downloads.cancel(item!.key); }}>
        <Ring value={item!.progress} />
      </button>
    );
  }
  if (s === 'importing') return <span className="icon-btn"><span className="spinner small" /></span>;
  if (s === 'failed') {
    return (
      <button className="icon-btn danger" aria-label="Retry download" title={item!.error} onClick={(e) => { e.stopPropagation(); downloads.retry(item!.key); }}>
        <Icon.Retry size={22} />
      </button>
    );
  }
  return (
    <button className="icon-btn" aria-label="Download" onClick={(e) => { e.stopPropagation(); onDownload(); }}>
      <Icon.Download size={24} />
    </button>
  );
}

function OnlineRow({ sourceId, result, inLibrary, item }: { sourceId: string; result: OnlineResult; inLibrary: boolean; item?: DownloadItem }) {
  const download = () => downloads.enqueue(sourceId, result);
  const canTap = !inLibrary && !item;
  return (
    <div className="row" onClick={canTap ? download : undefined}>
      <RemoteCover url={result.coverUrl} />
      <div className="row-text">
        <div className="row-title">{result.title}</div>
        <div className="row-sub">
          {[result.artist, result.album, result.duration ? formatTime(result.duration) : ''].filter(Boolean).join(' · ')}
        </div>
        {item?.status === 'failed' && <div className="row-sub danger">{item.error}</div>}
      </div>
      <DownloadButton item={item} inLibrary={inLibrary} onDownload={download} />
    </div>
  );
}

/** The "Online" section shown under library results in Search. */
export function OnlineResults({ query }: { query: string }) {
  const state = useOnlineSearch(query);
  const items = useDownloads();
  const { tracks } = useLibrary();
  const owned = useMemo(() => new Set(tracks.map((t) => songKey(t.title, t.artist))), [tracks]);
  const byKey = useMemo(() => new Map(items.map((i) => [i.key, i])), [items]);

  if (!hasOnlineSource()) {
    return query.trim() ? <p className="muted small pad center">Online search isn't set up yet.</p> : null;
  }
  if (!state) return null;
  return (
    <section>
      <div className="section-title row-flex">
        Online <span className="muted small">· {onlineSourceName()}</span>
        {state.loading && <span className="spinner small" />}
      </div>
      {state.error && <p className="danger small pad">{state.error}</p>}
      {!state.loading && !state.error && !state.results.length && <p className="muted small pad">No online results.</p>}
      <div className="list">
        {state.results.map((r) => (
          <OnlineRow
            key={r.id}
            sourceId={state.sourceId}
            result={r}
            inLibrary={owned.has(songKey(r.title, r.artist))}
            item={byKey.get(keyOf(state.sourceId, r))}
          />
        ))}
      </div>
    </section>
  );
}

/** Small header button with the number of active downloads. */
export function DownloadsBadge() {
  const items = useDownloads();
  const { push } = useShell();
  if (!items.length) return null;
  const active = items.filter((i) => ['queued', 'downloading', 'importing'].includes(i.status)).length;
  return (
    <button className="icon-btn badge-host" aria-label="Downloads" onClick={() => push({ name: 'downloads' })}>
      <Icon.Download />
      {active > 0 && <span className="badge">{active}</span>}
    </button>
  );
}

const LABEL: Record<DownloadItem['status'], string> = {
  queued: 'Waiting',
  downloading: 'Downloading',
  importing: 'Adding to library',
  done: 'Added to library',
  duplicate: 'Already in library',
  failed: 'Failed',
  canceled: 'Canceled',
};

export function DownloadsScreen() {
  const items = useDownloads();
  const finished = items.some((i) => !['queued', 'downloading', 'importing'].includes(i.status));
  return (
    <div className="screen">
      <Header title="Downloads" right={finished ? <button className="text-btn" onClick={() => downloads.clearFinished()}>Clear</button> : undefined} />
      {!items.length && <p className="muted pad center">Songs you download from Search show up here.</p>}
      <div className="list">
        {items.slice().reverse().map((i) => (
          <div key={i.key} className="row">
            <RemoteCover url={i.result.coverUrl} />
            <div className="row-text">
              <div className="row-title">{i.result.title}</div>
              <div className={`row-sub ${i.status === 'failed' ? 'danger' : ''}`}>
                {i.result.artist} · {LABEL[i.status]}
                {i.status === 'downloading' && ` ${Math.round(i.progress * 100)}%`}
                {i.status === 'failed' && i.error ? `: ${i.error}` : ''}
              </div>
            </div>
            {(i.status === 'queued' || i.status === 'downloading') && (
              <button className="icon-btn dim" aria-label="Cancel" onClick={() => downloads.cancel(i.key)}><Icon.Close size={18} /></button>
            )}
            {(i.status === 'failed' || i.status === 'canceled') && (
              <button className="icon-btn" aria-label="Retry" onClick={() => downloads.retry(i.key)}><Icon.Retry size={20} /></button>
            )}
            {(i.status === 'done' || i.status === 'duplicate') && <span className="icon-btn accent"><Icon.Check size={20} /></span>}
          </div>
        ))}
      </div>
      <p className="muted small pad center">Keep o-o open while songs download.</p>
    </div>
  );
}

export function OnlineSettings() {
  const { toast } = useShell();
  const [proxy, setProxyState] = useState(getProxy);
  return (
    <section className="card col">
      <strong>Online source</strong>
      <div className="muted small">
        {hasOnlineSource() ? `Searching: ${onlineSourceName()}` : 'No online source is set up yet.'}
      </div>
      <label className="muted small" htmlFor="proxy">CORS proxy (only if the site blocks the app)</label>
      <input
        id="proxy"
        className="text-input"
        type="url"
        inputMode="url"
        placeholder="https://your-proxy.workers.dev/"
        value={proxy}
        onChange={(e) => setProxyState(e.target.value)}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
      <button className="pill wide" onClick={() => { setProxy(proxy); toast(proxy.trim() ? 'Proxy saved' : 'Proxy removed'); }}>Save</button>
    </section>
  );
}
