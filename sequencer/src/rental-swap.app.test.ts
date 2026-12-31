// @vitest-environment happy-dom
// Review 57, the rental company swapped the lights: the designer's spots (540/270, one gobo wheel
// order) for the rental's (630/265, another order), PARs into another mode, a corrected fixture file,
// a show on universes the box doesn't play. What the looks mean has to come over, and what can't is said.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { parseShow } from './model/format';
import { buildShow, PAR } from '../e2e/rentalRig';

async function rental(edit?: (s: any) => void) {
  const h = await freshApp();
  const s: any = buildShow();
  edit?.(s);
  h.app.replaceShow(parseShow(JSON.stringify(s)));
  h.app.checkpoint();
  const ids = (p: string): string[] => h.app.show.fixtures.filter((f: any) => f.name.startsWith(p)).map((f: any) => f.id);
  return { ...h, spots: ids('Spot'), pars: ids('PAR') };
}
const swapSpots = (app: any, spots: string[], o: any = {}) => {
  const at: Record<string, number> = {}; spots.forEach((id, i) => (at[id] = 129 + i * 16));
  return app.replaceLights(at, app.types.get('user-other-spot630'), '16ch', { quiet: true, ...o });
};
const cue = (app: any, n: number) => app.show.cueLists[0].cues[n - 1];
// the gobo label a value picks on a type's wheel (slots: kind slot or none, by place)
const goboLabel = (t: any, x: number) => { const c = t.modes[0].channels.find((c: any) => c.attr === 'gobo'); const s = c.ranges.filter((r: any) => r.kind === 'slot' || r.kind === undefined); return s[Math.round(x * (s.length - 1))].label; };

describe('R57-1 gobos go over by name', () => {
  it('every gobo the new wheel has is the same gobo after the swap; Triangle is said, with what plays now', async () => {
    const { app, spots } = await rental();
    const A = app.types.get('user-acme-spot575'), B = () => app.types.get('user-other-spot630');
    const before = [2, 3, 4, 6, 7, 8].map((n) => goboLabel(A, cue(app, n).values[spots[0]].gobo));
    const r = swapSpots(app, spots);
    const after = [2, 3, 4, 6, 7, 8].map((n) => goboLabel(B(), cue(app, n).values[spots[0]].gobo));
    before.forEach((l, i) => { if (l !== 'Triangle') expect(after[i]).toBe(l); });
    const g = r.lines.find((l: any) => l.key === 'gobo');
    expect(g.text).toMatch(/^Gobos: 4 found by name; Triangle isn't on Other Spot 630 \(now \w+\) \(\d+ cues\)$/);
    // the shared beam preset ("Star", 0.4: the 3rd of 5 slots, Ring): this head gets its own value,
    // the same gobo on the new wheel
    const star = app.show.presets.find((p: any) => p.id === 'bStar');
    expect(star.values.gobo).toBe(0.4);
    expect(goboLabel(B(), star.perFixture[spots[0]].gobo)).toBe(goboLabel(A, 0.4));
    // one Undo puts it all back
    app.undo();
    expect(app.show.presets.find((p: any) => p.id === 'bStar').perFixture).toBeUndefined();
  });
});

describe('R57-2 a position preset only a busk button uses', () => {
  it('gets this head its own value by angle', async () => {
    const { app, spots } = await rental((s) => { s.presets.push({ id: 'pBusk', name: 'Busk', kind: 'position', values: { pan: 0.85, tilt: 0.7 } }); });
    swapSpots(app, spots);
    const p = app.show.presets.find((x: any) => x.id === 'pBusk');
    // (0.85 on 540 is 189 degrees from the middle: on 630 that's 0.5 + 189 / 630)
    expect(p.perFixture[spots[0]].pan).toBeCloseTo(0.5 + 0.35 * 540 / 630, 5);
    expect(p.perFixture[spots[0]].tilt).toBeCloseTo(0.5 + 0.2 * 270 / 265, 5);
    expect(p.values).toEqual({ pan: 0.85, tilt: 0.7 });
  });
});

describe('R57-3 channels set by number follow a channel of the same name', () => {
  it('Control 200 goes to the rental head\'s Control channel; a type without one says it', async () => {
    const { app, spots } = await rental();
    swapSpots(app, spots);
    // (Control is channel 11 on the designer's head, 15 on the rental's: index 10 to 14)
    expect(cue(app, 10).values[spots[0]].raw).toEqual({ 14: 200 });
    app.undo();
    const r = app.replaceLights({ [spots[0]]: 300 }, app.types.get('gen-spotgobo'), '', { quiet: true });
    expect(cue(app, 10).values[spots[0]].raw).toBeUndefined();
    expect(r.lines.find((l: any) => l.key === 'raw').text).toMatch(/^1 channel set by number had no match on .+: Control \(6 cues\)$/);
  });
});

describe('R57-5 a CSV that changes the heads says its own positions, and only once', () => {
  it('positions past the reach are said with the CSV, not on the next unrelated swap', async () => {
    const { app, spots, pars } = await rental();
    swapSpots(app, spots);
    cue(app, 3).values[spots[0]].pan = 0.97;
    app.checkpoint();
    const csv = ['Name,Maker,Type,Mode,Universe,Address', ...spots.map((_, i) => `Spot ${i + 1},Acme,Spot 575,11ch,1,${1 + i * 11}`)].join('\n');
    const plan = app.patchPlan(csv);
    expect(plan.problem).toBe('');
    const r = app.applyPatchPlan(plan.items);
    expect(r.changed).toBe(8);
    expect(r.said).toMatch(/1 position in the looks is past what the new head can reach/);
    // the next swap (a PAR into its other mode) says nothing about positions
    const said = app.setMode(pars[0], '8ch', [], true);
    expect(said).not.toMatch(/position/);
  });
});

describe('R57-6 effects that move by range on a wider head', () => {
  it('said with the size, and Move by the stage sets it with one Undo', async () => {
    const { app, spots } = await rental();
    const r = swapSpots(app, spots);
    const e = r.lines.find((l: any) => l.key === 'effects');
    expect(e.text).toBe('Effects on Spot 1 to Spot 8 move by a part of their range: 17 % bigger on Other Spot 630');
    expect(r.stage).toBe(true);
    app.moveByStage();
    expect(app.show.settings.stageMoves).toBe(true);
    app.undo();
    expect(app.show.settings.stageMoves).toBeUndefined();
    // (a show that moves by the stage already: nothing to say)
    app.undo();
    app.show.settings.stageMoves = true; app.checkpoint();
    expect(swapSpots(app, spots).lines.some((l: any) => l.key === 'effects')).toBe(false);
  });
});

describe('R57-7 the swap says what to check', () => {
  it('Magenta and Orange: no slot on the new wheel, what they land on', async () => {
    const { app, spots } = await rental();
    const r = swapSpots(app, spots);
    const t = r.lines.filter((l: any) => l.key === 'colour').map((l: any) => l.text);
    expect(t).toContainEqual(expect.stringMatching(/^Magenta: no slot on Other Spot 630, now UV \(\d+ cues\)$/));
    expect(t).toContainEqual(expect.stringMatching(/^Orange: no slot on Other Spot 630, now CTO \(\d+ cues\)$/));
    // Red, Blue, Green, Yellow, Cyan are on both wheels: nothing said about them
    expect(t.length).toBe(2);
  });
  it('a count never outlives its step: the next step starts with nothing to say', async () => {
    const { app, spots } = await rental();
    swapSpots(app, spots, { quiet: true });
    app.checkpoint();
    expect(app.swapSaid().lines).toEqual([]);
  });
});

describe('R57-8 a corrected fixture file', () => {
  it('is older in the show; Use the new one here puts it in place, values set by number go with their channel', async () => {
    const { app, pars } = await rental((s) => { s.cueLists[0].cues[1].values.p1.raw = { 3: 120 }; });
    const fixed = JSON.parse(JSON.stringify(PAR));
    fixed.modes[0].channels = [fixed.modes[0].channels[3], ...fixed.modes[0].channels.slice(0, 3)];
    expect(app.olderType(fixed)?.id).toBe('user-acme-par');
    expect(app.olderType(JSON.parse(JSON.stringify(PAR)))).toBeUndefined();
    const said = app.useNewType(fixed);
    expect(said).toBe('Acme Par 18: the new one is in this show now, for its 8 lights; what they do in the looks stays');
    expect(app.types.get('user-acme-par').modes[0].channels.map((c: any) => c.name)).toEqual(['Dimmer', 'Red', 'Green', 'Blue']);
    expect(app.show.fixtureTypes.some((t: any) => t.id.startsWith('user-acme-par#'))).toBe(false);
    expect(cue(app, 2).values[pars[0]].raw).toEqual({ 0: 120 });
    expect(app.olderType(fixed)).toBeUndefined();
    app.undo();
    expect(app.types.get('user-acme-par').modes[0].channels[0].name).toBe('Red');
    expect(cue(app, 2).values[pars[0]].raw).toEqual({ 3: 120 });
  });
});

describe('R57-9 Patch N with a mode, Replace onto a universe', () => {
  it('6 PARs into 8ch, back to back from 1, one step', async () => {
    const { app, pars, spots } = await rental();
    app.repatch(spots, { universe: 1, start: 1 });
    app.setAbsent(pars.slice(6), true);
    const plan = app.repatchPlan(pars.slice(0, 6), { universe: 0, start: 1, mode: '8ch' });
    expect(plan.moves.map((m: any) => m.address)).toEqual([1, 9, 17, 25, 33, 41]);
    const done = app.repatch(pars.slice(0, 6), { universe: 0, start: 1, mode: '8ch' });
    expect(done.error).toBeUndefined();
    expect(app.show.fixtures.filter((f: any) => pars.slice(0, 6).includes(f.id)).map((f: any) => f.mode)).toEqual(Array(6).fill('8ch'));
    app.undo();
    expect(app.show.fixtures.find((f: any) => f.id === pars[0]).mode).toBe('4ch');
    expect(app.show.fixtures.find((f: any) => f.id === pars[1]).address).toBe(5);
  });
  it('a mode for lights of several types is no mode', async () => {
    const { app, pars, spots } = await rental();
    expect(app.modeFor([pars[0], spots[0]], '8ch')).toBeUndefined();
  });
  it('Replace onto universe 1 in a row from 1', async () => {
    const { app, spots } = await rental();
    const at: Record<string, number> = {}; spots.forEach((id, i) => (at[id] = 1 + i * 16));
    app.replaceLights(at, app.types.get('user-other-spot630'), '16ch', { universe: 1, quiet: true });
    expect(app.show.fixtures.filter((f: any) => spots.includes(f.id)).map((f: any) => `${f.universe}.${f.address}`)).toEqual(spots.map((_, i) => `1.${1 + i * 16}`));
  });
});
