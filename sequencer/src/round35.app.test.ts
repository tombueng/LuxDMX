// @vitest-environment happy-dom
// Round 35 (the weekly mobile DJ): dark means dark for lights on their own programs, lasers.
import { afterEach, describe, it, expect, vi } from 'vitest';
import { freshApp as fresh, smallShow, type App } from './app.harness';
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

// ---- the tempo (R35-2, R35-3, R35-6)
async function tempoRig() {
  const r = await freshApp();
  smallShow(r.app);
  r.app.show.settings.bpm = 120;
  r.app.checkpoint();
  r.app.remote.start();
  const phone = (v: number) => r.app.remote.handle({ relay() {} } as never, { k: 'bpm', v, code: r.app.remote.code, rid: 'r1' });
  const toasts: string[] = [];
  const ui = (await import('./ui/ui.svelte')).ui;
  const was = ui.toast.bind(ui);
  ui.toast = ((m: string, ...a: unknown[]) => { toasts.push(m); return (was as (...x: unknown[]) => unknown)(m, ...a); }) as typeof ui.toast;
  // (the save timers: as the page would let them run)
  const settle = () => { vi.advanceTimersByTime(400); r.app.checkpoint(true); };
  return { ...r, phone, toasts, settle };
}

describe('R35-2 the phone\'s Tap obeys whoever has the tempo', () => {
  it('♪ listening: the phone\'s taps correct the music, the saved tempo stays', async () => {
    const { app, phone } = await tempoRig();
    app.music = { ...app.music, on: true, bpm: 128 };
    expect(app.tempoSource).toBe('music');
    const heard: [number, number | undefined][] = [];
    app.listener.tap = (last: number, p?: number) => heard.push([last, p]);
    phone(111); phone(112);
    expect(app.show.settings.bpm).toBe(120);
    expect(heard.length).toBe(2);
    expect(heard[0][1]).toBeCloseTo(60 / 111, 5);
  });
  it('a MIDI clock with a Start: refused, said, nothing changes; a song playing: the same', async () => {
    const { app, phone, toasts } = await tempoRig();
    (await import('./store/kept')).MIDI_CLOCK.set(true);
    app.clockIn(0xfa, performance.now());
    for (let i = 0; i < 30; i++) { vi.advanceTimersByTime(500 / 24); app.clockIn(0xf8, performance.now()); }
    expect(app.tempoSource).toBe('clock');
    phone(140);
    expect(app.show.settings.bpm).toBe(120);
    expect(toasts.at(-1)).toMatch(/MIDI clock/);
  });
  it('the show\'s own tempo: the phone sets it, the beat goes onto its last tap, and it\'s no undo step', async () => {
    const { app, phone, settle } = await tempoRig();
    const steps = app.history.undoDepth;
    let aligned = -1;
    const a = app.engine.alignBeat.bind(app.engine);
    app.engine.alignBeat = (ago: number) => { aligned = ago; a(ago); };
    phone(140);
    expect(app.show.settings.bpm).toBe(140);
    expect(aligned).toBeCloseTo(0.04, 2);                  // (the message's way over the box)
    settle();
    expect(app.history.undoDepth).toBe(steps);
  });
});

describe('R35-6 live tempo makes no undo steps and no versions; hand-kept versions stay', () => {
  it('an evening of taps: no undo step, no version, the saved show has the tempo', async () => {
    const { app, tick, settle } = await tempoRig();
    const steps = app.history.undoDepth;
    let versions = 0;
    const st = app.versions.stepped.bind(app.versions);
    app.versions.stepped = (...a: [string, string]) => { versions++; st(...a); };
    for (let track = 0; track < 20; track++) {
      const bpm = 118 + (track % 15);
      for (let k = 0; k < 4; k++) { vi.advanceTimersByTime(Math.round(60000 / bpm)); app.tap(performance.now() / 1000); }
      vi.advanceTimersByTime(3 * 60_000); tick(1); settle();
    }
    expect(app.history.undoDepth).toBe(steps);
    expect(versions).toBe(0);
    expect(JSON.parse(app.lastSnap).settings.bpm).toBe(app.show.settings.bpm);
  });
  it('the Tempo fader on Live and a song\'s tempo picked for GO: no undo step either', async () => {
    const { app, settle } = await tempoRig();
    const live = await import('./app/livePages.svelte');
    const steps = app.history.undoDepth;
    for (const v of [0.4, 0.45, 0.5]) live.setFader(app as never, { id: 'bpm', type: 'fader', target: 'bpm' } as never, v);
    settle();
    expect(app.show.settings.bpm).toBe(120);
    app.show.cueLists[0].bpm = 96; app.checkpoint();
    const after = app.history.undoDepth;
    app.chooseLiveList(app.show.cueLists[0].id); settle();
    expect([app.show.settings.bpm, app.history.undoDepth]).toEqual([96, after]);
    expect(after).toBe(steps + 1);                         // (only the edit: the list's tempo)
  });
  it('an edit before the taps stays a step of its own; Undo of the next edit keeps the tapped tempo', async () => {
    const { app, settle } = await tempoRig();
    const steps = app.history.undoDepth;
    app.show.cueLists[0].cues[0].name = 'Warmer'; app.markDirty();
    for (let k = 0; k < 4; k++) { vi.advanceTimersByTime(500); app.tap(performance.now() / 1000); }   // 120 BPM taps... 
    vi.advanceTimersByTime(2500);
    for (let k = 0; k < 4; k++) { vi.advanceTimersByTime(429); app.tap(performance.now() / 1000); }   // ...then 140
    settle();
    expect(app.history.undoDepth).toBe(steps + 1);         // the rename, alone
    app.checkpoint(); app.show.cueLists[0].cues[1].name = 'Later'; app.checkpoint();
    app.undo();
    expect(app.show.cueLists[0].cues[1].name).toBe('Late');
    expect(app.show.settings.bpm).toBe(140);
    app.undo();
    expect(app.show.cueLists[0].cues[0].name).toBe('Warm');
  });
  it('a version kept by hand is pinned: forty automatic ones later it is still there', async () => {
    const { app } = await tempoRig();
    const m = await app.keepVersionNow('Before the gig');
    expect(m.pinned).toBe(true);
    const { putVersion, listVersions, MAX_PER_SHOW } = await import('./store/versions');
    for (let i = 0; i < MAX_PER_SHOW + 5; i++) await putVersion({ id: `t${i}`, show: app.showId, at: new Date(Date.now() + i * 1000).toISOString(), why: 'timed', name: 'x', cues: 0, fixtures: 0, sum: `s${i}` }, `{"n":${i}}`);
    const l = await listVersions(app.showId);
    expect(l.some((v) => v.id === m.id)).toBe(true);
    expect(l.filter((v) => !v.pinned).length).toBe(MAX_PER_SHOW);
  });
});

describe('R35-3 a MIDI clock with no Start: The 1 and a tap put the beat on its ticks', () => {
  const offBy = (app: App, t0: number, period: number) => { const e = app.engine.beatTarget - (performance.now() - t0) / (period * 24); return ((e % 1) + 1.5) % 1 - 0.5; };
  for (const lead of [137, 290, 611]) it(`clock coming in ${lead} ms after the page: off, then on the beat after The 1, and after a tap`, async () => {
    const { app } = await freshApp();
    (await import('./store/kept')).MIDI_CLOCK.set(true);
    const period = 60000 / 128 / 24;
    let frame = performance.now();
    const until = (t: number) => { while (frame + 25 <= t) { vi.advanceTimersByTime(frame + 25 - performance.now()); frame += 25; app.tick(); } vi.advanceTimersByTime(Math.max(0, t - performance.now())); };
    until(performance.now() + lead);
    // (the DJ program's clock: the beat is 9 ticks after where the run started, as it happens)
    const t0 = performance.now() - 9 * period;
    let k = 9;
    const ticksFor = (ms: number) => { const end = performance.now() + ms; while (t0 + k * period < end) { until(t0 + k * period); app.clockIn(0xf8, performance.now()); k++; } };
    ticksFor(10_000);
    expect(app.tempoSource).toBe('clock');
    expect(Math.abs(offBy(app, t0, period))).toBeGreaterThan(0.2);          // (9 ticks of 24 off: the first tick isn't the beat)
    const nextBeat = () => t0 + Math.ceil((performance.now() - t0) / (period * 24)) * period * 24;
    ticksFor(nextBeat() - performance.now() + 3);                           // The 1 pressed 3 ms after a clock beat
    app.setOne((performance.now() - 3) / 1000);
    ticksFor(5000);
    expect(Math.abs(offBy(app, t0, period))).toBeLessThan(0.01);
    expect(app.oneBy).toBe('hand');
    // a tap a sixteenth late moves it a sixteenth (the DJ's tap is believed, to the nearest tick)
    ticksFor(nextBeat() - performance.now() + period * 6.5);
    app.tap(performance.now() / 1000);
    ticksFor(5000);
    expect(Math.abs(offBy(app, t0, period) + 0.25)).toBeLessThan(0.01);
  }, 60_000);
});
