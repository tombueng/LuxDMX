// @vitest-environment happy-dom
// Seasonal copies that keep up with their main show (R38-10): Duplicate says what the copy is based
// on (meta.basedOn, 1.14.0), the main show's patch changes are counted on the copy, and Bring the
// patch over takes them (a fixed address, a new light, one gone, the groups) as one Undo, keeping the
// copy's own lights, cues and looks. The format: mend and the version step.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { patchPlan, planSaid, withPatch } from './model/variant';
import { parseShow, serializeShow, FORMAT_VERSION } from './model/format';
import type { Show } from './model/types';

type Rec = { id: string; name: string; modified: string; fixtures: number; cues: number; thumb: string; json: string };
let db = new Map<string, Rec>();
function memoryStore() {
  vi.doMock('./store/shows', () => ({
    setOnBlocked: () => {},
    storeOpened: () => true,
    listShows: async () => [...db.values()].map(({ json: _j, ...m }) => m).sort((a, b) => b.modified.localeCompare(a.modified)),
    readShow: async (id: string) => db.get(id)?.json,
    writeShow: async (m: Omit<Rec, 'json'>, json: string) => { db.set(m.id, { ...m, json }); },
    deleteShow: async (id: string) => { db.delete(id); },
    listMyTypes: async () => [],
    saveMyType: async () => {},
    deleteMyType: async () => {},
  }));
}
beforeEach(() => { db = new Map(); });
afterEach(() => { vi.doUnmock('./store/shows'); vi.restoreAllMocks(); });
const settle = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const fx = (id: string, address: number, extra: object = {}) => ({ id, name: id.toUpperCase(), typeId: 'gen-dimmer', mode: '', universe: 0, address, x: 0.5, y: 0.5, ...extra });
const show = (fixtures: any[], groups: any[] = [], id = 'main') => ({ meta: { name: 'Sunday service', id }, fixtures, groups, fixtureTypes: [], cueLists: [], presets: [], effects: [], pages: [], outputs: { devices: [] }, settings: {} } as unknown as Show);

describe('the plan (model/variant.ts)', () => {
  it('a fixed address, a new light, one gone from the main show; the copy\'s own light and groups kept', () => {
    const main = show([fx('a', 1), fx('b', 9), fx('n', 20)], [{ id: 'g', name: 'Front', fixtures: ['a', 'b', 'n'] }]);
    // the copy: b still at 2, c (the main show's, since deleted there), its own tree t
    const copy = show([fx('a', 1), fx('b', 2), fx('c', 3), fx('t', 40)], [{ id: 'g', name: 'Front', fixtures: ['a', 'b', 'c', 't'] }], 'xmas');
    const p = patchPlan(copy, main, ['a', 'b', 'c']);
    expect(p.changed).toEqual(['b']);
    expect(p.added.map((f) => f.id)).toEqual(['n']);
    expect(p.removed).toEqual(['c']);
    expect(p.groups).toEqual([{ id: 'g', name: 'Front', fixtures: ['a', 'b', 'n', 't'] }]);
    const after = withPatch(copy, main, p);
    expect(after.fixtures.map((f) => `${f.id}@${f.address}`)).toEqual(['a@1', 'b@9', 't@40', 'n@20']);
    const said = planSaid(copy, main, p);
    expect(said.find((c) => c.title === 'Light B')?.details).toContain('address 0.2 → 0.9');
    expect(said.some((c) => c.what === 'added' && c.title === 'Light N')).toBe(true);
    expect(said.some((c) => c.what === 'removed' && c.title === 'Light C')).toBe(true);
    // without the lights it had: nothing is removed (the copy's own can't be told from the gone ones)
    expect(patchPlan(copy, main).removed).toEqual([]);
    // one the copy left out on purpose (in `lights`, not in the copy) doesn't come back
    expect(patchPlan(copy, main, ['a', 'b', 'c', 'n']).added).toEqual([]);
    // alike: nothing
    expect(planSaid(main, main, patchPlan(main, main))).toEqual([]);
  });

  it('the format: 1.14.0, basedOn kept through a file, a broken one left out, a 1.13.0 file opens', () => {
    expect(FORMAT_VERSION).toBe('1.14.0');
    const s = parseShow(JSON.stringify({ format: 'luxdmx-show', formatVersion: '1.13.0', meta: { name: 'X', basedOn: { id: 'm1', name: 'Sunday service', at: '2026-12-21T09:00:00.000Z', lights: ['a', 7, 'b'] } }, fixtures: [], cueLists: [] }));
    expect(s.meta.basedOn).toEqual({ id: 'm1', name: 'Sunday service', at: '2026-12-21T09:00:00.000Z', lights: ['a', 'b'] });
    const out = JSON.parse(serializeShow(s));
    expect(out.formatVersion).toBe('1.14.0');
    expect(out.meta.basedOn.id).toBe('m1');
    for (const bad of [{ id: '', name: 'x', at: '2026-12-21' }, { id: 'm', name: 'x', at: 'not a time' }, 'nope', { name: 'x', at: '2026-12-21' }])
      expect(parseShow(JSON.stringify({ format: 'luxdmx-show', formatVersion: '1.14.0', meta: { name: 'X', basedOn: bad }, fixtures: [], cueLists: [] })).meta.basedOn).toBeUndefined();
  });
});

describe('a seasonal copy in the app', () => {
  it('Duplicate links the copy; the main show\'s fix is counted on it and brought over as one Undo, the copy\'s own light and cues kept', async () => {
    memoryStore();
    const { app } = await freshApp();
    smallShow(app); app.show.meta.name = 'Sunday service'; app.checkpoint(); await app.flushSave(); await settle();
    const main = app.showId, mainSid = app.show.meta.id;
    await app.duplicateShow(main);
    const copy = app.shows.find((s: any) => s.name === 'Sunday service (copy)')!.id;
    await app.openShow(copy);
    await settle();
    expect(app.show.meta.basedOn).toMatchObject({ id: mainSid, name: 'Sunday service', lights: ['p1', 'p2', 'fg'] });
    // the copy gets its own tree light and a Christmas cue
    app.show.fixtures.push({ id: 'tree', name: 'Tree', typeId: 'gen-dimmer', mode: '', universe: 0, address: 50, x: 0.9, y: 0.9 } as any);
    app.show.cueLists[0].cues[0].values.tree = { intensity: 1 }; app.checkpoint();
    await app.flushSave(); await settle();
    expect(app.variants.main).toMatchObject({ id: main, n: 0 });
    // back in the main show: P2's address fixed, a new light, the fog machine gone
    await app.openShow(main); await settle();
    app.show.fixtures.find((f: any) => f.id === 'p2').address = 12;
    app.show.fixtures.push({ id: 'n1', name: 'Pulpit', typeId: 'gen-dimmer', mode: '', universe: 0, address: 30, x: 0.5, y: 0.8 } as any);
    app.removeFixture('fg'); app.checkpoint();
    await app.flushSave(); await settle();
    // the copy, opened: said, counted
    const { ui } = await import('./ui/ui.svelte');
    const toast = vi.spyOn(ui, 'toast');
    await app.openShow(copy); await settle(20);
    expect(app.variants.main).toMatchObject({ id: main, name: 'Sunday service', n: 3 });
    expect(toast.mock.calls.some((c) => String(c[0]).startsWith('"Sunday service" has 3 patch changes this copy hasn\'t got'))).toBe(true);
    // brought over
    const mainShow = await app.variants.read(main);
    const before = JSON.stringify(app.show);
    const plan = patchPlan(JSON.parse(before), mainShow!, app.show.meta.basedOn.lights);
    const r = app.bringPatch(mainShow, plan);
    expect(r).toMatchObject({ changed: 1, added: 1, removed: 1 });
    expect(app.show.fixtures.find((f: any) => f.id === 'p2').address).toBe(12);
    expect(app.show.fixtures.some((f: any) => f.id === 'fg')).toBe(false);
    expect(app.show.fixtures.some((f: any) => f.id === 'n1')).toBe(true);
    expect(app.show.fixtures.some((f: any) => f.id === 'tree')).toBe(true);
    expect(app.show.cueLists[0].cues[0].values.tree).toEqual({ intensity: 1 });
    expect(app.show.cueLists[0].cues.some((c: any) => c.values.n1)).toBe(false);
    expect(app.show.meta.basedOn.lights).toEqual(['p1', 'p2', 'n1']);
    await settle(20);
    expect(app.variants.main.n).toBe(0);
    // one Undo: as it was
    app.undo();
    expect(JSON.stringify(app.show)).toBe(before);
  });
});
