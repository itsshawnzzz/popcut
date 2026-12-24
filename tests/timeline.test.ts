import { describe, expect, it } from 'vitest';
import { gridBeats } from '../src/core/beat';
import { cardAt, validateTemplate } from '../src/core/template';
import { buildTimeline } from '../src/core/timeline';
import { templates } from '../src/templates';

const byId = (id: string) => templates.find((t) => t.id === id)!;
const base = { beats: gridBeats(120, 60), bpm: 120, songStart: 0, speed: 1 };

describe('buildTimeline', () => {
  it('gives every picture one shot, on the beat', () => {
    const tl = buildTimeline({ ...base, mediaCount: 5, template: byId('pop') });
    expect(tl.shots.map((s) => s.start)).toEqual([0, 1, 2, 3, 4]);
    expect(tl.duration).toBe(5);
  });

  it('halves the length at double speed', () => {
    const tl = buildTimeline({ ...base, mediaCount: 4, template: byId('pop'), speed: 2 });
    expect(tl.duration).toBe(2);
  });

  it('snaps the start to the nearest beat', () => {
    const tl = buildTimeline({ ...base, songStart: 10.1, mediaCount: 3, template: byId('pop') });
    expect(tl.songOffset).toBe(10);
  });

  it('follows uneven beats instead of assuming a fixed tempo', () => {
    const tl = buildTimeline({ ...base, beats: [0, 0.5, 1.1, 1.8, 2.6, 3.5], mediaCount: 3, template: byId('flash') });
    expect(tl.shots.map((s) => s.start)).toEqual([0, 0.5, 1.1]);
    expect(tl.beatAt(1.1)).toBeCloseTo(2);
    expect(tl.beatAt(1.45)).toBeCloseTo(2.5);
  });

  it('keeps going at a steady tempo when the song is too short', () => {
    const tl = buildTimeline({ ...base, beats: [0, 0.5, 1], mediaCount: 10, template: byId('pop') });
    expect(tl.duration).toBeCloseTo(10);
  });

  it('never leaves a gap with nothing on screen', () => {
    for (const template of templates) {
      for (const speed of [0.5, 1, 2]) {
        for (const mediaCount of [1, 2, 9, 12]) {
          const tl = buildTimeline({ ...base, mediaCount, template, speed });
          for (let t = 0; t < tl.duration; t += 1 / 30) {
            expect(tl.shots.some((s) => s.start <= t && t < s.end)).toBe(true);
          }
        }
      }
    }
  });

  it('handles an empty project', () => {
    expect(buildTimeline({ ...base, mediaCount: 0, template: byId('pop') })).toMatchObject({ shots: [], duration: 0 });
  });
});

describe('templates', () => {
  it.each(templates.map((t) => [t.id, t] as const))('%s is valid', (_id, t) => {
    expect(validateTemplate(t)).toEqual([]);
  });

  it('pop lands full screen exactly one beat after it appears', () => {
    const pop = byId('pop');
    expect(cardAt(pop, 1, 0).w).toBe(0);
    expect(cardAt(pop, 1, 0.5).w).toBeLessThan(0.4);
    expect(cardAt(pop, 1, 1)).toMatchObject({ w: 1, h: 1, x: 0.5, y: 0.5 });
  });

  it('opens on a full picture rather than an empty frame', () => {
    expect(cardAt(byId('pop'), 0, 0).w).toBe(1);
  });

  it('reports mistakes in a template file', () => {
    const bad = { ...byId('pop'), id: 'Bad Id', beatsPerShot: 0.5 };
    expect(validateTemplate(bad).length).toBeGreaterThanOrEqual(2);
  });
});
