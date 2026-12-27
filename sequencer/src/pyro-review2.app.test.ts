// @vitest-environment happy-dom
// Pyro, the second review on the page's side (app/pyro.svelte.ts): a jack the output thread fired is
// spent on the page's engine too, so a hand-over mid-run can't fire it twice (PZ-2); the page hands
// its own to the thread when the thread takes over; without Web Locks nothing counts as this
// window's until Link's claim says so (PZ-7); a followed MIDI clock gone quiet takes the safety down
// until it ticks again (PZ-8).
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { freshApp, settle, type App } from './app.harness';
import { CLOCK_QUIET_S, FIRE_CH, FIRE_ON } from './model/pyro';

afterEach(() => { vi.useRealTimers(); });
const F = 25;
type Frame = { t: number; d: number[] };

async function pyroApp(fake: Parameters<typeof vi.useFakeTimers>[0] = { toFake: ['performance'] }) {
  vi.useFakeTimers(fake);
  const r = await freshApp();
  const app = r.app as App;
  const wire: Frame[] = [];
  const link: any = {
    state: 'ready', host: 'link', version: '1.6.1', pyroOk: true, pixels: [], outputs: [], lostAt: 0,
    wants: () => true, reaches() { return true; },
    send: (uni: number, data: Uint8Array) => { if (uni === 100) wire.push({ t: performance.now(), d: [...data.slice(0, 26)] }); return true; },
    relay() {}, close() {}, open() {}, rdm: async () => ({ ok: false, error: 'timeout' }),
  };
  app.bridges = [link];
  const s = app.show;
  s.fixtures.push({ id: 'D', name: 'Dimmer', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as any);
  s.fixtures.push({ id: 'N', name: 'Front node', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, x: 0.5, y: 0.1 } as any);
  s.cueLists.push({ id: 'L', name: 'Show', end: 'stop', cues: [
    { id: 'c1', name: 'Intro', values: { D: { intensity: 0.5 } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'c2', name: 'Bang', values: { D: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' }, pyro: [{ fixture: 'N', jack: 1 }] },
    { id: 'c3', name: 'Finale', values: { D: { intensity: 0.2 } }, fade: 0, advance: { mode: 'manual' }, pyro: [{ fixture: 'N', jack: 1 }] },
  ] } as any);
  app.currentList = 'L'; app.checkpoint();
  app.armMachines(true);
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(F); app.tick(); } };
  const secs = (x: number) => tick(Math.round((x * 1000) / F));
  const fired = (j: number) => wire.filter((f) => f.d[FIRE_CH + j - 1] === FIRE_ON);
  const said = () => app.engine.pyro.log.map((x: any) => `${x.key}:${x.ok ? 'fired' : x.why}`);
  tick();
  return { app, wire, link, tick, secs, fired, said };
}

describe('PZ-2: once a jack a run across a thread / page hand-over', () => {
  it('the thread fired J1 on c2, then broke: the page fires c3 (J1 too) as "again", nothing on the wire', async () => {
    const h = await pyroApp();
    // (while the thread sends, the page's socket holds no claim: its engine skips "link")
    h.link.pyroOk = false;
    h.app.go('L'); h.secs(2); h.app.go('L'); h.secs(0.5);
    expect(h.said()).toEqual(['cue:L:c2:link']);
    // the thread's word: J1 went out from there
    h.app.pyro.onThread(true, [{ n: 1, key: 'cue:L:c2', fixture: 'N', jack: 1, at: h.app.engine.now(), ok: true }]);
    // the thread breaks, the page sends now and gets the claim
    h.link.pyroOk = true; h.secs(2);
    const before = h.fired(1).length;
    h.app.go('L'); h.secs(1);
    expect(h.fired(1).length - before).toBe(0);
    expect(h.said().at(-1)).toBe('cue:L:c3:again');
  });
  it('the thread takes over from the page: the jacks the page fired go to it, once', async () => {
    const h = await pyroApp();
    h.app.go('L'); h.secs(2); h.app.go('L'); h.secs(0.5);
    expect(h.said()).toEqual(['cue:L:c2:fired']);
    const sent: unknown[] = [];
    const th = h.app.thread as any;
    th.pyroSpent = (s: unknown) => sent.push(s);
    Object.defineProperty(th, 'pyroSends', { get: () => true, configurable: true });
    h.tick(3);
    expect(sent).toEqual([[['N:1', 'list:L']]]);
  });
});

describe('PZ-7: no Web Locks: Link\'s claim is the guard', () => {
  it('nothing is this window\'s before it asks; it fires only while Link says the universe is ours', async () => {
    expect(typeof (navigator as any).locks?.request).not.toBe('function');
    const h = await pyroApp();
    expect(h.app.pyro.mine).toBe(false);                               // (no lock to hold, none held)
    expect((h.app.pyro as any).asks).toBe(true);                       // (armed with a node: it asks Link)
    h.link.pyroOk = false;                                             // (Link: another window has it)
    h.app.go('L'); h.secs(2); h.app.go('L'); h.secs(0.5);
    expect(h.fired(1).length).toBe(0);
    expect(h.said()).toEqual(['cue:L:c2:link']);
    expect(h.app.engine.pyro.gate.link).toBe(false);
  });
  it('disarmed, it stops asking a moment later (as long as a lock would be kept)', async () => {
    const h = await pyroApp();
    h.app.armMachines(false); h.secs(1);
    expect((h.app.pyro as any).asks).toBe(true);
    h.secs(3);
    expect((h.app.pyro as any).asks).toBe(false);
  });
});

describe('PZ-8: a followed MIDI clock gone quiet takes the safety down', () => {
  it('no tick for CLOCK_QUIET_S: safety and key 0 (the song waits); ticks again: up, and the next moment fires', async () => {
    const h = await pyroApp({ toFake: ['setTimeout', 'setInterval', 'performance', 'Date'] });
    const { MIDI_CLOCK } = await import('./store/kept');
    MIDI_CLOCK.set(true);
    onTestFinished(() => { MIDI_CLOCK.set(false); });
    h.app.show.timeline = { name: 'Song', duration: 60, bpm: 120, offset: 0, items: [{ id: 'p0', at: 6, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N', jack: 3 }] } }, { id: 'p1', at: 7.5, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N', jack: 2 }] } }] } as any;
    h.app.checkpoint();
    const P = h.app.timeline;
    h.app.clockIn(0xfa, performance.now()); await settle(30);
    const per = 500 / 24;                                              // (120 BPM)
    const ticks = (s: number) => { const n = Math.round((s * 1000) / per); for (let i = 0; i < n; i++) { vi.advanceTimersByTime(per); h.app.clockIn(0xf8, performance.now()); h.app.tick(); } };
    ticks(6.5);                                                        // (the safety up from 4.5 s, J3 at 6 s)
    expect(h.said()).toEqual(['song:p0:fired']);
    expect(P.followed).toBe(true);
    expect(h.wire.at(-1)!.d.slice(0, 2)).toEqual([178, 90]);
    // the cable pulled: no tick, no Stop
    const quietFrom = performance.now();
    for (let i = 0; i < 40; i++) { vi.advanceTimersByTime(F); h.app.tick(); }
    const down = h.wire.find((f) => f.t > quietFrom && f.d[0] === 0)!;
    expect(down).toBeTruthy();
    expect(down.t - quietFrom).toBeLessThanOrEqual(CLOCK_QUIET_S * 1000 + 2 * F);
    expect(down.t - quietFrom).toBeGreaterThanOrEqual(CLOCK_QUIET_S * 1000 - F);
    expect(h.wire.at(-1)!.d.slice(0, 2)).toEqual([0, 0]);
    expect(P.playing).toBe(true);                                      // (the song waits, it isn't stopped)
    // the clock back: up again (the short lead: it was valid a moment ago), and J2 at 7.5 s fires
    ticks(2);
    expect(h.wire.some((f) => f.t > down.t && f.d[0] === 178)).toBe(true);
    expect(h.fired(2).length).toBeGreaterThan(0);
    expect(h.said()).toContain('song:p1:fired');
    P.pause();
  });
});
