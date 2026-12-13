// Listening insights: time listened, top songs / artists / albums, when you listen, lyrics languages.
// Charts are single-series bars in the accent colour; tap a bar to read its value.
import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { change, computeInsights, type LyricsLang, type Period, type Ranked } from '../lib/insights';
import { detectLanguage } from '../lib/pronounce/model';
import type { Track } from '../lib/library';
import { player } from '../player/player';
import { Cover, Header } from './components';
import { useLibrary } from './hooks';
import { disp, tr } from './look';
import { useShell } from './shell';

const PERIODS: [Period, string, string][] = [
  ['7d', '7 days', '近 7 天'],
  ['month', 'This month', '本月'],
  ['year', 'This year', '今年'],
  ['all', 'All time', '全部'],
];

function duration(sec: number): string {
  const m = Math.round(sec / 60);
  const h = Math.floor(m / 60);
  if (!h) return tr(`${m} min`, `${m} 分钟`);
  return tr(`${h} h ${m % 60} min`, `${h} 小时 ${m % 60} 分`);
}

export function InsightsScreen() {
  const { byId, loaded } = useLibrary();
  const { push } = useShell();
  const [period, setPeriod] = useState<Period>('month');
  const plays = useLiveQuery(() => db.plays.toArray(), []);
  const lyrics = useLiveQuery(() => db.lyrics.toArray(), []);

  const langOf = useMemo(() => {
    const m = new Map<string, LyricsLang>();
    for (const l of lyrics ?? []) {
      const lang = detectLanguage(l.text);
      m.set(l.id, lang === 'ja' ? 'ja' : lang === 'yue' ? 'zh' : 'other');
    }
    return (id: string) => m.get(id) ?? 'none';
  }, [lyrics]);

  const r = useMemo(() => (plays ? computeInsights(plays, byId, period, Date.now(), langOf) : null), [plays, byId, period, langOf]);

  if (!r || !loaded) return <div className="screen"><Header title={tr('Listening stats', '听歌报告')} /></div>;

  const delta = change(r.seconds, r.prevSeconds);
  const playTop = (list: Ranked<Track>[], i: number) => player.playTracks(list.map((x) => x.item.id), i, { shuffle: false });

  return (
    <div className="screen insights">
      <Header title={tr('Listening stats', '听歌报告')} />
      <div className="segmented" role="tablist">
        {PERIODS.map(([p, en, zh]) => (
          <button key={p} role="tab" aria-selected={period === p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{tr(en, zh)}</button>
        ))}
      </div>

      {r.plays === 0 ? (
        <p className="muted pad center">
          {plays?.length
            ? tr('No plays in this period yet.', '这段时间还没有播放记录。')
            : tr('Play some music and your stats show up here. A song counts once it has played for 30 seconds.', '听几首歌，这里就会出现你的报告。一首歌播放满 30 秒才算一次。')}
        </p>
      ) : (
        <>
          <section className="ins-hero pad">
            <div className="muted small">{tr('Time listened', '听歌时长')}</div>
            <div className="ins-big">{duration(r.seconds)}</div>
            {delta != null && (
              <div className="small muted">
                {delta === 0
                  ? tr('Same as the period before', '和上一段时间持平')
                  : delta > 0
                    ? tr(`▲ ${delta}% more than the period before`, `▲ 比上一段时间多 ${delta}%`)
                    : tr(`▼ ${-delta}% less than the period before`, `▼ 比上一段时间少 ${-delta}%`)}
              </div>
            )}
          </section>

          <div className="ins-tiles pad">
            <Tile value={r.plays} label={tr('plays', '次播放')} />
            <Tile value={r.songs} label={tr('songs', '首歌')} />
            <Tile value={r.artists} label={tr('artists', '位歌手')} />
            <Tile value={r.firstListens} label={tr('new to you', '首初次听')} />
            <Tile value={r.activeDays} label={tr('days listening', '天有在听')} />
            <Tile value={r.streak} label={tr('day streak', '天连续')} />
          </div>

          <div className="section-title">{tr('Top songs', '最常听的歌')}</div>
          <RankList
            rows={r.topTracks.map((x, i) => ({
              key: x.item.id, title: x.item.title, sub: disp(x.item.artist), coverId: x.item.coverId, coverLabel: x.item.album,
              plays: x.plays, onClick: () => playTop(r.topTracks, i),
            }))}
          />

          <div className="section-title">{tr('Top artists', '最常听的歌手')}</div>
          <RankList
            rows={r.topArtists.map((x) => ({
              key: x.item.name, title: disp(x.item.name), sub: duration(x.seconds), coverId: x.item.coverId, coverLabel: x.item.name, round: true,
              plays: x.plays, onClick: () => push({ name: 'artist', artist: x.item.name }),
            }))}
          />

          <div className="section-title">{tr('Top albums', '最常听的专辑')}</div>
          <RankList
            rows={r.topAlbums.map((x) => ({
              key: x.item.key, title: disp(x.item.name), sub: disp(x.item.artist), coverId: x.item.coverId, coverLabel: x.item.name,
              plays: x.plays, onClick: () => push({ name: 'album', key: x.item.key }),
            }))}
          />

          <div className="section-title">{tr('Time of day', '一天中的时段')}</div>
          <Bars
            values={r.hours}
            label={(i) => `${String(i).padStart(2, '0')}:00`}
            ticks={[0, 6, 12, 18, 23]}
            summary={(i) => tr(`Most often around ${String(i).padStart(2, '0')}:00`, `最常在 ${String(i).padStart(2, '0')}:00 左右听歌`)}
          />

          <div className="section-title">{tr('Day of the week', '一周中的日子')}</div>
          <Bars
            values={r.weekdays}
            label={(i) => tr(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i], ['周一', '周二', '周三', '周四', '周五', '周六', '周日'][i])}
            ticks={[0, 1, 2, 3, 4, 5, 6]}
            tick={(i) => tr(['M', 'T', 'W', 'T', 'F', 'S', 'S'][i], ['一', '二', '三', '四', '五', '六', '日'][i])}
            summary={(i) => tr(`Busiest on ${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i]}`, `${['周一', '周二', '周三', '周四', '周五', '周六', '周日'][i]}听得最多`)}
          />

          <div className="section-title">{tr('Lyrics languages', '歌词语言')}</div>
          <Shares
            total={r.plays}
            rows={([
              ['ja', tr('Japanese', '日语')],
              ['zh', tr('Chinese', '中文')],
              ['other', tr('Other languages', '其他语言')],
              ['none', tr('No lyrics saved', '没有歌词')],
            ] as [LyricsLang, string][]).map(([k, label]) => ({ key: k, label, value: r.langs[k] }))}
          />
          <p className="muted small pad">{tr('By plays. Listening time is estimated from song lengths.', '按播放次数计算。听歌时长按歌曲长度估算。')}</p>
        </>
      )}
    </div>
  );
}

function Tile({ value, label }: { value: number; label: string }) {
  return (
    <div className="ins-tile">
      <b>{value.toLocaleString()}</b>
      <span className="muted small">{label}</span>
    </div>
  );
}

interface RankRow {
  key: string;
  title: string;
  sub: string;
  coverId: string;
  coverLabel: string;
  round?: boolean;
  plays: number;
  onClick: () => void;
}

/** Ranked rows with a bar under each, scaled to the top entry. */
function RankList({ rows }: { rows: RankRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.plays));
  return (
    <div className="list">
      {rows.map((r, i) => (
        <button key={r.key} className="row ins-rank" onClick={r.onClick}>
          <span className="row-num">{i + 1}</span>
          <Cover id={r.coverId} label={r.coverLabel} round={r.round} className="row-cover" />
          <span className="row-text">
            <span className="row-title ellipsis">{r.title}</span>
            <span className="row-sub ellipsis">{r.sub}</span>
            <span className="ins-track" aria-hidden="true"><span style={{ width: `${(r.plays / max) * 100}%` }} /></span>
          </span>
          <span className="ins-count">{tr(`${r.plays} plays`, `${r.plays} 次`)}</span>
        </button>
      ))}
    </div>
  );
}

/** Column chart, one series. Tap a column to read it; the peak is named in a caption. */
function Bars({ values, label, ticks, tick, summary }: {
  values: number[];
  label: (i: number) => string;
  ticks: number[];
  tick?: (i: number) => string;
  summary: (peak: number) => string;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const max = Math.max(1, ...values);
  const peak = values.indexOf(Math.max(...values));
  const unit = (n: number) => tr(`${n} ${n === 1 ? 'play' : 'plays'}`, `${n} 次`);
  return (
    <div className="pad ins-chart">
      <div className="ins-caption small" aria-live="polite">
        {sel != null ? <><b>{label(sel)}</b> · {unit(values[sel])}</> : summary(peak)}
      </div>
      <div className="ins-bars" style={{ gridTemplateColumns: `repeat(${values.length}, 1fr)` }} onMouseLeave={() => setSel(null)}>
        {values.map((v, i) => (
          <button
            key={i}
            className={`ins-col ${sel === i ? 'sel' : ''}`}
            aria-label={`${label(i)}: ${unit(v)}`}
            onClick={() => setSel(sel === i ? null : i)}
            onMouseEnter={() => setSel(i)}
          >
            <span style={{ height: v ? `max(3px, ${(v / max) * 100}%)` : 0 }} />
          </button>
        ))}
      </div>
      <div className="ins-axis" style={{ gridTemplateColumns: `repeat(${values.length}, 1fr)` }} aria-hidden="true">
        {values.map((_, i) => <span key={i}>{ticks.includes(i) ? (tick ? tick(i) : String(i)) : ''}</span>)}
      </div>
    </div>
  );
}

/** Share of a whole, one bar per row (no colour coding: each row is labelled). */
function Shares({ rows, total }: { rows: { key: string; label: string; value: number }[]; total: number }) {
  return (
    <div className="pad ins-shares">
      {rows.filter((r) => r.value > 0).map((r) => {
        const pct = Math.round((r.value / Math.max(1, total)) * 100);
        return (
          <div key={r.key} className="ins-share">
            <div className="row-flex small"><span>{r.label}</span><span className="muted" style={{ marginLeft: 'auto' }}>{pct}%</span></div>
            <span className="ins-track" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>
          </div>
        );
      })}
    </div>
  );
}
