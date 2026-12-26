// The 2D plan's lights drawn on one canvas, for a big rig (R39-6). 512 heads as SVG symbols were
// 5800 DOM changes a second: the browser's style, layout and paint of them blocked the page half the
// time (150 ms at a stretch), while the app's own work was a fraction. Here every light is painted
// in one go each frame the plan shows; the SVG keeps only what doesn't change every frame (each
// light's invisible hit area for clicks, drags, menus and its name for a screen reader, the labels,
// the selection's own symbols). The same pictures as StageSymbol.svelte, a little plainer: no blur,
// a strobe glows instead of flashing.
import { lookColor } from '../engine/cuelook';
import { cellLookAt } from '../engine/resolve';
import type { Places } from '../model/pixelLayout';
import type { Machinery } from '../model/library';
import type { Fixture, Resolved } from '../model/types';
import { paintShape, shapeBox } from './shapeImage';
import { paintStrip, STRIP_PICTURE } from './stripImage';

// (lights from here on are drawn on the canvas; fewer stay SVG, each its own element)
export const PLAN_CANVAS_FROM = 150;

export interface PlanLight {
  f: Fixture; kind: string; l: Resolved | undefined; sel: boolean;
  at?: Places; cells: number; mc?: { how: Machinery; half: number }; barW?: number;
  sfx?: string; hazer?: boolean;
}
export interface PlanView { W: number; H: number; vx: number; vy: number; vw: number; vh: number; size: number; px: number; blur: boolean }

const ORANGE = '#ffaa1c', LINE = '#4a5463', BODY = '#1a2029', YOKE = '#2a313c', DARKCELL = '#232a35';
// (each light's little picture of its LEDs, made once and painted again each frame: shapeImage, stripImage)
const shapes = new Map<string, { cv: HTMLCanvasElement; at: Places; act: { update: (p: { l: Resolved | undefined; at: Places }) => void } }>();
const strips = new Map<string, { cv: HTMLCanvasElement; n: number; act: { update: (p: { l: Resolved | undefined; n: number }) => void } }>();
function shapeCanvas(id: string, at: Places, l: Resolved | undefined) {
  let s = shapes.get(id);
  if (!s || s.at !== at) { const cv = document.createElement('canvas'); s = { cv, at, act: paintShape(cv, { l, at }) }; shapes.set(id, s); }
  else s.act.update({ l, at });
  return s.cv;
}
function stripCanvas(id: string, n: number, l: Resolved | undefined) {
  let s = strips.get(id);
  if (!s || s.n !== n) { const cv = document.createElement('canvas'); cv.width = n; cv.height = 1; s = { cv, n, act: paintStrip(cv, { l, n }) }; strips.set(id, s); }
  else s.act.update({ l, n });
  return s.cv;
}
// lights gone from the show: their pictures go too
export function forgetPlanLights(ids: Set<string>) {
  for (const k of shapes.keys()) if (!ids.has(k)) shapes.delete(k);
  for (const k of strips.keys()) if (!ids.has(k)) strips.delete(k);
}

const rr = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
const circle = (c: CanvasRenderingContext2D, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, Math.max(0, r), 0, Math.PI * 2); };
function glow(c: CanvasRenderingContext2D, x: number, y: number, r: number, css: string, a: number) {
  if (a <= 0.01) return;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, css); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalAlpha = Math.min(1, a); c.fillStyle = g; circle(c, x, y, r); c.fill(); c.globalAlpha = 1;
}
function body(c: CanvasRenderingContext2D, sel: boolean, px: number, fill = BODY) {
  c.fillStyle = fill; c.fill();
  c.strokeStyle = sel ? ORANGE : LINE; c.lineWidth = (sel ? 2.5 : 1.2) * px; c.stroke();
}

// Paint every light. `ctx` is the canvas over the plan's visible part (the SVG's view box).
export function drawPlan(ctx: CanvasRenderingContext2D, lights: PlanLight[], v: PlanView) {
  const cw = ctx.canvas.width, ch = ctx.canvas.height, sx = cw / v.vw, sy = ch / v.vh;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.setTransform(sx, 0, 0, sy, -v.vx * sx, -v.vy * sy);
  ctx.imageSmoothingEnabled = false;
  const { size, px } = v;
  // (only what's in view, with a margin for beams and glows)
  const m = size * 6, inView = (x: number, y: number) => x > v.vx - m && x < v.vx + v.vw + m && y > v.vy - m && y < v.vy + v.vh + m + 340;
  // light on the floor first: pools in front of lit PARs and bars, the heads' beams
  for (const p of lights) {
    const x = p.f.x * v.W, y = p.f.y * v.H;
    if (!inView(x, y)) continue;
    const c = lookColor(p.l);
    if (c.glow <= 0.02) continue;
    if (v.blur && (p.kind === 'par' || p.kind === 'bar' || p.kind === 'dimmer') && c.glow > 0.04) {
      ctx.globalAlpha = 0.18 * Math.min(1, c.glow); ctx.fillStyle = c.css;
      ctx.beginPath(); ctx.ellipse(x, y + size * 1.5, size * (p.kind === 'bar' ? 3.4 : 2.2), size * 0.9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (p.kind === 'mover' && !p.mc) {
      const pan = ((p.l?.pan ?? 0.5) - 0.5) * 2.6, len = 70 + 260 * (p.l?.tilt ?? 0.5);
      ctx.save(); ctx.translate(x, y); ctx.rotate(-pan);
      ctx.globalAlpha = (0.15 + 0.6 * c.glow) * 0.55; ctx.fillStyle = c.css;
      ctx.beginPath(); ctx.moveTo(-size * 0.35, 0); ctx.lineTo(size * 0.35, 0); ctx.lineTo(size * 0.35 + len * 0.18, len); ctx.lineTo(-(size * 0.35 + len * 0.18), len); ctx.closePath(); ctx.fill();
      ctx.restore(); ctx.globalAlpha = 1;
    }
  }
  for (const p of lights) {
    const x = p.f.x * v.W, y = p.f.y * v.H;
    if (!inView(x, y)) continue;
    const c = lookColor(p.l), lit = c.glow > 0.02, sel = p.sel;
    if (p.f.absent) ctx.globalAlpha = 0.3;
    const a0 = ctx.globalAlpha;
    if (p.mc) {
      const val = Math.max(0, Math.min(1, (p.l as { hoist?: number } | undefined)?.hoist ?? 0)), shown = p.mc.how === 'flybar' ? val : 1 - val, th = size * 0.36;
      const fill = p.mc.how === 'flybar' ? '#4f6a4a' : '#7a1420', hf = p.mc.half;
      ctx.setLineDash([4 * px, 3 * px]); rr(ctx, x - hf, y - th, hf * 2, th * 2, 2); ctx.strokeStyle = LINE; ctx.lineWidth = 1.2 * px; ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = fill; ctx.strokeStyle = ORANGE; ctx.lineWidth = 2.5 * px;
      if (p.mc.how === 'curtain') {
        const part = hf * Math.max(0.08, 1 - val);
        for (const bx of [x - hf, x + hf - part]) { rr(ctx, bx, y - th, part, th * 2, 2); ctx.fill(); if (sel) ctx.stroke(); }
      } else { ctx.globalAlpha = a0 * (0.15 + 0.85 * shown); rr(ctx, x - hf, y - th, hf * 2, th * 2, 2); ctx.fill(); ctx.globalAlpha = a0; if (sel) ctx.stroke(); }
    } else if (p.kind === 'mover') {
      glow(ctx, x, y, size * 1.6, c.css, c.glow * 0.55 * a0);
      ctx.globalAlpha = a0;
      rr(ctx, x - size * 0.9, y - size * 0.25, size * 1.8, size * 0.5, 3); ctx.fillStyle = YOKE; ctx.fill();
      circle(ctx, x, y, size * 0.62); body(ctx, sel, px, lit ? c.css : BODY);
    } else if (p.kind === 'bar' && p.at) {
      const at = p.at, R = size * 2;
      if (at.round) { glow(ctx, x, y, R * 1.3, c.css, c.glow * 0.5 * a0); ctx.globalAlpha = a0; circle(ctx, x, y, R * 1.04); body(ctx, sel, px); }
      else {
        const big = Math.max(1, Math.max(at.gw, at.gh) - 1), w = R * (at.gw - 1) / big + size * 0.2, h = R * (at.gh - 1) / big + size * 0.2;
        if (lit) { ctx.globalAlpha = a0 * c.glow * 0.3; ctx.fillStyle = c.css; rr(ctx, x - w - size * 0.3, y - h - size * 0.3, (w + size * 0.3) * 2, (h + size * 0.3) * 2, 6); ctx.fill(); ctx.globalAlpha = a0; }
        rr(ctx, x - w, y - h, w * 2, h * 2, 3); body(ctx, sel, px);
      }
      const b = shapeBox(at);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(shapeCanvas(p.f.id, at, p.l), x - b.ex * R, y - b.ey * R, 2 * b.ex * R, 2 * b.ey * R);
      ctx.imageSmoothingEnabled = false;
    } else if (p.kind === 'bar') {
      const n = Math.max(1, p.cells), bw = p.barW ?? size * 2.2;
      if (lit) { ctx.globalAlpha = a0 * c.glow * 0.4; ctx.fillStyle = c.css; rr(ctx, x - bw, y - size * 0.55, bw * 2, size * 1.1, 4); ctx.fill(); ctx.globalAlpha = a0; }
      rr(ctx, x - bw, y - size * 0.42, bw * 2, size * 0.84, 4); body(ctx, sel, px);
      const x0 = x - bw * 0.93, cwid = (bw * 1.86) / n, back = p.f.reversed === true;
      if (n > STRIP_PICTURE) {
        const cv = stripCanvas(p.f.id, n, p.l);
        if (back) { ctx.save(); ctx.translate(2 * x, 0); ctx.scale(-1, 1); }
        ctx.drawImage(cv, x0, y - size * 0.28, bw * 1.86, size * 0.56);
        if (back) ctx.restore();
      } else for (let i = 0; i < n; i++) {
        const cc = lookColor(cellLookAt(p.l, i, n)), k = back ? n - 1 - i : i;
        ctx.fillStyle = cc.glow > 0.02 ? cc.css : DARKCELL;
        ctx.fillRect(x0 + k * cwid, y - size * 0.28, Math.max(0.5, cwid - (n > 24 ? 0 : 2)), size * 0.56);
      }
    } else if (p.kind === 'sfx' || p.kind === 'laser' || p.kind === 'fog') {
      const on = p.kind === 'fog' ? ((p.l?.fog ?? p.l?.haze ?? 0) > 0.02) : p.kind === 'laser' ? ((p.l?.effectMacro ?? 0) > 0.02 || Object.values(p.l?.raw ?? {}).some((q) => q > 0)) : (((p.l as Record<string, number> | undefined)?.[p.sfx ?? 'confetti'] ?? 0) > 0.02);
      if (p.kind === 'fog' && on) { ctx.globalAlpha = a0 * 0.18 * Math.min(1, p.l?.fog ?? p.l?.haze ?? 0); ctx.fillStyle = '#cfd8e3'; for (const k of [0, 1, 2]) { circle(ctx, x - size * 0.3, y, size * (0.9 + k * 0.5)); ctx.fill(); } ctx.globalAlpha = a0; }
      rr(ctx, x - size * 0.8, y - size * 0.5, size * 1.6, size, 5);
      ctx.fillStyle = p.kind === 'fog' ? BODY : on ? (p.kind === 'laser' ? '#0f2a14' : '#3a2a10') : BODY; ctx.fill();
      ctx.strokeStyle = sel ? ORANGE : on && p.kind !== 'fog' ? (p.kind === 'laser' ? '#3ddc6a' : ORANGE) : LINE; ctx.lineWidth = (sel ? 2.5 : 1.2) * px; ctx.stroke();
      const word = p.kind === 'laser' ? 'LASR' : p.kind === 'fog' ? (p.hazer ? 'HAZE' : 'FOG') : ({ confetti: 'CONF', bubbles: 'BUBL', flame: 'FIRE', sparks: 'SPRK', co2: 'CO2' } as Record<string, string>)[p.sfx ?? 'confetti'];
      ctx.fillStyle = '#8b96a8'; ctx.font = `700 ${size * (p.kind === 'fog' && !p.hazer ? 0.55 : 0.4)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(word, x, y + size * 0.02);
    } else {
      glow(ctx, x, y, size * 1.7, c.css, c.glow * 0.6 * a0);
      ctx.globalAlpha = a0;
      if ((p.l?.strobe ?? 0) > 0.02 && lit) { ctx.setLineDash([2.5 * px, 2 * px]); circle(ctx, x, y, size * 1.05); ctx.strokeStyle = c.css; ctx.lineWidth = 2 * px; ctx.stroke(); ctx.setLineDash([]); }
      circle(ctx, x, y, size * 0.72); body(ctx, sel, px, lit ? c.css : BODY);
      if (p.kind === 'par') { circle(ctx, x, y, size * 0.38); ctx.strokeStyle = '#00000055'; ctx.lineWidth = 1.5; ctx.stroke(); }
      if (p.kind === 'strobe') { ctx.fillStyle = '#8b96a8'; ctx.font = `${size * 0.7}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('⚡', x, y); }
    }
    ctx.globalAlpha = 1;
  }
}

// Where a light can be picked up on the plan (its symbol's box, half width and half height), for its
// invisible SVG hit area
export function hitHalfOf(p: { kind: string; at?: Places; mc?: { half: number }; barW?: number }, size: number): [number, number] {
  if (p.mc) return [p.mc.half, size * 0.4];
  if (p.kind === 'bar' && p.at) {
    const R = size * 2;
    if (p.at.round) return [R * 1.05, R * 1.05];
    const big = Math.max(1, Math.max(p.at.gw, p.at.gh) - 1);
    return [R * (p.at.gw - 1) / big + size * 0.2, R * (p.at.gh - 1) / big + size * 0.2];
  }
  if (p.kind === 'bar') return [p.barW ?? size * 2.2, size * 0.45];
  if (p.kind === 'mover') return [size * 0.9, size * 0.65];
  if (p.kind === 'sfx' || p.kind === 'laser' || p.kind === 'fog') return [size * 0.8, size * 0.5];
  return [size * 0.75, size * 0.75];
}
