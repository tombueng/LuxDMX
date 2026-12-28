// @vitest-environment happy-dom
// What an evening broke (review 5): a light dark by its shutter, looks that follow a head set up
// anew, undo while a song plays, the master and Backspace, the handover's keys.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { zeroedFrames } from './output/safe';
import { LIGHT } from './engine/engine';
import { bestMode } from './model/library';
import { arrange, keepSongUp, songIndex, songsOf, type Timeline } from './model/timeline';
import type { FixtureType } from './model/types';

const head = (): FixtureType => ({ id: 'short-head', manufacturer: 'X', model: 'Short', source: 'custom', modes: [
  { name: '4 ch', channels: [{ name: 'Pan', attr: 'pan' }, { name: 'Tilt', attr: 'tilt' }, { name: 'Wheel', attr: 'colorWheel', ranges: [{ from: 0, to: 9, label: 'White', kind: 'slot', color: '#ffffff' }] },
    { name: 'Shutter', attr: 'shutter', ranges: [{ from: 0, to: 3, label: 'Closed', kind: 'closed' }, { from: 4, to: 7, label: 'Open', kind: 'open' }] }] },
  { name: '5 ch', channels: [{ name: 'Pan', attr: 'pan' }, { name: 'Tilt', attr: 'tilt' }, { name: 'Dimmer', attr: 'intensity' }] }] }) as unknown as FixtureType;

describe('a light with a shutter and no dimmer', () => {
  it('is dark with nothing playing, in Blackout and at master 0, and lights up in a look; also in Blackout while blind', async () => {
    const { app } = await freshApp(), { emptyShow } = await import('./model/format');
    const s = emptyShow('S'); s.fixtureTypes.push(head());
    s.fixtures.push({ id: 'h', name: 'H', typeId: 'short-head', mode: '4 ch', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    s.settings.strobeMax = 1;             // (not about the strobe limit: none, on purpose; 3 a second is every show's default, R45-2)
    app.replaceShow(s);
    const shutter = () => { app.frame(); return app.engine.tick().frames.get(0)![3]; };
    expect(app.caps('h').intensity).toBe(true);
    expect(shutter()).toBeLessThan(4);
    app.selected = ['h']; app.set({ intensity: 1 });
    expect(shutter()).toBeGreaterThanOrEqual(4);
    app.blackout = true; expect(shutter()).toBeLessThan(4); app.blackout = false;
    app.grandMaster = 0; expect(shutter()).toBeLessThan(4); app.grandMaster = 1;
    expect(shutter()).toBeGreaterThanOrEqual(4);
    // (the shutter set by hand, or by a scene from QLC+: Blackout closes it too)
    app.set({ raw: { 3: 6 } }); expect(shutter()).toBe(6);
    app.blackout = true; expect(shutter()).toBeLessThan(4); app.blackout = false;
    const held = new Map([[0, app.engine.tick().frames.get(0)!.slice()]]);
    expect(zeroedFrames(held, app.show.fixtures, () => app.modeOf('h'), (a) => LIGHT.has(a)).get(0)![3]).toBeLessThan(4);
    expect(zeroedFrames(held, app.show.fixtures, () => app.modeOf('h'), (a) => a === 'fog').get(0)![3]).toBeGreaterThanOrEqual(4);
  }, 60000);
  it('the mode to begin with is the one with a dimmer', () => { expect(bestMode(head()).name).toBe('5 ch'); });
});

describe('a head set up anew', () => {
  it("its looks follow: the app's aims are the new ones, a position set by hand stays, undone and turned again too", async () => {
    const { app } = await freshApp(), { buildDemo } = await import('./content/demo');
    app.replaceShow(buildDemo());
    const id = app.show.fixtures.find((f: { id: string }) => app.kinds[f.id] === 'mover').id;
    const first = app.aimsNow(), [stage] = first[id];
    const l = app.newList('Mine'), cue = (cid: string, values: object) => ({ id: cid, name: cid, values: { [id]: values }, fade: 0, advance: { mode: 'manual' } });
    l.cues.push(cue('a', { intensity: 1, ...stage }), cue('b', { intensity: 1, pan: 0.123, tilt: 0.456 }));
    const val = (i: number) => app.show.cueLists.find((x: { id: string }) => x.id === l.id).cues[i].values[id];
    const f = app.show.fixtures.find((x: { id: string }) => x.id === id);
    const rot = f.rot ? { ...f.rot } : undefined;
    f.rot = { yaw: (rot?.yaw ?? 0) + 137, pitch: rot?.pitch ?? 180, roll: rot?.roll ?? 0 };
    const second = app.aimsNow();
    expect(second[id][0]).not.toEqual(stage);
    expect(app.reaim([first])).toBeGreaterThan(0);
    expect(val(0)).toMatchObject(second[id][0]); expect(val(1)).toMatchObject({ pan: 0.123, tilt: 0.456 });
    if (rot) f.rot = rot; else delete f.rot;
    app.reaim([first, second]);
    expect(val(0)).toMatchObject(stage);
  }, 60000);
});

describe('undo while a song plays', () => {
  const song = (name: string, n = 0) => ({ name, duration: 60, bpm: 120, items: Array.from({ length: n }, (_, i) => ({ id: `${name}${i}`, at: i, do: { do: 'section', name: 'x' } })) }) as unknown as Timeline;
  it('the song that is up stays up, the other one is changed back where it is', () => {
    const now = {} as never as Parameters<typeof arrange>[0], back = {} as typeof now;
    arrange(now, [song('A'), song('B'), song('C', 3)], 0);
    arrange(back, [song('A'), song('B'), song('C')], 2);
    expect(keepSongUp(now, back)).toBe(true);
    expect(songIndex(back)).toBe(0); expect(back.timeline!.name).toBe('A'); expect(songsOf(back)[2].items).toHaveLength(0);
    expect(keepSongUp(now, back)).toBe(false);
  });
  it('a song taken out or moved in between: found again by what it is', () => {
    const now = {} as never as Parameters<typeof arrange>[0], back = {} as typeof now;
    arrange(now, [song('B'), song('C')], 0);
    arrange(back, [song('A'), song('B'), song('C')], 0);
    expect(keepSongUp(now, back)).toBe(true);
    expect(back.timeline!.name).toBe('B');
  });
});

describe('the master and Backspace', () => {
  it('only the master moved since the last press: it comes back, the look stays', async () => {
    const { app } = await freshApp(), { buildDemo } = await import('./content/demo');
    app.replaceShow(buildDemo());
    const l = app.show.cueLists.find((x: { cues: unknown[] }) => x.cues.length > 2);
    app.jump(l.id, 0); await Promise.resolve();
    app.jump(l.id, 1); await Promise.resolve();
    app.grandMaster = 0.3; app.putBack();
    await new Promise((r) => setTimeout(r, 1200)); app.frame();             // (the back time, 1 s since R36-2)
    expect(app.engine.status(l.id).cue).toBe(l.cues[1].id);
    expect(app.grandMaster).toBeGreaterThan(0.95);
    app.putBack(); expect(app.engine.status(l.id).cue).toBe(l.cues[0].id);
  }, 60000);
});

describe('the handover sheet', () => {
  it('has the songs, which one is up, and only keys that work on that page', async () => {
    const { keysFor } = await import('./export/handover');
    const w = [{ id: '1', type: 'song', do: 'play', key: ',' }] as never;
    expect(keysFor({ id: 'p', name: 'P', widgets: w }).map((k) => k[0])).toEqual(['Space', ',', 'B', 'Backspace']);
    expect(keysFor({ id: 'p', name: 'P', go: false, widgets: [] }).map((k) => k[0])).toEqual(['B']);
  });
});
