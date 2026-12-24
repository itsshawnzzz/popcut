import { BlobSource, Input, MATROSKA, MP4, QTFF, WEBM } from 'mediabunny';
import { REEL_HEIGHT, REEL_WIDTH, type Picture } from '../core/render';

interface Base { id: number; name: string; width: number; height: number; thumb: string }
export interface ImageItem extends Base { kind: 'image'; bitmap: ImageBitmap | HTMLCanvasElement }
export interface VideoItem extends Base { kind: 'video'; file: Blob; element: HTMLVideoElement; duration: number }
export type MediaItem = ImageItem | VideoItem;

/** An error whose message is meant to be shown to the user as is. */
export class UserError extends Error {}

export const VIDEO_FORMATS = [MP4, QTFF, WEBM, MATROSKA];

let nextId = 1;

export function isMedia(file: File): boolean {
  return /^(image|video)\//.test(file.type) || /\.(heic|heif|mov|mkv)$/i.test(file.name);
}

export function isAudio(file: File): boolean {
  return file.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(file.name);
}

export async function loadMedia(file: File): Promise<MediaItem> {
  const video = file.type.startsWith('video/') || /\.(mov|mkv)$/i.test(file.name);
  return video ? loadVideo(file) : loadImage(file);
}

async function loadImage(file: File): Promise<ImageItem> {
  let full: ImageBitmap;
  try {
    full = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    if (/\.(heic|heif)$/i.test(file.name) || /hei[cf]/.test(file.type)) {
      throw new UserError(`${file.name} 是 HEIC 格式，浏览器打不开。先转成 JPG 再拖进来。`);
    }
    throw new UserError(`${file.name} 打不开，可能已损坏或格式不支持。`);
  }

  // Phone photos are far larger than the reel. Shrinking them once here keeps
  // memory low and playback smooth, with some margin for the slow zoom.
  const scale = Math.min(1, Math.max(REEL_WIDTH / full.width, REEL_HEIGHT / full.height) * 1.15);
  let bitmap = full;
  if (scale < 1) {
    bitmap = await createImageBitmap(full, {
      resizeWidth: Math.round(full.width * scale),
      resizeHeight: Math.round(full.height * scale),
      resizeQuality: 'high',
    });
    full.close();
  }
  return imageItem(file.name, bitmap);
}

export function imageItem(name: string, bitmap: ImageBitmap | HTMLCanvasElement): ImageItem {
  const { width, height } = bitmap;
  return { kind: 'image', id: nextId++, name, width, height, bitmap, thumb: thumbnail(bitmap, width, height) };
}

async function loadVideo(file: File): Promise<VideoItem> {
  // Ask the decoder used for export, so a clip that previews also exports.
  const input = new Input({ source: new BlobSource(file), formats: VIDEO_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new UserError(`${file.name} 里没有画面。`);
    if (!(await track.canDecode())) {
      throw new UserError(`${file.name} 的编码这个浏览器解不了，换成 H.264 的 MP4 再试。`);
    }
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError(`${file.name} 打不开，可能已损坏或格式不支持。`);
  } finally {
    input.dispose();
  }

  const element = document.createElement('video');
  element.muted = true;
  element.playsInline = true;
  element.preload = 'auto';
  element.src = URL.createObjectURL(file);
  try {
    await once(element, 'loadeddata');
    element.currentTime = Math.min(0.1, element.duration / 2);
    await once(element, 'seeked');
  } catch {
    URL.revokeObjectURL(element.src);
    throw new UserError(`${file.name} 无法播放，换成 H.264 的 MP4 再试。`);
  }
  const width = element.videoWidth;
  const height = element.videoHeight;
  return {
    kind: 'video', id: nextId++, name: file.name, width, height, file, element,
    duration: element.duration, thumb: thumbnail(element, width, height),
  };
}

function once(el: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout: ${event}`)), 15000);
    el.addEventListener(event, () => { clearTimeout(timer); resolve(); }, { once: true });
    el.addEventListener('error', () => { clearTimeout(timer); reject(new Error('media error')); }, { once: true });
  });
}

function thumbnail(source: CanvasImageSource, width: number, height: number): string {
  const c = document.createElement('canvas');
  c.width = 144;
  c.height = 192;
  const s = Math.max(c.width / width, c.height / height);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, (c.width - width * s) / 2, (c.height - height * s) / 2, width * s, height * s);
  return c.toDataURL('image/jpeg', 0.8);
}

export function releaseMedia(item: MediaItem): void {
  if (item.kind === 'video') {
    item.element.pause();
    URL.revokeObjectURL(item.element.src);
  } else if ('close' in item.bitmap) {
    item.bitmap.close();
  }
}

/** What to draw for an item in the live preview. */
export function previewPicture(item: MediaItem): Picture {
  const source = item.kind === 'image' ? item.bitmap : item.element;
  return { source, width: item.width, height: item.height };
}
