import './ui/styles.css';
import { findHighlight, gridBeats } from './core/beat';
import { drawReel, type Reel } from './core/render';
import { buildTimeline, type Timeline } from './core/timeline';
import { demoMedia, demoSong } from './media/demo';
import { exportReel } from './media/export';
import { UserError, isAudio, isMedia, loadMedia, previewPicture, releaseMedia, type MediaItem } from './media/media';
import { analyseSong, loadSong, type Song } from './media/song';
import { templates } from './templates';
import { Player } from './ui/player';
import { Strip } from './ui/strip';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const DEFAULT_BPM = 120;
const LOW_CONFIDENCE = 0.2;
const freeBeats = gridBeats(DEFAULT_BPM, 900);

const state = {
  media: [] as MediaItem[],
  selected: null as number | null,
  song: null as Song | null,
  songStart: 0,
  /** True once the user picked the section by hand; stops auto-selection. */
  startPinned: false,
  template: templates[0]!,
  text: 'made with\npopcut',
  speed: 1,
};
let timeline: Timeline = makeTimeline();
let exporting: AbortController | null = null;
let resultUrl = '';

function makeTimeline(template = state.template, mediaCount = state.media.length): Timeline {
  const { song, songStart, speed } = state;
  return buildTimeline({
    beats: song?.beats ?? freeBeats, bpm: song?.bpm ?? DEFAULT_BPM,
    songStart: song ? songStart : 0, mediaCount, template, speed,
  });
}

function reel(): Reel {
  return { timeline, template: state.template, text: state.text, speed: state.speed };
}

const player = new Player(
  $<HTMLCanvasElement>('preview'),
  { reel, media: () => state.media, song: () => state.song?.buffer ?? null },
  renderTransport,
);
const strip = new Strip($<HTMLCanvasElement>('strip'), (t) => {
  state.startPinned = true;
  state.songStart = t;
  update();
});

// ---------------------------------------------------------------- rendering

/** Recompute everything derived from `state`, then repaint. */
function update(): void {
  const { song } = state;
  if (song) {
    // The reel's length does not depend on where it starts, to within a beat.
    const length = makeTimeline().duration || 10;
    if (!state.startPinned) state.songStart = findHighlight(song.mono, song.monoRate, song.beats, length);
    state.songStart = Math.max(0, Math.min(state.songStart, song.buffer.duration - length));
  }
  timeline = makeTimeline();
  player.refresh();
  renderMedia();
  renderSong();
  renderTemplates();

  const ready = state.media.length > 0;
  $('empty').hidden = ready;
  $<HTMLButtonElement>('play').disabled = !ready;
  $<HTMLInputElement>('seek').disabled = !ready;
  $<HTMLButtonElement>('export').disabled = !ready || exporting !== null;
}

function renderTransport(): void {
  const play = $('play');
  play.classList.toggle('playing', player.playing);
  play.setAttribute('aria-label', player.playing ? '暂停' : '播放');
  const { duration } = timeline;
  $<HTMLInputElement>('seek').value = String(duration ? player.time / duration : 0);
  $('clock').textContent = `${player.time.toFixed(1)} / ${duration.toFixed(1)} 秒`;
  strip.update(state.song ? { song: state.song, timeline, time: player.time } : null);
}

function renderMedia(): void {
  const { media, selected } = state;
  $('media-count').textContent = media.length ? `${media.length} 个` : '';
  $('shuffle').hidden = media.length < 3;
  $('media-tools').hidden = selected === null;
  if (selected !== null) {
    $<HTMLButtonElement>('move-back').disabled = selected === 0;
    $<HTMLButtonElement>('move-on').disabled = selected === media.length - 1;
  }

  $('thumbs').replaceChildren(...media.map((item, i) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'thumb';
    button.title = item.name;
    button.setAttribute('aria-pressed', String(i === selected));
    button.setAttribute('aria-label', `第 ${i + 1} 个：${item.name}`);
    const img = document.createElement('img');
    img.src = item.thumb;
    img.alt = '';
    const badge = document.createElement('span');
    badge.textContent = item.kind === 'video' ? `${i + 1} 视频` : String(i + 1);
    button.append(img, badge);
    button.onclick = () => {
      state.selected = i === state.selected ? null : i;
      renderMedia();
      const shot = timeline.shots[i];
      if (shot && !player.playing) player.seek(shot.start + (state.template.keyframes.at(-1)!.at * 60) / ((state.song?.bpm ?? DEFAULT_BPM) * state.speed));
      ($('thumbs').children[i]?.firstElementChild as HTMLElement | null)?.focus();
    };
    li.draggable = true;
    li.ondragstart = (e) => e.dataTransfer!.setData('application/x-popcut', String(i));
    li.ondragover = (e) => {
      if (!e.dataTransfer!.types.includes('application/x-popcut')) return;
      e.preventDefault();
      li.classList.add('over');
    };
    li.ondragleave = () => li.classList.remove('over');
    li.ondrop = (e) => {
      const from = e.dataTransfer!.getData('application/x-popcut');
      if (from === '') return;
      e.preventDefault();
      move(Number(from), i);
    };
    li.append(button);
    return li;
  }));
}

function renderSong(): void {
  const { song } = state;
  for (const id of ['strip', 'bpm-wrap']) $(id).hidden = !song;
  $('auto-start').hidden = !song || !state.startPinned;
  if (!song) return;
  $('song-name').textContent = song.name;
  const bpm = $<HTMLInputElement>('bpm');
  if (document.activeElement !== bpm) bpm.value = String(Math.round(song.bpm * 10) / 10);

  const hint = $('song-hint');
  const short = timeline.songOffset + timeline.duration > song.buffer.duration + 0.1;
  const unsure = song.beats === song.detected.beats && song.detected.confidence < LOW_CONFIDENCE;
  hint.textContent = short
    ? '这首歌比成片短，结尾会没有声音。可以调快切换速度，或减少素材。'
    : unsure ? '这首歌的节拍不太明显，如果切点对不上，可以手动填 BPM。' : '';
  hint.hidden = hint.textContent === '';
}

function renderTemplates(): void {
  const stand = state.media.slice(0, 6);
  document.querySelectorAll<HTMLCanvasElement>('.template canvas').forEach((canvas, i) => {
    const template = templates[i]!;
    const tl = buildTimeline({
      beats: freeBeats, bpm: DEFAULT_BPM, songStart: 0, mediaCount: Math.max(4, stand.length), template, speed: 1,
    });
    // A moment that shows what the template does: mid-animation, or a full pile.
    const beat = template.keep > 1 ? 4.6 : template.beatsPerShot * 1.3;
    drawReel(
      canvas.getContext('2d')!, canvas.width, canvas.height, (beat * 60) / DEFAULT_BPM,
      { timeline: tl, template, text: '', speed: 1 },
      (shot) => (stand[shot.media] ? previewPicture(stand[shot.media]!) : null),
    );
  });
}

function toast(message: string): void {
  const el = document.createElement('p');
  el.className = 'toast';
  el.textContent = message;
  $('toasts').append(el);
  setTimeout(() => el.remove(), 7000);
}

function report(e: unknown): void {
  if (!(e instanceof UserError)) console.error(e);
  toast(e instanceof UserError ? e.message : `出错了：${e instanceof Error ? e.message : String(e)}`);
}

// ------------------------------------------------------------------ actions

async function addFiles(files: File[]): Promise<void> {
  const songs = files.filter(isAudio);
  const pictures = files.filter((f) => !isAudio(f) && isMedia(f));
  const ignored = files.length - songs.length - pictures.length;
  if (ignored > 0) toast(`有 ${ignored} 个文件不是照片、视频或音乐，已跳过。`);

  // One at a time: decoding twenty 12-megapixel photos at once can exhaust memory.
  for (const file of pictures) {
    try {
      state.media.push(await loadMedia(file));
      update();
    } catch (e) { report(e); }
  }
  const song = songs[0];
  if (song) {
    $('song-name').textContent = '正在找鼓点…';
    try {
      setSong(await loadSong(song));
    } catch (e) {
      $('song-name').textContent = state.song?.name ?? '还没选歌，先按 120 BPM 切换';
      report(e);
    }
  }
}

function setSong(song: Song): void {
  state.song = song;
  state.startPinned = false;
  update();
}

function move(from: number, to: number): void {
  const [item] = state.media.splice(from, 1);
  state.media.splice(to, 0, item!);
  state.selected = to;
  update();
}

async function loadDemo(): Promise<void> {
  if (state.media.length > 0 && !confirm('载入示例会替换掉现在的素材和音乐，继续吗？')) return;
  player.pause();
  state.media.forEach(releaseMedia);
  state.media = demoMedia();
  state.selected = null;
  player.time = 0;
  setSong(await analyseSong('示例鼓点（程序生成）', demoSong()));
}

async function runExport(): Promise<void> {
  player.pause();
  exporting = new AbortController();
  $('export').hidden = true;
  $('progress').hidden = false;
  $('result').textContent = '';
  // The export reads the project while it runs, so the project must hold still.
  document.querySelectorAll<HTMLElement>('.shelf, .song, .templates, .segments, #text, .stage, #demo').forEach((el) => { el.inert = true; });
  const started = performance.now();
  try {
    const { blob, extension } = await exportReel({
      reel: reel(),
      media: state.media,
      song: $<HTMLInputElement>('silent').checked ? null : (state.song?.buffer ?? null),
      signal: exporting.signal,
      onProgress: (p) => {
        $<HTMLProgressElement>('bar').value = p;
        $('percent').textContent = `${Math.round(p * 100)}%`;
      },
    });
    const stamp = new Date().toLocaleString('sv').replace(/[-:]/g, '').replace(' ', '-').slice(0, 13);
    const name = `popcut-${stamp}.${extension}`;
    URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = resultUrl;
    link.download = name;
    link.textContent = name;
    link.click();
    const seconds = Math.max(1, Math.round((performance.now() - started) / 1000));
    $('result').replaceChildren('已保存 ', link, `，${(blob.size / 1e6).toFixed(1)} MB，用时 ${seconds} 秒。`);
    if (extension === 'webm') $('result').append(' 这个浏览器只能导出 WebM，要发 ins 请换 Chrome 或 Edge。');
  } catch (e) {
    if (exporting.signal.aborted) $('result').textContent = '已取消导出。';
    else report(e);
  } finally {
    exporting = null;
    document.querySelectorAll<HTMLElement>('[inert]').forEach((el) => { el.inert = false; });
    $('export').hidden = false;
    $('progress').hidden = true;
    update();
  }
}

// ------------------------------------------------------------------- wiring

$('templates').replaceChildren(...templates.map((t) => {
  const label = document.createElement('label');
  label.className = 'template';
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'template';
  input.checked = t === state.template;
  input.onchange = () => { state.template = t; update(); };
  const canvas = document.createElement('canvas');
  canvas.width = 135;
  canvas.height = 240;
  const words = document.createElement('span');
  const name = document.createElement('strong');
  name.textContent = t.name;
  const about = document.createElement('small');
  about.textContent = t.description;
  words.append(name, about);
  label.append(input, canvas, words);
  return label;
}));

const toggle = (): void => { if (player.playing) player.pause(); else void player.play(); };
$('play').onclick = toggle;
$('seek').oninput = (e) => player.seek(Number((e.target as HTMLInputElement).value) * timeline.duration);
$('demo').onclick = $('demo-2').onclick = () => { loadDemo().catch(report); };
$('export').onclick = () => void runExport();
$('cancel').onclick = () => exporting?.abort();
$('auto-start').onclick = () => { state.startPinned = false; update(); };
$('move-back').onclick = () => move(state.selected!, state.selected! - 1);
$('move-on').onclick = () => move(state.selected!, state.selected! + 1);
$('remove').onclick = () => {
  const [gone] = state.media.splice(state.selected!, 1);
  state.selected = null;
  update();
  releaseMedia(gone!);
};
$('shuffle').onclick = () => {
  for (let i = state.media.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [state.media[i], state.media[j]] = [state.media[j]!, state.media[i]!];
  }
  state.selected = null;
  update();
};
for (const id of ['pick-media', 'pick-song']) {
  $<HTMLInputElement>(id).onchange = (e) => {
    const input = e.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    void addFiles(files);
  };
}
document.querySelectorAll<HTMLInputElement>('input[name="speed"]').forEach((input) => {
  input.onchange = () => { state.speed = Number(input.value); update(); };
});
const text = $<HTMLTextAreaElement>('text');
text.value = state.text;
text.oninput = () => { state.text = text.value; player.draw(); };
$<HTMLInputElement>('bpm').onchange = (e) => {
  const { song } = state;
  const value = Number((e.target as HTMLInputElement).value);
  if (!song || !(value >= 40 && value <= 240)) { renderSong(); return; }
  if (Math.abs(value - song.detected.bpm) < 0.06) {
    song.beats = song.detected.beats;
    song.bpm = song.detected.bpm;
  } else {
    // Keep a beat where the reel starts now, and count evenly from there.
    const step = 60 / value;
    song.beats = gridBeats(value, song.buffer.duration, timeline.songOffset % step);
    song.bpm = value;
  }
  update();
};

const carriesFiles = (e: DragEvent): boolean => e.dataTransfer?.types.includes('Files') ?? false;
document.addEventListener('dragover', (e) => {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  document.body.classList.toggle('dropping', exporting === null);
});
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
document.addEventListener('drop', (e) => {
  if (!carriesFiles(e)) return;
  e.preventDefault();
  document.body.classList.remove('dropping');
  if (exporting === null) void addFiles([...e.dataTransfer!.files]);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== ' ' || (e.target as HTMLElement).closest('button, input, textarea, label')) return;
  e.preventDefault();
  if (exporting === null) toggle();
});
addEventListener('beforeunload', (e) => { if (exporting) e.preventDefault(); });

update();
// Canvas text uses a fallback until the font has loaded, so repaint once it has.
void Promise.all(templates.map((t) => document.fonts.load(`${t.text.weight} 40px ${t.text.font}`))).then(() => player.draw());
