// How loud a song is, and the gain that brings it to a common level ("Even out volume").
// Loudness is integrated loudness per ITU-R BS.1770 (LUFS): K-weighting, 400 ms blocks,
// absolute gate at -70 LUFS and relative gate 10 LU below. Pure; tested in loudness.test.ts.

/** Level every song is brought to. Close to Apple's Sound Check and most streaming services. */
export const TARGET_LUFS = -16;
/** ReplayGain 2 tags are relative to this level. */
const REPLAYGAIN_REF = -18;
const MAX_BOOST = 8;
const MAX_CUT = -15;
/** Keep boosted peaks this far below full scale. */
const HEADROOM_DB = 1;

export interface Loudness {
  /** Integrated loudness in LUFS. */
  lufs: number;
  /** Sample peak, linear (1 = full scale). */
  peak: number;
}

interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** The two K-weighting filters for a sample rate (coefficients as in libebur128). */
function kWeighting(fs: number): [Biquad, Biquad] {
  // Stage 1: high shelf, about +4 dB above 2 kHz (the head's effect).
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / fs);
  const Vh = 10 ** (G / 20);
  const Vb = Vh ** 0.4996667741545416;
  let a0 = 1 + K / Q + K * K;
  const shelf: Biquad = {
    b0: (Vh + (Vb * K) / Q + K * K) / a0,
    b1: (2 * (K * K - Vh)) / a0,
    b2: (Vh - (Vb * K) / Q + K * K) / a0,
    a1: (2 * (K * K - 1)) / a0,
    a2: (1 - K / Q + K * K) / a0,
  };
  // Stage 2: high pass at about 38 Hz.
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / fs);
  a0 = 1 + K / Q + K * K;
  const highPass: Biquad = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
  return [shelf, highPass];
}

const toLufs = (meanSquare: number) => -0.691 + 10 * Math.log10(meanSquare);

/**
 * Integrated loudness and sample peak of decoded audio.
 * Returns null for silence or audio shorter than one 400 ms block.
 */
export function measureLoudness(channels: Float32Array[], sampleRate: number): Loudness | null {
  const n = channels[0]?.length ?? 0;
  const seg = Math.round(sampleRate * 0.1); // 100 ms; a block is 4 of them (75% overlap)
  const segCount = Math.floor(n / seg);
  if (segCount < 4) return null;
  const [f1, f2] = kWeighting(sampleRate);
  const segPower = new Float64Array(segCount); // sum over channels of the mean square in each 100 ms
  let peak = 0;
  for (const x of channels) {
    // Direct form I, both stages inline for speed.
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    for (let s = 0; s < segCount; s++) {
      let sum = 0;
      const end = (s + 1) * seg;
      for (let i = s * seg; i < end; i++) {
        const v = x[i];
        const a = v < 0 ? -v : v;
        if (a > peak) peak = a;
        const y = f1.b0 * v + f1.b1 * x1 + f1.b2 * x2 - f1.a1 * y1 - f1.a2 * y2;
        x2 = x1; x1 = v;
        const z = f2.b0 * y + f2.b1 * y1 + f2.b2 * y2 - f2.a1 * z1 - f2.a2 * z2;
        y2 = y1; y1 = y;
        z2 = z1; z1 = z;
        sum += z * z;
      }
      segPower[s] += sum / seg;
    }
  }
  const blocks: number[] = [];
  for (let s = 0; s + 4 <= segCount; s++) {
    blocks.push((segPower[s] + segPower[s + 1] + segPower[s + 2] + segPower[s + 3]) / 4);
  }
  const absGated = blocks.filter((p) => p > 0 && toLufs(p) > -70);
  if (!absGated.length) return null;
  const relGate = toLufs(absGated.reduce((a, b) => a + b, 0) / absGated.length) - 10;
  const gated = absGated.filter((p) => toLufs(p) > relGate);
  return { lufs: toLufs(gated.reduce((a, b) => a + b, 0) / gated.length), peak };
}

/** Loudness implied by a ReplayGain track gain tag (and its peak tag, if any). */
export function fromReplayGain(gainDb: number, peak?: number): Loudness | null {
  if (!Number.isFinite(gainDb)) return null;
  return { lufs: REPLAYGAIN_REF - gainDb, peak: peak && peak > 0 ? peak : 1 };
}

/** Gain in dB that brings a song to the target level without clipping its peaks. */
export function gainFor(l: Loudness, target = TARGET_LUFS): number {
  let g = Math.max(MAX_CUT, Math.min(MAX_BOOST, target - l.lufs));
  if (g > 0 && l.peak > 0) g = Math.min(g, Math.max(0, -20 * Math.log10(l.peak) - HEADROOM_DB));
  return g;
}

export const dbToGain = (db: number) => 10 ** (db / 20);
