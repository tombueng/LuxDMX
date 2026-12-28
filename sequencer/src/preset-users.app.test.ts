// @vitest-environment happy-dom
// Where a preset is used (R46-10): the lights it's on, in cues (cells too) and in the programmer, in
// the patch's order; the cues list by list with how many of their lights have it
import { expect, it } from 'vitest';
import { freshApp } from './app.harness';

it('says the lights and the cues that use a preset', async () => {
  const { app } = await freshApp();
  expect(app.addFixtures('gen-drgb', '', 3, 0, 'PAR')).toBe('');
  expect(app.addFixtures('gen-bar8', '', 1, 0, 'Bar')).toBe('');
  const [p1, p2, p3, bar] = app.show.fixtures.map((f: any) => f.id);
  const red = app.show.presets.find((p: any) => p.name === 'Red')!.id;
  const a = app.newList('A'), b = app.newList('B');
  a.cues.push({ id: 'a1', name: 'One', values: { [p3]: { color: { preset: red } }, [p1]: { color: { preset: red } } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'a2', name: 'Two', values: { [p2]: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } });
  b.cues.push({ id: 'b1', name: 'Cells', values: { [bar]: { cells: { '2': { color: { preset: red } } } } as any }, fade: 0, advance: { mode: 'manual' } });
  app.checkpoint();
  let u = app.presetUsedBy(red);
  expect(u.lights.map((id: string) => app.show.fixtures.find((f: any) => f.id === id)!.name)).toEqual(['PAR 1', 'PAR 3', 'Bar']);
  expect(u.cues).toEqual([
    { list: a.id, listName: 'A', cue: 'a1', name: 'One', number: '1', lights: 2 },
    { list: b.id, listName: 'B', cue: 'b1', name: 'Cells', number: '1', lights: 1 },
  ]);
  // in the programmer only: a light, no cue
  app.programmer[p2] = { color: { preset: red } };
  u = app.presetUsedBy(red);
  expect(u.lights).toEqual([p1, p2, p3, bar]);
  expect(u.cues).toHaveLength(2);
  expect(app.presetUsedBy('nobody')).toEqual({ lights: [], cues: [] });
});
