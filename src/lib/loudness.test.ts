import { describe, expect, it } from 'vitest';
import { fromReplayGain, gainFor, measureLoudness, TARGET_LUFS } from './loudness';

function sine(freq: number, amp: number, seconds: number, fs = 48000): Float32Array {
  const out = new Float32Array(Math.round(seconds * fs));
  for (let i = 0; i < out.length; i++) out[i] = amp * Math.sin((2 * Math.PI * freq * i) / fs);
  return out;
}

describe('measureLoudness', () => {
  it('reads a full-scale 997 Hz sine on one channel as about -3 LUFS (BS.1770 calibration)', () => {
    const l = measureLoudness([sine(997, 1, 5)], 48000)!;
    expect(l.lufs).toBeCloseTo(-3.01, 1);
    expect(l.peak).toBeCloseTo(1, 2);
  });

  it('gives the same answer at 44.1 kHz', () => {
    const l = measureLoudness([sine(997, 1, 5, 44100)], 44100)!;
    expect(l.lufs).toBeCloseTo(-3.01, 1);
  });

  it('adds stereo channels: the same sine on both is 3 dB louder', () => {
    const s = sine(997, 0.5, 5);
    const mono = measureLoudness([s], 48000)!;
    const stereo = measureLoudness([s, s], 48000)!;
    expect(stereo.lufs - mono.lufs).toBeCloseTo(3.01, 1);
  });

  it('follows level: half the amplitude is 6 dB quieter', () => {
    const a = measureLoudness([sine(997, 1, 5)], 48000)!;
    const b = measureLoudness([sine(997, 0.5, 5)], 48000)!;
    expect(a.lufs - b.lufs).toBeCloseTo(6.02, 1);
  });

  it('ignores silent passages (gating)', () => {
    const fs = 48000;
    const loud = sine(997, 0.5, 4, fs);
    const withSilence = new Float32Array(loud.length * 3);
    withSilence.set(loud, loud.length);
    const a = measureLoudness([loud], fs)!;
    const b = measureLoudness([withSilence], fs)!;
    // Only the few blocks straddling the edges of the silence still count, as BS.1770 intends.
    expect(Math.abs(a.lufs - b.lufs)).toBeLessThan(0.5);
  });

  it('returns null for silence and for audio shorter than a block', () => {
    expect(measureLoudness([new Float32Array(48000 * 2)], 48000)).toBeNull();
    expect(measureLoudness([sine(997, 1, 0.2)], 48000)).toBeNull();
  });
});

describe('gainFor', () => {
  it('turns loud songs down to the target', () => {
    expect(gainFor({ lufs: -8, peak: 1 })).toBeCloseTo(TARGET_LUFS + 8);
  });

  it('boosts quiet songs only as far as their peaks allow', () => {
    // -26 LUFS wants +10 dB (capped to +8), but a peak at -3 dBFS allows only +2 dB.
    const peak = 10 ** (-3 / 20);
    expect(gainFor({ lufs: -26, peak })).toBeCloseTo(2, 5);
    expect(gainFor({ lufs: -26, peak: 0.1 })).toBe(8);
  });

  it('never boosts a song that already peaks at full scale', () => {
    expect(gainFor({ lufs: -20, peak: 1 })).toBe(0);
  });
});

describe('fromReplayGain', () => {
  it('converts a ReplayGain 2 track gain to loudness', () => {
    expect(fromReplayGain(-6.5, 0.98)).toEqual({ lufs: -11.5, peak: 0.98 });
    expect(fromReplayGain(NaN)).toBeNull();
  });
});
