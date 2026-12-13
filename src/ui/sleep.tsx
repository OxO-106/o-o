// Sleep timer: one sheet of choices, shared by both looks' Now Playing.
import { useEffect, useState } from 'react';
import { player, type Sleep } from '../player/player';
import { formatTime } from '../lib/text';
import { usePlayer } from './hooks';
import { tr } from './look';
import { useShell } from './shell';

const MINUTES = [15, 30, 45, 60, 90];

/** Opens the sleep timer choices. */
export function useSleepMenu() {
  const { openSheet, toast } = useShell();
  const { sleep } = usePlayer();
  return () =>
    openSheet({
      title: tr('Sleep timer', '定时停止'),
      subtitle: sleep ? tr(`On: ${sleepText(sleep)}`, `已开启：${sleepText(sleep)}`) : tr('Pause the music after a while', '一段时间后暂停播放'),
      actions: [
        ...MINUTES.map((m) => ({
          label: tr(`In ${m} minutes`, `${m} 分钟后`),
          onClick: () => {
            player.setSleep(m);
            toast(tr(`Music will pause in ${m} minutes`, `${m} 分钟后暂停播放`));
          },
        })),
        {
          label: tr('At the end of this song', '这首歌结束时'),
          onClick: () => {
            player.setSleep('track');
            toast(tr('Music will pause after this song', '这首歌放完后暂停'));
          },
        },
        ...(sleep ? [{ label: tr('Turn off timer', '关闭定时'), danger: true, onClick: () => player.setSleep(null) }] : []),
      ],
    });
}

export function sleepText(s: Sleep, now = Date.now()): string {
  if (!s) return tr('Off', '关');
  if (s.mode === 'track') return tr('end of song', '本曲结束');
  return formatTime(Math.max(0, (s.at - now) / 1000));
}

/** Time left on the sleep timer, ticking every second; '' when off. */
export function useSleepLeft(): string {
  const { sleep } = usePlayer();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (sleep?.mode !== 'time') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [sleep]);
  return sleep ? sleepText(sleep, now) : '';
}
