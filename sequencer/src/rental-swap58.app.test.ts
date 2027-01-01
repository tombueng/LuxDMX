// @vitest-environment happy-dom
// Round 58 (R57-F1), after review 57's swap: the swap's lines name their cues (Show them), a corrected
// file of another kind is found by maker and model, and Bring in from another show treats another
// model the way a swap does (channels by name, gobos by their slot's name).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp } from './app.harness';
import { parseShow } from './model/format';
import { planMerge } from './model/bring';
import { buildShow, PAR, SPOT_A } from '../e2e/rentalRig';

async function rental(edit?: (s: any) => void) {
  const h = await freshApp();
  const s: any = buildShow();
  edit?.(s);
  h.app.replaceShow(parseShow(JSON.stringify(s)));
  h.app.checkpoint();
  const ids = (p: string): string[] => h.app.show.fixtures.filter((f: any) => f.name.startsWith(p)).map((f: any) => f.id);
  return { ...h, spots: ids('Spot'), pars: ids('PAR') };
}
const swapSpots = (app: any, spots: string[]) => {
  const at: Record<string, number> = {}; spots.forEach((id, i) => (at[id] = 129 + i * 16));
  return app.replaceLights(at, app.types.get('user-other-spot630'), '16ch', { quiet: true });
};
const goboLabel = (t: any, x: number) => { const c = t.modes[0].channels.find((c: any) => c.attr === 'gobo'); const s = c.ranges.filter((r: any) => r.kind === 'slot' || r.kind === undefined); return s[Math.round(x * (s.length - 1))].label; };

describe('R57-F1a the swap\'s lines name their cues', () => {
  it('Triangle\'s line has the cues with Triangle in them, the colour lines theirs; as many as it says', async () => {
    const { app, spots } = await rental();
    const A = app.types.get(SPOT_A.id);
    const triangle = app.show.cueLists[0].cues.filter((q: any) => typeof q.values[spots[0]]?.gobo === 'number' && goboLabel(A, q.values[spots[0]].gobo) === 'Triangle').map((q: any) => q.id);
    const r = swapSpots(app, spots);
    const g = r.lines.find((l: any) => l.key === 'gobo');
    expect(triangle.length).toBeGreaterThan(0);
    expect([...g.ids].sort()).toEqual([...triangle].sort());
    expect(g.cues).toBe(g.ids.length);
    for (const l of r.lines) { expect(l.ids.length).toBe(l.cues); for (const id of l.ids) expect(app.show.cueLists[0].cues.some((q: any) => q.id === id)).toBe(true); }
    expect(r.lines.filter((l: any) => l.key === 'colour').every((l: any) => l.ids.length > 0)).toBe(true);
  });
});

describe('R57-F1b a corrected file of another kind', () => {
  // (the maker's QLC+ file: another id, the same maker and model, the channel order put right)
  const qxf = () => { const t = JSON.parse(JSON.stringify(PAR)); t.id = 'qxf:ACME/Par 18'; t.source = 'qxf'; t.manufacturer = 'ACME'; t.model = 'Par  18'; t.modes[0].channels = [t.modes[0].channels[3], ...t.modes[0].channels.slice(0, 3)]; return t; };
  it('is found by maker and model; Use the new one here puts it in place under the show\'s id, raw values with their channel', async () => {
    const { app, pars } = await rental((s) => { s.cueLists[0].cues[1].values.p1.raw = { 3: 120 }; });
    expect(app.olderType(qxf())?.id).toBe(PAR.id);
    app.useNewType(qxf());
    expect(app.types.get(PAR.id).modes[0].channels.map((c: any) => c.name)).toEqual(['Dimmer', 'Red', 'Green', 'Blue']);
    expect(app.show.fixtureTypes.some((t: any) => t.id === 'qxf:ACME/Par 18')).toBe(false);
    expect(app.show.fixtures.filter((f: any) => f.typeId === PAR.id).length).toBe(8);
    expect(app.show.cueLists[0].cues[1].values[pars[0]].raw).toEqual({ 0: 120 });
    expect(app.olderType(qxf())).toBeUndefined();           // (the same now)
  });
  it('two types in use with that maker and model: none is picked (it is added next to them)', async () => {
    const { app } = await rental((s) => {
      s.fixtureTypes.push({ ...JSON.parse(JSON.stringify(PAR)), id: 'user-acme-par-b' });
      s.fixtures.find((f: any) => f.id === 'p8').typeId = 'user-acme-par-b';
    });
    expect(app.olderType(qxf())).toBeUndefined();
  });
  it('another model of the same maker is not it', async () => {
    const { app } = await rental();
    expect(app.olderType({ ...qxf(), model: 'Par 36' })).toBeUndefined();
  });
});

describe('R57-F1c Bring in from another show onto another model', () => {
  it('the designer\'s list onto the rental spots: gobos by name, Control on its channel, Triangle said', async () => {
    const { app, spots } = await rental();
    swapSpots(app, spots);
    const theirs = parseShow(JSON.stringify(buildShow())) as any;
    theirs.meta.name = 'Designer';
    const plan = planMerge(theirs, JSON.parse(JSON.stringify(app.show)), { lists: ['L1'], effects: [], pages: [] });
    const r = app.bringIn(theirs, plan);
    expect(r.lists).toBe(1);
    const brought = app.show.cueLists[app.show.cueLists.length - 1];
    const A = app.types.get(SPOT_A.id), B = app.types.get('user-other-spot630');
    const theirCue = (n: number) => theirs.cueLists[0].cues[n - 1].values.s1;
    const ours = (n: number) => brought.cues[n - 1].values[spots[0]];
    let checked = 0;
    for (let n = 1; n <= 12; n++) {
      const g = theirCue(n).gobo;
      if (typeof g !== 'number') continue;
      const label = goboLabel(A, g);
      if (label === 'Triangle') { expect(ours(n).gobo).toBe(g); continue; }
      expect(goboLabel(B, ours(n).gobo), `cue ${n}`).toBe(label);
      checked++;
    }
    expect(checked).toBeGreaterThan(3);
    // (Control: channel 10 on the designer's, 14 on the rental's)
    expect(ours(10).raw).toEqual({ 14: 200 });
    expect(r.lines.find((l: any) => l.key === 'gobo')?.text).toMatch(/Triangle isn't on Other Spot 630/);
    expect(r.lines.some((l: any) => l.key === 'raw')).toBe(false);
    app.undo();
    expect(app.show.cueLists.length).toBe(1);
  });
  it('a preset it brings with a shared gobo: each rental head gets its own value for the same gobo', async () => {
    const { app, spots } = await rental();
    swapSpots(app, spots);
    const theirs = parseShow(JSON.stringify(buildShow())) as any;
    // (a gobo preset this show hasn't: Ring, 0.6 on the designer's wheel)
    theirs.presets.push({ id: 'bRing', name: 'Ring', kind: 'beam', values: { gobo: 0.6 } });
    theirs.cueLists[0].cues[0].values.s1.gobo = { preset: 'bRing' };
    const plan = planMerge(theirs, JSON.parse(JSON.stringify(app.show)), { lists: ['L1'], effects: [], pages: [] });
    app.bringIn(theirs, plan);
    const ring = app.show.presets.find((p: any) => p.name === 'Ring');
    expect(ring.values.gobo).toBe(0.6);
    const B = app.types.get('user-other-spot630');
    expect(goboLabel(B, ring.perFixture[spots[0]].gobo)).toBe('Ring');
  });
});

// Round 60 (R58-1): an Open Fixture Library .json doesn't say its maker (the library keeps it in the
// folder's name), so a file came in as "Imported" and maker and model never found the show's type.
// Its maker now comes from the file's name ("maker_fixture.json", the library's own key) or, by its
// model, from the library's index shipped with the app.
describe('R58-1 an Open Fixture Library file keeps its maker', () => {
  // (each its own modules: the library's index is kept once read)
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  // (the library's index as the app ships it: public/ofl/index.json, two fixtures of it)
  const index = { commit: 'x', fixtures: [{ k: 'acme/par-18', n: 'Par 18', m: 'Acme', c: [], modes: [] }, { k: 'showtec/phantom-matrix-fx', n: 'Phantom Matrix FX', m: 'Showtec', c: [], modes: [] }] };
  const stub = () => vi.stubGlobal('fetch', vi.fn(async (u: string) => ({ ok: true, json: async () => (String(u).includes('ofl/') ? index : { commit: 'y', fixtures: [] }) })));
  // (PAR as an Open Fixture Library file: the channel order put right)
  const ofl = { $schema: 'https://raw.githubusercontent.com/OpenLightingProject/open-fixture-library/master/schemas/fixture.json', name: 'Par 18', categories: ['Color Changer'], meta: { authors: ['x'], createDate: '2020-01-01', lastModifyDate: '2020-01-01' },
    availableChannels: { Dimmer: { capability: { type: 'Intensity' } }, Red: { capability: { type: 'ColorIntensity', color: 'Red' } }, Green: { capability: { type: 'ColorIntensity', color: 'Green' } }, Blue: { capability: { type: 'ColorIntensity', color: 'Blue' } } },
    modes: [{ name: '4ch', channels: ['Dimmer', 'Red', 'Green', 'Blue'] }] };
  const file = (name: string, j: unknown = ofl) => new File([JSON.stringify(j)], name, { type: 'application/json' });
  it('by the file\'s name, maker_fixture.json, and by its model in the library; neither: Imported', async () => {
    stub();
    const { importFixtureFile } = await import('./import/file');
    expect((await importFixtureFile(file('acme_par-18.json'))).manufacturer).toBe('Acme');
    expect((await importFixtureFile(file('par-18.json'))).manufacturer).toBe('Acme');
    expect((await importFixtureFile(file('my-copy.json'))).manufacturer).toBe('Acme');        // (by the model's name)
    expect((await importFixtureFile(file('lamp.json', { ...ofl, name: 'Nothing Like It' }))).manufacturer).toBe('Imported');
  });
  it('the library\'s index not there (offline, no cache): Imported, as before', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const { importFixtureFile } = await import('./import/file');
    expect((await importFixtureFile(file('acme_par-18.json'))).manufacturer).toBe('Imported');
  });
  it('so a corrected .json of a type in use is found by maker and model, and put in place', async () => {
    stub();
    const { app } = await rental();
    const { importFixtureFile } = await import('./import/file');
    const t = await importFixtureFile(file('acme_par-18.json'));
    expect(app.olderType(t)?.id).toBe(PAR.id);
    app.useNewType(t);
    expect(app.types.get(PAR.id).modes[0].channels.map((c: any) => c.name)).toEqual(['Dimmer', 'Red', 'Green', 'Blue']);
  });
});

// Round 60 (R58-1): Show them for a swap that only said its lines in a message (the Patch tab's type or
// mode, a CSV of the patch, a venue): the message has What to check, which opens the swap's lines,
// each with Show them, as Replace's done screen has them. A CSV with something to check opens it.
describe('R58-1 Show them for the Patch tab, a CSV and a venue', () => {
  it('the Patch tab\'s type: What to check opens the lines with their cues', async () => {
    const { app, spots } = await rental();
    const { ui } = await import('./ui/ui.svelte');
    app.changeType(spots[0], 'user-other-spot630', '16ch');
    expect(ui.toastAction?.label).toBe('What to check');
    ui.toastAction!.run();
    const lines = ui.swapCheck!.lines;
    expect(lines.some((l: any) => l.ids.length > 0)).toBe(true);
    for (const l of lines) for (const id of l.ids) expect(app.show.cueLists[0].cues.some((q: any) => q.id === id)).toBe(true);
  });
  it('nothing to look at in the cues: no What to check (Move by the stage, as before, when that\'s it)', async () => {
    const { app, pars } = await rental();
    const { ui } = await import('./ui/ui.svelte');
    ui.toastAction = null;
    app.changeType(pars[0], PAR.id, '8ch');
    expect((ui.toastAction as { label: string } | null)?.label ?? '').not.toBe('What to check');
  });
  it('a CSV of the patch: what its type changes did comes back with its lines', async () => {
    const { app } = await rental();
    const { patchCsv } = await import('./model/patchCsv');
    const rows = patchCsv(app.show, (id: string) => app.types.get(id)).split('\r\n');
    const spot1 = rows.findIndex((r: string) => r.includes('Spot 1,'));
    rows[spot1] = rows[spot1].replace('Acme,Spot 575,11ch', 'Other,Spot 630,16ch');
    const plan = app.patchPlan(rows.join('\n'));
    expect(plan.items.filter((i: any) => i.kind === 'change').length).toBe(1);
    const r = app.applyPatchPlan(plan.items);
    expect(r.said).not.toBe('');
    expect(r.swap!.lines.some((l: any) => l.ids.length > 0)).toBe(true);
  });
});
