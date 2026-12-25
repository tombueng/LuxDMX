// @vitest-environment happy-dom
// Round 35 (the weekly mobile DJ): dark means dark for lights on their own programs, lasers.
import { afterEach, describe, it, expect, vi } from 'vitest';
import { freshApp as fresh, type App } from './app.harness';
import { fromOfl } from './import/ofl';
import { kindOf, modeOf, GENERIC } from './model/library';
import { isMachine, listRisk, programSafe, isProgramChannel } from './model/safety';
import { machines } from './ui/risk';
import { parseShow, serializeShow } from './model/format';
import { laserList } from './content/myRig';
import { buskingPage } from './content/busking';

// two shapes of a cheap DJ laser's mode channel, as OFL has them (Laser category)
const laserA = { name: 'Laser A', categories: ['Laser'], availableChannels: {
  Mode: { capabilities: [
    { dmxRange: [0, 49], type: 'NoFunction', comment: 'Laser off' },
    { dmxRange: [50, 99], type: 'Effect', effectName: 'Auto' },
    { dmxRange: [100, 149], type: 'Effect', effectName: 'Sound active', soundControlled: true },
    { dmxRange: [150, 255], type: 'Effect', effectName: 'DMX mode' }] },
  Pattern: { capabilities: [{ dmxRange: [0, 255], type: 'Effect', effectPreset: 'ColorJump', effectName: 'Patterns' }] },
  Color: { capabilities: [{ dmxRange: [0, 127], type: 'ColorPreset', comment: 'Red', colors: ['#ff0000'] }, { dmxRange: [128, 255], type: 'ColorPreset', comment: 'Green', colors: ['#00ff00'] }] },
}, modes: [{ name: '3-channel', channels: ['Mode', 'Pattern', 'Color'] }] };
const laserB = JSON.parse(JSON.stringify(laserA));
laserB.name = 'Laser B';
laserB.availableChannels.Mode.capabilities[0] = { dmxRange: [0, 49], type: 'ShutterStrobe', shutterEffect: 'Closed' };
// a derby / party effect on its own program (not a laser: an "Effect" light with a mode channel)
const derby = { name: 'Party Derby', categories: ['Effect', 'Color Changer'], availableChannels: {
  Mode: { capabilities: [
    { dmxRange: [0, 9], type: 'NoFunction', comment: 'Blackout' },
    { dmxRange: [10, 99], type: 'Effect', effectName: 'Auto' },
    { dmxRange: [100, 199], type: 'Effect', effectName: 'Sound active', soundControlled: true },
    { dmxRange: [200, 255], type: 'Effect', effectName: 'DMX' }] },
  Red: { capability: { type: 'ColorIntensity', color: 'Red' } },
}, modes: [{ name: '2ch', channels: ['Mode', 'Red'] }] };

afterEach(() => { vi.useRealTimers(); });
// (the clock moves 25 ms a frame, as it does at 40 Hz)
async function freshApp(opts?: Parameters<typeof fresh>[0]) {
  vi.useFakeTimers({ toFake: ['performance'] });
  const r = await fresh(opts);
  return { ...r, tick: (n = 1) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(25); r.app.tick(); } } };
}

function withLight(app: App, j: object, key: string, values: Record<string, number>, at = 1) {
  const t = fromOfl(`me/${key}`, j, 'Cheap');
  app.show.fixtureTypes.push(t);
  app.show.fixtures.push({ id: key, name: key, typeId: t.id, mode: t.modes[0].name, universe: 0, address: at, x: 0.5, y: 0.5 } as any);
  app.show.cueLists.push({ id: `L${key}`, name: 'Looks', end: 'stop', cues: [
    { id: `${key}1`, name: 'Party', values: { [key]: { raw: values } }, fade: 0, advance: { mode: 'manual' } },
    { id: `${key}2`, name: 'Calm', values: { [key]: { raw: { 0: 160 } } }, fade: 4, advance: { mode: 'manual' } },
  ] } as any);
  return t;
}
const out = (sent: { uni: number; data: number[] }[], n = 3, from = 0) => sent.filter((s) => s.uni === 0).at(-1)!.data.slice(from, from + n);

describe('R35-1 dark means dark', () => {
  it('a light on its own program: Blackout, grand master 0 and its group at 0 put the mode at its off at once', async () => {
    const { app, sent, tick } = await freshApp();
    const t = withLight(app, derby, 'dz', { 0: 150, 1: 200 });
    expect(kindOf(t.modes[0])).not.toBe('laser');
    app.go('Ldz'); tick(3);
    expect(out(sent, 2)).toEqual([150, 200]);
    app.blackout = true; tick(1);
    expect(out(sent, 2)).toEqual([0, 0]);                  // (one frame: no fade through Auto)
    app.blackout = false; tick(1);
    expect(out(sent, 2)).toEqual([150, 200]);              // (the look back as it was)
    app.grandMaster = 0; tick(1);
    expect(out(sent, 2)).toEqual([0, 0]);
    app.grandMaster = 0.5; tick(1);
    expect(out(sent, 2)).toEqual([150, 100]);              // (a master above 0 scales light only)
    app.grandMaster = 1;
    app.show.groups.push({ id: 'g', name: 'Derbys', fixtures: ['dz'] });
    app.groupMasters = { g: 0 }; tick(1);
    expect(out(sent, 2)).toEqual([0, 0]);
  });
  it('a program channel set by number jumps from one look to the next, never fading through the programs between', async () => {
    const { app, sent, tick } = await freshApp();
    withLight(app, derby, 'dz', { 0: 150, 1: 200 });
    app.go('Ldz'); tick(40);
    app.go('Ldz');                                         // Calm: mode 160 over a 4 s fade
    const seen = new Set<number>();
    for (let i = 0; i < 160; i++) { tick(1); seen.add(out(sent, 1)[0]); }
    expect([...seen]).toEqual([160]);                      // (it was 150 -> 151, 152 ... through Sound active)
  });
  it('Release all: the mode goes off in one step at the end, not through Auto', async () => {
    const { app, sent, tick } = await freshApp();
    withLight(app, derby, 'dz', { 0: 150, 1: 200 });
    app.go('Ldz'); tick(3);
    app.releaseAll();
    const seen = new Set<number>();
    for (let i = 0; i < 400; i++) { tick(1); seen.add(out(sent, 1)[0]); }
    expect([...seen].every((v) => v === 150 || v === 0)).toBe(true);
    expect(out(sent, 1)[0]).toBe(0);
  });
  it("the off of a program channel: 0 when 0 says off, else the middle of the range that does; never a lamp's off", () => {
    expect(programSafe({ ranges: [{ from: 0, to: 49, label: 'Laser off' }, { from: 50, to: 99, label: 'Auto' }] })).toBe(0);
    expect(programSafe({ ranges: [{ from: 0, to: 99, label: 'Auto' }, { from: 100, to: 149, label: 'Blackout' }] })).toBe(125);
    expect(programSafe({ ranges: [{ from: 0, to: 63, label: 'DMX manual' }, { from: 64, to: 191, label: 'Sound active' }, { from: 192, to: 255, label: 'Off' }] })).toBe(224);
    expect(programSafe({ ranges: [{ from: 0, to: 99, label: 'Auto' }, { from: 100, to: 120, label: 'Lamp off' }] })).toBe(0);
    expect(isProgramChannel({ attr: 'control', ranges: [{ from: 0, to: 9, label: 'No function' }, { from: 10, to: 255, label: 'Sound active' }] })).toBe(true);
    expect(isProgramChannel({ attr: 'control', ranges: [{ from: 0, to: 9, label: 'No function' }, { from: 200, to: 255, label: 'Lamp off' }] })).toBe(false);
    expect(isProgramChannel({ attr: 'raw' })).toBe(false);
  });
});

describe('R35-1 lasers', () => {
  for (const [nm, j] of [['"Laser off"', laserA], ['shutter closed', laserB]] as const) {
    it(`an OFL laser (${nm}) is a laser and waits for Arm; armed it runs, Blackout and the master at 0 put it off at once`, async () => {
      const { app, sent, tick } = await freshApp();
      const t = withLight(app, j, 'lz', { 0: 120, 1: 30, 2: 200 });
      expect(t.modes[0].laser).toBe(true);
      expect(kindOf(t.modes[0])).toBe('laser');
      expect(isMachine(t.modes[0])).toBe(true);
      app.go('Llz'); tick(3);
      expect(out(sent)[0]).toBe(0);                        // not armed: its mode at off
      app.armMachines(true); tick(2);
      expect(out(sent)[0]).toBe(0);                        // on before Arm: waits for an off (arming fires nothing)
      app.releaseAll(); tick(100);
      app.go('Llz'); tick(3);
      expect(out(sent)).toEqual([120, 30, 200]);           // pressed while armed: it runs
      tick(40 * 60);
      expect(out(sent)[0]).toBe(120);                      // a minute on: no time limit as a flame has
      app.blackout = true; tick(1);
      expect(out(sent)[0]).toBe(0);
      app.blackout = false; tick(1);
      expect(out(sent)[0]).toBe(120);
      app.grandMaster = 0; tick(1);
      expect(out(sent)[0]).toBe(0);
      app.grandMaster = 1; tick(1);
      app.armMachines(false); tick(1);
      expect(out(sent)[0]).toBe(0);                        // one click on ARMED: off
    });
  }
  it('Blind puts a laser off in the look the stage keeps; Blackout while blind puts a derby off too', async () => {
    const { app, sent, tick } = await freshApp();
    withLight(app, laserA, 'lz', { 0: 120, 1: 30, 2: 200 });
    withLight(app, derby, 'dz', { 0: 150, 1: 200 }, 10);
    app.armMachines(true); tick(1);
    app.go('Llz'); app.go('Ldz'); tick(3);
    expect([out(sent)[0], out(sent, 1, 9)[0]]).toEqual([120, 150]);
    app.setOutput('blind'); tick(2);
    expect([out(sent)[0], out(sent, 1, 9)[0]]).toEqual([0, 150]);    // (the derby's look stays, blind)
    app.blackout = true; tick(2);
    expect([out(sent)[0], out(sent, 2, 9)]).toEqual([0, [0, 0]]);
  });
  it('the library laser, its button from These are my lights, its marks; the show file keeps it a laser (1.10.0)', async () => {
    const { app } = await freshApp();
    const gen = GENERIC.find((t) => t.id === 'gen-laser')!;
    expect(kindOf(modeOf(gen, ''))).toBe('laser');
    app.show.fixtures.push({ id: 'la', name: 'Laser', typeId: 'gen-laser', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as any);
    const l = laserList(app.show, (p) => `${p}x`)!;
    expect(l.cues[0].values.la).toEqual({ effectMacro: 2 / 3 });           // its Sound active
    app.show.cueLists.push(l);
    const page = buskingPage(app.show);
    expect(page.widgets.some((w) => w.type === 'list' && w.list === l.id && w.id.startsWith('sfx-'))).toBe(true);   // under Effect machines
    expect(listRisk(app.show, l.id, machines(app.show))).toBe('hazard');                  // marked ⚠
    // in a file: kept, every mode of the type, and mended as a machine
    const s = parseShow(serializeShow({ ...app.show, fixtureTypes: [{ ...gen, id: 'user:l', source: 'user', modes: [gen.modes[0], { name: 'b', channels: [{ name: 'Mode', attr: 'effectMacro', default: 120, ranges: [{ from: 0, to: 9, label: 'Off' }, { from: 10, to: 255, label: 'Sound' }] }] }] }] } as any));
    expect(s.fixtureTypes[0].modes.map((m) => m.laser)).toEqual([true, true]);
    expect(s.fixtureTypes[0].modes[1].channels[0].default).toBeUndefined();   // (a default on Sound: off, as a machine's)
  });
});

