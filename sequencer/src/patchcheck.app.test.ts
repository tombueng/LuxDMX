// @vitest-environment happy-dom
// Check the patch, not only the colours (R37-6): a moving head's dimmer, colour wheel, gobo, pan and
// tilt, one at a time, each naming the channel it moves (so "that's not what it did" can open that
// channel to put right). "My moving head spins when I touch colour" had no way in.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { checkSteps, colourSteps } from './model/colourCheck';
import type { FixtureMode } from './model/types';

const keys = (m: FixtureMode | undefined) => checkSteps(m).map((s) => s.key);
// a head with a colour wheel and a gobo, no RGB: pan, tilt, dimmer, wheel, gobo
const WHEEL_HEAD = { name: '6ch', channels: [
  { name: 'Pan', attr: 'pan' }, { name: 'Tilt', attr: 'tilt' }, { name: 'Dimmer', attr: 'intensity' },
  { name: 'Colour', attr: 'colorWheel', ranges: [{ from: 0, to: 9, label: 'White', color: '#ffffff', kind: 'slot' }, { from: 10, to: 19, label: 'Red', color: '#ff2020', kind: 'slot' }] },
  { name: 'Gobo', attr: 'gobo', ranges: [{ from: 0, to: 9, label: 'Open', kind: 'slot' }, { from: 10, to: 19, label: 'Star', kind: 'slot' }, { from: 20, to: 29, label: 'Dots', kind: 'slot' }] },
  { name: 'Speed', attr: 'speed' },
] } as unknown as FixtureMode;

describe('R37-6 Check the patch walks what a light does', () => {
  it('a generic 8 ch head: its colours, then pan and tilt, each on its channel', async () => {
    const { app } = await freshApp();
    const m = app.types.get('gen-mover8').modes[0];
    expect(keys(m)).toEqual(['red', 'green', 'blue', 'dim', 'pan', 'tilt']);
    const s = checkSteps(m);
    expect(s.map((x) => [x.key, x.ch])).toEqual([['red', 3], ['green', 4], ['blue', 5], ['dim', 2], ['pan', 0], ['tilt', 1]]);
    expect(s.filter((x) => x.colour).map((x) => x.key)).toEqual(['red', 'green', 'blue', 'dim']);
    expect(s.find((x) => x.key === 'pan')!.what).toBe('pan');
  });
  it('a head with a colour wheel and gobos, no RGB: dimmer, wheel on a colour (not white), the second gobo, pan, tilt', () => {
    const s = checkSteps(WHEEL_HEAD);
    expect(s.map((x) => [x.key, x.ch])).toEqual([['dim', 2], ['wheel', 3], ['gobo', 4], ['pan', 0], ['tilt', 1]]);
    expect(s[1].label).toBe('Its colour wheel on Red');
    expect(s[1].look.color).toEqual({ r: 1, g: 32 / 255, b: 32 / 255 });
    expect(s[2].look.gobo).toBe(0.5);                    // (Star, the second of three slots)
  });
  it('a PAR is as before (red, green, blue, dimmer; colourSteps unchanged); a plain dimmer nothing (coming on showed it), a pixel bar nothing', async () => {
    const { app } = await freshApp();
    expect(keys(app.types.get('gen-drgbsms').modes[0])).toEqual(['red', 'green', 'blue', 'dim']);
    expect(colourSteps(app.types.get('gen-drgbsms').modes[0]).map((s) => s.key)).toEqual(['red', 'green', 'blue', 'dim']);
    expect(keys(app.types.get('gen-dimmer').modes[0])).toEqual([]);
    expect(keys(app.types.get('gen-bar12').modes[0])).toEqual([]);
  });
  it('a light mixing its colours keeps its wheel out of it (CMY profile: no wheel step), but its gobo and moves are walked', async () => {
    const { app } = await freshApp();
    const k = keys(app.types.get('gen-profile').modes[0]);
    expect(k).not.toContain('wheel');
    expect(k).toEqual(expect.arrayContaining(['dim', 'gobo', 'pan', 'tilt']));
  });
  it('the pan step turns the highlighted head on the wire, and only pan', async () => {
    const { app, tick } = await freshApp();
    app.show.fixtures.push({ id: 'h', name: 'Head 1', typeId: 'gen-mover8', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    app.rev++;
    app.selected = ['h']; app.highlight = true; app.highlightSolo = true;
    const wire = () => { for (let k = 0; k < 4; k++) tick(); return [...(app.frames.get(0) ?? [])].slice(0, 6); };
    const steps = checkSteps(app.modeOf('h'));
    app.highlightTint = steps.find((s) => s.key === 'pan')!.look;
    const w = wire();
    expect(w[0]).toBe(191);                              // (pan a quarter off the middle)
    expect(w[1]).toBe(128);                              // (tilt in the middle)
    expect(w[2]).toBe(255);
    app.highlightTint = steps.find((s) => s.key === 'tilt')!.look;
    expect(wire().slice(0, 2)).toEqual([128, 191]);
  });
});
