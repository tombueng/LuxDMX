// @vitest-environment happy-dom
// R47-8, R47-4, R47-9, R47-10: a first pyro test the way a hobbyist walks it. "Make a test cue" (one
// list, one cue, delay 2 s, the deck on it; never arms, never fires by itself), Record with only the
// node selected makes a pyro-only cue, GO after Records into a fresh list starts it from the top, a
// node patched from the library is found by Ask the nodes (a scan), a pyro cue carries the pyro mark,
// and the node is named "OpenFireworks". The engine sending, frame by frame, as in pyro.app.test.ts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp as fresh, type App } from './app.harness';
import { FIRE_CH, FIRE_ON, LEAD_S, SAFETY_ON, TEST_DELAY, TEST_LIST } from './model/pyro';
import { cueMarkOf, listMarkOf } from './ui/risk';
import { lightName } from './model/library';
import { openFireworksType } from './model/pyro';

afterEach(() => { vi.useRealTimers(); });
const F = 25;
type Frame = { t: number; d: number[] };

async function pyroApp() {
  vi.useFakeTimers({ toFake: ['performance'] });
  const r = await fresh();
  const app: any = r.app as App;
  const wire: Frame[] = [];
  const link: any = {
    state: 'ready', host: 'link', version: '1.6.2', pyroOk: true, pixels: [], outputs: [], lostAt: 0,
    wants: () => true, reaches() { return true; },
    send: (uni: number, data: Uint8Array) => { if (uni === 100) wire.push({ t: performance.now(), d: [...data.slice(0, 26)] }); return true; },
    relay() {}, close() {}, open() {}, rdm: async () => ({ ok: false, error: 'timeout' }),
  };
  app.bridges = [link];
  app.show.fixtures.push({ id: 'D', name: 'Dimmer', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as any);
  app.show.fixtures.push({ id: 'N', name: 'OpenFireworks 1', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, x: 0.5, y: 0.1 } as any);
  app.checkpoint();
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(F); app.tick(); } };
  const secs = (x: number) => tick(Math.round((x * 1000) / F));
  const fired = (j: number) => wire.filter((f: any) => f.d[FIRE_CH + j - 1] === FIRE_ON);
  tick();
  return { app, wire, link, tick, secs, fired };
}

describe('Make a test cue', () => {
  it('one list with one cue, delay 2 s, the deck on it at its start; nothing armed, nothing fired by it', async () => {
    const h = await pyroApp();
    const made = h.app.pyro.testCue('N', 3)!;
    const l = h.app.show.cueLists.find((x: any) => x.id === made.list)!;
    expect(l.name).toBe(TEST_LIST);
    expect(l.cues).toHaveLength(1);
    expect(l.cues[0]).toMatchObject({ name: 'Fire J3 of OpenFireworks 1', values: {}, delay: TEST_DELAY, pyro: [{ fixture: 'N', jack: 3 }] });
    expect(TEST_DELAY).toBeGreaterThan(LEAD_S);
    expect(h.app.currentList).toBe(l.id);
    expect(h.app.engine.status(l.id).running).toBe(false);
    expect(h.app.sfxArmed).toBe(false);
    h.secs(3);
    expect(h.wire.some((f: any) => f.d[0] !== 0)).toBe(false);                   // (no safety, nothing: it only made a cue)
    // made again (another jack): the same list, one cue
    h.app.pyro.testCue('N', 1);
    expect(h.app.show.cueLists.filter((x: any) => x.name === TEST_LIST)).toHaveLength(1);
    expect(h.app.show.cueLists.find((x: any) => x.name === TEST_LIST)!.cues.map((c: any) => c.pyro)).toEqual([[{ fixture: 'N', jack: 1 }]]);
    // (one undo step each)
    h.app.undo();
    expect(h.app.show.cueLists.find((x: any) => x.name === TEST_LIST)!.cues[0].pyro).toEqual([{ fixture: 'N', jack: 3 }]);
    expect(h.app.pyro.testCue('nobody', 1)).toBeUndefined();
    expect(h.app.pyro.testCue('N', 25)).toBeUndefined();
  });
  it('GO without Arm: nothing fires; Arm held and GO: J1 fires 2 s after the GO, once', async () => {
    const h = await pyroApp();
    const { list } = h.app.pyro.testCue('N', 1)!;
    h.app.go(list); h.secs(3);
    expect(h.fired(1)).toHaveLength(0);
    h.app.release(list); h.secs(2);
    h.app.armMachines(true); h.tick();
    const goAt = performance.now();
    h.app.go(list); h.tick(2);
    expect(h.wire.at(-1)!.d[0]).toBe(SAFETY_ON);                             // (the safety up from the GO)
    h.secs(3);
    const j1 = h.fired(1);
    expect(j1.length).toBeGreaterThan(3);
    expect(Math.abs(j1[0].t - goAt - TEST_DELAY * 1000)).toBeLessThanOrEqual(2 * F);
    expect(h.fired(2)).toHaveLength(0);
    // (the run kept: fired, not skipped as too early)
    expect(h.app.pyro.runs[`list:${list}`]?.shots.map((s: any) => s.state)).toEqual(['fired']);
  });
});

describe('Record and GO for a first pyro cue', () => {
  it('Record with only the node selected makes a cue for the pyro alone', async () => {
    const h = await pyroApp();
    h.app.selected = ['N'];
    expect(h.app.record()).toBe(true);
    const c = h.app.list!.cues.at(-1)!;
    expect(c.values).toEqual({});
    expect(c.name).toBe('Pyro');
    expect(h.app.cueSel).toEqual([c.id]);
    // (a light selected with it and nothing changed: nothing to record, as before)
    h.app.selected = ['N', 'D'];
    expect(h.app.record()).toBe(false);
  });
  it('two Records into a fresh list, then GO: it starts from the top, not "That was the last cue"', async () => {
    const h = await pyroApp();
    const { ui } = await import('./ui/ui.svelte');
    h.app.selected = ['D']; h.app.set({ intensity: 0.5 }); h.tick(); expect(h.app.record()).toBe(true);
    h.app.selected = ['D']; h.app.set({ intensity: 1 }); h.tick(); expect(h.app.record()).toBe(true);
    const id = h.app.currentList;
    expect(h.app.engine.status(id).index).toBe(1);
    h.app.go(id); h.tick();
    expect(h.app.engine.status(id).index).toBe(0);
    expect(String(ui.said ?? '')).not.toMatch(/That was the last cue/);
    // (a GO the person pressed since: the end of the list is the end again)
    h.secs(1); h.app.go(id); h.tick(); expect(h.app.engine.status(id).index).toBe(1);
    h.secs(1); h.app.go(id); h.tick();
    expect(h.app.engine.status(id).index).toBe(1);
    expect(String(ui.said)).toMatch(/That was the last cue/);
  });
  it('a one-cue pyro list made by Record, a delay of 2 s, Arm, GO: the jack fires', async () => {
    const h = await pyroApp();
    h.app.selected = ['N']; h.app.record();
    const l = h.app.list!, c = l.cues[0];
    c.pyro = [{ fixture: 'N', jack: 2 }]; c.delay = 2; h.app.checkpoint();
    h.app.armMachines(true); h.tick();
    h.app.go(l.id); h.secs(3);
    expect(h.fired(2).length).toBeGreaterThan(3);
  });
});

describe('a node patched from the library: Ask the nodes finds it', () => {
  it('scans when a node of the show isn\'t found over RDM, and the node takes the UID', async () => {
    const h = await pyroApp();
    const { rig } = await import('./rdm/rig.svelte');           // (the app's own, after the harness made it)
    const dev = { uid: '7FF0:00001001', via: 'link', uni: 100, addr: 1, footprint: 26, maker: 'OpenFireworks', model: 'node', modelId: 1, label: 'Front', category: 0x0402, mode: 1, modes: 1, software: '', softwareId: 0, identify: false, sensors: [], status: { type: 0, id: 0, count: 0 } };
    const scan = vi.spyOn(rig, 'scan').mockImplementation(async () => { rig.sources = [{ key: 'link', name: 'Link', can: 'yes', scan: { busy: false, found: 1, stage: 'done' }, lines: [], devices: [dev as any], at: 0 }]; });
    const all = vi.spyOn(rig, 'pyroAll').mockImplementation(async () => 0);
    try {
      rig.sources = [];
      expect(h.app.pyro.device(h.app.show.fixtures.find((f: any) => f.id === 'N')!)).toBeUndefined();
      await h.app.pyro.ask(true);
      expect(scan).toHaveBeenCalledTimes(1);
      expect(h.app.show.fixtures.find((f: any) => f.id === 'N')!.uid).toBe('7FF0:00001001');
      // found: asking again doesn't scan again
      await h.app.pyro.ask(true);
      expect(scan).toHaveBeenCalledTimes(1);
      // the panel's poll scans at most once a minute
      rig.sources = [];
      h.app.show.fixtures.find((f: any) => f.id === 'N')!.uid = undefined;
      await h.app.pyro.ask(false);
      expect(scan).toHaveBeenCalledTimes(1);
    } finally { scan.mockRestore(); all.mockRestore(); rig.sources = []; }
  });
});

describe('marks and names', () => {
  it('a cue that fires jacks is marked pyro, and its list', async () => {
    const h = await pyroApp();
    const { list } = h.app.pyro.testCue('N', 1)!;
    const l = h.app.show.cueLists.find((x: any) => x.id === list)!;
    expect(cueMarkOf(h.app.show, l.cues[0], h.app.showRev)).toBe('pyro');
    expect(listMarkOf(h.app.show, l, h.app.showRev)).toBe('pyro');
  });
  it('the node is named for what it is', () => {
    expect(lightName(openFireworksType())).toBe('OpenFireworks');
  });
});
