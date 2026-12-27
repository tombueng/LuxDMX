// @vitest-environment happy-dom
// The fog limit on the wire (R41-5): every source of fog, a look, a cue, a fog timer, an effect, a
// button, the timeline, counts in one budget per machine, and the fog channel goes to 0 when it's
// used up; Live says so.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { Engine, OUT_FPS } from './engine/engine';
import { emptyShow } from './model/format';
import type { Show } from './model/types';

afterEach(() => { vi.useRealTimers(); });

function rig(values: Record<string, Record<string, number>>, fixtures: [string, string][] = [['fg', 'gen-fog']]) {
  const show: Show = { ...emptyShow(),
    fixtures: fixtures.map(([id, typeId], i) => ({ id, name: id, typeId, mode: '', universe: 0, address: i * 4 + 1, x: 0, y: 0 })) as Show['fixtures'],
    cueLists: [{ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'q', name: 'Smoke', values, fade: 0, advance: { mode: 'manual' } }] }] as Show['cueLists'] };
  let t = 0;
  const e = new Engine(() => show, () => t);
  e.go('L');
  return { e, show, at: (s: number) => { t = s; return e.tick().frames.get(0)!; } };
}
// seconds the fog channel (address `ch`) was above 0, sampled at 10 frames a second over [from, to)
function fogSecs(r: ReturnType<typeof rig>, from: number, to: number, ch = 0) {
  let n = 0;
  for (let t = from; t < to; t += 0.1) if (r.at(t)[ch] > 0) n++;
  return n / 10;
}

describe('R41-5 the fog limit counts every source, on the wire', () => {
  it('a look with fog: 30 s in any 5 min, then 0 (it ran at 255 for ever)', () => {
    const r = rig({ fg: { fog: 1 } });
    expect(r.at(0)[0]).toBe(255);
    const first = fogSecs(r, 0, 300);
    expect(first).toBeGreaterThanOrEqual(29.5);
    expect(first).toBeLessThanOrEqual(30.2);
    expect(r.e.fogHeld.has('fg')).toBe(true);
    // as the first fog leaves the window there's some again: never more than 30 s in any 300
    const all: number[] = [];
    for (let t = 300; t < 1500; t += 0.1) all.push(r.at(t)[0] > 0 ? 1 : 0);
    for (let k = 0; k + 3000 <= all.length; k += 100) expect(all.slice(k, k + 3000).reduce((a, b) => a + b, 0) / 10).toBeLessThanOrEqual(30.5);
    expect(all.some((v) => v)).toBe(true);                     // and it does fog again
  });
  it('time skipped with the fog on counts (10 minutes later it is held)', () => {
    const r = rig({ fg: { fog: 1 } });
    r.at(0); r.at(0.025);
    expect(r.at(600)[0]).toBe(0);
  });
  it('a custom limit (60 s in 10 min); no limit lets it run', () => {
    const r = rig({ fg: { fog: 1 } });
    r.show.settings.fogDuty = { on: 60, per: 600 };
    expect(fogSecs(r, 0, 120)).toBeGreaterThanOrEqual(59.5);
    expect(fogSecs(r, 120, 300)).toBe(0);
    const free = rig({ fg: { fog: 1 } });
    free.show.settings.fogDuty = { on: 0, per: 300 };
    expect(fogSecs(free, 0, 120)).toBeGreaterThanOrEqual(119.9);
  });
  it('per machine; a hazer is not counted', () => {
    const r = rig({ fg: { fog: 1 }, fg2: { fog: 1 }, hz: { haze: 1, fan: 1 } }, [['fg', 'gen-fog'], ['fg2', 'gen-fog'], ['hz', 'gen-hazer']]);
    for (let t = 0; t < 60; t += 1 / OUT_FPS) r.at(t);
    const f = r.at(60);
    expect([f[0], f[4]]).toEqual([0, 0]);
    expect(f[8]).toBe(255);                                    // the hazer hazes on
  });
  it('a clock that goes back starts afresh', () => {
    const r = rig({ fg: { fog: 1 } });
    fogSecs(r, 100, 140);
    expect(r.at(141)[0]).toBe(0);
    expect(r.at(10)[0]).toBe(255);
  });
});

describe('R41-5 in the app: a look and a button share the budget, Live says so', () => {
  it('a recorded Smoke look left up is held after 30 s; the Fog button then holds back; the chip and a toast say so', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { app, sent, tick } = await freshApp();
    smallShow(app);
    const toast = vi.spyOn((await import('./ui/ui.svelte')).ui, 'toast');
    app.show.cueLists[0].cues.push({ id: 'smoke', name: 'Smoke', values: { fg: { fog: 1 } }, fade: 0, advance: { mode: 'manual' } });
    app.markDirty(0);
    app.engine.jumpTo('L', app.show.cueLists[0].cues.length - 1, 0); tick();
    const fog = () => sent.filter((s) => s.uni === 0).at(-1)!.data[2];
    expect(fog()).toBe(255);
    for (let i = 0; i < 40; i++) { vi.advanceTimersByTime(1000); tick(); }
    expect(fog()).toBe(0);
    expect(app.fogCapped).toBe(1);
    expect(toast.mock.calls.some(([m]) => /Fog held back: 30 s in 5 min is its limit, whatever asks for it/.test(String(m)))).toBe(true);
    // the look goes: the chip goes too, and the button finds the share used up
    app.engine.jumpTo('L', 0, 0); tick();
    expect(app.fogCapped).toBe(0);
    vi.advanceTimersByTime(4000); tick();
    const w = { id: 'fogb', type: 'fog', fixtures: ['fg'], level: 1, burst: 3, max: 10 } as const;
    app.fireWidget(w, true); tick();
    expect(app.live.fg?.fog ?? 0).toBe(0);
    expect(toast.mock.calls.some(([m]) => /Fog holds back: 30 s in 5 min/.test(String(m)))).toBe(true);
  });
  it('a skipped 10 minutes with the look up: 0 on the wire (it was 255 after 600 s)', async () => {
    const { app, sent, tick } = await freshApp();
    smallShow(app);
    app.show.cueLists[0].cues.push({ id: 'smoke', name: 'Smoke', values: { fg: { fog: 1 } }, fade: 0, advance: { mode: 'manual' } });
    app.markDirty(0);
    app.engine.jumpTo('L', app.show.cueLists[0].cues.length - 1, 0); tick(2);
    expect(sent.filter((s) => s.uni === 0).at(-1)!.data[2]).toBe(255);
    app.skipClock(600); tick(3);
    expect(sent.filter((s) => s.uni === 0).at(-1)!.data[2]).toBe(0);
  });
});
