// @vitest-environment happy-dom
// Round 58 (R57-F1), after review 57's swap: the swap's lines name their cues (Show them), a corrected
// file of another kind is found by maker and model, and Bring in from another show treats another
// model the way a swap does (channels by name, gobos by their slot's name).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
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
