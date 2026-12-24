import {
  AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output,
  QUALITY_HIGH, WebMOutputFormat, canEncodeAudio, canEncodeVideo,
} from 'mediabunny';
import { REEL_HEIGHT, REEL_WIDTH, activeShots, drawReel, type Picture, type Reel } from '../core/render';
import type { Shot } from '../core/timeline';
import { UserError, VIDEO_FORMATS, type MediaItem, type VideoItem } from './media';

export const FPS = 30;
const FADE = 0.4;

export interface ExportOptions {
  reel: Reel;
  media: MediaItem[];
  song: AudioBuffer | null;
  signal: AbortSignal;
  onProgress(fraction: number): void;
}

export interface ExportResult { blob: Blob; extension: 'mp4' | 'webm' }

interface Target { extension: 'mp4' | 'webm'; video: 'avc' | 'vp9' | 'vp8'; audio: 'aac' | 'opus' }

/**
 * MP4 (H.264 + AAC) is what Instagram wants. A browser that cannot encode AAC
 * gets WebM instead, whether or not this reel has sound: Firefox is the one
 * affected, and its H.264 output is not reliable either.
 */
async function pickTarget(): Promise<Target> {
  if (typeof VideoEncoder === 'undefined' || typeof AudioEncoder === 'undefined') {
    throw new UserError('这个浏览器不支持导出视频，请用最新版 Chrome 或 Edge 打开。');
  }
  const size = { width: REEL_WIDTH, height: REEL_HEIGHT, frameRate: FPS, quality: QUALITY_HIGH };
  if ((await canEncodeVideo('avc', size)) && (await canEncodeAudio('aac'))) {
    return { extension: 'mp4', video: 'avc', audio: 'aac' };
  }
  for (const video of ['vp9', 'vp8'] as const) {
    if (await canEncodeVideo(video, size)) return { extension: 'webm', video, audio: 'opus' };
  }
  throw new UserError('这个浏览器不支持导出视频，请用最新版 Chrome 或 Edge 打开。');
}

/** Copies the part of the song under the reel and fades out its end. */
function cutSong(song: AudioBuffer, start: number, duration: number): AudioBuffer {
  const rate = song.sampleRate;
  const length = Math.round(duration * rate);
  const channels = Math.min(2, song.numberOfChannels);
  const out = new AudioBuffer({ length, sampleRate: rate, numberOfChannels: channels });
  const from = Math.round(start * rate);
  const fade = Math.min(length, Math.round(FADE * rate));
  for (let c = 0; c < channels; c++) {
    const data = out.getChannelData(c);
    data.set(song.getChannelData(c).subarray(from, from + length));
    for (let i = 0; i < fade; i++) data[length - 1 - i]! *= i / fade;
  }
  return out;
}

/** Decodes a clip frame by frame, looping it if the shot outlasts it. */
class ClipReader {
  private readonly input: Input;
  private frames: AsyncGenerator<{ canvas: CanvasImageSource } | null> | null = null;
  current: Picture | null = null;

  constructor(private readonly item: VideoItem, private readonly times: number[]) {
    this.input = new Input({ source: new BlobSource(item.file), formats: VIDEO_FORMATS });
  }

  private async open(): Promise<AsyncGenerator<{ canvas: CanvasImageSource } | null>> {
    const track = (await this.input.getPrimaryVideoTrack())!;
    const first = await track.getFirstTimestamp();
    const length = (await track.computeDuration()) - first;
    return new CanvasSink(track).canvasesAtTimestamps(this.times.map((t) => first + (t % length)));
  }

  async advance(): Promise<void> {
    this.frames ??= await this.open();
    const next = await this.frames.next();
    if (!next.done && next.value) {
      this.current = { source: next.value.canvas, width: this.item.width, height: this.item.height };
    }
  }

  async close(): Promise<void> {
    await this.frames?.return(undefined);
    this.input.dispose();
  }
}

export async function exportReel(opts: ExportOptions): Promise<ExportResult> {
  const { reel, media, song, signal, onProgress } = opts;
  const { timeline } = reel;
  const target = await pickTarget();
  const total = Math.max(1, Math.round(timeline.duration * FPS));

  const canvas = document.createElement('canvas');
  canvas.width = REEL_WIDTH;
  canvas.height = REEL_HEIGHT;
  const ctx = canvas.getContext('2d', { alpha: false })!;

  const output = new Output({
    format: target.extension === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    target: new BufferTarget(),
  });
  const video = new CanvasSource(canvas, { codec: target.video, quality: QUALITY_HIGH, keyFrameInterval: 1 });
  output.addVideoTrack(video, { frameRate: FPS });
  const audio = song ? new AudioBufferSource({ codec: target.audio, quality: QUALITY_HIGH }) : null;
  if (audio) output.addAudioTrack(audio);

  // Work out in advance which frames each clip has to supply.
  const readers = new Map<Shot, ClipReader>();
  for (const shot of timeline.shots) {
    const item = media[shot.media]!;
    if (item.kind !== 'video') continue;
    const times: number[] = [];
    for (let i = 0; i < total; i++) {
      const t = i / FPS;
      if (shot.start <= t && t < shot.end) times.push(t - shot.start);
    }
    readers.set(shot, new ClipReader(item, times));
  }
  const pictureOf = (shot: Shot): Picture | null => {
    const item = media[shot.media]!;
    if (item.kind === 'video') return readers.get(shot)!.current;
    return { source: item.bitmap, width: item.width, height: item.height };
  };

  try {
    await output.start();
    if (audio && song) {
      await audio.add(cutSong(song, timeline.songOffset, timeline.duration));
      audio.close();
    }
    for (let i = 0; i < total; i++) {
      signal.throwIfAborted();
      const t = i / FPS;
      await Promise.all(activeShots(timeline, t).map((s) => readers.get(s)?.advance()));
      drawReel(ctx, REEL_WIDTH, REEL_HEIGHT, t, reel, pictureOf);
      await video.add(t, 1 / FPS);
      if (i % 5 === 0) {
        onProgress(i / total);
        // Let the page repaint, or the progress bar and Cancel would freeze.
        await new Promise((r) => setTimeout(r));
      }
    }
    video.close();
    await output.finalize();
    onProgress(1);
    const type = target.extension === 'mp4' ? 'video/mp4' : 'video/webm';
    return { blob: new Blob([output.target.buffer!], { type }), extension: target.extension };
  } catch (e) {
    if (output.state !== 'finalized') await output.cancel().catch(() => undefined);
    throw e;
  } finally {
    await Promise.all([...readers.values()].map((r) => r.close()));
  }
}
