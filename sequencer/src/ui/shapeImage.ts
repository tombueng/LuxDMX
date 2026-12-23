// A ring, a disc or a matrix on the 2D plan as one little canvas, each LED a round dot where it
// really is, not one SVG circle per LED: 8 discs and 8 matrices were 4000 shapes the browser restyled
// and repainted every time the plan drew, which a slow laptop couldn't keep up with (review 28).
import { lookRgb } from '../engine/cuelook';
import { cellLookAt } from '../engine/resolve';
import type { Places } from '../model/pixelLayout';
import type { Resolved } from '../model/types';

const DARK = [0x23, 0x2a, 0x35];

// How the canvas sits: ex/ey how far it reaches from the light's middle (in the places' units, where
// the longer side runs -1..1), w/h its size in canvas pixels, u canvas pixels per unit
export interface ShapeBox { ex: number; ey: number; w: number; h: number; u: number }
interface Mask extends ShapeBox { start: Int32Array; px: Int32Array }
const masks = new WeakMap<Places, Mask>();

export function shapeBox(at: Places): ShapeBox {
  let mx = 0, my = 0;
  for (let i = 0; i < at.n; i++) { mx = Math.max(mx, Math.abs(at.x[i])); my = Math.max(my, Math.abs(at.y[i])); }
  const ex = mx + at.dot, ey = my + at.dot;
  // (a dot at least 3.5 canvas pixels round its middle, the canvas no bigger than 320 a side)
  const u = Math.min(320 / (2 * Math.max(ex, ey)), Math.max(24, 3.5 / Math.max(at.dot, 1e-3)));
  return { ex, ey, u, w: Math.max(1, Math.ceil(2 * ex * u)), h: Math.max(1, Math.ceil(2 * ey * u)) };
}

// Which canvas pixels each LED colours (worked out once per shape)
function maskOf(at: Places): Mask {
  let m = masks.get(at);
  if (m) return m;
  const b = shapeBox(at), r = Math.max(1, at.dot * b.u), r2 = r * r;
  const start = new Int32Array(at.n + 1), list: number[] = [];
  for (let i = 0; i < at.n; i++) {
    start[i] = list.length;
    const cx = (at.x[i] + b.ex) * b.u, cy = (b.ey - at.y[i]) * b.u;
    for (let py = Math.max(0, Math.floor(cy - r)); py < Math.min(b.h, Math.ceil(cy + r)); py++)
      for (let px = Math.max(0, Math.floor(cx - r)); px < Math.min(b.w, Math.ceil(cx + r)); px++) {
        const dx = px + 0.5 - cx, dy = py + 0.5 - cy;
        if (dx * dx + dy * dy <= r2) list.push(py * b.w + px);
      }
  }
  start[at.n] = list.length;
  m = { ...b, start, px: Int32Array.from(list) };
  masks.set(at, m);
  return m;
}

// Where LED i sits inside the canvas, 0..1 across and down (for a test to point at it)
export function cellPoint(at: Places, i: number): { fx: number; fy: number } {
  const b = shapeBox(at);
  return { fx: (at.x[i] + b.ex) / (2 * b.ex), fy: (b.ey - at.y[i]) / (2 * b.ey) };
}

// The LED under a point 0..1 across and down the canvas: the nearest one, if the point is on or just
// beside it (between the dots: none, the light itself is picked up)
export function cellAt(at: Places, fx: number, fy: number): number | null {
  const b = shapeBox(at), x = fx * 2 * b.ex - b.ex, y = b.ey - fy * 2 * b.ey;
  let best = -1, bd = Infinity;
  for (let i = 0; i < at.n; i++) { const d = (at.x[i] - x) ** 2 + (at.y[i] - y) ** 2; if (d < bd) { bd = d; best = i; } }
  return best >= 0 && Math.sqrt(bd) <= at.dot * 1.6 ? best : null;
}

// How many LEDs the canvas shows lit (read back from what it painted)
export function litCells(node: HTMLCanvasElement, at: Places): number {
  const m = maskOf(at), d = node.getContext('2d')?.getImageData(0, 0, m.w, m.h).data;
  if (!d) return 0;
  let lit = 0;
  for (let i = 0; i < at.n; i++) {
    if (m.start[i] === m.start[i + 1]) continue;
    const o = m.px[m.start[i]] * 4;
    if (d[o] !== DARK[0] || d[o + 1] !== DARK[1] || d[o + 2] !== DARK[2]) lit++;
  }
  return lit;
}

// Svelte action: paints the shape's LEDs from its look, again whenever the look changes
export function paintShape(node: HTMLCanvasElement, p: { l: Resolved | undefined; at: Places }) {
  const ctx = node.getContext('2d');
  let img: ImageData | null = null, of: Places | null = null;
  const rgb = new Uint8ClampedArray(3);
  const draw = ({ l, at }: { l: Resolved | undefined; at: Places }) => {
    if (!ctx) return;
    const m = maskOf(at);
    if (!img || of !== at) {
      of = at;
      if (node.width !== m.w) node.width = m.w;
      if (node.height !== m.h) node.height = m.h;
      img = ctx.createImageData(m.w, m.h);          // (between the dots: clear, the light's body shows)
    }
    const d = img.data;
    for (let i = 0, n = at.n; i < n; i++) {
      const c = cellLookAt(l, i, n);
      if (!c || lookRgb(c, rgb, 0) <= 0.02) { rgb[0] = DARK[0]; rgb[1] = DARK[1]; rgb[2] = DARK[2]; }
      for (let k = m.start[i], e = m.start[i + 1]; k < e; k++) { const o = m.px[k] * 4; d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2]; d[o + 3] = 255; }
    }
    ctx.putImageData(img, 0, 0);
  };
  draw(p);
  return { update: draw };
}
