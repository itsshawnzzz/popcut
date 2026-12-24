import type { Template } from './template';

export interface Shot {
  /** Index into the media list. */
  media: number;
  /** Position in beats, counted from the first beat of the reel. */
  startBeat: number;
  /** Seconds from the start of the reel. */
  start: number;
  /** Seconds at which this shot is no longer drawn. */
  end: number;
}

export interface Timeline {
  shots: Shot[];
  duration: number;
  /** Song time, in seconds, that plays at reel time 0. */
  songOffset: number;
  /** Continuous beat position at reel time `t`; follows tempo drift. */
  beatAt(t: number): number;
}

export interface TimelineInput {
  /** Beat times in the song, in seconds. */
  beats: number[];
  bpm: number;
  /** Where in the song the reel starts. Snapped to the nearest beat. */
  songStart: number;
  mediaCount: number;
  template: Template;
  /** 1 = as the template says, 2 = twice as fast, 0.5 = half speed. */
  speed: number;
}

/** Index of the beat closest to `t`. */
export function nearestBeat(beats: number[], t: number): number {
  let best = 0;
  for (let i = 1; i < beats.length; i++) {
    if (Math.abs(beats[i]! - t) < Math.abs(beats[best]! - t)) best = i;
  }
  return best;
}

export function buildTimeline(input: TimelineInput): Timeline {
  const { beats, bpm, songStart, mediaCount, template, speed } = input;
  const step = 60 / bpm;
  const first = nearestBeat(beats, songStart);
  const origin = beats[first] ?? 0;

  // Reel time of beat k. Past the end of the song, carry on at a steady tempo.
  const timeOf = (k: number): number => {
    const whole = Math.floor(k);
    const at = (i: number): number => {
      const idx = first + i;
      if (beats.length === 0) return i * step;
      if (idx < beats.length) return beats[idx]! - origin;
      return beats[beats.length - 1]! - origin + (idx - beats.length + 1) * step;
    };
    const a = at(whole);
    return k === whole ? a : a + (at(whole + 1) - a) * (k - whole);
  };

  const per = template.beatsPerShot / speed;
  const totalBeats = mediaCount * per + template.tailBeats;
  const shots: Shot[] = [];
  for (let i = 0; i < mediaCount; i++) {
    const startBeat = i * per;
    const covered = i + template.keep + 1 < mediaCount;
    const goneBeat = covered ? startBeat + per * (template.keep + 1) : totalBeats;
    shots.push({ media: i, startBeat, start: timeOf(startBeat), end: timeOf(goneBeat) });
  }
  const duration = mediaCount === 0 ? 0 : timeOf(totalBeats);

  const marks: number[] = [];
  for (let k = 0; k <= Math.ceil(totalBeats) + 1; k++) marks.push(timeOf(k));
  const beatAt = (t: number): number => {
    let lo = 0;
    let hi = marks.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (marks[mid]! <= t) lo = mid; else hi = mid;
    }
    return lo + (t - marks[lo]!) / (marks[hi]! - marks[lo]!);
  };

  return { shots, duration, songOffset: origin, beatAt };
}
