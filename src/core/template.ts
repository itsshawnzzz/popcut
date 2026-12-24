/**
 * A template is plain data (see src/templates/*.json). The renderer knows
 * nothing about individual templates, so adding one never needs new code.
 */

export type EaseName = 'linear' | 'in' | 'out' | 'inOut' | 'back';

export interface Keyframe {
  /** Beats after the shot starts (already corrected for the speed setting). */
  at: number;
  /** Card size as a fraction of the reel's width and height. */
  w: number;
  h: number;
  /** Card centre, 0..1. "slot" uses the template's rotating slot list. */
  x: number | 'slot';
  y: number | 'slot';
  /** Degrees. "slot" uses the slot's angle. */
  rotate?: number | 'slot';
  opacity?: number;
  /** Easing used to arrive at this keyframe. */
  ease?: EaseName;
}

export interface Slot { x: number; y: number; rotate: number }

export interface Template {
  id: string;
  name: string;
  description: string;
  beatsPerShot: number;
  /** Extra beats to hold the final picture. */
  tailBeats: number;
  /** How many earlier shots stay visible underneath the current one. */
  keep: number;
  /** Start with the first shot already settled instead of animating it in. */
  startSettled: boolean;
  background: string;
  card: { border: number; borderBottom: number; borderColor: string; shadow: number };
  slots: Slot[];
  keyframes: Keyframe[];
  /** Slow zoom inside the picture, per beat. */
  drift: number;
  /** Full-frame flash on each cut. */
  flash?: { color: string; opacity: number; beats: number };
  text: {
    font: string;
    weight: number;
    /** Fraction of the reel's width. */
    size: number;
    lineHeight: number;
    color: string;
    x: number;
    y: number;
    uppercase: boolean;
    shadow: number;
  };
}

export interface CardState { w: number; h: number; x: number; y: number; rotate: number; opacity: number }

const EASE: Record<EaseName, (t: number) => number> = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2),
};

function resolve(k: Keyframe, slot: Slot): CardState {
  return {
    w: k.w,
    h: k.h,
    x: k.x === 'slot' ? slot.x : k.x,
    y: k.y === 'slot' ? slot.y : k.y,
    rotate: k.rotate === 'slot' ? slot.rotate : (k.rotate ?? 0),
    opacity: k.opacity ?? 1,
  };
}

/** Card placement `beats` after shot number `index` started. */
export function cardAt(tpl: Template, index: number, beats: number): CardState {
  const slot = tpl.slots[index % tpl.slots.length] ?? { x: 0.5, y: 0.5, rotate: 0 };
  const keys = tpl.keyframes;
  const last = keys[keys.length - 1]!;
  if ((index === 0 && tpl.startSettled) || beats >= last.at) return resolve(last, slot);
  if (beats <= keys[0]!.at) return resolve(keys[0]!, slot);

  let i = 1;
  while (keys[i]!.at < beats) i++;
  const from = resolve(keys[i - 1]!, slot);
  const to = resolve(keys[i]!, slot);
  const span = keys[i]!.at - keys[i - 1]!.at;
  const p = EASE[keys[i]!.ease ?? 'inOut']((beats - keys[i - 1]!.at) / span);
  const mix = (a: number, b: number): number => a + (b - a) * p;
  return {
    w: Math.max(0, mix(from.w, to.w)),
    h: Math.max(0, mix(from.h, to.h)),
    x: mix(from.x, to.x),
    y: mix(from.y, to.y),
    rotate: mix(from.rotate, to.rotate),
    opacity: Math.max(0, Math.min(1, mix(from.opacity, to.opacity))),
  };
}

/** Returns a list of problems; empty means the template is usable. */
export function validateTemplate(t: Template): string[] {
  const errors: string[] = [];
  if (!/^[a-z0-9-]+$/.test(t.id)) errors.push('id must be lowercase letters, digits or dashes');
  if (!(t.beatsPerShot > 0)) errors.push('beatsPerShot must be positive');
  if (!(t.tailBeats >= 0)) errors.push('tailBeats must be 0 or more');
  if (!(t.keep >= 0)) errors.push('keep must be 0 or more');
  if (t.slots.length === 0) errors.push('slots must not be empty');
  if (t.keyframes.length === 0) errors.push('keyframes must not be empty');
  t.keyframes.forEach((k, i) => {
    if (i > 0 && k.at <= t.keyframes[i - 1]!.at) errors.push(`keyframes[${i}].at must increase`);
    if (k.at > t.beatsPerShot) errors.push(`keyframes[${i}].at is after the shot ends`);
    if (k.ease && !(k.ease in EASE)) errors.push(`keyframes[${i}].ease is unknown`);
  });
  return errors;
}
