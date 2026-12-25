// "Tap on the click" (R33-5): clicks come out of this device's speaker at known moments, the person
// taps each one when they hear it, and how late the taps are is how late the speaker is (a Bluetooth
// box, the hall's mixer). Pure, to be tested.

// The lights' delay in ms from the clicks' and the taps' moments (performance.now() ms): each tap
// against the click it answers (from 150 ms before it to 650 ms after), the middle one of those, to
// 5 ms. Too few taps, or too scattered to trust: why not.
export function lagFromTaps(clicks: readonly number[], taps: readonly number[]): { ms: number } | { why: 'few' | 'uneven' } {
  const d: number[] = [];
  for (const t of taps) {
    let best: number | undefined;
    for (const c of clicks) { const x = t - c; if (x >= -150 && x < 650 && (best === undefined || Math.abs(x) < Math.abs(best))) best = x; }
    if (best !== undefined) d.push(best);
  }
  if (d.length < 6) return { why: 'few' };
  d.sort((a, b) => a - b);
  // (the middle half: a tap that came a beat late or early doesn't count)
  const q = (f: number) => d[Math.min(d.length - 1, Math.max(0, Math.round(f * (d.length - 1))))];
  if (q(0.75) - q(0.25) > 120) return { why: 'uneven' };
  return { ms: Math.round(q(0.5) / 5) * 5 };
}
