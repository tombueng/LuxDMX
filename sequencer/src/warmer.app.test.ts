// @vitest-environment happy-dom
// "Cue 47, 10 % warmer, take it again" (R22-12): warmer / cooler from where each light is, on RGB,
// RGBW, a 6-in-1 and a colour temperature light; brighter / dimmer by a share; the command line.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { parseCommand } from './model/command';
import { tintColor } from './engine/render';

async function rig() {
  const h = await freshApp();
  h.app.show.fixtures.push(
    { id: 'rgb', name: 'RGB', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.1, y: 0.2 },
    { id: 'rgbw', name: 'RGBW', typeId: 'gen-drgbw', mode: '', universe: 0, address: 10, x: 0.3, y: 0.2 },
    { id: 'six', name: 'Six', typeId: 'gen-drgbwauvs', mode: '', universe: 0, address: 20, x: 0.5, y: 0.2 },
    { id: 'cct', name: 'CCT', typeId: 'gen-cct', mode: '', universe: 0, address: 30, x: 0.7, y: 0.2 },
    { id: 'dim', name: 'Dim', typeId: 'gen-dimmer', mode: '', universe: 0, address: 40, x: 0.9, y: 0.2 },
  );
  h.app.checkpoint();
  return h;
}

describe('tintColor', () => {
  it('warms a white towards warm white, cools it towards cool, keeps it as bright', () => {
    const w = tintColor({ r: 1, g: 1, b: 1 }, 0.1);
    expect(w.r).toBe(1); expect(w.g).toBeLessThan(1); expect(w.b).toBeLessThan(w.g);
    const c = tintColor({ r: 1, g: 1, b: 1 }, -0.1);
    expect(c.b).toBe(1); expect(c.r).toBeLessThan(1);
    const full = tintColor({ r: 1, g: 1, b: 1 }, 1);
    expect(full).toEqual({ r: 1, g: 0.72, b: 0.42 });
    const dim = tintColor({ r: 0.5, g: 0.5, b: 0.5 }, 0.5);
    expect(Math.max(dim.r, dim.g, dim.b)).toBeCloseTo(0.5, 3);
  });
  it('a saturated blue stays blue', () => {
    expect(tintColor({ r: 0, g: 0, b: 1 }, 0.3)).toEqual({ r: 0, g: 0, b: 1 });
  });
});

describe('warmer / cooler for the selection', () => {
  it('RGB, RGBW and the 6-in-1 turn their mix, the CCT light its temperature, the dimmer is left', async () => {
    const { app, tick } = await rig();
    app.selected = ['rgb', 'rgbw', 'six', 'cct', 'dim'];
    app.set({ intensity: 1, color: { r: 1, g: 1, b: 1 } });
    app.selected = ['six']; app.set({ white: 0.8, amber: 0 });
    app.selected = ['cct']; app.set({ cct: 0.5 });
    tick(2);
    app.selected = ['rgb', 'rgbw', 'six', 'cct', 'dim'];
    expect(app.warmer(0.1)).toBe(4);
    for (const id of ['rgb', 'rgbw', 'six']) { const c = app.programmer[id].color; expect(c.r).toBe(1); expect(c.b).toBeLessThan(c.g); expect(c.g).toBeLessThan(1); }
    expect(app.programmer.cct.cct).toBeCloseTo(0.45, 5);
    expect(app.programmer.six.white).toBeLessThan(0.8);
    expect(app.programmer.six.amber).toBeGreaterThan(0);
    expect(app.programmer.dim.color).toEqual({ r: 1, g: 1, b: 1 });   // (what it had, untouched)
    // and back cooler: a bluer mix, the amber goes back to white
    const w = app.programmer.rgb.color;
    app.warmer(-0.2);
    const c = app.programmer.rgb.color;
    expect(c.b / c.r).toBeGreaterThan(w.b / w.r);
    expect(app.programmer.six.white).toBeGreaterThan(0.76);
    expect(app.programmer.cct.cct).toBeCloseTo(0.55, 5);
  });
  it('from the light as the cue plays it: cue on stage, warmer 10, update', async () => {
    const { app, tick } = await rig();
    app.show.cueLists.push({ id: 'P', name: 'Play', end: 'stop', play: true, cues: [
      { id: 'q47', name: 'Cue 47', values: { rgb: { intensity: 1, color: { r: 1, g: 0.9, b: 0.8 } } }, fade: 0, advance: { mode: 'manual' } }] } as any);
    app.currentList = 'P'; app.checkpoint();
    app.jump('P', 0); tick(3);
    app.selected = ['rgb'];
    const r = app.runCommand('warmer 10');
    expect(r.ok, r.said).toBe(true);
    expect(r.said).toMatch(/10% warmer/);
    const c = app.programmer.rgb.color;
    expect(c.b).toBeLessThan(0.8);
    expect(app.updateCue('q47', 'P')).toBe(true);
    expect(app.show.cueLists[0].cues[0].values.rgb.color.b).toBeCloseTo(c.b, 5);
  });
  it('brighter / dimmer by a share of the level', async () => {
    const { app, tick } = await rig();
    app.selected = ['rgb', 'dim']; app.set({ intensity: 0.5 }); tick(2);
    expect(app.runCommand('dimmer 20').ok).toBe(true);
    expect(app.programmer.rgb.intensity).toBeCloseTo(0.4, 5);
    app.runCommand('brighter 50');
    expect(app.programmer.dim.intensity).toBeCloseTo(0.6, 5);
  });
  it('the words: a selection in front, a per cent, the default 10, and what isn\'t one', () => {
    expect(parseCommand('warmer 10').shift).toEqual({ by: 'warmer', pct: 10 });
    expect(parseCommand('cooler').shift).toEqual({ by: 'cooler', pct: 10 });
    expect(parseCommand('dimmer 20 %').shift).toEqual({ by: 'dimmer', pct: 20 });
    const c = parseCommand('1 thru 4 warmer 15');
    expect(c.shift).toEqual({ by: 'warmer', pct: 15 });
    expect(c.steps?.[0].pick.fixtures).toEqual([1, 2, 3, 4]);
    expect(parseCommand('warmer 300').error).toMatch(/1 to 100/);
    expect(parseCommand('warmer 10 20').error).toBeTruthy();
  });
  it('nothing selected, or nothing that can: said', async () => {
    const { app } = await rig();
    expect(app.runCommand('warmer 10').said).toMatch(/Select lights first/);
    app.selected = ['dim'];
    expect(app.runCommand('warmer 10').said).toMatch(/None of them can change their colour/);
  });
});
