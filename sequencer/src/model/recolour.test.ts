import { describe, expect, it } from 'vitest';
import { fromHexColour, fromHueSat, hexOf, hueSatOf, shiftColour } from './recolour';

describe('recolour helpers (R55-3, R55-9)', () => {
  it('a light\'s own deeper blue moves to a deeper teal with Blue', () => {
    const blue = { r: 0.1, g: 0, b: 0.6 }, deep = { r: 0.05, g: 0, b: 0.4 }, teal = { r: 0, g: 0.85, b: 0.82 };
    const out = shiftColour(deep, blue, teal);
    expect(out.r).toBeLessThan(0.05);
    expect(out.g).toBeGreaterThan(out.r);
    // brighter than before by the same ratio, still darker than the new shared teal
    expect(Math.max(out.r, out.g, out.b)).toBeLessThan(0.85);
    expect(Math.max(out.r, out.g, out.b)).toBeGreaterThan(0.4);
  });
  it('the shared colour itself moves exactly onto the new one', () => {
    const blue = { r: 0.1, g: 0, b: 0.6 }, teal = { r: 0, g: 0.85, b: 0.82 };
    const out = shiftColour(blue, blue, teal);
    expect(out.r).toBeCloseTo(teal.r, 3); expect(out.g).toBeCloseTo(teal.g, 3); expect(out.b).toBeCloseTo(teal.b, 3);
  });
  it('hex both ways, short form, junk refused', () => {
    expect(fromHexColour('#00a39b')).toEqual({ r: 0, g: 0.6392, b: 0.6078 });
    expect(hexOf(fromHexColour('00a39b')!)).toBe('#00a39b');
    expect(fromHexColour('#0ab')).toEqual(fromHexColour('#00aabb'));
    expect(fromHexColour('teal')).toBeUndefined();
    expect(fromHexColour('#12345')).toBeUndefined();
  });
  it('hue and saturation fields', () => {
    expect(hueSatOf({ r: 0, g: 0, b: 1 })).toEqual([240, 100]);
    expect(fromHueSat(120, 100)).toEqual({ r: 0, g: 1, b: 0 });
    expect(fromHueSat(-120, 50)).toEqual({ r: 0.5, g: 0.5, b: 1 });
  });
});
