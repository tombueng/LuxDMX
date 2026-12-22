import { describe, expect, it } from 'vitest';
import { fitLine, foldBpm, sameTempo, steadyPulse } from './tempo';

// The one estimator taps, MIDI clock ticks and the microphone's kicks all use (review 26: there
// were three medians of gaps, each wrong in its own corner)
describe('the steady pulse', () => {
  it('a straight line through beat times', () => {
    const l = fitLine([0, 1, 2, 3].map((k) => ({ k, t: 10 + k * 0.5 })))!;
    expect(l.period).toBeCloseTo(0.5, 12); expect(l.anchor).toBeCloseTo(10, 12); expect(l.rms).toBeCloseTo(0, 12);
    expect(fitLine([{ k: 0, t: 1 }])).toBeNull();
  });
  it('a missed tap is a double gap, a late one is left out, the last beat is on the line', () => {
    const p = 0.46875;
    const missed = steadyPulse([0, 1, 2, 4, 5, 6].map((k) => k * p))!;
    expect(missed.period).toBeCloseTo(p, 9); expect(missed.last).toBeCloseTo(6 * p, 9);
    const late = steadyPulse([0, 1, 2, 3, 4, 5, 6].map((k) => k * p + (k === 3 ? 0.2 : 0)))!;
    expect(late.period).toBeCloseTo(p, 9); expect(late.n).toBe(6);
    expect(steadyPulse([1])).toBeNull();
  });
  it('octaves: folded into 70..180, and twice or half counts as the same tempo', () => {
    expect(foldBpm(62)).toBe(124); expect(foldBpm(348)).toBe(174);
    expect(sameTempo(128, 64)).toBe(true); expect(sameTempo(128, 64, 0.02, false)).toBe(false); expect(sameTempo(128, 124)).toBe(false);
  });
});
