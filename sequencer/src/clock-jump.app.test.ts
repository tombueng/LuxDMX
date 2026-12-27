// @vitest-environment happy-dom
// The computer slept (R40-10): a lid closed mid-song stops the page's clock and the sound device's,
// so by its own clock the song would go on where it stopped. The rule: it's where it would be by the
// wall clock, put there as a jump; nothing it slept over fires (a pyro moment is noted as slept);
// round a held part, through a waiting Next part, to its end if it would have played out; a song
// following a clock from outside isn't moved (that clock says where). The clocks are mocked: the wall
// clock moved on against the page's (app/clock.ts moveWallClock, what __luxdmxClock.sleep does).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, settle, type App } from './app.harness';
import { sleptFor, SLEPT_S } from './app/clock';
import { FIRE_CH, FIRE_ON } from './model/pyro';
import type { Timeline } from './model/timeline';

afterEach(() => { vi.useRealTimers(); });
const F = 25;

describe('telling a sleep from a slow page (app/clock.ts sleptFor)', () => {
  it('the wall clock ahead of the page\'s by SLEPT_S or more is a sleep; a slow frame, a wall clock set back or set by a day is not', () => {
    expect(sleptFor(10_000, 0, 10, 0)).toBe(0);                     // both moved 10 s
    expect(sleptFor(31_000, 1_000, 2, 1.95)).toBeCloseTo(29.95, 6);  // 30 s of wall, 50 ms of page
    expect(sleptFor(1_500, 0, 0.1, 0)).toBe(0);                     // a 1.5 s stall: under SLEPT_S
    expect(sleptFor(0, 60_000, 1, 0)).toBe(0);                      // the wall clock set back
    expect(sleptFor(24 * 3600_000, 0, 0, 0)).toBe(0);               // set by hand a day on
    expect(SLEPT_S).toBe(2);
  });
});

// 120 s, 120 BPM; cues at 0 / 20 / 40 / 60 put channel 1 at 10..40 %; a pyro moment at 25 (J1)
async function rig(o: { pyro?: boolean; tl?: Partial<Timeline> } = {}) {
  vi.useFakeTimers({ toFake: ['performance', 'Date'] });
  const h = await freshApp();
  const app = h.app as App;
  const wire: { t: number; d: number[] }[] = [];
  if (o.pyro) {
    app.bridges = [{
      state: 'ready', host: 'link', version: '1.6.1', pyroOk: true, pixels: [], outputs: [], lostAt: 0,
      wants: () => true, reaches() { return true; },
      send: (uni: number, data: Uint8Array) => { if (uni === 100) wire.push({ t: performance.now(), d: [...data.slice(0, 26)] }); return true; },
      relay() {}, close() {}, open() {}, rdm: async () => ({ ok: false, error: 'timeout' }),
    } as any];
  }
  const s = app.show;
  s.fixtures.push({ id: 'D', name: 'Dimmer', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as any);
  if (o.pyro) s.fixtures.push({ id: 'N', name: 'Front node', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, x: 0.5, y: 0.1 } as any);
  s.cueLists.push({ id: 'L', name: 'Song', end: 'stop', cues: [1, 2, 3, 4].map((k) => ({ id: `c${k}`, name: `C${k}`, values: { D: { intensity: k / 10 } }, fade: 0, advance: { mode: 'manual' } })) } as any);
  s.timeline = { name: 'Long one', duration: 120, bpm: 120, offset: 0,
    sections: [{ name: 'A', at: 0 }, { name: 'B', at: 20 }, { name: 'C', at: 40 }, { name: 'D', at: 60 }],
    items: [
      ...[0, 20, 40, 60].map((at, k) => ({ id: `g${k}`, at, lane: 'list:L', do: { do: 'goto' as const, list: 'L', cue: `c${k + 1}` } })),
      ...(o.pyro ? [{ id: 'p1', at: 25, lane: 'special', do: { do: 'pyro' as const, shots: [{ fixture: 'N', jack: 1 }] } }] : []),
    ], ...o.tl };
  app.checkpoint();
  if (o.pyro) app.armMachines(true);
  const P = app.timeline;
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(F); app.tick(); } };
  const to = (t: number) => { for (let n = 0; P.clock < t - 1e-6; n++) { if (n > 8000) throw new Error(`never got to ${t}`); tick(); } };
  const play = async () => { await P.play(true); for (let i = 0; i < 50 && !P.playing; i++) await settle(5); };
  tick();
  // (the app's own clock module: freshApp loads the app afresh)
  const { moveWallClock } = await import('./app/clock');
  return { app, P, tick, to, play, wire, sleep: moveWallClock, fired: (j: number) => wire.filter((f) => f.d[FIRE_CH + j - 1] === FIRE_ON) };
}
const cue = (app: App) => app.status.L?.cue;

describe('the song after a sleep', () => {
  it('30 s asleep at 10 s: the song is at 40 s (the stage there, as a jump), said; it plays on from there', async () => {
    const h = await rig();
    await h.play(); h.to(10);
    expect(cue(h.app)).toBe('c1');
    const warn = vi.spyOn((await import('./ui/ui.svelte')).ui, 'warn');
    h.sleep(30);                                              // the page's clocks stood, the wall's didn't
    h.tick();
    expect(h.P.clock).toBeGreaterThan(39.9);
    expect(h.P.clock).toBeLessThan(40.2);
    h.tick();
    expect(cue(h.app)).toBe('c3');                                  // the stage as it is at 40 s
    expect(warn.mock.calls.some((c) => /slept 30 s/.test(String(c[0])))).toBe(true);
    h.to(61);
    expect(cue(h.app)).toBe('c4');
    h.P.pause();
  });

  it('a pyro moment it slept over never fires; it\'s noted as slept', async () => {
    const h = await rig({ pyro: true });
    await h.play(); h.to(20);
    h.sleep(10);
    h.tick();
    h.to(32);
    expect(h.fired(1).length).toBe(0);
    expect(h.app.engine.pyro.log.some((r: any) => r.ok)).toBe(false);
    expect(h.app.pyro.runs.song.shots[0]).toMatchObject({ state: 'skipped', why: 'slept' });
    h.P.stop();
  });

  it('asleep past its end: at its end, as having played out', async () => {
    const h = await rig();
    await h.play(); h.to(100);
    h.sleep(300);
    h.tick(); h.tick();
    expect(h.P.playing).toBe(false);
    expect(h.P.position).toBe(120);
    expect(cue(h.app)).toBe('c4');
  });

  it('a part held round and round: still in it after the sleep, where the round would be', async () => {
    const h = await rig();
    await h.play(); h.to(21);
    h.app.holdPart();                                               // B: 20..40
    expect(h.P.hold).toMatchObject({ from: 20, to: 40 });
    const t = h.P.clock;
    h.sleep(45);                                              // two rounds and 5 s
    h.tick();
    expect(h.P.clock).toBeCloseTo(20 + ((t + 45 - 20) % 20), 1);
    expect(h.P.hold).not.toBeNull();
    h.P.pause();
  });

  it('a short stall (under 2 s) changes nothing; paused, nothing moves', async () => {
    const h = await rig();
    await h.play(); h.to(10);
    h.sleep(1.5);
    h.tick();
    expect(h.P.clock).toBeLessThan(10.2);
    h.P.pause();
    const at = h.P.position;
    h.sleep(60);
    h.tick();
    expect(h.P.position).toBe(at);
  });

  it('following a DAW\'s MIDI clock: not moved by the wall clock, the clock\'s next tick says where', async () => {
    const h = await rig();
    const { MIDI_CLOCK } = await import('./store/kept');
    MIDI_CLOCK.set(true);
    try {
      h.app.clockIn(0xfa, performance.now()); await settle(30);
      for (let i = 0; i < 48; i++) { vi.advanceTimersByTime(500 / 24); h.app.clockIn(0xf8, performance.now()); h.app.tick(); }
      const at = h.P.clock;
      h.sleep(30);
      h.app.tick();
      expect(h.P.clock - at).toBeLessThan(0.1);
      h.app.clockIn(0xfc, performance.now());
    } finally { MIDI_CLOCK.set(false); }
  });
});
