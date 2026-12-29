// @vitest-environment happy-dom
// Pyro in the app (model/pyro.ts, engine/pyro.ts, app/pyro.svelte.ts), the page's own engine sending
// (the output thread's path is the same engine code; e2e/pyro.spec.ts runs it for real): the
// protocol on the wire frame by frame, which cues fire and when, and every way that must never fire.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp as fresh, type App } from './app.harness';
import { FIRE_CH, FIRE_ON, KEY_ON, LEAD_S, PULSE_S, SAFETY_ON } from './model/pyro';

afterEach(() => { vi.useRealTimers(); });
const F = 25;                                  // ms a frame
type Frame = { t: number; d: number[] };

async function pyroApp(opts: { pyroFirst?: boolean; armed?: boolean } = {}) {
  vi.useFakeTimers({ toFake: ['performance'] });
  const r = await fresh();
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
    ...(opts.pyroFirst ? [] : [{ id: 'c1', name: 'Intro', values: { D: { intensity: 0.5 } }, fade: 0, advance: { mode: 'manual' } }]),
    { id: 'c2', name: 'Bang', values: { D: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' }, pyro: [{ fixture: 'N', jack: 1 }] },
    { id: 'c3', name: 'Finale', values: { D: { intensity: 0.2 } }, fade: 0, advance: { mode: 'manual' }, pyro: [{ fixture: 'N', jack: 2 }, { fixture: 'N', jack: 3 }] },
  ] } as any);
  app.currentList = 'L'; app.checkpoint();
  if (opts.armed !== false) app.armMachines(true);
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(F); app.tick(); } };
  const secs = (x: number) => tick(Math.round((x * 1000) / F));
  const last = () => wire[wire.length - 1]?.d ?? [];
  // the frames a jack was at 255 in, and when the first one went
  const fired = (j: number) => wire.filter((f) => f.d[FIRE_CH + j - 1] === FIRE_ON);
  // (one frame first: armed, the window asks Link for the pyro universes in its frame; no Web Locks
  // here, so nothing counts as this window's before that, PZ-7)
  tick();
  return { app, wire, link, tick, secs, last, fired };
}
const anyFire = (wire: Frame[]) => wire.some((f) => f.d.slice(FIRE_CH).some((v) => v > 0));

describe('the protocol on the wire, frame by frame', () => {
  it('GO: the safety and the key from the next frame on, then J1 for PULSE_S on the GO that plays it', async () => {
    const h = await pyroApp();
    h.secs(1);
    expect(h.wire.every((f) => f.d.every((v) => v === 0))).toBe(true);       // (before: all 0, every frame)
    h.app.go('L'); h.tick(2);                                               // (the first frame after a fresh start: the output wakes)
    expect(h.last()[0]).toBe(SAFETY_ON); expect(h.last()[1]).toBe(KEY_ON);
    expect(h.last().slice(FIRE_CH).every((v: number) => v === 0)).toBe(true);
    h.secs(2);
    const goAt = performance.now();
    h.app.go('L'); h.secs(1);
    const j1 = h.fired(1);
    expect(j1.length).toBeGreaterThanOrEqual(Math.round((PULSE_S * 1000) / F) - 1);   // (8 frames at 40 fps)
    expect(j1[0].t - goAt).toBeLessThanOrEqual(F);                           // (on the GO, ± a frame)
    expect(j1.at(-1)!.t - j1[0].t).toBeGreaterThanOrEqual(100 - F);
    expect(h.last()[FIRE_CH]).toBe(0);                                      // (and down again)
    h.app.go('L'); h.secs(1);
    expect(h.fired(2).length).toBeGreaterThan(3); expect(h.fired(3).length).toBeGreaterThan(3);
    expect(h.fired(4).length).toBe(0);
  });
  it('steady: a frame to the node every tick, not only on a change', async () => {
    const h = await pyroApp();
    h.app.go('L'); h.tick(); const n = h.wire.length;
    h.secs(1);
    expect(h.wire.length - n).toBeGreaterThanOrEqual(39);
  });
  it('the list stops (its last pyro done, or Release): the safety down', async () => {
    const h = await pyroApp();
    h.app.go('L'); h.secs(2); h.app.go('L'); h.secs(2); h.app.go('L'); h.secs(1);
    expect(h.last()[0]).toBe(0);                                            // (no pyro to come: closed after the pulse)
    const g = await pyroApp();
    g.app.go('L'); g.secs(1); g.app.release('L'); g.tick();
    expect(g.last()[0]).toBe(0); expect(g.last()[1]).toBe(0);
  });
});

describe('which cues fire, the same every time', () => {
  const run = async () => {
    const h = await pyroApp();
    h.app.go('L'); h.secs(0.5); h.app.go('L'); h.secs(2); h.app.go('L'); h.secs(1);
    return { j1: h.fired(1).length, j2: h.fired(2).length, log: h.app.engine.pyro.log.map((r: any) => `${r.key}:${r.jack}:${r.ok ? 'fired' : r.why}`) };
  };
  it('a GO too soon after the safety went up: that cue is skipped ("early"), the next one fires', async () => {
    const a = await run(), b = await run();
    expect(a).toEqual(b);
    expect(a.j1).toBe(0); expect(a.j2).toBeGreaterThan(0);
    expect(a.log).toEqual(['cue:L:c2:1:early', 'cue:L:c3:2:fired', 'cue:L:c3:3:fired']);
  });
  it('pyro on the first cue: the GO that starts the list can\'t fire it', async () => {
    const h = await pyroApp({ pyroFirst: true });
    h.app.go('L'); h.secs(1);
    expect(h.fired(1).length).toBe(0);
    expect(h.app.engine.pyro.log.map((r: any) => r.why)).toEqual(['early']);
  });
});

describe('never fires', () => {
  it('not armed: no safety at all; arming later fires nothing by itself', async () => {
    const h = await pyroApp({ armed: false });
    h.app.go('L'); h.secs(2); h.app.go('L'); h.secs(1);
    expect(h.wire.every((f) => f.d[0] === 0)).toBe(true); expect(anyFire(h.wire)).toBe(false);
    expect(h.app.engine.pyro.log[0].why).toBe('disarmed');
    h.app.armMachines(true); h.secs(3);
    expect(anyFire(h.wire)).toBe(false);
  });
  it('blind: nothing (the frozen look has every node at 0), and going live again fires nothing', async () => {
    const h = await pyroApp();
    h.app.go('L'); h.secs(2);
    h.app.setOutput('blind'); h.tick();
    expect(h.last()[0]).toBe(0);
    h.app.go('L'); h.secs(1);                                               // (and Blind disarms)
    expect(anyFire(h.wire)).toBe(false);
    h.app.setOutput('live'); h.secs(2);
    expect(anyFire(h.wire)).toBe(false);
  });
  it('blackout: the safety down in the next frame; a GO in it skipped; releasing it fires nothing', async () => {
    const h = await pyroApp();
    h.app.go('L'); h.secs(2);
    expect(h.last()[0]).toBe(SAFETY_ON);
    h.app.setBlackout(true); h.tick();
    expect(h.last()[0]).toBe(0); expect(h.last()[1]).toBe(0);
    h.app.engine.go('L'); h.secs(0.5);                                     // (the engine's GO: app.go would end the blackout)
    expect(anyFire(h.wire)).toBe(false);
    expect(h.app.engine.pyro.log.at(-1)).toMatchObject({ why: 'blackout' });
    h.app.setBlackout(false); h.secs(3);
    expect(anyFire(h.wire)).toBe(false);
    expect(h.last()[0]).toBe(SAFETY_ON);                                    // (up again: c3 is still to come)
  });
  it('disarmed: down in the next frame', async () => {
    const h = await pyroApp();
    h.app.go('L'); h.secs(2); h.app.armMachines(false); h.tick();
    expect(h.last()[0]).toBe(0);
  });
  it('Link gone: the safety down at once (nothing goes out to a node without Link)', async () => {
    const h = await pyroApp();
    h.app.go('L'); h.secs(2);
    h.link.state = 'connecting'; h.tick();
    expect(h.app.engine.pyro.safety).toBe(false);
    h.app.engine.go('L'); h.tick();
    expect(h.app.engine.pyro.log.at(-1)).toMatchObject({ why: 'link' });
  });
  it('the page going (pagehide): every node at 0, the windows shut', async () => {
    const h = await pyroApp();
    h.app.go('L'); h.secs(2);
    window.dispatchEvent(new Event('pagehide'));
    expect(h.last()[0]).toBe(0); expect(h.last()[1]).toBe(0);
    expect(h.app.engine.pyro.keys()).toEqual([]);
  });
  it('Auto GO, the autopilot, a fader, a page button, a jump, Back, a cue\'s action: no safety, nothing fired', async () => {
    const ways: [string, (app: App) => void][] = [
      ['auto GO', (app) => { app.engine.go('L', 'auto'); app.engine.go('L', 'auto'); }],
      ['fader start', (app) => app.playbackFader('L', 1)],
      ['page button (start)', (app) => app.engine.start('L')],
      ['jump', (app) => app.jump('L', 1)],
      ['cue action GO', (app) => app.engine.act({ do: 'go', list: 'L' })],
    ];
    for (const [name, way] of ways) {
      const h = await pyroApp();
      way(h.app); h.secs(2); way(h.app); h.secs(2);
      expect([name, h.wire.some((f) => f.d[0] > 0), anyFire(h.wire)]).toEqual([name, false, false]);
    }
    const b = await pyroApp();
    b.app.go('L'); b.secs(2); b.app.go('L'); b.secs(2);
    const n = b.fired(1).length;
    b.app.back('L'); b.secs(2);
    expect(b.fired(1).length).toBe(n);                                      // (Back onto it: no second shot)
  });
  it('a follow after a fader start doesn\'t fire either; after a GO it does', async () => {
    const mk = async () => { const h = await pyroApp(); h.app.show.cueLists[0].cues[0].advance = { mode: 'wait', time: 2 }; h.app.checkpoint(); return h; };
    const a = await mk(); a.app.playbackFader('L', 1); a.secs(3);
    expect(anyFire(a.wire)).toBe(false);
    const b = await mk(); b.app.go('L'); b.secs(3);
    expect(b.app.engine.pyro.log.map((r: any) => `${r.key}:${r.ok ? 'fired' : r.why}`)).toEqual(['cue:L:c2:fired']);
    expect(b.fired(1).length).toBeGreaterThan(0);
  });
});

describe('the song (Timeline)', () => {
  async function song(items: { at: number; jack: number }[]) {
    const h = await pyroApp();
    h.app.show.timeline = { duration: 60, items: items.map((x, i) => ({ id: `p${i}`, at: x.at, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N', jack: x.jack }] } })) };
    h.app.checkpoint();
    const play = async (fresh = true) => { await h.app.timeline.play(fresh); for (let i = 0; i < 50 && !h.app.timeline.playing; i++) await new Promise((r) => setTimeout(r, 5)); };
    return { ...h, play };
  }
  it('played from the top: the safety LEAD_S before the moment, the jack on it (± a frame)', async () => {
    const h = await song([{ at: 4, jack: 5 }]);
    const t0 = performance.now();
    await h.play(); h.secs(6);
    const up = h.wire.find((f) => f.d[0] === SAFETY_ON)!;
    expect((up.t - t0) / 1000).toBeLessThanOrEqual(4 - LEAD_S + 0.05);
    const j = h.fired(5);
    expect(j.length).toBeGreaterThan(3);
    expect(Math.abs((j[0].t - t0) / 1000 - 4)).toBeLessThanOrEqual(0.05);
  });
  it('pause: the safety down in the next frame; Play again a moment later (short gap): the next moment fires', async () => {
    const h = await song([{ at: 3, jack: 1 }, { at: 6.3, jack: 2 }]);
    await h.play(); h.secs(4);
    expect(h.fired(1).length).toBeGreaterThan(0);
    h.app.timeline.pause(); h.tick();
    expect(h.last()[0]).toBe(0);
    h.secs(2);
    await h.play(false); h.secs(4);                                         // (6.3 is 2.3 s on; under 10 s off: short lead)
    expect(h.fired(2).length).toBeGreaterThan(0);
  });
  it('a moment too soon after Play: skipped, said; never fired late', async () => {
    const h = await song([{ at: 1, jack: 1 }]);
    await h.play(); h.secs(3);
    expect(anyFire(h.wire)).toBe(false);
    expect(h.app.engine.pyro.log.map((r: any) => `${r.key}:${r.ok ? 'fired' : r.why}`)).toEqual(['song:p0:early']);
    expect(h.app.pyro.runs.song.shots[0]).toMatchObject({ state: 'skipped', why: 'early' });
  });
  it('a jump past a moment, a scrub over it, a resume after it: skipped ("jumped"), nothing fires', async () => {
    const h = await song([{ at: 5, jack: 1 }, { at: 20, jack: 2 }]);
    h.app.timeline.seek(6); await h.play(false); h.secs(3);
    expect(h.fired(1).length).toBe(0);
    expect(h.app.pyro.runs.song.shots[0]).toMatchObject({ state: 'skipped', why: 'jumped' });
    h.app.timeline.scrubStart(); h.app.timeline.scrub(2); h.app.timeline.scrub(12); h.app.timeline.scrubEnd?.(); h.secs(2);
    expect(anyFire(h.wire)).toBe(false);
    h.app.timeline.pause(); h.app.timeline.resumeAt(21, true); for (let i = 0; i < 50 && !h.app.timeline.playing; i++) await new Promise((r) => setTimeout(r, 5));
    h.secs(3);
    expect(anyFire(h.wire)).toBe(false);
  });
  it('the song stops: the safety down at once, the run kept with the show', async () => {
    const h = await song([{ at: 3, jack: 1 }, { at: 30, jack: 2 }]);
    await h.play(); h.secs(4);
    h.app.timeline.stop(); h.tick();
    expect(h.last()[0]).toBe(0);
    const runs = h.app.show.pyroRuns;
    expect(runs?.length).toBe(1);
    expect(runs[0].shots.map((s: any) => s.state)).toEqual(['fired', 'skipped']);
    expect(runs[0].shots[1].why).toBe('stopped');
  });
  it('a render engine (export, 3D preview) has its pyro off', async () => {
    const { ShowAt } = await import('./render/showAt');
    expect(typeof ShowAt).toBe('function');
    const h = await song([{ at: 1, jack: 1 }]);
    const src = (await import('node:fs')).readFileSync('src/render/showAt.ts', 'utf8');
    expect(src).not.toMatch(/pyro\.enabled\s*=\s*true/);
    expect(h.app.engine.pyro.enabled).toBe(true);
  });
});

describe('before and after', () => {
  it('a GO on a list with pyro: warned (not found over RDM yet, so its jacks can\'t be checked), never blocked', async () => {
    const h = await pyroApp();
    h.app.go('L'); h.tick(2);
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
    const run = h.app.pyro.runs['list:L'];
    expect(run.warnings.some((w: string) => /no RDM answer|wasn't found over RDM yet/.test(w))).toBe(true);
    expect(h.last()[0]).toBe(SAFETY_ON);
  });
  it('an old Link (before 1.6.1, 1.6.0 too) gets no pyro at all: said, no safety, every shot skipped "oldlink"', async () => {
    for (const v of ['1.4.0', '1.5.0', '1.6.0', '']) {
      const h = await pyroApp();
      h.link.version = v;
      const w = await h.app.pyro.warnBefore({ shots: [], name: 'x' } as any);
      expect(w.some((x: string) => x.startsWith('LuxDMX Link 1.6.1 needed for pyro'))).toBe(true);
      h.app.go('L'); h.secs(2); h.app.go('L'); h.secs(1);
      expect(h.wire.some((f) => f.d[0] > 0)).toBe(false); expect(anyFire(h.wire)).toBe(false);
      expect(h.app.engine.pyro.log.map((r: any) => r.why)).toEqual(['oldlink']);
    }
  });
  it('PF-1: a jack the node says already fired: warned before with what resets it; refused by the node, the report says why', async () => {
    const h = await pyroApp();
    // (J1 fired in an earlier run: the node keeps that until it's unplugged or restarted, firmware answers 2)
    const jacks = Array.from({ length: 24 }, (_, i) => (i === 0 ? 'fired' : 'ok'));
    h.app.pyro.health = () => ({ state: 'armed', jacks, from: 'status' });
    h.app.go('L'); h.tick(2);
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
    const run = h.app.pyro.runs['list:L'];
    expect(run.warnings).toContain('J1 of Front node already fired: unplug and plug it in again, or restart the node (disarming doesn\'t reset it)');
    expect(run.warnings.some((w: string) => /not "match ok"/.test(w))).toBe(false);
    expect(run.shots.find((s: any) => s.jack === 1).before).toBe('fired');
    // the run: the app sends J1 as asked (the node refuses it), J2 and J3 go off
    h.secs(2); h.app.go('L'); h.secs(1); h.app.go('L'); h.secs(1);
    expect(h.fired(1).length).toBeGreaterThan(0);
    jacks[1] = 'fired'; jacks[2] = 'fired';
    h.app.release('L'); h.tick(2);
    await new Promise((r) => setTimeout(r, 2800));                    // (the jacks asked 2.5 s after)
    const kept = h.app.show.pyroRuns.at(-1);
    expect(kept.shots.map((s: any) => [s.jack, s.went])).toEqual([[1, 'no'], [2, 'yes'], [3, 'yes']]);
    const { ui } = await import('./ui/ui.svelte');
    expect(ui.said).toContain('Pyro, Show: 1 of 3 shots didn\'t go off (3 sent, 2 went off). J1 of Front node had already fired before the run: the node refused it. Unplug and plug in again, or restart the node.');
  });
  it('a jack on two cues: warned before the run, and the editor says so', async () => {
    const h = await pyroApp();
    h.app.show.cueLists[0].cues[2].pyro = [{ fixture: 'N', jack: 1 }];
    h.app.checkpoint();
    const w = await h.app.pyro.warnBefore({ shots: [{ key: 'cue:L:c2', fixture: 'N', jack: 1, label: 'c2' }], name: 'x' } as any);
    expect(w.some((x: string) => /J1 of Front node is on 2 cues or moments .*fires once a run/.test(x))).toBe(true);
  });
});

describe('the review (PY-5..PY-12): late, twice, the song window, delay, skips said', () => {
  async function song(items: { at: number; jack: number }[]) {
    const h = await pyroApp();
    h.app.show.timeline = { duration: 60, items: items.map((x, i) => ({ id: `p${i}`, at: x.at, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N', jack: x.jack }] } })) };
    h.app.checkpoint();
    const play = async (fresh = true) => { await h.app.timeline.play(fresh); for (let i = 0; i < 50 && !h.app.timeline.playing; i++) await new Promise((r) => setTimeout(r, 5)); };
    return { ...h, play };
  }
  const said = (h: { app: App }) => h.app.engine.pyro.log.map((r: any) => `${r.key}:${r.ok ? 'fired' : r.why}`);
  it('PY-5: the page busy 170 ms over a song moment: skipped "late", nothing sent late', async () => {
    const h = await song([{ at: 4, jack: 5 }]);
    await h.play(); h.secs(3.95);
    vi.advanceTimersByTime(170);
    h.secs(1);
    expect(h.fired(5).length).toBe(0);
    expect(said(h)).toEqual(['song:p0:late']);
    expect(h.app.pyro.runs.song.shots[0]).toMatchObject({ state: 'skipped', why: 'late' });
  });
  it('PY-6: the page busy 600 ms over it: skipped, never "fired" with nothing on the wire', async () => {
    const h = await song([{ at: 4, jack: 6 }, { at: 30, jack: 7 }]);
    await h.play(); h.secs(3.9);
    vi.advanceTimersByTime(600);
    h.secs(1);
    expect(h.fired(6).length).toBe(0);
    expect(said(h)).toEqual(['song:p0:late']);
  });
  it('a shot is "fired" only when the frame with it went to Link: Link refusing frames, nothing counts', async () => {
    const h = await pyroApp();
    h.app.go('L'); h.secs(2);
    h.link.send = () => false;                                              // (nothing taken)
    h.app.go('L'); h.secs(1);
    expect(said(h)).toEqual(['cue:L:c2:late']);
  });
  it('PY-7: the same jack fires once a run (Back and GO under a song\'s safety): the second skipped "again"', async () => {
    const h = await song([{ at: 50, jack: 9 }]);
    await h.play(); h.secs(0.5);
    h.app.go('L'); h.secs(2); h.app.go('L'); h.secs(1);
    const first = h.fired(1).length;
    expect(first).toBeGreaterThan(3);
    h.app.back('L'); h.tick(); h.app.go('L'); h.secs(1);
    expect(h.fired(1).length).toBe(first);
    expect(said(h).filter((x: string) => x.startsWith('cue:L:c2'))).toEqual(['cue:L:c2:fired', 'cue:L:c2:again']);
  });
  it('PY-8: the song\'s safety goes down after its last pyro moment and the pulse, not at the song\'s end', async () => {
    const h = await song([{ at: 3, jack: 1 }]);
    await h.play(); h.secs(3.2);
    expect(h.last()[0]).toBe(SAFETY_ON);
    h.secs(0.5);
    expect(h.last()[0]).toBe(0); expect(h.last()[1]).toBe(0);
    h.secs(6); expect(h.wire.slice(-200).every((f) => f.d[0] === 0)).toBe(true);
    expect(h.app.timeline.playing).toBe(true);
  });
  it('PY-9: a cue\'s delay: its pyro at the GO plus the delay, the lead counted to then (even the first cue)', async () => {
    const h = await pyroApp();
    h.app.show.cueLists[0].cues[1].delay = 2; h.app.checkpoint();
    h.app.go('L'); h.secs(2);
    const goAt = performance.now();
    h.app.go('L'); h.secs(3);
    const j = h.fired(1);
    expect(Math.abs(j[0].t - goAt - 2000)).toBeLessThanOrEqual(F);
    const f = await pyroApp({ pyroFirst: true });
    f.app.show.cueLists[0].cues[0].delay = LEAD_S + 0.5; f.app.checkpoint();
    const at = performance.now();
    f.app.go('L'); f.secs(3);
    expect(f.fired(1).length).toBeGreaterThan(3);
    expect(Math.abs(f.fired(1)[0].t - at - (LEAD_S + 0.5) * 1000)).toBeLessThanOrEqual(F);
  });
  it('PY-10: GO bringing a list back from the top while it fades out: its first cue\'s shot said "early"', async () => {
    const h = await pyroApp({ pyroFirst: true });
    h.app.show.cueLists[0].end = 'release'; h.app.checkpoint();
    h.app.go('L'); h.secs(2); h.app.go('L'); h.secs(1); h.app.go('L'); h.tick();   // (past the last cue: it fades out)
    expect(h.app.engine.status('L').releasing).toBe(true);
    h.app.go('L'); h.secs(0.5);
    expect(said(h).filter((x: string) => x.startsWith('cue:L:c2')).at(-1)).toBe('cue:L:c2:early');
  });
  it('PY-12: a moment added while the song plays: its skip goes into the run and is said', async () => {
    const h = await song([{ at: 3, jack: 1 }]);
    await h.play(); h.secs(4);
    h.app.show.timeline.items.push({ id: 'late', at: 5, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N', jack: 2 }] } });
    h.app.checkpoint(); h.secs(2);
    expect(h.fired(2).length).toBe(0);
    expect(h.app.pyro.runs.song.shots.find((s: any) => s.key === 'song:late')).toMatchObject({ state: 'skipped', why: 'early' });
  });
  it('another window has the pyro (the lock is another tab\'s, or Link says so): no safety, nothing fires, said', async () => {
    const h = await pyroApp();
    h.link.claimOther = true; h.link.pyroOk = false;
    h.app.go('L'); h.secs(2); h.app.go('L'); h.secs(1);
    expect(h.wire.some((f) => f.d[0] > 0)).toBe(false); expect(anyFire(h.wire)).toBe(false);
    expect(said(h)).toEqual(['cue:L:c2:other']);
    const { ui } = await import('./ui/ui.svelte');
    expect(ui.said).toContain('another window is sending to the pyro nodes');
  });
});
