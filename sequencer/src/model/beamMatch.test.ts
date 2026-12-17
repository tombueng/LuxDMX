import { describe, expect, it } from 'vitest';
import { angleOf, brightAt, cleanBright, matchFull, widthAt } from './beamMatch';

describe('matching the picture to the real light', () => {
  it('the angle from the distance and the circle, and back', () => {
    expect(angleOf(5, 10)).toBeCloseTo(90, 1);
    expect(widthAt(angleOf(4, 1.4)!, 4)).toBeCloseTo(1.4, 1);
    expect(angleOf(0, 1)).toBeUndefined(); expect(angleOf(3, NaN)).toBeUndefined();
  });
  it('two lights that look the same at their levels are drawn the same there', () => {
    const ref = { full: 0.8 }, full = matchFull({ half: 0.3 }, 0.6, ref, 1)!;
    expect(brightAt({ half: 0.3, full }, 0.6)).toBeCloseTo(brightAt(ref, 1), 1);
    expect(matchFull(undefined, 0, undefined, 1)).toBeUndefined();
  });
  it('off is off, half is half as said, as it comes is not kept', () => {
    expect(brightAt({ full: 2, half: 0.2 }, 0)).toBe(0);
    expect(brightAt({ half: 0.2 }, 0.5)).toBeCloseTo(0.2); expect(brightAt({ half: 0.2 }, 1)).toBeCloseTo(1);
    expect(cleanBright({ full: 1, half: 0.5 })).toBeUndefined();
    expect(cleanBright({ full: 99, half: 0.3 })).toEqual({ half: 0.3 }); expect(cleanBright('x')).toBeUndefined();
  });
});
