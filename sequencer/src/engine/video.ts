// A video file for a Picture effect (R39-8): decoded away from the page (video.worker.ts, mediabunny
// over the browser's WebCodecs, fetched only when a video is loaded), at the size of the lights it
// plays on, at 25 frames a second (40, the output's rate, when they're small), for up to a minute,
// and packed like an animated GIF's frames (gif.ts). How much of the clip that is depends on its
// size: never more than VIDEO.bytes of frames unpacked, VIDEO.chars packed (custom.ts). A browser
// that can't decode it there (no WebCodecs, a codec it lacks) reads it on the page through a
// <video> element instead, frame by frame. The frame for a moment is always the same (custom.ts
// picks it by time from the frame times), on the page, in the output thread and in a render.
// Nothing of the file leaves the computer.
import { PictureError, fitSize, packFitting, shrink, type Loaded } from './gif';
import { PICTURE_LIMITS, VIDEO } from './custom';

export { VIDEO };
export const isVideo = (f: Blob & { name?: string }) => /^video\//.test(f.type) || /\.(mp4|m4v|webm|mov|ogv|mkv)$/i.test(f.name ?? '');

// What's kept of a clip: its size (the lights' own, at most 160 x 120, its shape kept), the frames a
// second, how many frames and so how many seconds. `fit`: the pixels the effect plays on (a matrix,
// a surface), when known.
export interface VideoPlan { w: number; h: number; fps: number; n: number; seconds: number; cut: boolean }
export function videoPlan(srcW: number, srcH: number, length: number, fit?: { w: number; h: number }): VideoPlan {
  const bw = fit ? Math.min(PICTURE_LIMITS.w, Math.max(16, fit.w)) : PICTURE_LIMITS.w, bh = fit ? Math.min(PICTURE_LIMITS.h, Math.max(16, fit.h)) : PICTURE_LIMITS.h;
  const [w, h] = fitSize(srcW, srcH, bw, bh);
  const most = Math.max(1, Math.min(VIDEO.frames, Math.floor(VIDEO.bytes / (w * h * 3))));
  const want = Math.max(0.04, Math.min(length > 0 && Number.isFinite(length) ? length : VIDEO.seconds, VIDEO.seconds));
  // (the output's rate when the whole of it fits at that, else 25 and a shorter part when it must)
  const fps = Math.ceil(want * VIDEO.fastFps) <= most ? VIDEO.fastFps : VIDEO.fps;
  const n = Math.max(1, Math.min(most, Math.round(want * fps)));
  return { w, h, fps, n, seconds: n / fps, cut: n / fps < Math.min(length, VIDEO.seconds) - 0.05 || length > VIDEO.seconds };
}

export interface VideoLoaded extends Loaded { fps: number; seconds: number; cut: boolean; length: number; via?: 'worker' | 'page' }

export async function loadVideo(file: Blob, fit?: { w: number; h: number }, onProgress?: (done: number) => void): Promise<VideoLoaded> {
  const r = await inWorker(file, fit, onProgress);
  if (r) return { ...r, via: 'worker' };
  return { ...(await onPage(file, fit, onProgress)), via: 'page' };
}

type FromWorker = { ok: true; result: VideoLoaded } | { ok: false; why: string; fallback?: boolean } | { progress: number };
function inWorker(file: Blob, fit: { w: number; h: number } | undefined, onProgress?: (done: number) => void): Promise<VideoLoaded | null> {
  if (typeof Worker === 'undefined' || typeof VideoDecoder === 'undefined') return Promise.resolve(null);
  let w: Worker;
  try { w = new Worker(new URL('./video.worker.ts', import.meta.url), { type: 'module' }); } catch { return Promise.resolve(null); }
  return new Promise((done, fail) => {
    let timer: ReturnType<typeof setTimeout>;
    const quiet = () => { clearTimeout(timer); timer = setTimeout(() => end(null), 30_000); };     // (no word for 30 s: the page does it)
    const end = (r: VideoLoaded | null, err?: PictureError) => { clearTimeout(timer); w.terminate(); if (err) fail(err); else done(r); };
    quiet();
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if ('progress' in m) { quiet(); onProgress?.(m.progress); return; }
      if (m.ok) end(m.result);
      else if (m.fallback) end(null);
      else end(null, new PictureError(m.why));
    };
    w.onerror = () => end(null);
    w.postMessage({ file, fit });
  });
}

// ---- on the page, through a <video> element (no WebCodecs in the worker, or a codec it can't do)
const once = (el: HTMLMediaElement, ok: string, ms = 8000) => new Promise<void>((resolve, reject) => {
  const t = setTimeout(() => { done(); reject(new PictureError('That video took too long to read')); }, ms);
  const yes = () => { done(); resolve(); };
  const no = () => { done(); reject(new PictureError('That video could not be read (MP4 or WebM, as this browser plays them)')); };
  const done = () => { clearTimeout(t); el.removeEventListener(ok, yes); el.removeEventListener('error', no); };
  el.addEventListener(ok, yes); el.addEventListener('error', no);
});

async function onPage(file: Blob, fit: { w: number; h: number } | undefined, onProgress?: (done: number) => void): Promise<VideoLoaded> {
  if (typeof document === 'undefined') throw new PictureError('This browser can\'t read videos');
  const url = URL.createObjectURL(file), v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  try {
    await once(v, 'loadedmetadata');
    if (!v.videoWidth || !v.videoHeight) throw new PictureError('That file has no picture in it');
    const length = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : VIDEO.seconds;
    const plan = videoPlan(v.videoWidth, v.videoHeight, length, fit), step = 1 / plan.fps;
    // (the browser scales a big frame down first, we take it from there, as for a photo)
    const [cw, ch] = fitSize(v.videoWidth, v.videoHeight, 640, 640);
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new PictureError('This browser can\'t read videos');
    const frames: Uint8Array[] = [];
    for (let i = 0; i < plan.n; i++) {
      v.currentTime = Math.min(length - 0.001, (i + 0.5) * step);
      await once(v, 'seeked');
      ctx.drawImage(v, 0, 0, cw, ch);
      frames.push(shrink(ctx.getImageData(0, 0, cw, ch).data, 4, cw, ch, plan.w, plan.h));
      if (i % 25 === 0) onProgress?.(i / plan.n);
    }
    return packVideo(plan, frames, { w: v.videoWidth, h: v.videoHeight }, length);
  } finally {
    v.removeAttribute('src'); v.load();
    URL.revokeObjectURL(url);
  }
}

// Frames to the show's text: the frames a second as their times (40 ms at 25 a second, the odd 41
// so a second is a second), fewer frames a second when it won't fit the text budget at that size
// (rather than a smaller picture than the lights).
export function packVideo(plan: VideoPlan, frames: Uint8Array[], src: { w: number; h: number }, length: number): VideoLoaded {
  let fps = plan.fps, list = frames;
  const times = (k: number, f: number) => Array.from({ length: k }, (_, i) => Math.round(((i + 1) * 1000) / f) - Math.round((i * 1000) / f));
  let fit = packFitting(plan.w, plan.h, list, times(list.length, fps), Number.POSITIVE_INFINITY);
  while (fit.packed.length > VIDEO.chars && list.length > 2 && fps > 6) {
    list = list.filter((_, i) => i % 2 === 0); fps /= 2;
    fit = packFitting(plan.w, plan.h, list, times(list.length, fps), Number.POSITIVE_INFINITY);
  }
  if (fit.packed.length > VIDEO.chars) fit = packFitting(plan.w, plan.h, list, times(list.length, fps), VIDEO.chars);
  const ms = times(list.length, fps).reduce((a, b) => a + b, 0);
  return { ...fit, frames: list.length, ms, from: { w: src.w, h: src.h, frames: list.length }, fps, seconds: ms / 1000, cut: plan.cut, length };
}
