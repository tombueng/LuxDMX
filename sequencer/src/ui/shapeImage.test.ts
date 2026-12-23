// Rings, discs and matrices on the 2D plan painted on a canvas (review 28): each LED's dot the colour
// lookColor gives its cell, dark ones the plan's dark grey, clear between the dots; a point on a dot
// gives that LED back (Alt-click), a point between them none.
import { expect, it } from 'vitest';
import { lookColor } from '../engine/cuelook';
import { cellLookAt } from '../engine/resolve';
import { GENERIC } from '../model/library';
import { placesOf } from '../model/pixelLayout';
import { cellAt, cellPoint, paintShape, shapeBox } from './shapeImage';

const mockCanvas = () => {
  let put: ImageData | null = null;
  const ctx = { createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), putImageData: (img: ImageData) => { put = { ...img, data: img.data.slice() } as ImageData; } };
  const node = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { node, got: () => put! };
};
const shape = (id: string) => placesOf(GENERIC.find((t) => t.id === id)!.modes[0])!;

it('paints each dot as lookColor says, dark ones dark grey, clear between, again on an update', () => {
  for (const id of ['gen-disc241', 'gen-matrix16x16', 'gen-matrix32x8']) {
    const at = shape(id), n = at.n, b = shapeBox(at);
    const l = { intensity: 1, color: { r: 1, g: 0.5, b: 0 }, cells: Array.from({ length: n }, (_, i) => ({ intensity: i % 3 ? 1 : 0, color: { r: i / n, g: 0.2, b: 1 - i / n } })) } as never;
    const { node, got } = mockCanvas();
    const a = paintShape(node, { l, at });
    expect([node.width, node.height]).toEqual([b.w, b.h]);
    expect(Math.max(b.w, b.h)).toBeLessThanOrEqual(320);
    const css = (i: number) => { const c = lookColor(cellLookAt(l, i, n)); return c.glow > 0.02 ? c.css : 'rgb(35,42,53)'; };
    const at0 = (i: number) => { const p = cellPoint(at, i), o = (Math.floor(p.fy * b.h) * b.w + Math.floor(p.fx * b.w)) * 4, d = got().data; return `rgb(${d[o]},${d[o + 1]},${d[o + 2]})`; };
    for (const i of [0, 1, 2, Math.floor(n / 2), n - 1]) expect(at0(i), `${id} ${i}`).toBe(css(i));
    // (the corner of the canvas: no dot there, clear)
    expect(got().data[3]).toBe(0);
    a.update({ l: undefined, at });
    expect(at0(4)).toBe('rgb(35,42,53)');
  }
});

it('a point on a dot is that LED, between the dots none', () => {
  for (const id of ['gen-disc241', 'gen-matrix16x16', 'gen-disc37']) {
    const at = shape(id);
    for (const i of [0, 5, at.n - 1]) { const p = cellPoint(at, i); expect(cellAt(at, p.fx, p.fy), `${id} ${i}`).toBe(i); }
  }
  const m = shape('gen-matrix16x16');
  const j = [...Array(m.n).keys()].find((k) => m.gx[k] === m.gx[0] + 1 && m.gy[k] === m.gy[0] + 1)!;    // (diagonal neighbours)
  const a = cellPoint(m, 0), b = cellPoint(m, j);
  expect(cellAt(m, (a.fx + b.fx) / 2, (a.fy + b.fy) / 2)).toBeNull();
});
