// How hard the page works, and whether the DMX output keeps its time.
//
// The output comes first. The DMX goes out from its own thread (output/thread.ts); this page's frame
// (app.tick, every 25 ms: the screen's engine, and the frames for a box the thread doesn't serve) is
// timed, and the thread reports its own. When frames come late, the drawing gives way at once: the stage pictures (2D and 3D) get new values less often,
// then the 3D stage draws simpler (fewer pixels, no glow, fewer frames a second). When the output
// has been on time for a while, it comes back up to the quality chosen. The display shows the
// page's load (its own work on the main thread), the graphics card's time per 3D frame where the
// browser can measure it, and the output: frames a second and the longest gap.
import { QUALITY } from '../store/kept';
export type Level = 0 | 1 | 2;                    // low, medium, high
export const LEVEL_NAME = ['Low', 'Medium', 'High'] as const;
const PERIOD = 25;                                // ms between output frames (40 a second)
const LATE = 10;                                  // a frame this much later than due is late
const WINDOW = 5000;                              // the display and the governor look back this far
export const LAG_WINDOW = 60_000;                 // input lag: the presses of the last minute
export const LAG_SLOW = 100;                      // ms: from here a press feels late (said, with what helps)

export class Load {
  // the quality chosen (the most the drawing may do)
  // (nothing stored: High. Number(null) is 0, which made everyone's default Low: no glow, 20 frames)
  quality = $state<Level>(QUALITY.get());
  // what's drawn now: the chosen quality, or lower while the output needs the time
  level = $state<Level>(this.quality);
  // the stage pictures get new values every n-th output frame (1: every frame)
  uiEvery = $state(1);
  // the plan's (2D stage's) drawing: its blur and moving bits. The same as `level`, except with the
  // output on its own thread, where the 3D stage keeps the quality chosen and only this and the
  // panels give way when the page is overloaded (the plan's blur on a big rig is most of it)
  level2d = $state<Level>(this.quality);
  // nothing goes out from this page (the output thread sends to every box, or nothing goes out at
  // all: blind, quiet): this page's late frames can't make the DMX late, so the 3D stage keeps the
  // quality chosen; the panels' updates and the plan give way (the 3D stage reads every frame's
  // values itself)
  outputSafe = false;
  // the output thread's late frames in its last few seconds (its own report): when it's late, the
  // drawing gives way to it all the same (both run on the same computer)
  threadLate = 0;
  // the display (updated twice a second)
  cpu = $state(0);                                // % of the main thread the page's own work took
  gpu = $state<number | null>(null);              // ms of graphics card time per 3D frame (null: can't tell)
  rate = $state(0);                               // output frames a second
  worst = $state(0);                              // the longest gap between two output frames (ms)
  late = $state(0);                               // output frames late in the last WINDOW
  get lowered() { return this.level < this.quality || this.level2d < this.quality || this.uiEvery > 1; }
  // Input lag (R35-9): from a press (the event's own time) to the next frame on screen, the last
  // LAG_WINDOW. With a slow graphics card the main thread sits blocked in the 3D's drawing, which
  // `cpu` can't see (it times only the page's own work): "Busy 25 %" while a Blinder took a third
  // of a second to land. Shown, with what helps; the 3D's frame rate is never lowered for it.
  lag = $state(0);                                // ms, the typical press of late (the 75th percentile)
  lagWorst = $state(0);                           // ms, the slowest of them
  lagCount = $state(0);                           // presses measured in the window
  /** presses take long enough to notice (a few of them, the typical one 100 ms or more) */
  get slowInput() { return this.lagCount >= 3 && this.lag >= LAG_SLOW; }
  private lags: [number, number][] = [];          // [when, ms]
  private lagWaiting = false;
  /** a press happened at `ts` (an event's timeStamp, on performance.now()'s clock) */
  pressed(ts: number) {
    if (this.lagWaiting || typeof requestAnimationFrame === 'undefined' || (typeof document !== 'undefined' && document.hidden)) return;
    this.lagWaiting = true;
    // the frame after it: requestAnimationFrame runs just before the paint, a message posted from
    // there runs just after it
    requestAnimationFrame(() => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => { this.lagWaiting = false; ch.port1.close(); this.lagged(performance.now() - ts); };
      ch.port2.postMessage(0);
    });
  }
  /** a press took `ms` to show (exported for the tests) */
  lagged(ms: number, now = performance.now()) {
    if (!(ms >= 0) || ms > 10_000 || (typeof document !== 'undefined' && document.hidden)) return;   // (a hidden tab draws nothing: not lag)
    this.lags.push([now, ms]);
    while (this.lags.length && (now - this.lags[0][0] > LAG_WINDOW || this.lags.length > 60)) this.lags.shift();
    const v = this.lags.map((x) => x[1]).sort((a, b) => a - b);
    this.lag = Math.round(v[Math.min(v.length - 1, Math.floor(v.length * 0.75))]);
    this.lagWorst = Math.round(v[v.length - 1]);
    this.lagCount = v.length;
  }

  private ticks: number[] = [];                   // when each output frame ran
  private work: [number, number][] = [];          // [when, ms] of the page's own work
  private gpuMs: number[] = [];
  private calmSince = 0;
  private shownAt = 0;
  private lastStep = 0;

  setQuality(q: Level) {
    this.quality = q;
    if (this.level > q) this.level = q;
    if (this.level2d > q) this.level2d = q;
    QUALITY.set(q);
  }
  // an output frame ran at t0 (ms, performance.now()) and took `ms`
  tick(t0: number, ms: number) {
    this.ticks.push(t0);
    this.work.push([t0, ms]);
    this.trim(t0);
    this.govern(t0);
    if (t0 - this.shownAt > 500) this.show(t0);
  }
  // other work on the main thread: a 3D frame, the pictures' update
  did(ms: number, t = performance.now()) { this.work.push([t, ms]); }
  gpuTime(ms: number) { this.gpuMs.push(ms); if (this.gpuMs.length > 60) this.gpuMs.shift(); }

  private trim(now: number) {
    while (this.ticks.length && now - this.ticks[0] > WINDOW) this.ticks.shift();
    while (this.work.length && now - this.work[0][0] > WINDOW) this.work.shift();
  }
  // late frames in the last `ms`
  private lateIn(now: number, ms: number) {
    let n = 0;
    for (let i = 1; i < this.ticks.length; i++) if (now - this.ticks[i] < ms && this.ticks[i] - this.ticks[i - 1] > PERIOD + LATE) n++;
    return n;
  }
  // Late frames: give way at once (a step every half second at most). On time for four seconds:
  // a step back up.
  private govern(now: number) {
    // late: this page's own frames (the panels and the plan give way to them), or the thread's (its
    // report: then the 3D too)
    const late = Math.max(this.lateIn(now, 1000), this.outputSafe ? Math.min(2, this.threadLate) : 0);
    // (the 3D keeps the quality chosen while the wire is fine without the page)
    const pinned = this.outputSafe && this.threadLate === 0;
    if (pinned && this.level < this.quality) this.level = this.quality;
    if (late >= 2) {
      this.calmSince = now;
      if (now - this.lastStep < 500) return;
      this.lastStep = now;
      if (this.uiEvery < 2) this.uiEvery = 2;
      else if (this.level2d > 0) { this.level2d = (this.level2d - 1) as Level; if (!pinned) this.level = this.level2d; }
      else if (this.uiEvery < (pinned ? 3 : 6)) this.uiEvery++;
      return;
    }
    if (late > 0) { this.calmSince = now; return; }
    if (!this.calmSince) this.calmSince = now;
    if (now - this.calmSince > 4000 && now - this.lastStep > 4000) {
      this.lastStep = now; this.calmSince = now;
      if (this.uiEvery > 2) this.uiEvery--;
      else if (this.level2d < this.quality) { this.level2d = (this.level2d + 1) as Level; if (!pinned) this.level = this.level2d; }
      else if (this.uiEvery > 1) this.uiEvery = 1;
    }
  }
  private show(now: number) {
    this.shownAt = now;
    const t = this.ticks, span = t.length > 1 ? t[t.length - 1] - t[0] : 0;
    this.rate = span > 500 ? Math.round(((t.length - 1) / span) * 1000) : 0;
    let worst = 0;
    for (let i = 1; i < t.length; i++) worst = Math.max(worst, t[i] - t[i - 1]);
    this.worst = Math.round(worst);
    this.late = this.lateIn(now, WINDOW);
    const from = this.work.length ? this.work[0][0] : now, busy = this.work.reduce((s, w) => s + w[1], 0);
    this.cpu = Math.min(100, Math.round((busy / Math.max(1000, now - from)) * 100));
    this.gpu = this.gpuMs.length ? Math.round((this.gpuMs.reduce((a, b) => a + b, 0) / this.gpuMs.length) * 10) / 10 : null;
  }
}
export const load = new Load();
// every press and key on the page (passive, first): its time to the next frame
export function watchInput(target: Window = window) {
  const f = (e: Event) => load.pressed(e.timeStamp);
  target.addEventListener('pointerdown', f, { capture: true, passive: true });
  target.addEventListener('keydown', f, { capture: true, passive: true });
  return () => { target.removeEventListener('pointerdown', f, { capture: true }); target.removeEventListener('keydown', f, { capture: true }); };
}
// (dev builds: the measuring scripts and tests read it)
if (import.meta.env?.DEV && typeof window !== 'undefined') (window as unknown as { __luxload: Load }).__luxload = load;
