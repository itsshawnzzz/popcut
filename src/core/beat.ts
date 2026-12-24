/**
 * Beat detection, with no dependency on the browser so it can be unit tested.
 *
 *   samples -> onset envelope (spectral flux) -> tempo (autocorrelation)
 *           -> beat positions (dynamic programming, after Ellis 2007)
 */

export interface BeatResult {
  bpm: number;
  /** Beat times in seconds, ascending, covering the whole track. */
  beats: number[];
  /** 0..1, how periodic the track is. Low values mean "do not trust the BPM". */
  confidence: number;
}

const FRAME = 1024;
const MIN_BPM = 60;
const MAX_BPM = 190;

/** In-place radix-2 FFT. `re` and `im` must have a power-of-two length. */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const r = re[i]!; re[i] = re[j]!; re[j] = r;
      const m = im[i]!; im[i] = im[j]!; im[j] = m;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const step = (-2 * Math.PI) / len;
    for (let k = 0; k < half; k++) {
      const wr = Math.cos(step * k);
      const wi = Math.sin(step * k);
      for (let i = k; i < n; i += len) {
        const j = i + half;
        const tr = re[j]! * wr - im[j]! * wi;
        const ti = re[j]! * wi + im[j]! * wr;
        re[j] = re[i]! - tr; im[j] = im[i]! - ti;
        re[i] = re[i]! + tr; im[i] = im[i]! + ti;
      }
    }
  }
}

/** How much the spectrum grew since the previous frame, one value per hop. */
export function onsetEnvelope(samples: Float32Array, sampleRate: number): { env: Float32Array; fps: number } {
  const hop = Math.max(1, Math.round(sampleRate / 100));
  const frames = Math.max(0, Math.floor((samples.length - FRAME) / hop) + 1);
  const env = new Float32Array(frames);
  const win = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FRAME);

  // Log-spaced bands: a kick should weigh as much as a wall of hi-hats.
  const edges: number[] = [];
  const top = Math.min(sampleRate / 2, 10000);
  for (let b = 0; b <= 24; b++) {
    edges.push(Math.round(((40 * Math.pow(top / 40, b / 24)) / sampleRate) * FRAME));
  }

  const re = new Float32Array(FRAME);
  const im = new Float32Array(FRAME);
  let prev = new Float32Array(24);
  let cur = new Float32Array(24);
  for (let f = 0; f < frames; f++) {
    const off = f * hop;
    for (let i = 0; i < FRAME; i++) { re[i] = samples[off + i]! * win[i]!; im[i] = 0; }
    fft(re, im);
    let flux = 0;
    for (let b = 0; b < 24; b++) {
      const lo = edges[b]!;
      const hi = Math.max(lo + 1, edges[b + 1]!);
      let sum = 0;
      for (let k = lo; k < hi; k++) sum += re[k]! * re[k]! + im[k]! * im[k]!;
      cur[b] = Math.log1p(100 * Math.sqrt(sum / (hi - lo)));
      if (f > 0) flux += Math.max(0, cur[b]! - prev[b]!);
    }
    env[f] = flux;
    [prev, cur] = [cur, prev];
  }
  return { env: normalize(env), fps: sampleRate / hop };
}

/** Subtract a local mean, clip at zero, scale to unit variance. */
function normalize(env: Float32Array): Float32Array {
  const n = env.length;
  const out = new Float32Array(n);
  const r = 40;
  let sum = 0;
  let count = 0;
  for (let i = 0; i < Math.min(r, n); i++) { sum += env[i]!; count++; }
  for (let i = 0; i < n; i++) {
    if (i + r < n) { sum += env[i + r]!; count++; }
    if (i - r - 1 >= 0) { sum -= env[i - r - 1]!; count--; }
    out[i] = Math.max(0, env[i]! - sum / count);
  }
  let sq = 0;
  for (const v of out) sq += v * v;
  const std = Math.sqrt(sq / Math.max(1, n)) || 1;
  for (let i = 0; i < n; i++) out[i] = out[i]! / std;
  return out;
}

function estimateTempo(env: Float32Array, fps: number): { period: number; confidence: number } {
  const n = env.length;
  const maxLag = Math.min(n - 1, Math.ceil((60 / MIN_BPM) * fps * 4) + 2);
  const ac = new Float32Array(maxLag + 1);
  for (let lag = 0; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = lag; i < n; i++) s += env[i]! * env[i - lag]!;
    ac[lag] = s / Math.max(1, n - lag);
  }
  const at = (x: number): number => {
    const i = Math.floor(x);
    if (i + 1 > maxLag) return 0;
    return ac[i]! + (ac[i + 1]! - ac[i]!) * (x - i);
  };

  let best = { period: fps * 0.5, score: -Infinity };
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.25) {
    const p = (60 / bpm) * fps;
    // Real beats repeat at 2x and 4x the period too; this also refines the BPM.
    const comb = at(p) + 0.6 * at(2 * p) + 0.4 * at(4 * p);
    // Mild preference for tempos people tap to, to settle half/double ambiguity.
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 118) / 0.7, 2));
    const score = comb * prior;
    if (score > best.score) best = { period: p, score };
  }
  const confidence = ac[0]! > 0 ? Math.max(0, Math.min(1, at(best.period) / ac[0]!)) : 0;
  return { period: best.period, confidence };
}

/** Choose the beat sequence that hits strong onsets while staying near `period`. */
function trackBeats(env: Float32Array, period: number): number[] {
  const n = env.length;
  const score = new Float32Array(n);
  const back = new Int32Array(n).fill(-1);
  const lo = Math.max(1, Math.round(period * 0.5));
  const hi = Math.round(period * 2);
  const penalty = new Float32Array(hi + 1);
  for (let d = lo; d <= hi; d++) penalty[d] = -100 * Math.pow(Math.log(d / period), 2);

  for (let i = 0; i < n; i++) {
    let bestPrev = 0;
    let bestIdx = -1;
    for (let d = lo; d <= hi && i - d >= 0; d++) {
      const s = score[i - d]! + penalty[d]!;
      if (s > bestPrev) { bestPrev = s; bestIdx = i - d; }
    }
    score[i] = env[i]! + bestPrev;
    back[i] = bestIdx;
  }

  let end = n - 1;
  for (let i = Math.max(0, n - Math.ceil(period)); i < n; i++) if (score[i]! > score[end]!) end = i;
  const frames: number[] = [];
  for (let i = end; i >= 0; i = back[i]!) frames.push(i);
  return frames.reverse();
}

/** Evenly spaced beats, used for silence and as a manual fallback. */
export function gridBeats(bpm: number, duration: number, offset = 0): number[] {
  const step = 60 / bpm;
  const out: number[] = [];
  for (let i = 0; offset + i * step <= duration; i++) out.push(offset + i * step);
  return out;
}

export function detectBeats(samples: Float32Array, sampleRate: number): BeatResult {
  const duration = samples.length / sampleRate;
  const { env, fps } = onsetEnvelope(samples, sampleRate);
  const silent = !env.some((v) => v > 0);
  if (silent || duration < 2) return { bpm: 120, beats: gridBeats(120, duration), confidence: 0 };

  const { period, confidence } = estimateTempo(env, fps);
  // A flux peak appears when the onset enters the window, ahead of its centre.
  const lag = (FRAME * 0.75) / sampleRate;
  const raw = trackBeats(env, period).map((f) => f / fps + lag);

  // Extend to both ends so intros and fade-outs still have beats.
  const step = period / fps;
  const beats = raw.filter((t) => t >= 0 && t <= duration);
  if (beats.length === 0) return { bpm: 60 / step, beats: gridBeats(60 / step, duration), confidence: 0 };
  while (beats[0]! - step >= 0) beats.unshift(beats[0]! - step);
  while (beats[beats.length - 1]! + step <= duration) beats.push(beats[beats.length - 1]! + step);

  return { bpm: 60 / step, beats, confidence };
}

/** Start of the loudest stretch of `length` seconds, snapped to a beat. */
export function findHighlight(samples: Float32Array, sampleRate: number, beats: number[], length: number): number {
  const block = Math.round(sampleRate / 10);
  const n = Math.floor(samples.length / block);
  const acc = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * block; j < (i + 1) * block; j++) s += samples[j]! * samples[j]!;
    acc[i + 1] = acc[i]! + Math.sqrt(s / block);
  }
  const span = Math.round(length * 10);
  let best = beats[0] ?? 0;
  let bestEnergy = -1;
  for (const b of beats) {
    const i = Math.floor(b * 10);
    if (i + span > n) break;
    const e = acc[i + span]! - acc[i]!;
    // Require a clear win, so an even track starts at its beginning.
    if (e > bestEnergy * 1.02) { bestEnergy = e; best = b; }
  }
  return best;
}
