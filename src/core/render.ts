import { cardAt, type Template } from './template';
import type { Shot, Timeline } from './timeline';

export const REEL_WIDTH = 1080;
export const REEL_HEIGHT = 1920;

export interface Picture { source: CanvasImageSource; width: number; height: number }

export interface Reel {
  timeline: Timeline;
  template: Template;
  text: string;
  speed: number;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function activeShots(timeline: Timeline, t: number): Shot[] {
  return timeline.shots.filter((s) => s.start <= t && t < s.end);
}

/**
 * Draws the reel at time `t`. It depends only on its arguments, which is what
 * makes the exported file match the preview frame for frame.
 */
export function drawReel(
  ctx: Ctx, W: number, H: number, t: number, reel: Reel, pictureOf: (shot: Shot) => Picture | null,
): void {
  const { timeline, template } = reel;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = template.background;
  ctx.fillRect(0, 0, W, H);

  const beat = timeline.beatAt(t);
  const shots = activeShots(timeline, t);
  for (const shot of shots) {
    drawCard(ctx, W, H, template, shot, (beat - shot.startBeat) * reel.speed, pictureOf(shot));
  }

  const newest = shots[shots.length - 1];
  if (template.flash && newest && newest.startBeat > 0) {
    const p = ((beat - newest.startBeat) * reel.speed) / template.flash.beats;
    if (p < 1) {
      ctx.globalAlpha = template.flash.opacity * (1 - p) * (1 - p);
      ctx.fillStyle = template.flash.color;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
  }
  drawText(ctx, W, H, template, reel.text);
}

function drawCard(
  ctx: Ctx, W: number, H: number, tpl: Template, shot: Shot, beats: number, pic: Picture | null,
): void {
  const c = cardAt(tpl, shot.media, beats);
  const w = c.w * W;
  const h = c.h * H;
  if (w < 1 || h < 1 || c.opacity <= 0) return;

  ctx.save();
  ctx.translate(c.x * W, c.y * H);
  ctx.rotate((c.rotate * Math.PI) / 180);
  ctx.globalAlpha = c.opacity;

  const covers = c.w >= 1 && c.h >= 1;
  if (tpl.card.shadow > 0 && !covers) {
    ctx.save();
    ctx.shadowColor = `rgba(0,0,0,${tpl.card.shadow})`;
    ctx.shadowBlur = W * 0.035;
    ctx.shadowOffsetY = W * 0.012;
    ctx.fillStyle = tpl.card.borderColor;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }
  const side = tpl.card.border * w;
  const bottom = tpl.card.borderBottom * w;
  if (side > 0 || bottom > 0) {
    ctx.fillStyle = tpl.card.borderColor;
    ctx.fillRect(-w / 2, -h / 2, w, h);
  }

  const dx = -w / 2 + side;
  const dy = -h / 2 + side;
  const dw = w - side * 2;
  const dh = h - side - Math.max(side, bottom);
  if (pic) {
    const zoom = Math.max(dw / pic.width, dh / pic.height) * (1 + tpl.drift * Math.max(0, beats));
    const sw = dw / zoom;
    const sh = dh / zoom;
    ctx.drawImage(pic.source, (pic.width - sw) / 2, (pic.height - sh) / 2, sw, sh, dx, dy, dw, dh);
  } else {
    ctx.fillStyle = '#7d828c';
    ctx.fillRect(dx, dy, dw, dh);
  }
  ctx.restore();
}

function drawText(ctx: Ctx, W: number, H: number, tpl: Template, raw: string): void {
  const s = tpl.text;
  const text = (s.uppercase ? raw.toUpperCase() : raw).trim();
  if (!text) return;
  const lines = text.split('\n');

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = s.size * W;
  ctx.font = `${s.weight} ${size}px ${s.font}`;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  if (widest > W * 0.86) {
    size *= (W * 0.86) / widest;
    ctx.font = `${s.weight} ${size}px ${s.font}`;
  }
  if (s.shadow > 0) {
    ctx.shadowColor = `rgba(0,0,0,${s.shadow})`;
    ctx.shadowBlur = W * 0.02;
  }
  ctx.fillStyle = s.color;
  const step = size * s.lineHeight;
  lines.forEach((line, i) => {
    ctx.fillText(line, s.x * W, s.y * H + (i - (lines.length - 1) / 2) * step);
  });
  ctx.restore();
}
