import { describe, expect, it } from 'vitest';
import { detectBeats, findHighlight, gridBeats } from '../src/core/beat';

const SR = 22050;

/** Deterministic noise, so a failure can be reproduced. */
function rng(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 31 - 1;
  };
}

/** Kick on every beat, off-beat hats, a pad chord and a noise floor. */
function drumLoop(bpm: number, seconds: number, first = 0.3, noise = 0.01): Float32Array {
  const out = new Float32Array(Math.floor(SR * seconds));
  const rand = rng(7);
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    out[i] = noise * rand() + 0.05 * Math.sin(2 * Math.PI * 220 * t) + 0.05 * Math.sin(2 * Math.PI * 277 * t);
  }
  const step = 60 / bpm;
  for (let b = 0; first + b * step < seconds; b++) {
    const kick = Math.floor((first + b * step) * SR);
    for (let i = 0; i < SR * 0.15 && kick + i < out.length; i++) {
      const t = i / SR;
      out[kick + i]! += 0.8 * Math.exp(-t * 28) * Math.sin(2 * Math.PI * (50 + 90 * Math.exp(-t * 40)) * t);
    }
    const hat = Math.floor((first + (b + 0.5) * step) * SR);
    for (let i = 0; i < SR * 0.04 && hat + i < out.length; i++) out[hat + i]! += 0.15 * Math.exp((-i / SR) * 90) * rand();
  }
  return out;
}

describe('detectBeats', () => {
  it.each([84, 96, 110, 120, 128, 140, 150])('finds %i BPM and lands on the kicks', (bpm) => {
    const { bpm: got, beats } = detectBeats(drumLoop(bpm, 20), SR);
    expect(Math.abs(got - bpm)).toBeLessThan(1.5);

    const step = 60 / bpm;
    const inner = beats.filter((t) => t > 1 && t < 19);
    const errors = inner.map((t) => {
      const phase = (t - 0.3) / step;
      return Math.abs(phase - Math.round(phase)) * step;
    });
    // 40 ms is about one video frame at 25 fps.
    expect(Math.max(...errors)).toBeLessThan(0.04);
  });

  it('survives a noisy recording', () => {
    expect(Math.abs(detectBeats(drumLoop(120, 20, 0.3, 0.12), SR).bpm - 120)).toBeLessThan(1.5);
  });

  it('falls back to an even grid for silence', () => {
    const r = detectBeats(new Float32Array(SR * 5), SR);
    expect(r.confidence).toBe(0);
    expect(r.beats).toEqual(gridBeats(120, 5));
  });

  it('covers the whole track with ascending beats', () => {
    const { beats } = detectBeats(drumLoop(120, 20), SR);
    expect(beats[0]).toBeLessThan(0.51);
    expect(beats.at(-1)).toBeGreaterThan(19.4);
    expect(beats.every((t, i) => i === 0 || t > beats[i - 1]!)).toBe(true);
  });
});

describe('findHighlight', () => {
  it('prefers the loud part of the song', () => {
    const quiet = drumLoop(120, 30).map((v) => v * 0.2);
    const loud = drumLoop(120, 30);
    const song = quiet.map((v, i) => (i > SR * 15 ? loud[i]! : v));
    const { beats } = detectBeats(song, SR);
    expect(findHighlight(song, SR, beats, 8)).toBeGreaterThan(14.4);
  });

  it('starts at the beginning when the track is even', () => {
    const song = drumLoop(120, 30);
    const { beats } = detectBeats(song, SR);
    expect(findHighlight(song, SR, beats, 8)).toBeLessThan(2);
  });
});
