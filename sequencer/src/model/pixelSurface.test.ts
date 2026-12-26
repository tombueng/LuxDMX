// A group as one surface (R39-5): text across a wall of strips, two panels side by side, strips laid
// out by where they hang, and the same frame on every engine (page, output thread, render).
import { describe, expect, it } from 'vitest';
import { Engine } from '../engine/engine';
import { Builder } from '../content/templates';
import { pixelShape } from './library';
import { buildSurface, lightGrid, turned } from './pixelSurface';
import { surfaceFromPlan } from './surfaceFromPlan';
import { parseShow, serializeShow } from './format';
import type { Show } from './types';

const frameAt = (s: Show, at: number) => { let t = 0; const e = new Engine(() => s, () => t); for (const id of s.effects.map((x) => x.id)) e.startEffect(id, 0); for (; t < at - 1e-9; t += 0.025) e.tick(); t = at; return e.tick(); };
const lit = (d: Uint8Array | undefined, i: number) => !!d && d[i * 3] + d[i * 3 + 1] + d[i * 3 + 2] > 60;
const pic = (w: number, h: number, on: (x: number, y: number) => boolean) => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (on(x, y) ? '#' : '.')).join('')).join('\n');

// 16 strips of 32 lying across, one a universe, one above the other (strip r at row r from the top)
function stripWall(surface: boolean, order = (r: number) => r) {
  const b = new Builder('wall'); const s = (b as any).s as Show;
  const T = pixelShape('user:s32', 'Strip 32', { kind: 'matrix', cols: 32, rows: 1 }, false, 'user', 'RGB'); s.fixtureTypes.push(T);
  const ids: string[] = [];
  for (let r = 0; r < 16; r++) { const id = `r${r}`; s.fixtures.push({ id, name: `Row ${r + 1}`, typeId: T.id, mode: T.modes[0].name, universe: r, address: 1, x: 0.5, y: 0.2 + order(r) * 0.03 } as any); ids.push(id); }
  const g = b.group('Wall', ids);
  if (surface) s.groups.find((x) => x.id === g)!.surface = { at: Object.fromEntries(ids.map((id, r) => [id, { x: 0, y: order(r) }])) };
  b.effect('Text', 'scrollText', g, { text: 'HI' });
  return b.done();
}
function matrix() {
  const b = new Builder('m'); const s = (b as any).s as Show;
  const T = pixelShape('user:m', 'M', { kind: 'matrix', cols: 32, rows: 16 }, false, 'user', 'RGB'); s.fixtureTypes.push(T);
  s.fixtures.push({ id: 'm', name: 'M', typeId: T.id, mode: T.modes[0].name, universe: 0, address: 1, x: 0.5, y: 0.5 } as any);
  b.effect('Text', 'scrollText', b.group('W', ['m']), { text: 'HI' });
  return b.done();
}
function panels(surface: boolean) {
  const b = new Builder('2p'); const s = (b as any).s as Show;
  const T = pixelShape('user:p16', 'Panel 16', { kind: 'matrix', cols: 16, rows: 16, zigzag: true }, false, 'user', 'RGB'); s.fixtureTypes.push(T);
  s.fixtures.push({ id: 'L', name: 'Left', typeId: T.id, mode: T.modes[0].name, universe: 0, address: 1, x: 0.4, y: 0.5 } as any);
  s.fixtures.push({ id: 'R', name: 'Right', typeId: T.id, mode: T.modes[0].name, universe: 2, address: 1, x: 0.6, y: 0.5 } as any);
  const g = b.group('Panels', ['L', 'R']);
  if (surface) s.groups.find((x) => x.id === g)!.surface = { at: { L: { x: 0, y: 0 }, R: { x: 16, y: 0 } } };
  b.effect('Text', 'scrollText', g, { text: 'HELLO WORLD' });
  return b.done();
}

describe('a surface (pixel map) across lights, R39-5', () => {
  it('16 strips as one surface show the text a 32 x 16 matrix shows; without it, bars', () => {
    // (the matrix runs over 4 universes, 170 pixels on each)
    const m = frameAt(matrix(), 1).frames, px = (i: number) => lit(m.get(Math.floor(i / 170)), i % 170);
    const want = pic(32, 16, (x, y) => px(y * 32 + x));
    const w = frameAt(stripWall(true), 1).frames;
    expect(pic(32, 16, (x, y) => lit(w.get(y), x))).toBe(want);
    // (each strip alone: every strip the same line, the text is lost)
    const bars = frameAt(stripWall(false), 1).frames;
    expect(pic(32, 16, (x, y) => lit(bars.get(y), x))).not.toBe(want);
    expect(new Set(Array.from({ length: 16 }, (_, y) => pic(32, 1, (x) => lit(bars.get(y), x)))).size).toBe(1);
  });

  it('two 16 x 16 panels side by side: the text runs on from one to the other, not twice', () => {
    const one = frameAt(panels(false), 2.3).frames, both = frameAt(panels(true), 2.3).frames;
    const same = (fr: Map<number, Uint8Array>) => Array.from({ length: 768 }, (_, i) => fr.get(0)![i] === fr.get(2)![i]).every(Boolean);
    expect(same(one)).toBe(true);
    expect(same(both)).toBe(false);
  });

  it('the rows go where the surface puts them, not by the group order', () => {
    // (the group lists the strips in another order than they hang: the picture is the same)
    const shuffled = (r: number) => (r * 7) % 16;
    const a = frameAt(stripWall(true), 1).frames, b = frameAt(stripWall(true, shuffled), 1).frames;
    for (let r = 0; r < 16; r++) expect(Array.from(b.get(r)!.subarray(0, 96))).toEqual(Array.from(a.get(shuffled(r))!.subarray(0, 96)));
  });

  it('the page, the output thread (a copy of the show, other frame times) and a jump agree', () => {
    const s = panels(true);
    const a = frameAt(s, 3).frames, b = frameAt(parseShow(serializeShow(s)), 3).frames;
    for (const u of [0, 1, 2, 3]) expect(Array.from(b.get(u) ?? [])).toEqual(Array.from(a.get(u) ?? []));
  });

  it('a strip turned upright and a mirrored panel land where they should', () => {
    const T = pixelShape('user:s4', 'S4', { kind: 'matrix', cols: 4, rows: 1 }, false, 'user', 'RGB');
    const g = lightGrid({}, T.modes[0]);
    expect([g.w, g.h]).toEqual([4, 1]);
    // (cell 0 at the left; turned 270 it's at the bottom of a column of 4)
    expect(turned(0, 0, 4, 1, 270)).toEqual([0, 3]);
    expect(turned(3, 0, 4, 1, 90)).toEqual([0, 3]);
    expect(turned(0, 0, 4, 1, 0, true)).toEqual([3, 0]);
    const modes = new Map([['a', T.modes[0]], ['b', T.modes[0]]]);
    const s = buildSurface({ id: 'g', name: 'g', fixtures: ['a', 'b'], surface: { at: { a: { x: 0, y: 0, turn: 270 }, b: { x: 1, y: 0, turn: 90 } } } }, new Map(), modes);
    expect([s.w, s.h]).toEqual([2, 4]);
    // a's first LED at the bottom left, b's at the top right
    expect([s.places.gx[0], s.places.gy[0]]).toEqual([0, 0]);
    expect([s.places.gx[4], s.places.gy[4]]).toEqual([1, 3]);
  });

  it('a light added to the group later goes to the right of the others', () => {
    const T = pixelShape('user:p', 'P', { kind: 'matrix', cols: 8, rows: 8 }, false, 'user', 'RGB');
    const modes = new Map([['a', T.modes[0]], ['b', T.modes[0]]]);
    const s = buildSurface({ id: 'g', name: 'g', fixtures: ['a', 'b'], surface: { at: { a: { x: 0, y: 0 } } } }, new Map(), modes);
    expect([s.w, s.h]).toEqual([16, 8]);
  });
});

describe('laid out from the stage', () => {
  it('strips standing side by side are columns, strips stacked are rows, panels side by side one wide picture', () => {
    const b = new Builder('lay'); const s = (b as any).s as Show;
    const T = pixelShape('user:s10', 'S10', { kind: 'matrix', cols: 10, rows: 1 }, false, 'user', 'RGB'); s.fixtureTypes.push(T);
    const P = pixelShape('user:p16', 'P16', { kind: 'matrix', cols: 16, rows: 16, zigzag: true }, false, 'user', 'RGB'); s.fixtureTypes.push(P);
    const up = { yaw: 90, pitch: 0, roll: 90 }, across = { yaw: 0, pitch: 90, roll: 0 };
    for (let i = 0; i < 4; i++) s.fixtures.push({ id: `u${i}`, name: `U${i}`, typeId: T.id, mode: T.modes[0].name, universe: 0, address: 1 + i * 30, x: 0.5, y: 0.5, p3: { x: 3 - i * 0.3, y: 2, z: 0 }, rot: up } as any);
    for (let i = 0; i < 3; i++) s.fixtures.push({ id: `h${i}`, name: `H${i}`, typeId: T.id, mode: T.modes[0].name, universe: 1, address: 1 + i * 30, x: 0.5, y: 0.5, p3: { x: 0, y: 1 + i * 0.25, z: 0 }, rot: across } as any);
    s.fixtures.push({ id: 'pl', name: 'PL', typeId: P.id, mode: P.modes[0].name, universe: 2, address: 1, x: 0.4, y: 0.5 } as any);
    s.fixtures.push({ id: 'pr', name: 'PR', typeId: P.id, mode: P.modes[0].name, universe: 4, address: 1, x: 0.6, y: 0.5 } as any);
    const modeOf = (id: string) => { const f = s.fixtures.find((x) => x.id === id)!; return (f.typeId === T.id ? T : P).modes[0]; };
    // standing: listed right to left here, on the surface left to right; each its first LED at the bottom
    const u = surfaceFromPlan(s, { id: 'g', name: 'g', fixtures: ['u0', 'u1', 'u2', 'u3'] }, modeOf);
    expect(['u3', 'u2', 'u1', 'u0'].map((id) => u[id].x)).toEqual([0, 1, 2, 3]);
    expect(Object.values(u).every((p) => p.y === 0 && p.turn === 270)).toBe(true);
    // stacked: the highest on top
    const h = surfaceFromPlan(s, { id: 'g', name: 'g', fixtures: ['h0', 'h1', 'h2'] }, modeOf);
    expect(['h2', 'h1', 'h0'].map((id) => [h[id].x, h[id].y, h[id].turn ?? 0])).toEqual([[0, 0, 0], [0, 1, 0], [0, 2, 0]]);
    // two panels (standing up as a matrix does without a place of its own): 32 x 16
    const p = surfaceFromPlan(s, { id: 'g', name: 'g', fixtures: ['pr', 'pl'] }, modeOf);
    expect([p.pl, p.pr]).toEqual([{ x: 0, y: 0 }, { x: 16, y: 0 }]);
  });
});
