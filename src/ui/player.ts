import { activeShots, drawReel, type Reel } from '../core/render';
import { previewPicture, type MediaItem } from '../media/media';
import { audioContext } from '../media/song';

export interface PlayerSource {
  reel(): Reel;
  media(): MediaItem[];
  song(): AudioBuffer | null;
}

/** Live preview. The audio clock is the only clock, so sound and picture agree. */
export class Player {
  time = 0;
  playing = false;
  private node: AudioBufferSourceNode | null = null;
  /** Audio-clock time that corresponds to reel time 0. */
  private zero = 0;
  private raf = 0;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly source: PlayerSource,
    private readonly onChange: () => void,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
  }

  async play(): Promise<void> {
    if (this.playing || this.source.reel().timeline.duration <= 0) return;
    this.playing = true;
    this.onChange();
    await audioContext().resume();
    if (!this.playing) return;
    this.startAudio();
    this.raf = requestAnimationFrame(this.tick);
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.stopAudio();
    this.draw();
    this.onChange();
  }

  seek(t: number): void {
    const { duration } = this.source.reel().timeline;
    this.time = Math.max(0, Math.min(t, Math.max(0, duration - 0.001)));
    if (this.playing) this.startAudio();
    this.draw();
    this.onChange();
  }

  /** Call after the project changed: keeps playing from the same place. */
  refresh(): void {
    if (this.source.reel().timeline.duration <= 0) this.pause();
    this.seek(this.time);
  }

  private startAudio(): void {
    this.stopAudio();
    const audio = audioContext();
    const at = audio.currentTime + 0.03;
    this.zero = at - this.time;
    const buffer = this.source.song();
    if (!buffer) return;
    const { timeline } = this.source.reel();
    const from = timeline.songOffset + this.time;
    if (from >= buffer.duration) return;
    this.node = audio.createBufferSource();
    this.node.buffer = buffer;
    this.node.connect(audio.destination);
    this.node.start(at, from, Math.max(0, timeline.duration - this.time));
  }

  private stopAudio(): void {
    this.node?.stop();
    this.node?.disconnect();
    this.node = null;
  }

  private readonly tick = (): void => {
    if (!this.playing) return;
    const audio = audioContext();
    const { duration } = this.source.reel().timeline;
    const now = audio.currentTime - (audio.outputLatency || 0) - this.zero;
    if (now >= duration) {
      this.time = 0;
      this.startAudio();
    } else {
      this.time = Math.max(0, now);
    }
    this.draw();
    this.onChange();
    this.raf = requestAnimationFrame(this.tick);
  };

  draw(): void {
    const reel = this.source.reel();
    const media = this.source.media();
    this.syncClips(reel, media);
    drawReel(this.ctx, this.canvas.width, this.canvas.height, this.time, reel, (shot) => {
      const item = media[shot.media];
      return item ? previewPicture(item) : null;
    });
  }

  /** Clips run on their own <video> clock; nudge them only when they drift. */
  private syncClips(reel: Reel, media: MediaItem[]): void {
    const active = activeShots(reel.timeline, this.time);
    media.forEach((item, i) => {
      if (item.kind !== 'video') return;
      const el = item.element;
      const shot = active.find((s) => s.media === i);
      if (!shot) {
        if (!el.paused) el.pause();
        return;
      }
      const want = (this.time - shot.start) % item.duration;
      if (this.playing) {
        if (Math.abs(el.currentTime - want) > 0.2) el.currentTime = want;
        if (el.paused) void el.play().catch(() => undefined);
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - want) > 0.02) {
          el.addEventListener('seeked', () => { if (!this.playing) this.draw(); }, { once: true });
          el.currentTime = want;
        }
      }
    });
  }
}
