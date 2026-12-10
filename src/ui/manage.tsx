// Import and Settings screens.
import { useEffect, useRef, useState } from 'react';
import { setLook, useLook } from './look';
import { deleteTracks, exportBackup, restoreBackup, saveFile } from '../lib/actions';
import { storageEstimate, requestPersist } from '../lib/audioStore';
import type { ImportProgress, ImportResult, LyricsScanResult } from '../lib/importer';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { formatBytes } from '../lib/text';
import { Header } from './components';
import { ACCENTS, applyAccent, useLibrary } from './hooks';
import { useShell } from './shell';
import * as Icon from './icons';
let importRunning = false;

export function ImportScreen() {
  const filesRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useShell();

  const run = async (list: FileList | null) => {
    if (!list?.length || importRunning) return;
    const files = [...list];
    importRunning = true;
    setBusy(true);
    setResult(null);
    try {
      const { importFiles } = await import('../lib/importer');
      const r = await importFiles(files, setProgress);
      setResult(r);
      if (r.added) toast(`Imported ${r.added} songs`);
      else if (r.lyricsMatched) toast(`Attached ${r.lyricsMatched} lyrics`);
    } catch (e) {
      toast(`Import failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      importRunning = false;
      setBusy(false);
      if (filesRef.current) filesRef.current.value = '';
      if (folderRef.current) folderRef.current.value = '';
    }
  };

  return (
    <div className="screen">
      <Header title="Import music" />
      <div className="pad">
        <p className="muted">
          Pick songs from the Files app (iCloud Drive, On My iPhone, Downloads). They're copied into o-o, so
          they play offline. Supported: MP3, M4A/AAC, ALAC, FLAC, WAV, AIFF — and .zip archives of them.
        </p>
        <p className="muted small">
          Synced lyrics: include .lrc files. They attach to the song with the same file name (Song.flac + Song.lrc),
          or by the title inside the .lrc. You can import .lrc files on their own later, too.
        </p>
        <div className="stack">
          <button className="pill accent wide" disabled={busy} onClick={() => filesRef.current?.click()}>
            <Icon.Import size={18} /> Choose files or .zip
          </button>
          <button className="pill wide" disabled={busy} onClick={() => folderRef.current?.click()}>
            <Icon.Disc size={18} /> Choose a folder
          </button>
        </div>
        <input ref={filesRef} type="file" multiple hidden onChange={(e) => void run(e.target.files)} />
        <input
          ref={folderRef}
          type="file"
          multiple
          hidden
          {...({ webkitdirectory: '' } as Record<string, string>)}
          onChange={(e) => void run(e.target.files)}
        />
        <p className="muted small">Tip: keep the app open while importing. Large libraries take a while — the screen can lock, but don't switch apps.</p>

        {busy && progress && (
          <div className="card">
            <div className="spinner" />
            <div>
              <div>Importing… {progress.added} added</div>
              <div className="muted small ellipsis">{progress.current}</div>
            </div>
          </div>
        )}

        {result && (
          <div className="card col">
            <strong>Done</strong>
            <div>{result.added} songs added</div>
            {result.duplicates > 0 && <div className="muted">{result.duplicates} already in your library (skipped)</div>}
            {result.lyricsMatched > 0 && <div>{result.lyricsMatched} lyrics files attached</div>}
            {result.lyricsUnmatched.length > 0 && (
              <details>
                <summary className="muted">{result.lyricsUnmatched.length} lyrics files matched no song</summary>
                <ul className="small muted">{result.lyricsUnmatched.slice(0, 100).map((n, i) => <li key={i}>{n}</li>)}</ul>
              </details>
            )}
            {result.unsupported.length > 0 && (
              <details>
                <summary className="muted">{result.unsupported.length} files not supported</summary>
                <ul className="small muted">{result.unsupported.slice(0, 100).map((n, i) => <li key={i}>{n}</li>)}</ul>
              </details>
            )}
            {result.failed.length > 0 && (
              <details>
                <summary className="danger">{result.failed.length} files failed</summary>
                <ul className="small muted">{result.failed.slice(0, 100).map((f, i) => <li key={i}>{f.name}: {f.error}</li>)}</ul>
              </details>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function SettingsScreen() {
  const { tracks, playlists } = useLibrary();
  const { toast } = useShell();
  const [est, setEst] = useState<{ usage: number; quota: number; persisted: boolean } | null>(null);
  const restoreRef = useRef<HTMLInputElement>(null);
  const musicBytes = tracks.reduce((a, t) => a + t.size, 0);

  useEffect(() => {
    void storageEstimate().then(setEst);
  }, [tracks.length]);

  const doExport = async () => {
    const blob = await exportBackup();
    const date = new Date().toISOString().slice(0, 10);
    await saveFile(blob, `o-o-backup-${date}.json`);
  };

  const doRestore = async (f: File | undefined) => {
    if (!f) return;
    try {
      const r = await restoreBackup(f);
      toast(`Restored ${r.playlists} playlists, ${r.matched} songs matched${r.missing ? `, ${r.missing} not in library` : ''}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Restore failed');
    } finally {
      if (restoreRef.current) restoreRef.current.value = '';
    }
  };

  const deleteAll = async () => {
    if (!confirm(`Delete ALL ${tracks.length} songs from this phone? Playlists will be emptied. Export a backup first if you want to keep likes and playlists.`)) return;
    await deleteTracks(tracks.map((t) => t.id));
    toast('Library cleared');
  };

  return (
    <div className="screen">
      <Header title="Settings" />
      <div className="pad">
        <section className="card col">
          <strong>Storage</strong>
          <div>{tracks.length} songs · {playlists.length} playlists · {formatBytes(musicBytes)} of music</div>
          {est && est.quota > 0 && (
            <>
              <div className="meter"><div style={{ width: `${Math.min(100, (est.usage / est.quota) * 100)}%` }} /></div>
              <div className="muted small">{formatBytes(est.usage)} used of {formatBytes(est.quota)} available to o-o</div>
            </>
          )}
          {est && !est.persisted && (
            <button className="text-btn accent left" onClick={() => void requestPersist().then(() => storageEstimate().then(setEst))}>
              Ask iOS to keep this storage
            </button>
          )}
          {est?.persisted && <div className="muted small">Storage is marked persistent.</div>}
        </section>

        <LyricsCard />

        <section className="card col">
          <strong>Backup</strong>
          <div className="muted small">
            Saves playlists, liked songs and play history (not the audio). Keep it in iCloud Drive. If you ever reinstall,
            re-import your music first, then restore.
          </div>
          <div className="stack">
            <button className="pill wide" onClick={() => void doExport()}>Export backup</button>
            <button className="pill wide" onClick={() => restoreRef.current?.click()}>Restore backup</button>
          </div>
          <input ref={restoreRef} type="file" accept="application/json,.json" hidden onChange={(e) => void doRestore(e.target.files?.[0])} />
        </section>

        <LookCard />

        <section className="card col">
          <strong>Accent color <span className="muted small">(Classic look)</span></strong>
          <div className="swatches">
            {ACCENTS.map((c) => (
              <button key={c} className="swatch" style={{ background: c }} aria-label={c} onClick={() => applyAccent(c)} />
            ))}
          </div>
        </section>

        <section className="card col">
          <strong>Danger zone</strong>
          <button className="pill danger wide" disabled={!tracks.length} onClick={() => void deleteAll()}><Icon.Trash size={18} /> Delete all music</button>
        </section>

        <DisplayInfo />

        <p className="muted small center">o-o v{__APP_VERSION__} · everything stays on this phone</p>
      </div>
    </div>
  );
}

/** Screen measurements, to diagnose iOS layout bugs from a screenshot. */
/** Switch between the Paper look and the original Classic look. */
function LookCard() {
  const look = useLook();
  return (
    <section className="card col">
      <strong>外观 · Look</strong>
      <div className="segmented look-switch">
        <button className={look === 'paper' ? 'on' : ''} onClick={() => setLook('paper')}>纸本 Paper</button>
        <button className={look === 'classic' ? 'on' : ''} onClick={() => setLook('classic')}>Classic</button>
      </div>
      <div className="muted small">Paper: 京华老宋体 on ivory paper, receipts for the player. Classic: the original dark look. Switch any time.</div>
    </section>
  );
}

function DisplayInfo() {
  const [info, setInfo] = useState('');
  useEffect(() => {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;visibility:hidden;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)';
    document.body.appendChild(probe);
    const measure = () => {
      const cs = getComputedStyle(probe);
      const r = (sel: string) => document.querySelector(sel)?.getBoundingClientRect();
      const standalone =
        (navigator as Navigator & { standalone?: boolean }).standalone === true ||
        matchMedia('(display-mode: standalone)').matches;
      setInfo(
        [
          `standalone ${standalone}`,
          `screen ${screen.width}x${screen.height}`,
          `inner ${innerWidth}x${innerHeight}`,
          `visual ${Math.round(visualViewport?.height ?? 0)}`,
          `client ${document.documentElement.clientHeight}`,
          `html ${Math.round(document.documentElement.getBoundingClientRect().height)}`,
          `safe top ${cs.paddingTop} bottom ${cs.paddingBottom}`,
          `app bottom ${Math.round(r('.app')?.bottom ?? 0)}`,
          `tabbar ${Math.round(r('.tabbar')?.top ?? 0)}-${Math.round(r('.tabbar')?.bottom ?? 0)}`,
        ].join(' · '),
      );
    };
    measure();
    const t = setTimeout(measure, 1500);
    addEventListener('resize', measure);
    return () => {
      clearTimeout(t);
      removeEventListener('resize', measure);
      probe.remove();
    };
  }, []);
  return (
    <details className="card col">
      <summary className="muted small">Display info</summary>
      <code className="small muted" style={{ wordBreak: 'break-word' }}>{info}</code>
    </details>
  );
}

/** Lyrics status, and a scan for songs imported before lyrics were read. */
function LyricsCard() {
  const { tracks } = useLibrary();
  const withLyrics = useLiveQuery(() => db.lyrics.count(), [], 0);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<LyricsScanResult | null>(null);

  const scan = async () => {
    setResult(null);
    setProgress({ done: 0, total: 0 });
    try {
      const { scanLyrics } = await import('../lib/importer');
      setResult(await scanLyrics((done, total) => setProgress({ done, total })));
    } finally {
      setProgress(null);
    }
  };

  return (
    <section className="card col">
      <strong>Lyrics</strong>
      <div className="muted small">
        {withLyrics} of {tracks.length} songs have lyrics. Imports read lyrics from song files and matching .lrc
        files; scan to pick up lyrics in songs imported before. Missing ones can be searched online from Now Playing.
      </div>
      {progress ? (
        <div className="row-flex">
          <span className="spinner small" />
          <span className="small">Scanning… {progress.total ? `${progress.done} of ${progress.total}` : ''}</span>
        </div>
      ) : (
        <button className="pill wide" disabled={!tracks.length} onClick={() => void scan()}>Scan songs for lyrics</button>
      )}
      {result && (
        <div className="small muted">
          {result.scanned === 0
            ? 'Every song already has lyrics.'
            : `Checked ${result.scanned} songs, found lyrics in ${result.found}.`}
        </div>
      )}
    </section>
  );
}
