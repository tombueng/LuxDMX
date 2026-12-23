// A long strip on the 2D plan painted on a canvas (review 28): each pixel the colour lookColor gives
// its cell, the dark ones the plan's dark grey.
import { expect, it } from 'vitest';
import { lookColor } from '../engine/cuelook';
import { cellLookAt } from '../engine/resolve';
import { paintStrip } from './stripImage';

it('paints each pixel as lookColor says, dark ones dark grey, and again on an update', () => {
  let put: Uint8ClampedArray | null = null;
  const ctx = { createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: { data: Uint8ClampedArray }) => { put = img.data.slice(); } };
  const node = { getContext: () => ctx } as unknown as HTMLCanvasElement;
  const n = 60;
  const l = { intensity: 1, color: { r: 1, g: 0.5, b: 0 }, cells: Array.from({ length: n }, (_, i) => ({ intensity: i % 3 ? 1 : 0, color: { r: i / n, g: 0.2, b: 1 - i / n } })) } as never;
  const a = paintStrip(node, { l, n });
  const css = (i: number) => { const c = lookColor(cellLookAt(l, i, n)); return c.glow > 0.02 ? c.css : 'rgb(35,42,53)'; };
  const got = (i: number) => `rgb(${put![i * 4]},${put![i * 4 + 1]},${put![i * 4 + 2]})`;
  for (const i of [0, 1, 2, 30, 59]) expect(got(i)).toBe(css(i));
  a.update({ l: undefined, n });
  expect(got(5)).toBe('rgb(35,42,53)');
});
