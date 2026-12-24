import type { BeatResult } from '../core/beat';
import BeatWorker from './beat.worker?worker&inline';
import { UserError } from './media';

export interface Song {
  name: string;
  buffer: AudioBuffer;
  /** Low-rate mono copy, used for analysis and for drawing the waveform. */
  mono: Float32Array;
  monoRate: number;
  detected: BeatResult;
  /** What the timeline uses; differs from `detected` after a manual BPM. */
  beats: number[];
  bpm: number;
}

let shared: AudioContext | null = null;
export function audioContext(): AudioContext {
  return (shared ??= new AudioContext());
}

export async function loadSong(file: File): Promise<Song> {
  let buffer: AudioBuffer;
  try {
    buffer = await audioContext().decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new UserError(`${file.name} 打不开，换成 MP3、M4A 或 WAV 再试。`);
  }
  return analyseSong(file.name.replace(/\.[^.]+$/, ''), buffer);
}

export async function analyseSong(name: string, buffer: AudioBuffer): Promise<Song> {
  const { mono, monoRate } = downmix(buffer);
  const detected = await detectInWorker(mono, monoRate);
  return { name, buffer, mono, monoRate, detected, beats: detected.beats, bpm: detected.bpm };
}

/** Averages the channels and brings the rate down to roughly 22 kHz. */
function downmix(buffer: AudioBuffer): { mono: Float32Array; monoRate: number } {
  const factor = Math.max(1, Math.round(buffer.sampleRate / 22050));
  const mono = new Float32Array(Math.floor(buffer.length / factor));
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < mono.length; i++) {
      let s = 0;
      for (let j = 0; j < factor; j++) s += data[i * factor + j]!;
      mono[i]! += s / (factor * buffer.numberOfChannels);
    }
  }
  return { mono, monoRate: buffer.sampleRate / factor };
}

function detectInWorker(mono: Float32Array, rate: number): Promise<BeatResult> {
  return new Promise((resolve, reject) => {
    const worker = new BeatWorker();
    worker.onmessage = (e: MessageEvent<BeatResult>) => { resolve(e.data); worker.terminate(); };
    worker.onerror = (e) => { reject(new Error(e.message || 'beat worker failed')); worker.terminate(); };
    worker.postMessage({ mono, rate });
  });
}
