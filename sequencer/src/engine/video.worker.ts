// A video for a Picture effect, decoded away from the page (video.ts): mediabunny reads the file and
// the browser's WebCodecs decode it, each frame drawn at the lights' size, packed here too (the zlib
// of a minute of frames takes a while). Answers { progress } now and then, then { ok, result }, or
// { ok: false, fallback } when this browser can't do it here (the page tries a <video> instead).
import { packVideo, videoPlan } from './video';

const post = (m: unknown) => (self as unknown as Worker).postMessage(m);
self.onmessage = async (e: MessageEvent<{ file: Blob; fit?: { w: number; h: number } }>) => {
  let mb: typeof import('mediabunny');
  try { mb = await import('mediabunny'); } catch { post({ ok: false, fallback: true, why: 'no decoder' }); return; }
  const input = new mb.Input({ source: new mb.BlobSource(e.data.file), formats: mb.ALL_FORMATS });
  try {
    let track: Awaited<ReturnType<typeof input.getPrimaryVideoTrack>>;
    try { track = await input.getPrimaryVideoTrack(); } catch { post({ ok: false, fallback: true, why: 'not a file it knows' }); return; }
    if (!track) { post({ ok: false, why: 'That file has no picture in it' }); return; }
    if (!(await track.canDecode())) { post({ ok: false, fallback: true, why: 'codec' }); return; }
    const t0 = await track.getFirstTimestamp(), end = await track.computeDuration();
    const length = Math.max(0.04, end - Math.max(0, t0));
    const plan = videoPlan(track.displayWidth, track.displayHeight, length, e.data.fit);
    const sink = new mb.CanvasSink(track, { width: plan.w, height: plan.h, fit: 'fill', poolSize: 2 });
    // (the middle of each frame's time, from the first frame on)
    const at = Array.from({ length: plan.n }, (_, i) => Math.max(0, t0) + (i + 0.5) / plan.fps);
    const frames: Uint8Array[] = [];
    let last: Uint8Array | undefined;
    for await (const wc of sink.canvasesAtTimestamps(at)) {
      let rgb: Uint8Array;
      if (!wc) rgb = last ?? new Uint8Array(plan.w * plan.h * 3);
      else {
        const ctx = (wc.canvas as OffscreenCanvas).getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
        const d = ctx.getImageData(0, 0, plan.w, plan.h).data;
        rgb = new Uint8Array(plan.w * plan.h * 3);
        for (let i = 0, o = 0; i < d.length; i += 4, o += 3) { rgb[o] = d[i]; rgb[o + 1] = d[i + 1]; rgb[o + 2] = d[i + 2]; }
      }
      frames.push(rgb); last = rgb;
      if (frames.length % 25 === 0) post({ progress: frames.length / plan.n });
    }
    if (!frames.length) { post({ ok: false, fallback: true, why: 'no frames' }); return; }
    post({ ok: true, result: packVideo(plan, frames, { w: track.displayWidth, h: track.displayHeight }, length) });
  } catch (err) {
    post({ ok: false, fallback: true, why: String(err) });
  }
};
