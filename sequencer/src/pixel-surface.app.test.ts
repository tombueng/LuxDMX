// @vitest-environment happy-dom
// Review 39, batch B on the app: a group as one surface (R39-5), strips named and put up as strips
// (R39-10), pixels a universe per light (R39-11), and the file keeping all of it (format 1.16.0).
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { parseShow, serializeShow, FORMAT_VERSION } from './model/format';
import { spansOf } from './model/pixelLayout';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020';
const validate = new Ajv2020({ allErrors: true, strict: false }).compile(JSON.parse(fs.readFileSync('schema/luxdmx-show.schema.json', 'utf8')));

describe('strips put up as strips (R39-10)', () => {
  it('twenty strips are "Strip 1" to "Strip 20", standing side by side in 3D, a row on the plan', async () => {
    const { app } = await freshApp();
    expect(app.addFixtures('gen-strip60', '', 20, 0, 'Strip', undefined, { lay: 'wall', gap: 0.3 })).toBe('');
    const f = app.show.fixtures;
    expect(f.map((x: any) => x.name)).toEqual(Array.from({ length: 20 }, (_, i) => `Strip ${i + 1}`));
    // standing (cell 0 at the bottom, facing the audience), left to right, all at one height
    expect(f.every((x: any) => x.rot?.yaw === 90 && x.rot?.roll === 90)).toBe(true);
    const xs = f.map((x: any) => x.p3.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    expect(new Set(f.map((x: any) => x.p3.y.toFixed(3))).size).toBe(1);
    // the plan: one row, left to right
    expect(new Set(f.map((x: any) => x.y.toFixed(3))).size).toBe(1);
    expect(f.map((x: any) => x.x)).toEqual([...f.map((x: any) => x.x)].sort((a: number, b: number) => a - b));
  });
  it('lying across, one above the other: same left and right, heights apart by the gap', async () => {
    const { app } = await freshApp();
    app.addFixtures('gen-strip60', '', 4, 0, 'Strip', undefined, { lay: 'rows', gap: 0.5 });
    const f = app.show.fixtures;
    expect(f.every((x: any) => x.rot?.pitch === 90)).toBe(true);
    const ys = f.map((x: any) => x.p3.y);
    for (let i = 1; i < ys.length; i++) expect(ys[i - 1] - ys[i]).toBeCloseTo(0.5, 3);
    expect(new Set(f.map((x: any) => x.p3.x.toFixed(3))).size).toBe(1);
  });
  it('a pixel strip from the library is called a Strip', async () => {
    const { mod } = await freshApp();
    const { lightName, GENERIC } = await import('./model/library');
    void mod;
    expect(lightName(GENERIC.find((t) => t.id === 'gen-strip144'))).toBe('Strip');
  });
});

describe('pixels a universe (R39-11)', () => {
  it('a 300-pixel strip at 150 a universe: two universes of 450 channels, kept in the file', async () => {
    const { app } = await freshApp();
    // (two strips of 150 joined: a 300-pixel light, as a long run from a controller would be)
    app.show.fixtureTypes.push({ id: 'run300', manufacturer: 'Test', model: 'Run 300', source: 'user', modes: [{ name: 'RGB', channels: Array.from({ length: 900 }, (_, i) => ({ name: `c${i}`, attr: (['red', 'green', 'blue'] as const)[i % 3], cell: Math.floor(i / 3) })) }] } as any);
    app.types.set('run300', app.show.fixtureTypes.at(-1));
    expect(app.addFixtures('run300', 'RGB', 1, 0, 'Run', undefined, { pxPerUni: 150 })).toBe('');
    const f = app.show.fixtures[0];
    expect(f.pxPerUni).toBe(150);
    expect(spansOf(f, app.modeOf(f.id)).map((s) => [s.universe, s.count])).toEqual([[0, 450], [1, 450]]);
    // 170 (as many as fit): two spans of 510 and 390
    f.pxPerUni = undefined;
    expect(spansOf(f, app.modeOf(f.id)).map((s) => s.count)).toEqual([510, 390]);
    // RGBW: 128 a universe
    f.pxPerUni = 128;
    const back = parseShow(serializeShow(app.show));
    expect(back.fixtures[0].pxPerUni).toBe(128);
  });
  it('the output: the second universe starts with pixel 151, not 171', async () => {
    const { app, sent, tick } = await freshApp();
    app.show.fixtureTypes.push({ id: 'run300', manufacturer: 'Test', model: 'Run 300', source: 'user', modes: [{ name: 'RGB', channels: Array.from({ length: 900 }, (_, i) => ({ name: `c${i}`, attr: (['red', 'green', 'blue'] as const)[i % 3], cell: Math.floor(i / 3) })) }] } as any);
    app.types.set('run300', app.show.fixtureTypes.at(-1));
    app.addFixtures('run300', 'RGB', 1, 0, 'Run', undefined, { pxPerUni: 150 });
    const id = app.show.fixtures[0].id;
    app.programmer = { [id]: { cells: { 150: { intensity: 1, color: { r: 0, g: 1, b: 0 } } } } };
    tick(3);
    const u1 = sent.filter((s) => s.uni === 1).at(-1)!;
    expect(u1.data.slice(0, 3)).toEqual([0, 255, 0]);
  });
});

describe('a group as one surface (R39-5)', () => {
  it('on, laid out, placed by hand, undone; kept in the file and through mend', async () => {
    const { app } = await freshApp();
    app.addFixtures('gen-strip60', '', 4, 0, 'Strip', undefined, { lay: 'wall', gap: 0.3 });
    const ids = app.show.fixtures.map((f: any) => f.id);
    app.show.groups.push({ id: 'g', name: 'Wall', fixtures: ids } as any);
    app.checkpoint();
    app.setSurface('g', true);
    const g = app.show.groups[0];
    // four standing strips side by side: one column each, left to right
    expect(ids.map((id: string) => g.surface.at[id].x)).toEqual([0, 1, 2, 3]);
    app.placeOnSurface('g', ids[0], { x: 9, y: 2, turn: 180, flip: true });
    expect(g.surface.at[ids[0]]).toEqual({ x: 9, y: 2, turn: 180, flip: true });
    app.undo();
    expect(app.show.groups[0].surface.at[ids[0]].x).toBe(0);
    // the file
    const text = serializeShow(app.show);
    expect(JSON.parse(text).formatVersion).toBe(FORMAT_VERSION);
    expect(FORMAT_VERSION).toBe('1.20.0');
    expect(validate(JSON.parse(text)), JSON.stringify(validate.errors)).toBe(true);
    expect(parseShow(text).groups[0].surface).toEqual(app.show.groups[0].surface);
    // off again
    app.setSurface('g', false);
    expect(app.show.groups[0].surface).toBeUndefined();
  });
  it('mend: a broken surface goes (its lights play on their own), a stray light\'s place goes, a bad pixels-a-universe goes', async () => {
    const notes: string[] = [];
    const s: any = parseShow(JSON.stringify({ format: 'luxdmx-show', formatVersion: '1.16.0', name: 'x', fixtures: [{ id: 'a', name: 'A', typeId: 'gen-strip60', mode: '', universe: 0, address: 1, x: 0, y: 0, pxPerUni: 9999 }], groups: [{ id: 'g', name: 'G', fixtures: ['a'], surface: { at: { a: { x: 1, y: 0 }, zz: { x: 2, y: 0 } } } }, { id: 'h', name: 'H', fixtures: ['a'], surface: 'nope' }], cueLists: [], effects: [] }), notes);
    expect(s.groups[0].surface.at).toEqual({ a: { x: 1, y: 0 } });
    expect(s.groups[1].surface).toBeUndefined();
    expect(s.fixtures[0].pxPerUni).toBeUndefined();
    expect(notes.join(' ')).toMatch(/its surface can't be read/);
  });
  it('a 1.15.0 file opens as it was, without surfaces', async () => {
    const s = parseShow(JSON.stringify({ format: 'luxdmx-show', formatVersion: '1.15.0', name: 'old', fixtures: [], groups: [{ id: 'g', name: 'G', fixtures: [] }], cueLists: [], effects: [] }));
    expect(s.groups[0].surface).toBeUndefined();
    expect(JSON.parse(serializeShow(s)).formatVersion).toBe('1.20.0');
  });
});
