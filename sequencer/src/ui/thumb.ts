// A little SVG of the stage for a look: every fixture where it hangs, in its colour, glowing with
// its intensity; moving heads with a short beam. Used for cue cards and show thumbnails, so it's a
// plain string (cheap, cacheable, storable).
import type { Fixture, Resolved } from '../model/types';
import type { FixtureKind } from '../model/library';
import { lookColor } from '../engine/cuelook';
import { cellLookAt, cellsOf } from '../engine/resolve';
import type { Places } from '../model/pixelLayout';

// The picture as an image: one element on the page, drawn once, instead of a shape per light (a
// card deck of 40 cues on a 300-light rig was 14,000 elements: seconds of layout on every tab
// switch). Remembered by its markup (the same look, the same picture).
// R51-5: as a blob: URL, not a data: one. Chromium loads a data: image the moment its src is set,
// SVG parsed and all, inside the task that set it: an Update at cue 60 of a 120-cue play changed the
// pictures of the 60 cards it tracks into and froze the page for 0.2 to 0.3 s. A blob: picture loads
// on its own afterwards, card by card. (Where there are no blobs, a data: URL as before.)
// R52-7: kept most recently used last (a hit moves it to the back), and a URL an image on the page
// still shows is never revoked: every <img> holds its URL (`use:held`) while it's there, and only
// pictures nobody holds go, the least recently used first, past CAP. (It was the oldest made, held or
// not: a card whose look didn't change showed a revoked URL once it was drawn again.) The trimming
// waits for the page's next task, so the images just made with a new URL hold it first.
const CAP = 600;
const urls = new Map<string, string>();
const holds = new Map<string, number>();         // url -> how many images on the page show it
const blobs = typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
let trimSoon: ReturnType<typeof setTimeout> | undefined;
export function svgImage(svg: string): string {
  let u = urls.get(svg);
  if (u === undefined) {
    u = blobs ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    if (urls.size >= CAP && trimSoon === undefined) trimSoon = setTimeout(trimUrls, 0);
  } else urls.delete(svg);                     // (most recently used last)
  urls.set(svg, u);
  return u;
}
// the pictures nobody shows, least recently used first, until there are CAP (exported for the tests)
export function trimUrls() {
  trimSoon = undefined;
  if (urls.size <= CAP) return;
  for (const [k, v] of urls) {
    if (urls.size <= CAP) break;
    if (holds.get(v)) continue;
    urls.delete(k);
    if (v.startsWith('blob:')) URL.revokeObjectURL(v);
  }
}
const hold = (u: string) => holds.set(u, (holds.get(u) ?? 0) + 1);
const release = (u: string) => { const n = (holds.get(u) ?? 0) - 1; if (n > 0) holds.set(u, n); else holds.delete(u); };
// An image showing a picture's URL holds it while it's on the page: `<img src={u} use:held={u}>`
export function held(_node: Element, url: string) {
  hold(url);
  return {
    update(next: string) { if (next !== url) { hold(next); release(url); url = next; } },
    destroy() { release(url); },
  };
}
// (for the tests)
export const thumbCache = () => ({ size: urls.size, held: holds.size, CAP });

// A card's picture, remembered by its look (the same object while its list hasn't changed:
// app.cueLooksOf) and where the lights are: an edit redraws only the cards it changed.
// (one picture per size: a cue's card and its live tile are different sizes)
const drawn = new WeakMap<object, Map<string, { at: string; svg: string }>>();
export function lookSvg(fixtures: Fixture[], at: string, look: Record<string, Resolved>, kinds: Record<string, FixtureKind>, w: number, h: number, own: boolean,
  places?: (id: string) => Places | undefined, cellCount?: (id: string) => number): string {
  const size = `${w}x${h}|${own ? 1 : 0}`;
  let m = drawn.get(look);
  if (!m) drawn.set(look, (m = new Map()));
  const c = m.get(size);
  if (c && c.at === at) return c.svg;
  // (a list that got a cue has all its looks made again, new objects, mostly the same as before: by
  // what's in them, the 300 cards of a long list aren't all drawn again after a Record, R21-10)
  if (sameAt !== at) { sameAt = at; byContent.clear(); }
  const key = `${size}|${JSON.stringify(look)}`;
  let svg = byContent.get(key);
  if (svg === undefined) {
    svg = stageSvg(fixtures, look, kinds, w, h, own, places, cellCount);
    if (byContent.size > 2000) byContent.delete(byContent.keys().next().value!);
  } else byContent.delete(key);                // (most recently used last)
  byContent.set(key, svg);
  m.set(size, { at, svg });
  return svg;
}
let sameAt = '';
const byContent = new Map<string, string>();
// where the lights are and what they are, as one string (the pictures depend on it)
export const layoutKey = (fixtures: Fixture[], kinds: Record<string, FixtureKind>) => fixtures.map((f) => `${f.id}:${f.x.toFixed(4)},${f.y.toFixed(4)}:${kinds[f.id] ?? ''}:${f.typeId}:${f.mode}`).join(';');

// `own`: a look of a list of looks: a light it doesn't name is drawn as an outline (it stays as it
// is), one it switches off as a dark light, so the card tells "off" from "not in this look".
// `places`: which lights are a ring or a matrix (drawn with a few of their pixels: it's a small picture).
// `cellCount`: how many cells a light has (a bar's cells drawn one by one when a look sets some).
export function stageSvg(fixtures: Fixture[], looks: Record<string, Resolved>, kinds: Record<string, FixtureKind>, w = 160, h = 90, own = false, places?: (id: string) => Places | undefined,
  cellCount?: (id: string) => number): string {
  const parts: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`,
    `<rect width="${w}" height="${h}" rx="6" fill="#0b0f15"/>`];
  const r = Math.max(2.2, Math.min(7, 90 / Math.sqrt(fixtures.length + 4)));
  for (const f of fixtures) {
    const l = looks[f.id];
    const { css, glow } = lookColor(l);
    const x = (f.x * w).toFixed(1), y = (f.y * h).toFixed(1);
    if (own && !l) {
      parts.push(`<circle cx="${x}" cy="${y}" r="${(r * 0.85).toFixed(1)}" fill="none" stroke="#5a6472" stroke-width="1.3" stroke-dasharray="2.2 1.8"/>`);
      continue;
    }
    if (kinds[f.id] === 'fog' || kinds[f.id] === 'sfx' || kinds[f.id] === 'laser') {
      const fog = l?.fog ?? l?.haze ?? 0;
      if (fog > 0.02) parts.push(`<circle cx="${x}" cy="${y}" r="${(r * 2.6).toFixed(1)}" fill="#cfd8e3" opacity="${(0.25 * fog).toFixed(2)}"/>`);
      parts.push(`<rect x="${(+x - r).toFixed(1)}" y="${(+y - r * 0.6).toFixed(1)}" width="${(r * 2).toFixed(1)}" height="${(r * 1.2).toFixed(1)}" rx="1.2" fill="#1c232d" stroke="#3b4450" stroke-width="0.6"/>`);
      continue;
    }
    if (kinds[f.id] === 'mover' && glow > 0.02) {
      const pan = ((l?.pan ?? 0.5) - 0.5) * 1.6, len = h * (0.12 + 0.22 * (l?.tilt ?? 0.5));
      const ex = (+x + Math.sin(pan) * len).toFixed(1), ey = (+y + Math.cos(pan) * len).toFixed(1);
      parts.push(`<line x1="${x}" y1="${y}" x2="${ex}" y2="${ey}" stroke="${css}" stroke-width="${(r * 0.7).toFixed(1)}" stroke-linecap="round" opacity="${(0.15 + 0.25 * glow).toFixed(2)}"/>`);
    }
    if (glow > 0.02) parts.push(`<circle cx="${x}" cy="${y}" r="${(r * 1.9).toFixed(1)}" fill="${css}" opacity="${(0.25 * glow).toFixed(2)}"/>`);
    const at = places?.(f.id);
    if (at) {
      const R = r * 2.1, step = Math.max(1, Math.ceil(at.n / 48));
      parts.push(`<circle cx="${x}" cy="${y}" r="${(R * 1.08).toFixed(1)}" fill="#1c232d" stroke="#3b4450" stroke-width="0.6"/>`);
      for (let i = 0; i < at.n; i += step) {
        const cc = lookColor(cellLookAt(l, i, at.n));
        if (cc.glow > 0.02) parts.push(`<circle cx="${(+x + at.x[i] * R).toFixed(1)}" cy="${(+y - at.y[i] * R).toFixed(1)}" r="${Math.max(0.5, R * 0.09).toFixed(1)}" fill="${cc.css}"/>`);
      }
      continue;
    }
    if (kinds[f.id] === 'bar') {
      // A bar is a bar: its cells side by side (one colour unless an effect gave them their own).
      const cells = (l && cellsOf(l, cellCount?.(f.id) ?? l.cells?.length ?? 0)) ?? [l];
      const bw = r * 4.4, cw = bw / cells.length;
      parts.push(`<rect x="${(+x - bw / 2).toFixed(1)}" y="${(+y - r * 0.6).toFixed(1)}" width="${bw.toFixed(1)}" height="${(r * 1.2).toFixed(1)}" rx="1.5" fill="#1c232d" stroke="#3b4450" stroke-width="0.6"/>`);
      cells.forEach((c, i) => {
        const cc = lookColor(c);
        if (cc.glow > 0.02) parts.push(`<rect x="${(+x - bw / 2 + i * cw + 0.4).toFixed(1)}" y="${(+y - r * 0.45).toFixed(1)}" width="${Math.max(0.6, cw - 0.8).toFixed(1)}" height="${(r * 0.9).toFixed(1)}" fill="${cc.css}"/>`);
      });
      continue;
    }
    parts.push(`<circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="${glow > 0.02 ? css : '#1c232d'}" stroke="#3b4450" stroke-width="0.6"/>`);
  }
  parts.push('</svg>');
  return parts.join('');
}
