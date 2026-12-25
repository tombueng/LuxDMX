// @vitest-environment happy-dom
// Round 35, batch B (the weekly mobile DJ): a hazer runs at a level all night with its own limit
// (R35-5), the autopilot as one control and on the phone through the generic specials (R35-4), the
// input lag measured (R35-9).
import { afterEach, describe, it, expect, vi } from 'vitest';
import { freshApp as fresh, real, settle, type App } from './app.harness';
import { buskingPage } from './content/busking';
import { widgetFace } from './ui/widgetFace';
import { parseShow, serializeShow } from './model/format';
import { HAZE_LEVEL, HAZE_MAX, hazeLevelOf, hazeMaxOf } from './model/haze';
import { Load, LAG_SLOW } from './perf/load.svelte';

afterEach(() => { vi.useRealTimers(); });
async function freshApp(opts?: Parameters<typeof fresh>[0]) {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
  const r = await fresh(opts);
  return { ...r, tick: (n = 1) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(25); r.app.tick(); } } };
}
// two dimmers at 1 and 2, a hazer (haze + fan) at 3 and 4, a fog machine at 5; four looks, calm to big
function djShow(app: App) {
  app.show.fixtures.push(
    { id: 'p1', name: 'P1', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.2, y: 0.2 },
    { id: 'p2', name: 'P2', typeId: 'gen-dimmer', mode: '', universe: 0, address: 2, x: 0.4, y: 0.2 },
    { id: 'hz', name: 'Hazer', typeId: 'gen-hazer', mode: '', universe: 0, address: 3, x: 0.6, y: 0.2 },
    { id: 'fg', name: 'Fog', typeId: 'gen-fog', mode: '', universe: 0, address: 5, x: 0.8, y: 0.2 },
  );
  const c = (id: string, name: string, lv: number, energy: string) => ({ id, name, values: { p1: { intensity: lv }, p2: { intensity: lv } }, fade: 0, advance: { mode: 'manual' }, energy });
  app.show.cueLists.push({ id: 'L', name: 'Looks', end: 'loop', cues: [c('a', 'Dinner', 0.2, 'calm'), c('b', 'Warm', 0.4, 'calm'), c('c', 'Groove', 0.7, 'medium'), c('d', 'Peak', 1, 'big')] } as any);
  app.checkpoint();
}
const wire = (sent: { uni: number; data: number[] }[]) => sent.filter((s) => s.uni === 0).at(-1)!.data;

describe('R35-5 haze for the night', () => {
  it('the level and the limit: defaults, kept within the limit, mended', () => {
    expect(hazeLevelOf(undefined)).toBe(HAZE_LEVEL);
    expect(hazeMaxOf(undefined)).toBe(HAZE_MAX);
    expect(hazeLevelOf({ level: 0.9 })).toBe(HAZE_MAX);              // (never past the limit)
    expect(hazeLevelOf({ level: 0.9, max: 1 })).toBe(0.9);
    expect(hazeMaxOf({ max: 0 })).toBe(HAZE_MAX);                    // (a limit of nothing reads as the default)
    const s = parseShow(JSON.stringify({ format: 'luxdmx-show', formatVersion: '1.11.0', minReaderVersion: '1.0.0', requiredFeatures: [], fixtures: [], cueLists: [], settings: { bpm: 120, haze: { level: 7, max: 0.3 }, autopilot: 'yes' } }));
    expect(s.settings.haze).toEqual({ max: 0.3 });
    expect(s.settings.autopilot).toBeUndefined();
  });

  it('Haze on its own, the first thing after opening, goes out (it ends the quiet of a fresh start)', async () => {
    const { app, sent, tick } = await freshApp();
    djShow(app);
    tick(2);
    expect(app.quiet).toBe(true);
    const before = sent.length;
    app.setHaze(true); tick(2);
    expect(app.quiet).toBe(false);
    expect(sent.length).toBeGreaterThan(before);
    expect(wire(sent).slice(2, 4)).toEqual([64, 128]);
  });

  it('Haze on runs the hazer at its level, the fog machine stays off; Blackout pauses it, Release all ends it; on the wire', async () => {
    const { app, sent, tick } = await freshApp();
    djShow(app);
    expect(app.hazers).toEqual(['hz']);
    app.go('L'); tick(2);
    expect(wire(sent).slice(2, 5)).toEqual([0, 0, 0]);
    expect(app.setHaze(true)).toMatch(/Haze at 25 %, all night/);
    tick(2);
    // haze 25 % = 64, its fan at half = 128, the fog machine untouched
    expect(wire(sent).slice(2, 5)).toEqual([64, 128, 0]);
    expect(app.hazing).toEqual([]);                                   // (not "Fog on · Stop": it's the Haze button's)
    app.setHazeLevel(0.1); tick(2);
    expect(wire(sent)[2]).toBe(26);
    app.setHazeLevel(1); tick(2);                                     // (the fader's top is the limit)
    expect(app.hazeLevel).toBe(HAZE_MAX);
    expect(wire(sent)[2]).toBe(153);
    app.blackout = true; tick(2);
    expect(wire(sent).slice(2, 4)).toEqual([0, 0]);
    expect(app.hazeOn).toBe(true);                                    // (paused, not off)
    app.blackout = false; tick(2);
    expect(wire(sent)[2]).toBe(153);
    app.releaseAll(); tick(2);
    expect(app.hazeOn).toBe(false);
    expect(wire(sent).slice(2, 4)).toEqual([0, 0]);
  });

  it('the level is kept with the show and makes no undo step; Haze on is not saved in the show', async () => {
    const { app, tick } = await freshApp();
    djShow(app);
    tick(2);
    const steps = app.history.undoDepth;
    app.setHazeLevel(0.4); tick(1);
    vi.advanceTimersByTime(400);
    expect(app.history.undoDepth).toBe(steps);
    expect(JSON.parse(app.lastSnap).settings.haze).toEqual({ level: 0.4 });
    app.setHaze(true);
    expect(JSON.parse(serializeShow(app.show)).settings.haze).toEqual({ level: 0.4 });
  });

  it('a hazer is not counted by the fog limit; a fog machine still is; a held hazer goes no thicker than the limit', async () => {
    const { app, tick } = await freshApp();
    djShow(app);
    app.show.settings.fogDuty = { on: 5, per: 300 };
    const hold = { id: 'h', type: 'fog', fixtures: ['hz'], level: 1, burst: 3, max: 10 } as any;
    app.fireWidget(hold, true); tick(1);
    expect(app.live.hz).toEqual({ haze: HAZE_MAX });
    vi.advanceTimersByTime(9000); tick(1);
    app.fireWidget(hold, false); tick(1);
    // ten seconds of a hazer later, a fog machine still has its whole 5 s
    const fog = { id: 'f', type: 'fog', fixtures: ['fg'], level: 1, burst: 3, max: 10 } as any;
    app.fireWidget(fog, true); tick(1);
    expect(app.fogUntil.f - performance.now()).toBeGreaterThan(4500);
    app.fireWidget(fog, false);
    // the Drop's burst fogs the fog machine, not the hazer
    const drop = { id: 'drop', type: 'special', do: 'drop', label: 'Drop' } as any;
    app.fireWidget(drop, true); tick(1);
    expect(Object.keys(app.holds.get('drop:fog') ?? {})).toEqual(['fg']);   // (not the hazer: it has its level)
    app.fireWidget(drop, false);
  });

  it('the Haze button and fader on a page (and on the phone: the same widget, the same face)', async () => {
    const { app, tick } = await freshApp();
    djShow(app);
    const w = buskingPage(app.show).widgets;
    const btn = w.find((x) => x.type === 'special' && x.do === 'haze')!, fader = w.find((x) => x.type === 'fader' && x.target === 'haze')!;
    expect(widgetFace(real(app), btn)).toMatchObject({ label: 'Haze', glyph: 'fog', on: false, sub: 'off · 25 %' });
    app.fireWidget(btn, true); app.fireWidget(btn, false); tick(1);
    expect(app.hazeOn).toBe(true);
    expect(widgetFace(real(app), btn)).toMatchObject({ on: true, sub: 'on · 25 %' });
    app.setFader(fader, 0.5); tick(1);
    expect(app.hazeLevel).toBe(0.3);
    expect(widgetFace(real(app), fader).fader).toEqual({ v: 0.5, text: '30%' });
    // a page locked for the show: the level is out of reach, the button isn't
    app.show.pages = [{ id: 'pg', name: 'P', widgets: [btn, fader], locked: true }]; app.view = 'live';
    expect(app.lockedOut(fader)).toBe(true);
    expect(app.lockedOut(btn)).toBe(false);
  });

  it('a reload keeps it hazing; a cold start leaves it off', async () => {
    const r = await freshApp();
    djShow(r.app);
    r.app.setHaze(true); r.tick(2);
    r.app.savePlayback(performance.now() + 1e6);
    await settle(20);
    expect(JSON.parse(sessionStorage.getItem('luxdmx.seq.playing') ?? '{}').data?.haze).toBe(1);
    const again = await freshApp({ keepStorage: true });
    await settle(20);
    expect(again.app.hazeOn).toBe(true);
  });
});

describe('R35-4 the autopilot', () => {
  it('one tap: the first look now, Auto GO every 4 bars by the music, said; off leaves the look', async () => {
    const { app, tick } = await freshApp();
    djShow(app);
    expect(app.autopilot).toBe(false);
    const said = await app.setAutopilot(true, false);
    expect(said).toMatch(/^Autopilot on: a new look every 4 bars, on its own tempo \(120 BPM/);
    tick(2);
    expect(app.autoGo).toBe(4);
    expect(app.autoEnergy).toBe(true);
    expect(app.status.L.running).toBe(true);
    expect(await app.setAutopilot(false)).toMatch(/Autopilot off/);
    expect(app.autoGo).toBe(0);
    expect(app.status.L.running).toBe(true);
  });

  it('calm and party pick the looks by their energy and the pace, over whatever the music does', async () => {
    const { app, tick } = await freshApp();
    djShow(app);
    await app.setAutopilot(true, false); tick(1);
    app.setMood('calm');
    expect(app.autoEvery).toBe(8);
    expect(app.autoWant).toBe('calm');
    app.setMood('big');
    expect(app.autoEvery).toBe(2);
    expect(app.autoWant).toBe('big');
    app.setMood('steady');
    expect(app.autoWant).toBeUndefined();
    expect(app.autoEvery).toBe(4);
    // round on the phone: by the music, calm, party, by the music
    app.setMood('music');
    expect(app.nextMood()).toMatch(/calm/); expect(app.nextMood()).toMatch(/party/); expect(app.nextMood()).toMatch(/by the music/);
    // a party step goes to the big look
    app.setMood('big');
    (app as any).autoStep(app.show.cueLists[0], app.autoWant); tick(1);
    expect(app.status.L.cue).toBe('d');
  });

  it('the Autopilot and Energy tiles of a DJ show, as the phone gets them: a tap each, the face says it', async () => {
    const { app, tick } = await freshApp();
    djShow(app);
    app.show.settings.autopilot = true;
    const w = buskingPage(app.show).widgets, ap = w.find((x) => x.type === 'special' && x.do === 'autopilot')!, en = w.find((x) => x.type === 'special' && x.do === 'energy')!;
    expect(widgetFace(real(app), ap)).toMatchObject({ label: 'Autopilot', glyph: 'loop', on: false, holds: false, sub: 'off · tap to start', wide: true });
    // (the phone's "tap": down and up, as the remote host does it)
    app.fireWidget(ap, true); app.fireWidget(ap, false);
    await vi.waitFor(() => expect(app.autopilot).toBe(true));
    tick(1);
    expect(widgetFace(real(app), ap)).toMatchObject({ on: true, sub: 'every 4 bars · 120 BPM' });
    expect(widgetFace(real(app), en).sub).toBe('by the music');
    app.fireWidget(en, true);
    expect(widgetFace(real(app), en).sub).toBe('calm');
    expect(widgetFace(real(app), ap).sub).toBe('every 8 bars · 120 BPM');
  });

  it("never by itself: a DJ show opens with it off; a play or a single look has none", async () => {
    const { app } = await freshApp();
    djShow(app);
    expect(app.autoGo).toBe(0);
    app.show.cueLists[0].cues.splice(1);
    expect(await app.setAutopilot(true, false)).toMatch(/needs two looks/);
    expect(app.autopilot).toBe(false);
  });
});

describe('R35-9 input lag', () => {
  it('the typical press of the last minute and the slowest; slow from 100 ms with a few presses', () => {
    const l = new Load();
    l.lagged(20, 0); l.lagged(30, 100);
    expect(l.slowInput).toBe(false);
    l.lagged(180, 200); l.lagged(240, 300); l.lagged(350, 400);
    expect(l.lagCount).toBe(5);
    expect(l.lag).toBe(240);
    expect(l.lagWorst).toBe(350);
    expect(l.slowInput).toBe(l.lag >= LAG_SLOW);
    // a minute later only the new ones count
    l.lagged(16, 70_000);
    expect(l.lagCount).toBe(1);
    expect(l.slowInput).toBe(false);
  });
});
