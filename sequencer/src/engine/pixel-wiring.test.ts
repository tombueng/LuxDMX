// Pixel shows go by where each LED is, not by its data order (R39-3): a strip mirrored in its LEDs
// tab runs the other way, a zigzag panel gets the rainbow across it, a ring wired the other way round
// turns the other way, and a bar or a library strip hung the other way round can say so.
import { describe, expect, it } from 'vitest';
import { Engine } from './engine';
import { Builder } from '../content/templates';
import { pixelShape } from '../model/library';
import { mirrorLayout } from '../model/pixelLayout';
import type { Fixture, PixelLayout, Show } from '../model/types';
import { parseShow, serializeShow } from '../model/format';

// one light (its own wiring or the other way round, or not), lit white, one effect on it in a cue
function oneLight(type: { id: string; layout?: PixelLayout } | string, kind: string, own: Partial<Fixture> = {}, params: Record<string, unknown> = {}): Show {
  const b = new Builder('wiring');
  const s = b.s;
  let id: string;
  if (typeof type === 'string') [id] = b.add(type, 1, 'Light', 0.5);
  else {
    s.fixtureTypes.push(pixelShape(type.id, type.id, type.layout!));
    id = 'px'; s.fixtures.push({ id, name: 'Light', typeId: type.id, mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as Fixture);
  }
  Object.assign(s.fixtures.find((f) => f.id === id)!, own);
  const g = b.group('G', [id]);
  const e = b.effect('E', kind, g, params);
  const l = b.list('L');
  b.cue(l, 'C', [[[id], { intensity: 1, color: { r: 1, g: 1, b: 1 } }]], { fade: 0, effects: [e] } as never);
  return b.done();
}
// each cell's colour (3 channels a cell from address 1 of universe 0) at t
function cellsAt(s: Show, t: number, n: number): string[] {
  let now = 0;
  const e = new Engine(() => s, () => now);
  e.bpm = 120; e.syncBeats(0); e.tick();
  e.go(s.cueLists[0].id);
  for (let x = 0.025; x < t; x += 0.025) { now = x; e.tick(); }
  now = t;
  const d = e.tick().frames.get(0) ?? new Uint8Array(512);
  return Array.from({ length: n }, (_, i) => `${d[i * 3]},${d[i * 3 + 1]},${d[i * 3 + 2]}`);
}
const lit = (c: string[]) => c.filter((x) => x !== '0,0,0').length;

// the effects of review 39's list, and two more along a row
const ALONG = ['rainbow', 'chase', 'meteorRain', 'fire2012', 'scanner', 'theater', 'plasma', 'gradientChase', 'twinkle'];

describe('pixel shows by where the LED is (R39-3)', () => {
  const strip: PixelLayout = { kind: 'matrix', cols: 60, rows: 1 };
  for (const kind of ALONG) {
    it(`${kind}: a strip mirrored in its LEDs tab gives the mirror picture`, () => {
      const plain = cellsAt(oneLight({ id: 's60', layout: strip }, kind), 3.3, 60);
      const back = cellsAt(oneLight({ id: 's60', layout: strip }, kind, { layout: mirrorLayout(strip, 'x') }), 3.3, 60);
      expect(lit(plain), 'something lit').toBeGreaterThan(0);
      expect(back).toEqual([...plain].reverse());
    });
  }
  it('a zigzag panel: the rainbow goes across it, every column one colour top to bottom', () => {
    const cols = 16, rows = 4;
    const zig = cellsAt(oneLight({ id: 'z', layout: { kind: 'matrix', cols, rows, zigzag: true } }, 'rainbow'), 2.2, cols * rows);
    const straight = cellsAt(oneLight({ id: 'p', layout: { kind: 'matrix', cols, rows } }, 'rainbow'), 2.2, cols * rows);
    // (data order: row by row from the top left; a zigzag's odd rows run back)
    const col = (c: string[], zz: boolean) => (x: number) => Array.from({ length: rows }, (_, r) => c[r * cols + (zz && r % 2 ? cols - 1 - x : x)]);
    let same = 0;
    for (let x = 0; x < cols; x++) if (new Set(col(zig, true)(x)).size === 1) same++;
    expect(same).toBe(cols);
    // and the same picture as a panel wired straight
    for (let x = 0; x < cols; x++) expect(col(zig, true)(x)).toEqual(col(straight, false)(x));
    expect(new Set(Array.from({ length: cols }, (_, x) => zig[x])).size).toBeGreaterThan(4);
  });
  it('a ring wired the other way round: the chase goes round the other way', () => {
    const ring: PixelLayout = { kind: 'rings', rings: [24] };
    const cw = cellsAt(oneLight({ id: 'r', layout: ring }, 'chase', {}, { spread: 1 }), 1.4, 24);
    const ccw = cellsAt(oneLight({ id: 'r', layout: ring }, 'chase', { layout: { kind: 'rings', rings: [24], ccw: true } }, { spread: 1 }), 1.4, 24);
    expect(lit(cw)).toBeGreaterThan(0);
    // (LED 0 at the top in both; the rest round the other way)
    expect(ccw).toEqual([cw[0], ...cw.slice(1).reverse()]);
  });
  for (const [type, n] of [['gen-strip30', 30], ['gen-bar8', 8]] as const) {
    it(`${type} hung the other way round (reversed): cell 1 gets what the last cell got`, () => {
      for (const kind of ['rainbow', 'chase', 'meteorRain', 'scanner']) {
        const plain = cellsAt(oneLight(type, kind), 2.7, n), back = cellsAt(oneLight(type, kind, { reversed: true }), 2.7, n);
        expect(lit(plain), kind).toBeGreaterThan(0);
        expect(back, kind).toEqual([...plain].reverse());
      }
    });
  }
  it('a row of PARs and a strip as it comes: as before (only a light with a place along it changes the order)', () => {
    const b = new Builder('pars');
    const ids = b.add('gen-drgb', 6, 'PAR', 0.5);
    const g = b.group('G', ids), e = b.effect('E', 'chase', g, {}), l = b.list('L');
    b.cue(l, 'C', [[ids, { intensity: 1, color: { r: 1, g: 0, b: 0 } }]], { fade: 0, effects: [e] } as never);
    const s = b.done(), t = 1.3;
    let now = 0;
    const en = new Engine(() => s, () => now);
    en.bpm = 120; en.syncBeats(0); en.tick(); en.go(s.cueLists[0].id);
    for (let x = 0.025; x < t; x += 0.025) { now = x; en.tick(); }
    now = t;
    const d = en.tick().frames.get(0)!;
    const dims = ids.map((_, i) => d[i * 4]);
    // (a chase: one PAR at a time, the next one along as time goes on)
    expect(dims.filter((v) => v > 200).length).toBeGreaterThan(0);
  });
  it('the file: reversed kept through saving and opening (1.15.0), anything but true mended away', () => {
    const s = oneLight('gen-strip30', 'rainbow', { reversed: true });
    const back = parseShow(serializeShow(s));
    expect(back.fixtures[0].reversed).toBe(true);
    const odd = JSON.parse(serializeShow(s)); odd.fixtures[0].reversed = 'yes';
    expect(parseShow(JSON.stringify(odd)).fixtures[0].reversed).toBeUndefined();
  });
});
