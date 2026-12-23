// Kick drum onsets, sample by sample. Runs in an AudioWorklet (the audio thread, so a page busy
// drawing the 3D stage can't make it late or deaf), and on the page as a fallback where there's no
// worklet. Pure: samples in, onsets with their time out.
//
// A bass filter (140 Hz), the energy of the last 20 ms every 2.5 ms, compared with the last second
// (louder than usual by a margin that's smaller when the music is steady). The onset's time is
// where the energy crossed that line, between two hops, not the moment somebody looked (that was
// the 25 ms poll, and it put 124 BPM at 125 and 174 at 170).

export interface Onset { t: number; strength: number }
export type Sensitivity = 'low' | 'normal' | 'high';
// [margin multiplier, least margin, least loudness]: high hears a quiet input (a laptop mic across a
// quiet room); low only a kick well over the rest (next to the PA)
const SENS = { low: [1.15, 1.45, 1e-5], normal: [1, 1.25, 1e-5], high: [1, 1.25, 1e-8] } as const;
// below this (broadband, RMS) for a while the input counts as silent: the booth out turned down,
// a channel muted, between two tracks
export const SILENT_RMS = { low: 0.004, normal: 0.002, high: 0.0003 } as const;
const MIN_GAP = 0.2;          // no two onsets closer than this (300 BPM); off-beats are the tracker's job
const WINDOW = 0.02, HOP = 0.0025, HISTORY = 1, PEAK = 0.04, LOUD = 0.05;

export class OnsetDetector {
  sensitivity: Sensitivity = 'normal';
  /** onsets found and not taken yet */
  onsets: Onset[] = [];
  /** the bass's loudness 0..1 (the sound effects', as it always was: sqrt of the 20 ms energy x 8) */
  level = 0;
  /** broadband RMS of the last 50 ms (silence is judged by it, not by the bass: a pad breakdown has no bass) */
  loud = 0;
  // the filter (RBJ low-pass, Q 0.8)
  private b0: number; private b1: number; private b2: number; private a1: number; private a2: number;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  // the 20 ms window of squares
  private win: Float64Array; private wi = 0; private wsum = 0;
  private hop: number; private hi = 0;
  // the last second of hop energies
  private hist: Float64Array; private hn = 0; private hk = 0; private hsum = 0; private hsq = 0;
  private prevE = 0; private prevT = 0; private above = false; private last = -1;
  private pending: { t: number; avg: number; peak: number; until: number } | null = null;
  private lsum = 0; private ln = 0; private lsize: number;
  private n = 0;

  constructor(readonly sampleRate: number) {
    const w0 = 2 * Math.PI * 140 / sampleRate, al = Math.sin(w0) / (2 * 0.8), c = Math.cos(w0), a0 = 1 + al;
    this.b0 = (1 - c) / 2 / a0; this.b1 = (1 - c) / a0; this.b2 = this.b0; this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0;
    this.win = new Float64Array(Math.max(1, Math.round(WINDOW * sampleRate)));
    this.hop = Math.max(1, Math.round(HOP * sampleRate));
    this.hist = new Float64Array(Math.round(HISTORY / (this.hop / sampleRate)));
    this.lsize = Math.max(1, Math.round(LOUD * sampleRate));
  }

  /** a block of samples, the first one at time t0 (seconds) */
  process(x: ArrayLike<number>, t0: number) {
    const sr = this.sampleRate, win = this.win, W = win.length;
    for (let i = 0; i < x.length; i++) {
      const v = x[i];
      this.lsum += v * v;
      if (++this.ln >= this.lsize) { this.loud = Math.sqrt(this.lsum / this.ln); this.lsum = 0; this.ln = 0; }
      const y = this.b0 * v + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
      this.x2 = this.x1; this.x1 = v; this.y2 = this.y1; this.y1 = y;
      const sq = y * y;
      this.wsum += sq - win[this.wi]; win[this.wi] = sq;
      if (++this.wi >= W) this.wi = 0;
      // (now and then summed afresh: a running sum of floats drifts)
      if (++this.n % (sr * 4) === 0) { let s = 0; for (let j = 0; j < W; j++) s += win[j]; this.wsum = s; }
      if (++this.hi >= this.hop) { this.hi = 0; this.step(t0 + i / sr, Math.max(0, this.wsum / W)); }
    }
  }

  private step(t: number, e: number) {
    this.level = Math.min(1, Math.sqrt(e) * 8);
    const h = this.hist, N = h.length, n = this.hn;
    const avg = n ? this.hsum / n : e, variance = n ? Math.max(0, this.hsq / n - avg * avg) : 0;
    const [mul, floor, least] = SENS[this.sensitivity];
    const c = Math.max(floor, (1.55 - 0.0025 * variance / Math.max(1e-18, avg * avg)) * mul);
    const line = avg * c;
    const over = n > N / 5 && e > line && e > least;
    // a rising crossing: the onset is where it crossed, between the last hop and this one
    if (over && !this.above && (this.last < 0 || t - this.last >= MIN_GAP)) {
      const f = e > this.prevE ? Math.min(1, Math.max(0, (Math.max(line, least) - this.prevE) / (e - this.prevE))) : 1;
      const at = this.prevT + (t - this.prevT) * f;
      if (this.last < 0 || at - this.last >= MIN_GAP) {
        this.last = at;
        this.pending = { t: at, avg: Math.max(avg, 1e-12), peak: e, until: at + PEAK };
      }
    }
    this.above = over;
    if (this.pending) {
      this.pending.peak = Math.max(this.pending.peak, e);
      if (t >= this.pending.until) { this.onsets.push({ t: this.pending.t, strength: Math.log(this.pending.peak / this.pending.avg) }); this.pending = null; }
    }
    // the history
    if (n === N) { const old = h[this.hk]; this.hsum -= old; this.hsq -= old * old; } else this.hn++;
    h[this.hk] = e; this.hsum += e; this.hsq += e * e;
    if (++this.hk >= N) this.hk = 0;
    if (this.hk === 0) { let s = 0, q = 0; for (let j = 0; j < this.hn; j++) { s += h[j]; q += h[j] * h[j]; } this.hsum = s; this.hsq = q; }
    this.prevE = e; this.prevT = t;
  }

  /** the onsets found since the last call */
  take(): Onset[] { const o = this.onsets; this.onsets = []; return o; }
}
