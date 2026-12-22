// The one tempo estimator: a straight line through beat times. Taps, MIDI clock ticks and the
// microphone's kicks all go through it (they each had their own median of gaps, and each got the
// corner cases a little differently wrong).

export interface Point { k: number; t: number }
export interface Line { period: number; anchor: number; rms: number }

/** Least squares through (k, t): t = anchor + k * period. rms: the residuals, in periods. */
export function fitLine(pts: readonly Point[]): Line | null {
  const n = pts.length;
  if (n < 2) return null;
  let mk = 0, mt = 0;
  for (const p of pts) { mk += p.k; mt += p.t; }
  mk /= n; mt /= n;
  let sxx = 0, sxy = 0;
  for (const p of pts) { sxx += (p.k - mk) ** 2; sxy += (p.k - mk) * (p.t - mt); }
  if (sxx <= 0) return null;
  const period = sxy / sxx, anchor = mt - period * mk;
  if (!(period > 0)) return null;
  let ss = 0;
  for (const p of pts) ss += ((p.t - anchor - p.k * period) / period) ** 2;
  return { period, anchor, rms: Math.sqrt(ss / n) };
}

/**
 * The steady pulse in a run of times that should be evenly spaced (taps, clock ticks). A missed tap
 * counts as a double gap, a tap the page took late is left out, as is anything far off the rest.
 * Returns the period and the time of the pulse's last beat (on the fitted line, not the raw time).
 */
export function steadyPulse(times: readonly number[]): { period: number; last: number; n: number } | null {
  if (times.length < 2) return null;
  const gaps: number[] = [];
  for (let i = 1; i < times.length; i++) if (times[i] > times[i - 1]) gaps.push(times[i] - times[i - 1]);
  if (!gaps.length) return null;
  // a first period: the mean of the gaps near the middle one (a missed tap's double gap, a late one's
  // long and short gaps left out; clock ticks that alternate early and late average out)
  const sorted = [...gaps].sort((a, b) => a - b), h = sorted.length >> 1;
  const mid = sorted.length % 2 ? sorted[h] : (sorted[h - 1] + sorted[h]) / 2;
  const near = gaps.filter((g) => g > mid / 1.25 && g < mid * 1.25), med = near.length ? near.reduce((a, b) => a + b, 0) / near.length : mid;
  if (times.length === 2) return { period: med, last: times[1], n: 2 };
  // the grid that most of the times sit on: each time tried as its origin
  let best: Point[] = [];
  for (const ref of times) {
    const byK = new Map<number, Point & { e: number }>();
    for (const t of times) {
      const x = (t - ref) / med, k = Math.round(x), e = Math.abs(x - k);
      if (e > 0.15) continue;
      const had = byK.get(k);
      if (!had || e < had.e) byK.set(k, { k, t, e });
    }
    if (byK.size > best.length) best = [...byK.values()];
  }
  // fit, and leave out the worst while it's well off (keeping at least three)
  let pts = best, line = fitLine(pts);
  while (line && pts.length > 3) {
    let worst = -1, we = 0;
    pts.forEach((p, i) => { const e = Math.abs((p.t - line!.anchor - p.k * line!.period) / line!.period); if (e > we) { we = e; worst = i; } });
    if (we <= 0.08) break;
    pts = pts.filter((_, i) => i !== worst);
    line = fitLine(pts);
  }
  if (!line) return { period: med, last: times[times.length - 1], n: times.length };
  // the tempo from first to last of the ones kept (every gap counts the same, as a tap tempo should:
  // the line's slope weighs the middle ones more and read 111 for presses at 112.5), the phase from the line
  const a = pts.reduce((x, p) => (p.k < x.k ? p : x)), b = pts.reduce((x, p) => (p.k > x.k ? p : x));
  const period = b.k > a.k ? (b.t - a.t) / (b.k - a.k) : line.period;
  return { period, last: line.anchor + b.k * line.period, n: pts.length };
}

/** a tempo folded into 70..180 BPM (where nearly all dance music and most bands sit) */
export function foldBpm(bpm: number): number {
  if (!(bpm > 0)) return 0;
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  return bpm;
}

/** a and b the same tempo, or one twice the other (within `tol`, a fraction) */
export function sameTempo(a: number, b: number, tol = 0.02, octaves = true): boolean {
  if (!(a > 0 && b > 0)) return false;
  const r = a / b;
  return Math.abs(r - 1) < tol || (octaves && (Math.abs(r - 2) < 2 * tol || Math.abs(r - 0.5) < 0.5 * tol));
}
