import { detectBeats } from '../core/beat';

self.onmessage = (e: MessageEvent<{ mono: Float32Array; rate: number }>) => {
  self.postMessage(detectBeats(e.data.mono, e.data.rate));
};
