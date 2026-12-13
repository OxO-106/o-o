import { useRef, useState, type ReactNode } from 'react';
import { player } from '../player/player';
import { disp, tr } from './look';
import { addToPlaylist, createPlaylist, deleteTracks, toggleLike } from '../lib/actions';
import { albumKey, formatTime } from '../lib/text';
import type { Track } from '../lib/library';
import { useCoverUrl, useLibrary, usePlayer } from './hooks';
import { useShell, type SheetAction } from './shell';
import * as Icon from './icons';

// ---------- cover ----------
export function Cover({ id, size = 'thumb', round, className = '', label }: { id?: string; size?: 'thumb' | 'full'; round?: boolean; className?: string; label?: string }) {
  const url = useCoverUrl(id, size);
  return (
    <div className={`cover ${round ? 'round' : ''} ${className}`}>
      {url ? <img src={url} alt="" draggable={false} /> : <div className="cover-ph" data-seed={seed(label)}><Icon.Note size={28} /></div>}
    </div>
  );
}

function seed(s = '') {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h) % 6;
}

// ---------- page header ----------
export function Header({ title, right, large }: { title: string; right?: ReactNode; large?: boolean }) {
  const { stack, pop } = useShell();
  return (
    <header className={`page-header ${large ? 'large' : ''}`}>
      {stack.length > 1 ? (
        <button className="icon-btn" onClick={pop} aria-label={tr('Back', '返回')}><Icon.Back /></button>
      ) : <span className="spacer-sm" />}
      <h1>{title}</h1>
      <div className="header-right">{right}</div>
    </header>
  );
}

// ---------- play / shuffle buttons ----------
export function PlayBar({ ids, from }: { ids: string[]; from?: string }) {
  if (!ids.length) return null;
  return (
    <div className="play-bar">
      <button className="pill" onClick={() => player.playTracks(ids, 0, { shuffle: false, from })}><Icon.Play size={18} /> {tr('Play', '播放')}</button>
      <button className="pill" onClick={() => player.playTracks(ids, Math.floor(Math.random() * ids.length), { shuffle: true, from })}><Icon.Shuffle size={18} /> {tr('Shuffle', '随机播放')}</button>
    </div>
  );
}

// ---------- tracks ----------
export function TrackRow({ track, onPlay, index, showCover = true, extraActions }: {
  track: Track;
  onPlay: () => void;
  index?: number;
  showCover?: boolean;
  extraActions?: SheetAction[];
}) {
  const { track: cur, playing } = usePlayer();
  const menu = useTrackMenu();
  const active = cur?.id === track.id;
  return (
    <div className={`row ${active ? 'active' : ''}`} onClick={onPlay} role="button">
      {showCover ? <Cover id={track.coverId} label={track.album} className="row-cover" /> : <span className="row-num">{active && playing ? <Bars /> : index ?? ''}</span>}
      <div className="row-text">
        <div className="row-title">{track.title}</div>
        <div className="row-sub">{track.liked ? <Icon.HeartFill size={12} className="liked-dot" /> : null}{showCover ? `${disp(track.artist)} · ${disp(track.album)}` : `${disp(track.artist)} · ${formatTime(track.duration)}`}</div>
      </div>
      <button className="icon-btn dim" aria-label={tr('More', '更多')} onClick={(e) => { e.stopPropagation(); menu(track, extraActions); }}><Icon.More size={20} /></button>
    </div>
  );
}

function Bars() {
  return <span className="bars"><i /><i /><i /></span>;
}

/** A list of tracks where tapping one plays the whole list from there. */
export function TrackList({ tracks, showCover = true, numbered, extraActions, from }: {
  tracks: Track[];
  showCover?: boolean;
  numbered?: boolean;
  extraActions?: (t: Track, i: number) => SheetAction[];
  /** Playlist id, when this list is a playlist. */
  from?: string;
}) {
  const ids = tracks.map((t) => t.id);
  return (
    <div className="list">
      {tracks.map((t, i) => (
        <TrackRow
          key={`${t.id}-${i}`}
          track={t}
          index={numbered ? t.trackNo || i + 1 : undefined}
          showCover={showCover}
          onPlay={() => player.playTracks(ids, i, { shuffle: false, from })}
          extraActions={extraActions?.(t, i)}
        />
      ))}
    </div>
  );
}

export function useTrackMenu() {
  const { openSheet, goTo, toast } = useShell();
  const pickPlaylist = usePlaylistPicker();
  return (t: Track, extra: SheetAction[] = []) =>
    openSheet({
      title: t.title,
      subtitle: `${disp(t.artist)} · ${disp(t.album)}`,
      coverId: t.coverId,
      actions: [
        { label: t.liked ? tr('Remove from Liked Songs', '取消喜欢') : tr('Like', '喜欢'), icon: t.liked ? <Icon.HeartFill /> : <Icon.Heart />, onClick: () => void toggleLike(t.id) },
        { label: tr('Play next', '下一首播放'), icon: <Icon.Queue />, onClick: () => { player.playNext([t.id]); toast(tr('Playing next', '将在下一首播放')); } },
        { label: tr('Add to queue', '加入队列'), icon: <Icon.ListIcon />, onClick: () => { player.addToQueue([t.id]); toast(tr('Added to queue', '已加入队列')); } },
        { label: tr('Add to playlist…', '加入歌单…'), icon: <Icon.Plus />, onClick: () => pickPlaylist([t.id]) },
        ...extra,
        { label: tr('Go to album', '查看专辑'), icon: <Icon.Disc />, onClick: () => goTo({ name: 'album', key: albumKey(t.album, t.albumArtist || t.artist) }) },
        { label: tr('Go to artist', '查看歌手'), icon: <Icon.User />, onClick: () => goTo({ name: 'artist', artist: t.artist }) },
        {
          label: tr('Delete from library', '从音乐库删除'),
          icon: <Icon.Trash />,
          danger: true,
          onClick: () => {
            if (confirm(tr(`Delete "${t.title}" from this phone?`, `从这台手机删除“${t.title}”？`))) void deleteTracks([t.id]).then(() => toast(tr('Deleted', '已删除')));
          },
        },
      ],
    });
}

export function usePlaylistPicker() {
  const { openSheet, toast } = useShell();
  const { playlists } = useLibrary();
  return (ids: string[]) =>
    // Defer so the current sheet's close doesn't swallow this one.
    setTimeout(() =>
      openSheet({
        title: tr('Add to playlist', '加入歌单'),
        subtitle: ids.length > 1 ? tr(`${ids.length} songs`, `${ids.length} 首`) : undefined,
        actions: [
          {
            label: tr('New playlist…', '新建歌单…'),
            icon: <Icon.Plus />,
            onClick: () => {
              const name = prompt(tr('Playlist name', '歌单名称'), tr('New Playlist', '新歌单'));
              if (name === null) return;
              void createPlaylist(name, ids).then(() => toast(tr(`Added to ${name || 'New Playlist'}`, `已加入“${name || '新歌单'}”`)));
            },
          },
          ...playlists.map((p) => ({
            label: p.name,
            icon: <Icon.ListIcon />,
            onClick: () => void addToPlaylist(p.id, ids).then(() => toast(tr(`Added to ${p.name}`, `已加入“${p.name}”`))),
          })),
        ],
      }),
    );
}

// ---------- action sheet ----------
export function ActionSheet() {
  const { sheet, closeSheet } = useShell();
  if (!sheet) return null;
  return (
    <div className="sheet-backdrop" onClick={closeSheet}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          {sheet.coverId !== undefined && <Cover id={sheet.coverId} className="sheet-cover" label={sheet.subtitle} />}
          <div className="row-text">
            <div className="row-title">{sheet.title}</div>
            {sheet.subtitle && <div className="row-sub">{sheet.subtitle}</div>}
            {sheet.note && <div className="row-sub">{sheet.note}</div>}
          </div>
        </div>
        <div className="sheet-actions">
          {sheet.actions.map((a) => (
            <button key={a.label} className={`sheet-action ${a.danger ? 'danger' : ''}`} onClick={() => { closeSheet(); a.onClick(); }}>
              <span className="sheet-icon">{a.icon}</span>
              {a.label}
              {a.detail && <span className="sheet-detail">{a.detail}</span>}
            </button>
          ))}
        </div>
        <button className="sheet-cancel" onClick={closeSheet}>{tr('Cancel', '取消')}</button>
      </div>
    </div>
  );
}

export function Toasts() {
  const { toasts } = useShell();
  return (
    <div className="toasts">
      {toasts.map((t) => <div key={t.id} className="toast">{t.msg}</div>)}
    </div>
  );
}

// ---------- reorderable list (fixed row height) ----------
export function SortableList<T>({ items, rowHeight = 60, keyOf, render, onMove }: {
  items: T[];
  rowHeight?: number;
  keyOf: (x: T, i: number) => string;
  render: (x: T, i: number, handle: ReactNode) => ReactNode;
  onMove: (from: number, to: number) => void;
}) {
  const [drag, setDrag] = useState<{ from: number; dy: number } | null>(null);
  const startY = useRef(0);
  const target = drag ? Math.max(0, Math.min(items.length - 1, drag.from + Math.round(drag.dy / rowHeight))) : -1;

  const handle = (i: number) => (
    <span
      className="drag-handle"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
        (e.target as Element).setPointerCapture(e.pointerId);
        startY.current = e.clientY;
        setDrag({ from: i, dy: 0 });
      }}
      onPointerMove={(e) => drag && setDrag({ from: drag.from, dy: e.clientY - startY.current })}
      onPointerUp={() => {
        if (drag && target !== drag.from) onMove(drag.from, target);
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
    >
      <Icon.Drag size={20} />
    </span>
  );

  return (
    <div className="list sortable">
      {items.map((x, i) => {
        let offset = 0;
        if (drag) {
          if (i === drag.from) offset = drag.dy;
          else if (drag.from < target && i > drag.from && i <= target) offset = -rowHeight;
          else if (drag.from > target && i < drag.from && i >= target) offset = rowHeight;
        }
        return (
          <div
            key={keyOf(x, i)}
            className={`sortable-item ${drag?.from === i ? 'dragging' : ''}`}
            style={{ height: rowHeight, transform: offset ? `translateY(${offset}px)` : undefined, transition: drag && drag.from !== i ? 'transform .15s' : undefined }}
          >
            {render(x, i, handle(i))}
          </div>
        );
      })}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {icon && <div className="empty-icon">{icon}</div>}
      <h2>{title}</h2>
      {children}
    </div>
  );
}
