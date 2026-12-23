// A long pixel strip on the 2D plan as one little canvas (a row of n pixels), not n shapes: on a
// wall of 16 strips of 170 the plan updated 2720 SVG shapes every time it drew, and the browser's
// style and paint work for them took most of a slow laptop (review 28).
import { lookRgb } from '../engine/cuelook';
import { cellLookAt } from '../engine/resolve';
import type { Resolved } from '../model/types';

// Strips with more pixels than this are drawn on a canvas (their pixels touch anyway)
export const STRIP_PICTURE = 48;
const DARK = [0x23, 0x2a, 0x35];

// Svelte action: paints the strip's n pixels from its look, again whenever the look changes
export function paintStrip(node: HTMLCanvasElement, p: { l: Resolved | undefined; n: number }) {
  const ctx = node.getContext('2d');
  let img: ImageData | null = null;
  const draw = ({ l, n }: { l: Resolved | undefined; n: number }) => {
    if (!ctx) return;
    if (!img || img.width !== n) img = ctx.createImageData(n, 1);
    const d = img.data;
    for (let i = 0; i < n; i++) {
      const c = cellLookAt(l, i, n), o = i * 4;
      if (!c || lookRgb(c, d as unknown as Uint8ClampedArray, o) <= 0.02) { d[o] = DARK[0]; d[o + 1] = DARK[1]; d[o + 2] = DARK[2]; }
      d[o + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  };
  draw(p);
  return { update: draw };
}
