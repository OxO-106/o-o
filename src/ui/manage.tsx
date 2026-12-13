// Import and Settings screens.
import { useEffect, useRef, useState } from 'react';
import { setLook, tr, useLook } from './look';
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
import { CROSSFADE_CHOICES, setPlayback, usePlayback, type Transition } from '../player/settings';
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
      if (r.added) toast(tr(`Imported ${r.added} songs`, `已导入 ${r.added} 首歌`));
      else if (r.lyricsMatched) toast(tr(`Attached ${r.lyricsMatched} lyrics`, `已配上 ${r.lyricsMatched} 份歌词`));
    } catch (e) {
      toast(tr('Import failed: ', '导入失败：') + (e instanceof Error ? e.message : String(e)));
    } finally {
      importRunning = false;
      setBusy(false);
      if (filesRef.current) filesRef.current.value = '';
      if (folderRef.current) folderRef.current.value = '';
    }
  };

  return (
    <div className="screen">
      <Header title={tr('Import music', '导入音乐')} />
      <div className="pad">
        <p className="muted">
          {tr("Pick songs from the Files app (iCloud Drive, On My iPhone, Downloads). They're copied into o-o, so they play offline. Supported: MP3, M4A/AAC, ALAC, FLAC, WAV, AIFF — and .zip archives of them.", '从“文件”App（iCloud 云盘、我的 iPhone、下载）选歌。歌曲会复制进 o-o，离线也能播放。支持 MP3、M4A/AAC、ALAC、FLAC、WAV、AIFF，以及它们的 .zip 压缩包。')}
        </p>
        <p className="muted small">
          {tr('Synced lyrics: include .lrc files. They attach to the song with the same file name (Song.flac + Song.lrc), or by the title inside the .lrc. You can import .lrc files on their own later, too.', '同步歌词：一起选上 .lrc 文件。它会配给同名的歌（歌名.flac + 歌名.lrc），或按 .lrc 里的歌名配对。以后也可以单独导入 .lrc。')}
        </p>
        <div className="stack">
          <button className="pill accent wide" disabled={busy} onClick={() => filesRef.current?.click()}>
            <Icon.Import size={18} /> {tr('Choose files or .zip', '选择文件或 .zip')}
          </button>
          <button className="pill wide" disabled={busy} onClick={() => folderRef.current?.click()}>
            <Icon.Disc size={18} /> {tr('Choose a folder', '选择文件夹')}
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
        <p className="muted small">{tr("Tip: keep the app open while importing. Large libraries take a while — the screen can lock, but don't switch apps.", '提示：导入时请留在 App 里。歌多的话需要一些时间，可以锁屏，但不要切换到别的 App。')}</p>

        {busy && progress && (
          <div className="card">
            <div className="spinner" />
            <div>
              <div>{tr(`Importing… ${progress.added} added`, `正在导入… 已添加 ${progress.added} 首`)}</div>
              <div className="muted small ellipsis">{progress.current}</div>
            </div>
          </div>
        )}

        {result && (
          <div className="card col">
            <strong>{tr('Done', '完成')}</strong>
            <div>{tr(`${result.added} songs added`, `已添加 ${result.added} 首歌`)}</div>
            {result.duplicates > 0 && <div className="muted">{tr(`${result.duplicates} already in your library (skipped)`, `${result.duplicates} 首已在音乐库里（已跳过）`)}</div>}
            {result.lyricsMatched > 0 && <div>{tr(`${result.lyricsMatched} lyrics files attached`, `已配上 ${result.lyricsMatched} 份歌词`)}</div>}
            {result.lyricsUnmatched.length > 0 && (
              <details>
                <summary className="muted">{tr(`${result.lyricsUnmatched.length} lyrics files matched no song`, `${result.lyricsUnmatched.length} 份歌词没找到对应的歌`)}</summary>
                <ul className="small muted">{result.lyricsUnmatched.slice(0, 100).map((n, i) => <li key={i}>{n}</li>)}</ul>
              </details>
            )}
            {result.unsupported.length > 0 && (
              <details>
                <summary className="muted">{tr(`${result.unsupported.length} files not supported`, `${result.unsupported.length} 个文件格式不支持`)}</summary>
                <ul className="small muted">{result.unsupported.slice(0, 100).map((n, i) => <li key={i}>{n}</li>)}</ul>
              </details>
            )}
            {result.failed.length > 0 && (
              <details>
                <summary className="danger">{tr(`${result.failed.length} files failed`, `${result.failed.length} 个文件导入失败`)}</summary>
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
      toast(tr(`Restored ${r.playlists} playlists, ${r.matched} songs matched${r.missing ? `, ${r.missing} not in library` : ''}`, `已恢复 ${r.playlists} 个歌单，配上 ${r.matched} 首歌${r.missing ? `，${r.missing} 首不在音乐库里` : ''}`));
    } catch (e) {
      toast(e instanceof Error ? e.message : tr('Restore failed', '恢复失败'));
    } finally {
      if (restoreRef.current) restoreRef.current.value = '';
    }
  };

  const deleteAll = async () => {
    if (!confirm(tr(`Delete ALL ${tracks.length} songs from this phone? Playlists will be emptied. Export a backup first if you want to keep likes and playlists.`, `从这台手机删除全部 ${tracks.length} 首歌？歌单会被清空。想保留喜欢和歌单，请先导出备份。`))) return;
    await deleteTracks(tracks.map((t) => t.id));
    toast(tr('Library cleared', '音乐库已清空'));
  };

  return (
    <div className="screen">
      <Header title={tr('Settings', '设置')} />
      <div className="pad">
        <section className="card col">
          <strong>{tr('Storage', '存储')}</strong>
          <div>{tr(`${tracks.length} songs · ${playlists.length} playlists · ${formatBytes(musicBytes)} of music`, `${tracks.length} 首歌 · ${playlists.length} 个歌单 · 音乐共 ${formatBytes(musicBytes)}`)}</div>
          {est && est.quota > 0 && (
            <>
              <div className="meter"><div style={{ width: `${Math.min(100, (est.usage / est.quota) * 100)}%` }} /></div>
              <div className="muted small">{tr(`${formatBytes(est.usage)} used of ${formatBytes(est.quota)} available to o-o`, `已用 ${formatBytes(est.usage)}，o-o 可用 ${formatBytes(est.quota)}`)}</div>
            </>
          )}
          {est && !est.persisted && (
            <button className="text-btn accent left" onClick={() => void requestPersist().then(() => storageEstimate().then(setEst))}>
              {tr('Ask iOS to keep this storage', '请 iOS 保留这些数据')}
            </button>
          )}
          {est?.persisted && <div className="muted small">{tr('Storage is marked persistent.', '数据已设为持久保存。')}</div>}
        </section>

        <PlaybackCard />

        <LyricsCard />

        <section className="card col">
          <strong>{tr('Backup', '备份')}</strong>
          <div className="muted small">
            {tr('Saves playlists, liked songs and play history (not the audio). Keep it in iCloud Drive. If you ever reinstall, re-import your music first, then restore.', '保存歌单、喜欢的歌和播放记录（不含音频）。建议放在 iCloud 云盘。重装后先重新导入音乐，再恢复备份。')}
          </div>
          <div className="stack">
            <button className="pill wide" onClick={() => void doExport()}>{tr('Export backup', '导出备份')}</button>
            <button className="pill wide" onClick={() => restoreRef.current?.click()}>{tr('Restore backup', '恢复备份')}</button>
          </div>
          <input ref={restoreRef} type="file" accept="application/json,.json" hidden onChange={(e) => void doRestore(e.target.files?.[0])} />
        </section>

        <LookCard />

        <section className="card col">
          <strong>{tr('Accent color', '强调色')} <span className="muted small">{tr('(Classic look)', '（仅 Classic 外观）')}</span></strong>
          <div className="swatches">
            {ACCENTS.map((c) => (
              <button key={c} className="swatch" style={{ background: c }} aria-label={c} onClick={() => applyAccent(c)} />
            ))}
          </div>
        </section>

        <section className="card col">
          <strong>{tr('Danger zone', '危险操作')}</strong>
          <button className="pill danger wide" disabled={!tracks.length} onClick={() => void deleteAll()}><Icon.Trash size={18} /> {tr('Delete all music', '删除全部音乐')}</button>
        </section>

        <DisplayInfo />

        <p className="muted small center">o-o v{__APP_VERSION__} · {tr('everything stays on this phone', '所有内容都只存在这台手机上')}</p>
      </div>
    </div>
  );
}

/** How songs hand over to each other, and loudness levelling. */
function PlaybackCard() {
  const p = usePlayback();
  const measured = useLiveQuery(() => db.tracks.filter((t) => t.loudness != null).count(), [], 0);
  const { tracks } = useLibrary();
  const modes: [Transition, string][] = [
    ['gapless', tr('Gapless', '无缝')],
    ['crossfade', tr('Crossfade', '淡入淡出')],
    ['plain', tr('Off', '关')],
  ];
  return (
    <section className="card col">
      <strong>{tr('Playback', '播放')}</strong>
      <div className="small">{tr('Between songs', '歌曲衔接')}</div>
      <div className="segmented flush">
        {modes.map(([m, label]) => (
          <button key={m} className={p.transition === m ? 'on' : ''} aria-pressed={p.transition === m} onClick={() => setPlayback({ transition: m })}>{label}</button>
        ))}
      </div>
      {p.transition === 'crossfade' && (
        <div className="segmented flush">
          {CROSSFADE_CHOICES.map((s) => (
            <button key={s} className={p.crossfade === s ? 'on' : ''} aria-pressed={p.crossfade === s} onClick={() => setPlayback({ crossfade: s })}>{tr(`${s} s`, `${s} 秒`)}</button>
          ))}
        </div>
      )}
      <div className="muted small">
        {p.transition === 'gapless'
          ? tr('The next song is loaded ahead and starts the moment this one ends — good for live albums and mixes.', '提前载入下一首，这首一结束就接上，适合现场专辑和串烧。')
          : p.transition === 'crossfade'
            ? tr('Songs overlap: this one fades out while the next fades in. Albums that run together are better on Gapless.', '两首歌重叠：这首渐弱，下一首渐强。连续的专辑更适合“无缝”。')
            : tr('Each song starts after the previous one has ended.', '上一首结束后再开始下一首。')}
      </div>
      <label className="toggle-row">
        <span>{tr('Even out volume', '音量均衡')}</span>
        <input type="checkbox" checked={p.normalize} onChange={(e) => setPlayback({ normalize: e.target.checked })} />
      </label>
      <div className="muted small">
        {tr(`Plays every song at about the same loudness. Uses ReplayGain tags when songs have them; otherwise each song is measured the first time it plays (${measured} of ${tracks.length} known).`, `让每首歌响度差不多。歌曲带 ReplayGain 标签就直接用，否则在第一次播放时测量（已知 ${tracks.length} 首里的 ${measured} 首）。`)}
      </div>
      {(p.normalize || p.transition === 'crossfade') && (
        <div className="muted small">
          {tr('Crossfade and volume levelling send sound through Web Audio. If music ever stops when the phone is locked, turn them off.', '淡入淡出和音量均衡要经过 Web Audio 处理。如果锁屏后音乐停了，请把它们关掉。')}
        </div>
      )}
    </section>
  );
}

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
      <div className="muted small">{tr('Paper: 京华老宋体 on ivory paper, receipts for the player. Classic: the original dark look. Switch any time.', '纸本：京华老宋体、象牙白纸张，播放页是小票。Classic：原来的深色界面。随时可以切换。')}</div>
    </section>
  );
}

/** Screen measurements, to diagnose iOS layout bugs from a screenshot. */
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
      <summary className="muted small">{tr('Display info', '屏幕信息')}</summary>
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
      <strong>{tr('Lyrics', '歌词')}</strong>
      <div className="muted small">
        {tr(`${withLyrics} of ${tracks.length} songs have lyrics. Imports read lyrics from song files and matching .lrc files; scan to pick up lyrics in songs imported before. Missing ones can be searched online from Now Playing.`, `${tracks.length} 首歌里有 ${withLyrics} 首有歌词。导入时会读取歌曲文件里的歌词和同名 .lrc；扫描可以补上之前导入的歌。没有的可以在“正在播放”里上网搜索。`)}
      </div>
      {progress ? (
        <div className="row-flex">
          <span className="spinner small" />
          <span className="small">{tr('Scanning… ', '正在扫描… ')}{progress.total ? `${progress.done} / ${progress.total}` : ''}</span>
        </div>
      ) : (
        <button className="pill wide" disabled={!tracks.length} onClick={() => void scan()}>{tr('Scan songs for lyrics', '扫描歌曲里的歌词')}</button>
      )}
      {result && (
        <div className="small muted">
          {result.scanned === 0
            ? tr('Every song already has lyrics.', '每首歌都已有歌词。')
            : tr(`Checked ${result.scanned} songs, found lyrics in ${result.found}.`, `检查了 ${result.scanned} 首，在 ${result.found} 首里找到歌词。`)}
        </div>
      )}
    </section>
  );
}
