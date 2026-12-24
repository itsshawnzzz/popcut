import type { Timeline } from '../core/timeline';
import type { Song } from '../media/song';

export interface StripView { song: Song; timeline: Timeline; time: number }

/** The whole song as a waveform, with a draggable window showing what the reel uses. */
export class Strip {
  private view: StripView | null = null;
  private peaks: Float32Array | null = null;
  private peaksOf: Song | null = null;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly onMove: (songStart: number) => void) {
    let grab: number | null = null;
    const timeAt = (e: PointerEvent): number => {
      const r = canvas.getBoundingClientRect();
      return ((e.clientX - r.left) / r.width) * (this.view?.song.buffer.duration ?? 0);
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.view) return;
      const { songOffset, duration } = this.view.timeline;
      const t = timeAt(e);
      // Inside the window: drag it. Outside: bring its middle here first.
      const inside = t >= songOffset && t <= songOffset + duration;
      grab = inside ? t - songOffset : duration / 2;
      canvas.setPointerCapture(e.pointerId);
      if (!inside) this.onMove(t - grab);
    });
    canvas.addEventListener('pointermove', (e) => { if (grab !== null) this.onMove(timeAt(e) - grab); });
    for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, () => { grab = null; });
    canvas.addEventListener('keydown', (e) => {
      if (!this.view || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      e.preventDefault();
      const beats = (e.shiftKey ? 16 : 1) * (e.key === 'ArrowLeft' ? -1 : 1);
      this.onMove(this.view.timeline.songOffset + (beats * 60) / this.view.song.bpm);
    });
    new ResizeObserver(() => { this.peaksOf = null; this.draw(); }).observe(canvas);
  }

  update(view: StripView | null): void {
    this.view = view;
    this.draw();
  }

  private measure(song: Song, columns: number): Float32Array {
    if (this.peaks && this.peaksOf === song && this.peaks.length === columns) return this.peaks;
    const peaks = new Float32Array(columns);
    const per = song.mono.length / columns;
    let max = 0.001;
    for (let c = 0; c < columns; c++) {
      let p = 0;
      for (let i = Math.floor(c * per); i < (c + 1) * per; i += 8) p = Math.max(p, Math.abs(song.mono[i] ?? 0));
      peaks[c] = p;
      max = Math.max(max, p);
    }
    this.peaks = peaks.map((p) => p / max);
    this.peaksOf = song;
    return this.peaks;
  }

  private draw(): void {
    const { canvas, view } = this;
    if (!view || canvas.clientWidth === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const W = Math.round(canvas.clientWidth * dpr);
    const H = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }

    const css = getComputedStyle(canvas);
    const color = (name: string): string => css.getPropertyValue(name).trim();
    const ctx = canvas.getContext('2d')!;
    const total = view.song.buffer.duration;
    const x = (t: number): number => (t / total) * W;
    const { songOffset, duration, shots } = view.timeline;
    const from = x(songOffset);
    const to = x(Math.min(total, songOffset + duration));
    const wave = H - 12 * dpr;

    ctx.fillStyle = color('--well');
    ctx.fillRect(0, 0, W, H);

    const bar = 3 * dpr;
    const peaks = this.measure(view.song, Math.max(1, Math.floor(W / bar)));
    peaks.forEach((p, i) => {
      const at = i * bar;
      const h = Math.max(dpr, p * wave * 0.86);
      ctx.fillStyle = at >= from && at <= to ? color('--ink') : color('--wave');
      ctx.fillRect(at, (wave - h) / 2, 2 * dpr, h);
    });

    // Beat ticks, only when they are far enough apart to be readable.
    if ((60 / view.song.bpm / total) * W > 4 * dpr) {
      ctx.fillStyle = color('--muted');
      for (const b of view.song.beats) ctx.fillRect(x(b), H - 5 * dpr, dpr, 5 * dpr);
    }
    ctx.fillStyle = color('--accent');
    for (const s of shots) ctx.fillRect(x(songOffset + s.start), H - 10 * dpr, 2 * dpr, 10 * dpr);
    ctx.strokeStyle = color('--accent');
    ctx.lineWidth = 2 * dpr;
    ctx.strokeRect(from + dpr, dpr, Math.max(4 * dpr, to - from - 2 * dpr), H - 2 * dpr);
    ctx.fillRect(x(songOffset + view.time), 0, 2 * dpr, H);

    canvas.setAttribute('aria-valuemin', '0');
    canvas.setAttribute('aria-valuemax', total.toFixed(1));
    canvas.setAttribute('aria-valuenow', songOffset.toFixed(1));
    canvas.setAttribute('aria-valuetext', `从第 ${songOffset.toFixed(1)} 秒开始`);
  }
}
