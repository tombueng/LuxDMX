// @vitest-environment happy-dom
// "All blue cues to teal" (review 55, R55-4): hard wheel colours into presets with the stage
// unchanged, and a preset swapped for another in some cues only, with the plain colours like it.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { coloursToPresets, likeColour, swapPresets } from './model/colourPresets';

async function gala() {
  const h = await freshApp();
  const { app } = h;
  app.addFixtures('gen-drgb', '', 4, 0, 'PAR'); app.checkpoint();
  const ids = app.show.fixtures.map((f: any) => f.id);
  app.show.presets.push(
    { id: 'blue', name: 'Blue', kind: 'color', values: { color: { r: 0.1, g: 0, b: 0.6 } } },
    { id: 'cyan', name: 'Cyan', kind: 'color', values: { color: { r: 0, g: 0.8, b: 1 } } },
  );
  const l = app.newList('Gala');
  for (let i = 1; i <= 40; i++) {
    // (every 5th: a hard blue from the wheel)
    const col = i % 5 === 0 ? { r: 0, g: 0, b: 1 } : { preset: 'blue' };
    l.cues.push({ id: `q${i}`, name: `Song ${i}`, values: Object.fromEntries(ids.map((f: string) => [f, { intensity: 1, color: col }])), fade: 0, advance: { mode: 'manual' } });
  }
  app.currentList = l.id; app.checkpoint();
  const look = (i: number) => { app.jump(l.id, i - 1); h.tick(); h.tick(); return JSON.stringify(ids.map((f: string) => app.look[f].color)); };
  const cue = (i: number) => app.show.cueLists.find((x: any) => x.id === l.id).cues[i - 1];
  return { ...h, ids, l, look, cue };
}

describe('R55-4 colours across cues', () => {
  it('the hard blues become a preset, the stage is the same before and after', async () => {
    const { app, look, cue } = await gala();
    const before = [5, 10, 11, 35].map(look);
    const r = app.coloursIntoPresets();
    expect(r.refs).toBe(8 * 4);
    expect(r.cues).toBe(8);
    // (the standard set has a Blue that's exactly the wheel's: those go by it, nothing new)
    const ref = cue(5).values[Object.keys(cue(5).values)[0]].color.preset;
    expect(app.show.presets.find((p: any) => p.id === ref).values.color).toEqual({ r: 0, g: 0, b: 1 });
    expect(r.presets).toEqual([]);
    expect([5, 10, 11, 35].map(look)).toEqual(before);
    app.undo();
    expect(cue(5).values[Object.keys(cue(5).values)[0]].color).toEqual({ r: 0, g: 0, b: 1 });
  });
  it('a colour two looks share and no preset has: a new one named after it', () => {
    const show: any = { presets: [{ id: 'b', name: 'Blue', kind: 'color', values: { color: { r: 0.1, g: 0, b: 0.6 } } }],
      cueLists: [{ cues: [{ id: 'a', values: { f: { color: { r: 0, g: 0, b: 1 } } } }, { id: 'c', values: { g: { color: { r: 0, g: 0, b: 1 } } } }, { id: 'd', values: { g: { color: { r: 1, g: 0.5, b: 0 } } } }] }] };
    const r = coloursToPresets(show, (p) => p + '1', true);
    expect(r.presets.map((p) => p.name)).toEqual(['Blue 2']);
    expect(r.refs).toBe(2);
    expect(show.cueLists[0].cues[2].values.g.color).toEqual({ r: 1, g: 0.5, b: 0 });          // (once only: stays)
  });
  it('a colour an existing preset gives exactly: that preset', () => {
    const show: any = { presets: [{ id: 'b', name: 'Blue', kind: 'color', values: { color: { r: 0, g: 0, b: 1 } } }],
      cueLists: [{ cues: [{ id: 'a', values: { f: { color: { r: 0, g: 0, b: 1 } } } }] }] };
    const r = coloursToPresets(show, (p) => p + '1', true);
    expect(r).toEqual({ presets: [], refs: 1, cues: 1 });
    expect(show.cueLists[0].cues[0].values.f.color).toEqual({ preset: 'b' });
  });
  it('Blue swapped for Cyan in cues 10 to 30: 9 and 31 stay Blue, one undo puts it all back', async () => {
    const { app, l, look, cue } = await gala();
    const nine = look(9), thirty1 = look(31);
    const only = l.cues.slice(9, 30).map((c: any) => c.id);
    const r = app.swapPreset('blue', 'cyan', { only });
    expect(r.ok).toBe(true);
    expect(r.said).toBe('"Blue" swapped for "Cyan" in 16 cues: 4 lights');            // (10, 15, 20, 25, 30 are hard blues)
    expect(look(9)).toBe(nine);
    expect(look(31)).toBe(thirty1);
    expect(cue(12).values[Object.keys(cue(12).values)[0]].color).toEqual({ preset: 'cyan' });
    expect(cue(20).values[Object.keys(cue(20).values)[0]].color).toEqual({ r: 0, g: 0, b: 1 });
    app.undo();
    expect(cue(12).values[Object.keys(cue(12).values)[0]].color).toEqual({ preset: 'blue' });
  });
  it('with the plain colours like it: the wheel blues in those cues go to Cyan too', async () => {
    const { app, l, cue } = await gala();
    const only = l.cues.slice(9, 30).map((c: any) => c.id);
    const r = app.swapPreset('blue', 'cyan', { only, plain: true });
    expect(r.said).toBe('"Blue" swapped for "Cyan" in 21 cues: 4 lights (20 of them plain colours like it)');
    expect(cue(20).values[Object.keys(cue(20).values)[0]].color).toEqual({ preset: 'cyan' });
    expect(cue(35).values[Object.keys(cue(35).values)[0]].color).toEqual({ r: 0, g: 0, b: 1 });
  });
  it('like a colour: by hue, saturated only; nothing to swap is said', async () => {
    expect(likeColour({ r: 0, g: 0, b: 1 }, { r: 0.1, g: 0, b: 0.6 })).toBe(true);
    expect(likeColour({ r: 0, g: 1, b: 1 }, { r: 0.1, g: 0, b: 0.6 })).toBe(false);
    expect(likeColour({ r: 0.9, g: 0.9, b: 1 }, { r: 0.1, g: 0, b: 0.6 })).toBe(false);
    const { app } = await gala();
    expect(app.swapPreset('blue', 'cyan', { only: [] }).ok).toBe(false);
    expect(swapPresets(app.show, 'blue', 'blue').refs).toBe(0);
  });
});
