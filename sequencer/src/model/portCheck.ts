// Which universes the connected boxes play, and on what: a DMX output (a DMX line, lights with an
// address) or a pixel port (a strip, ring or matrix of LEDs on one data pin). A box says both on its
// bridge page (outputs, pixels). Pixel data on a DMX output sends 510 bytes of LED colours down a
// DMX line: every light there gets random values, a fog machine or a strobe included. A DMX light on
// a universe only a pixel port plays gets nothing. Both are said before they happen (the Add dialog
// picks the pixel port for a pixel light) and wherever the patch is looked at (R39-4). And lights on
// universes no box plays at all, every kind of light, by name (R39-7).
import { isPixelType } from './ledCurve';
import { spansOf } from './pixelLayout';
import type { Fixture, FixtureMode, FixtureType } from './types';

export interface BoxLike { state: string; outputs: readonly { en: boolean; uni: number }[]; pixels: readonly number[] }
export interface BoxUnis { dmx: Set<number>; pixel: Set<number> }
// What the ready boxes play. Null: none says (no box, or one too old to name its ports: it plays
// everything it's sent, nothing to check against).
export function boxUnis(boxes: readonly BoxLike[]): BoxUnis | null {
  const up = boxes.filter((b) => b.state === 'ready' && (b.outputs.length || b.pixels.length));
  if (!up.length) return null;
  const dmx = new Set<number>(), pixel = new Set<number>();
  for (const b of up) { for (const o of b.outputs) if (o.en) dmx.add(o.uni); for (const u of b.pixels) pixel.add(u); }
  return { dmx, pixel };
}
// (a pixel port's universes are said by the box itself, so are its DMX outputs; one universe on
// both, a box set up that way: the DMX line gets it, so it counts as DMX)
export const onDmx = (u: BoxUnis, uni: number) => u.dmx.has(uni);
export const onPixel = (u: BoxUnis, uni: number) => u.pixel.has(uni) && !u.dmx.has(uni);

// The first run of `need` universes from `from` on that a pixel port plays and nothing is patched on
// (`free`): where a new pixel light goes. None: undefined.
export function pixelRun(u: BoxUnis, need: number, free: (uni: number, n: number) => boolean, from = 0): number | undefined {
  const unis = [...u.pixel].filter((x) => x >= from && !u.dmx.has(x)).sort((a, b) => a - b);
  for (const s of unis) {
    let ok = true;
    for (let k = 0; k < need && ok; k++) ok = onPixel(u, s + k);
    if (ok && free(s, need)) return s;
  }
  return undefined;
}
// A universe a DMX light goes on: the box's first DMX output (undefined: it has none)
export const firstDmx = (u: BoxUnis) => (u.dmx.size ? Math.min(...u.dmx) : undefined);

export interface Misplaced { id: string; name: string; unis: number[]; pixel: boolean }
type ModeOf = (f: Fixture) => FixtureMode | undefined;
type TypeOf = (f: Fixture) => FixtureType | undefined;
// Lights on the wrong kind of port: a pixel light with a universe on a DMX output (`pixel`), a DMX
// light on a universe only a pixel port plays. Lights not here tonight are left out.
export function misplaced(fixtures: readonly Fixture[], modeOf: ModeOf, typeOf: TypeOf, u: BoxUnis | null): Misplaced[] {
  if (!u) return [];
  const out: Misplaced[] = [];
  for (const f of fixtures) {
    if (f.absent) continue;
    const m = modeOf(f);
    if (!m) continue;
    const px = isPixelType(typeOf(f), m), unis = [...new Set(spansOf(f, m).map((s) => s.universe))];
    const bad = unis.filter((x) => (px ? onDmx(u, x) : onPixel(u, x)));
    if (bad.length) out.push({ id: f.id, name: f.name, unis: bad, pixel: px });
  }
  return out;
}
// The same check for lights about to be added (the Add dialog): pixel or not, on these universes
export function wrongPort(px: boolean, unis: readonly number[], u: BoxUnis | null): number[] {
  return u ? unis.filter((x) => (px ? onDmx(u, x) : onPixel(u, x))) : [];
}

// Lights on universes no connected box plays (`plays`: a box takes that universe), every kind of
// light: the universes and the lights there. Lights with cells were the only ones said (R39-7: 384
// of 512 heads dark without a word).
export function unplayed(fixtures: readonly Fixture[], modeOf: ModeOf, plays: (uni: number) => boolean): { unis: number[]; lights: Fixture[] } {
  const unis = new Set<number>(), lights: Fixture[] = [];
  for (const f of fixtures) {
    if (f.absent) continue;
    const m = modeOf(f), sp = m ? spansOf(f, m) : [{ universe: f.universe }];
    const miss = sp.map((s) => s.universe).filter((x) => !plays(x));
    if (!miss.length) continue;
    for (const x of miss) unis.add(x);
    lights.push(f);
  }
  return { unis: [...unis].sort((a, b) => a - b), lights };
}
// R57-10: where lights on universes no box plays can go: each of those universes (`from`) onto the
// lowest universe a box plays (`plays`, in order) that has no other lights (`taken`), in order, so a
// show made on 5 and 6 at a box playing 0 to 3 lands on 0 and 1 when those are empty. Undefined:
// not enough of them free.
export function moveOnto(from: readonly number[], plays: readonly number[], taken: ReadonlySet<number>): Map<number, number> | undefined {
  const free = plays.filter((u) => !taken.has(u)), out = new Map<number, number>();
  const src = [...new Set(from)].sort((a, b) => a - b);
  if (free.length < src.length) return undefined;
  src.forEach((u, i) => out.set(u, free[i]));
  return out;
}
// Universes as people read them: 2 to 7, 9, 12 to 13
export function uniRanges(unis: readonly number[]): string {
  const s = [...new Set(unis)].sort((a, b) => a - b), out: string[] = [];
  for (let i = 0; i < s.length;) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j - i >= 2 ? `${s[i]} to ${s[j]}` : j > i ? `${s[i]}, ${s[j]}` : `${s[i]}`);
    i = j + 1;
  }
  return out.join(', ');
}
// A few names, then how many more: "Head 129, Head 130, Head 131 and 381 more"
export function someNames(names: readonly string[], n = 3): string {
  return names.length <= n + 1 ? names.join(', ') : `${names.slice(0, n).join(', ')} and ${names.length - n} more`;
}
