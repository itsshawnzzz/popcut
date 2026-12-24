/**
 * Built-in sample project. Pictures and music are generated here, so the demo
 * works offline and nothing in the repository has a licence attached to it.
 */
import { imageItem, type ImageItem } from './media';
import { audioContext } from './song';

type Ctx = CanvasRenderingContext2D;
const W = 1080;
const H = 1920;

function sky(c: Ctx, stops: string[]): void {
  const g = c.createLinearGradient(0, 0, 0, H);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
}

function disc(c: Ctx, x: number, y: number, r: number, color: string, glow = 0): void {
  c.save();
  c.shadowColor = color;
  c.shadowBlur = glow;
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

function ridge(c: Ctx, base: number, height: number, color: string, seed: number): void {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, H);
  for (let x = 0; x <= W; x += 12) {
    const n = Math.sin(x * 0.004 + seed) * 0.6 + Math.sin(x * 0.011 + seed * 2.3) * 0.3 + Math.sin(x * 0.03 + seed * 5) * 0.08;
    c.lineTo(x, base - height * n);
  }
  c.lineTo(W, H);
  c.fill();
}

const scenes: [string, (c: Ctx, rand: () => number) => void][] = [
  ['海边日落', (c, rand) => {
    sky(c, ['#27305e', '#b1496b', '#f58f5a', '#ffd08a']);
    disc(c, 540, 1080, 170, '#ffe9b8', 160);
    c.fillStyle = '#3b2c56';
    c.fillRect(0, 1180, W, H);
    for (let i = 0; i < 90; i++) {
      const y = 1190 + i * 8;
      const w = (40 + i * 4) * (0.5 + rand());
      c.fillStyle = `rgba(255,205,140,${0.7 - i * 0.007})`;
      c.fillRect(540 - w / 2 + (rand() - 0.5) * 60, y, w, 4);
    }
  }],
  ['夜晚的窗', (c, rand) => {
    sky(c, ['#0b1026', '#1a2350', '#3a3f78']);
    for (let b = 0; b < 7; b++) {
      const x = b * 160 - 30;
      const top = 500 + rand() * 600;
      c.fillStyle = b % 2 ? '#10142c' : '#161b3a';
      c.fillRect(x, top, 170, H);
      for (let y = top + 40; y < H; y += 62) {
        for (let k = 0; k < 3; k++) {
          c.fillStyle = rand() > 0.45 ? '#ffd27a' : '#232a52';
          c.fillRect(x + 22 + k * 46, y, 28, 36);
        }
      }
    }
  }],
  ['远山', (c) => {
    sky(c, ['#9cc9e6', '#d9ebf2', '#f6efe4']);
    ridge(c, 1000, 190, '#8fb0c6', 1);
    ridge(c, 1200, 170, '#5f879f', 3);
    ridge(c, 1430, 150, '#385f70', 5);
    ridge(c, 1680, 120, '#1b3b45', 8);
  }],
  ['雏菊', (c, rand) => {
    sky(c, ['#3d8f63', '#2c7350', '#1f5a40']);
    for (let i = 0; i < 26; i++) {
      const x = rand() * W;
      const y = rand() * H;
      const r = 55 + rand() * 75;
      for (let p = 0; p < 12; p++) {
        c.save();
        c.translate(x, y);
        c.rotate((p / 12) * Math.PI * 2);
        c.fillStyle = '#fbfbf5';
        c.beginPath();
        c.ellipse(0, -r * 0.65, r * 0.17, r * 0.42, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      disc(c, x, y, r * 0.27, '#f4b72f');
    }
  }],
  ['泳池', (c) => {
    sky(c, ['#5fd0dc', '#2fb3cc', '#1791b5']);
    c.strokeStyle = 'rgba(255,255,255,.35)';
    c.lineWidth = 7;
    for (let y = -40; y < H; y += 74) {
      c.beginPath();
      for (let x = 0; x <= W; x += 14) c.lineTo(x, y + Math.sin(x * 0.012 + y * 0.03) * 26 + Math.sin(x * 0.03 + y) * 9);
      c.stroke();
    }
    c.lineWidth = 92;
    c.strokeStyle = '#ff6f61';
    c.beginPath(); c.arc(620, 1020, 210, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = '#fff6ea';
    for (let k = 0; k < 4; k++) {
      c.beginPath(); c.arc(620, 1020, 210, (k * Math.PI) / 2, (k * Math.PI) / 2 + 0.55); c.stroke();
    }
  }],
  ['沙丘与月亮', (c) => {
    sky(c, ['#2a1f4d', '#6b3f78', '#d57a72']);
    disc(c, 760, 460, 110, '#fff3da', 120);
    ridge(c, 1180, 130, '#b55f53', 2);
    ridge(c, 1400, 150, '#8b4148', 4.4);
    ridge(c, 1660, 130, '#5a2a3c', 7);
  }],
  ['橘子', (c, rand) => {
    sky(c, ['#f7d9a8', '#f3c98a']);
    for (let i = 0; i < 17; i++) {
      const x = 90 + (i % 3) * 430 + (rand() - 0.5) * 120;
      const y = 120 + Math.floor(i / 3) * 330 + (rand() - 0.5) * 90;
      const r = 150 + rand() * 40;
      disc(c, x + 14, y + 22, r, 'rgba(150,80,20,.25)');
      disc(c, x, y, r, '#f0822a');
      disc(c, x, y, r * 0.88, '#ffe2b0');
      for (let k = 0; k < 10; k++) {
        c.save();
        c.translate(x, y);
        c.rotate((k / 10) * Math.PI * 2);
        c.fillStyle = '#fb9d3c';
        c.beginPath();
        c.moveTo(0, -r * 0.08);
        c.lineTo(-r * 0.19, -r * 0.72);
        c.quadraticCurveTo(0, -r * 0.88, r * 0.19, -r * 0.72);
        c.fill();
        c.restore();
      }
    }
  }],
  ['雨夜霓虹', (c, rand) => {
    sky(c, ['#0d0b1f', '#23123d', '#0e1430']);
    const colors = ['#ff4f8b', '#37d6ff', '#ffc94a', '#8f6bff'];
    for (let i = 0; i < 46; i++) {
      c.globalAlpha = 0.16 + rand() * 0.4;
      disc(c, rand() * W, rand() * H, 40 + rand() * 120, colors[i % 4]!, 50);
    }
    c.globalAlpha = 0.35;
    c.strokeStyle = '#dfe8ff';
    c.lineWidth = 3;
    for (let i = 0; i < 160; i++) {
      const x = rand() * W;
      const y = rand() * H;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - 14, y + 80); c.stroke();
    }
    c.globalAlpha = 1;
  }],
];

function rng(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

export function demoMedia(): ImageItem[] {
  return scenes.map(([name, paint], i) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    paint(canvas.getContext('2d')!, rng(i * 97 + 11));
    return imageItem(name, canvas);
  });
}

/** 120 BPM: four quiet bars of chords, then the drums come in. */
export function demoSong(): AudioBuffer {
  const rate = audioContext().sampleRate;
  const step = 0.5;
  const beats = 64;
  const buffer = new AudioBuffer({ length: Math.ceil(rate * step * beats), sampleRate: rate, numberOfChannels: 1 });
  const out = buffer.getChannelData(0);
  const rand = rng(5);
  const add = (at: number, length: number, f: (t: number) => number): void => {
    const from = Math.round(at * rate);
    const n = Math.min(out.length - from, Math.round(length * rate));
    for (let i = 0; i < n; i++) out[from + i]! += f(i / rate);
  };
  const chords = [[220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7], [164.8, 196, 246.9]];

  for (let b = 0; b < beats; b++) {
    const at = b * step;
    const chord = chords[Math.floor(b / 4) % 4]!;
    const full = b >= 16;
    if (b % 4 === 0) {
      add(at, 2, (t) => {
        const env = Math.min(1, t * 12) * Math.exp(-t * 0.9) * 0.06;
        return env * chord.reduce((s, f) => s + Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4.01 * Math.PI * f * t), 0);
      });
    }
    if (!full) continue;
    add(at, 0.3, (t) => 0.62 * Math.exp(-t * 14) * Math.sin(2 * Math.PI * (48 * t + 2.4 * (1 - Math.exp(-t * 38)))));
    if (b % 2 === 1) add(at, 0.18, (t) => 0.2 * Math.exp(-t * 24) * (rand() * 2 - 1));
    add(at + step / 2, 0.06, (t) => 0.1 * Math.exp(-t * 80) * (rand() * 2 - 1));
    for (const half of [0.5, 0.75]) {
      add(at + step * half, 0.2, (t) => 0.16 * Math.exp(-t * 9) * Math.sin(Math.PI * chord[0]! * t));
    }
  }
  return buffer;
}
