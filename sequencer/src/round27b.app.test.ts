// @vitest-environment happy-dom
// Round 27, batch B: the touring band's lighting person again. Focus that travels (positions by
// preset, per venue), a venue that knows how the rig hangs, lights not here tonight left out of
// chases, the set list on the day, an sACN priority next to a house desk, and the generic heads'
// stated range.
import { describe, expect, it, vi } from 'vitest';
import { freshApp } from './app.harness';
import { effectTargets } from './engine/engine';
import { EFFECT_MAP, paramsOf } from './engine/effects';
import { modeOf } from './model/library';

const fx = (app: any, id: string) => app.show.fixtures.find((f: { id: string }) => f.id === id)!;
const list = (cues: unknown[], id = 'L') => ({ id, name: 'Show', end: 'stop', cues });
const cue = (id: string, values: unknown) => ({ id, name: id, fade: 0, advance: { mode: 'manual' }, values });

describe('generic heads say their range', () => {
  it('gen-mover8 and the other generic heads: 540 / 270; a PAR none', async () => {
    const { app } = await freshApp();
    for (const id of ['gen-mover8', 'gen-mover16', 'gen-wash', 'gen-spotgobo', 'gen-endless', 'gen-profile', 'gen-roll', 'gen-headbar4'])
      expect(app.types.get(id).physical, id).toMatchObject({ panDeg: 540, tiltDeg: 270 });
    expect(app.types.get('gen-roll').physical.rollDeg).toBe(360);
    expect(app.types.get('gen-drgb').physical?.panDeg).toBeUndefined();
  });

  it('a generic head swapped for a 630 / 230 head goes over by angle, and the console\'s degrees agree', async () => {
    const { app } = await freshApp();
    const base = JSON.parse(JSON.stringify(app.types.get('gen-mover8')));
    const house = { ...base, id: 'user/house', source: 'user', manufacturer: 'Test', model: 'House head', physical: { panDeg: 630, tiltDeg: 230 } };
    app.addType(house);
    app.show.fixtures.push({ id: 'h', name: 'Head 1', typeId: 'gen-mover8', mode: '', universe: 0, address: 1, x: 0.5, y: 0.3 } as never);
    app.show.effects.push({ id: 'e1', name: 'Circle', kind: 'circle', fixtures: ['h'], params: {} } as never);
    app.show.cueLists.push(list([cue('q1', { h: { intensity: 1, pan: 0.3, tilt: 0.7 } })]) as never);
    app.checkpoint();
    // "pan 30" on the generic head: 30 degrees of its 540
    app.selected = ['h'];
    app.aimDeg({ pan: 30 });
    expect((app.programmer.h.pan - 0.5) * 540).toBeCloseTo(30, 6);
    app.programmer = {};
    app.replaceLights({ h: 1 }, app.types.get('user/house'), house.modes[0].name);
    const v = app.show.cueLists[0].cues[0].values.h;
    // the position the circle runs round lands where it did: -108 and 54 degrees
    expect((v.pan - 0.5) * 630).toBeCloseTo(-108, 3);
    expect((v.tilt - 0.5) * 230).toBeCloseTo(54, 3);
  });
});

describe('R27-8 lights not here tonight are left out of effects', () => {
  const eight = async () => {
    const { app, tick } = await freshApp();
    for (let k = 1; k <= 8; k++) app.show.fixtures.push({ id: `d${k}`, name: `Bar ${k}`, typeId: 'gen-dimmer', mode: '', universe: 0, address: k, x: k / 10, y: 0.5 } as never);
    app.show.groups.push({ id: 'g', name: 'Bars', fixtures: ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8'] } as never);
    app.show.effects.push({ id: 'e1', name: 'Chase', kind: 'chase', group: 'g', params: { speed: 4 } } as never);
    app.checkpoint();
    return { app, tick };
  };
  const targets = (app: any) => {
    const e = app.show.effects[0], def = EFFECT_MAP.get(e.kind)!;
    const modes = new Map(app.show.fixtures.map((f: any) => [f.id, modeOf(app.types.get(f.typeId), f.mode)]));
    return effectTargets(app.show, e, def, paramsOf(e.kind, e.params), modes as never).map((t) => t.fixture);
  };

  it('a chase over 8 with 2 away runs over the 6 that are here; back again: all 8', async () => {
    const { app } = await eight();
    expect(targets(app)).toHaveLength(8);
    app.setAbsent(['d3', 'd4'], true);
    expect(targets(app)).toEqual(['d1', 'd2', 'd5', 'd6', 'd7', 'd8']);
    app.setAbsent(['d3', 'd4'], false);
    expect(targets(app)).toHaveLength(8);
  });

  it('on the stage: never a moment with nothing lit, and the same show with the same lights away chases the same', async () => {
    const run = async () => {
      vi.useFakeTimers({ toFake: ['performance'] });
      const { app, tick } = await eight();
      app.setAbsent(['d3', 'd4'], true);
      app.fireWidget({ id: 'wfx', type: 'effect', effect: 'e1', action: 'toggle' } as never, true);
      const seq: string[] = [];
      for (let i = 0; i < 48; i++) {
        vi.advanceTimersByTime(125);     // (120 BPM, a chase step of half a beat: two samples a step)
        tick();
        seq.push(app.show.fixtures.filter((f: any) => !f.absent && (app.stageNow[f.id]?.intensity ?? 0) > 0.5).map((f: any) => f.id).join('+') || '-');
      }
      vi.useRealTimers();
      return seq;
    };
    const a = await run(), b = await run();
    expect(a.slice(1).filter((s) => s === '-')).toHaveLength(0);      // (before: d1 d2 d2 - - - - d5 ... a dark gap each round)
    expect(a.filter((s) => s.includes('d3') || s.includes('d4'))).toHaveLength(0);
    expect(a).toEqual(b);
  });

  it('the programmer\'s fan spaces over the heads that are here', async () => {
    const { app } = await freshApp();
    for (let k = 1; k <= 3; k++) app.show.fixtures.push({ id: `h${k}`, name: `Head ${k}`, typeId: 'gen-mover8', mode: '', universe: 0, address: k * 10, x: k / 4, y: 0.3 } as never);
    app.checkpoint();
    app.setAbsent(['h2'], true);
    app.selected = ['h1', 'h2', 'h3'];
    app.fan(0.5);
    expect(app.programmer.h1.pan).toBeCloseTo(0.25, 6);
    expect(app.programmer.h3.pan).toBeCloseTo(0.75, 6);
    expect(app.programmer.h2?.pan).toBeUndefined();
  });
});

describe('R27-5 a venue knows how the rig hangs there', () => {
  it('place, turn, inversion and offsets per venue; a change to the hang counts as a change; the room too', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'h', name: 'Head 1', typeId: 'gen-mover8', mode: '', universe: 0, address: 1, x: 0.5, y: 0.3, p3: { x: 0, y: 5, z: 0 }, rot: { yaw: 0, pitch: 0, roll: 180 } } as never);
    app.show.settings.stage3d = { room: 'club' };
    app.show.settings.marks = [{ id: 'm1', name: 'Singer', p: { x: 0, y: 0, z: 1 } }];
    app.checkpoint();
    const a = app.saveVenue('Club');
    expect(app.venueChanged()).toBe(false);
    // at the next venue the head stands on the floor, inverted, with an offset
    const f = fx(app, 'h');
    f.invertPan = true; f.panOffset = 12; f.p3 = { x: 1, y: 1.2, z: 2 }; f.rot = { yaw: 0, pitch: 0, roll: 0 }; f.x = 0.7;
    expect(app.venueChanged()).toBe(true);
    f.invertPan = false; f.panOffset = 0; f.p3 = { x: 0, y: 5, z: 0 }; f.rot = { yaw: 0, pitch: 0, roll: 180 }; f.x = 0.5;
    expect(app.venueChanged(), 'back as it was: no change (an offset of 0 and a flag off are as not set)').toBe(false);
    app.show.settings.stage3d = { room: 'hall', views: [{ name: 'FOH', p: [0, 2, 10], t: [0, 1, 0] }] };
    expect(app.venueChanged()).toBe(true);
    f.invertPan = true; f.panOffset = 12; f.p3 = { x: 1, y: 1.2, z: 2 }; f.rot = { yaw: 0, pitch: 0, roll: 0 }; f.x = 0.7;
    app.show.settings.marks = [{ id: 'm2', name: 'DS centre', p: { x: 0, y: 0, z: 3 } }];
    const b = app.saveVenue('Hall');
    app.useVenue(a);
    expect(f.invertPan).toBeUndefined();
    expect(f.panOffset).toBeUndefined();
    expect(f.p3).toEqual({ x: 0, y: 5, z: 0 });
    expect(f.rot).toEqual({ yaw: 0, pitch: 0, roll: 180 });
    expect(f.x).toBe(0.5);
    expect(app.show.settings.stage3d.room).toBe('club');
    expect(app.show.settings.stage3d.views, 'camera views stay the show\'s').toHaveLength(1);
    expect(app.show.settings.marks.map((m: any) => m.name)).toEqual(['Singer']);
    expect(app.venueChanged()).toBe(false);
    app.useVenue(b);
    expect(f.invertPan).toBe(true);
    expect(f.panOffset).toBe(12);
    expect(app.show.settings.marks.map((m: any) => m.name)).toEqual(['DS centre']);
    app.undo();
    expect(f.invertPan).toBeUndefined();
  });

  it('a venue saved before (no hang, no room) leaves the hang as it is, and still opens the same', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'h', name: 'Head 1', typeId: 'gen-mover8', mode: '', universe: 0, address: 1, x: 0.5, y: 0.3, invertPan: true } as never);
    app.show.venues = [{ id: 'old', name: 'Old', patch: { h: { u: 0, a: 40 } } }];
    app.checkpoint();
    app.useVenue('old');
    expect(fx(app, 'h').address).toBe(40);
    expect(fx(app, 'h').invertPan).toBe(true);
    expect(app.venueChanged('old')).toBe(false);
  });

  it('a hand-edited hang or room in a file is mended, the rest of the venue kept', async () => {
    const { parseShow, serializeShow } = await import('./model/format');
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'h', name: 'Head 1', typeId: 'gen-mover8', mode: '', universe: 0, address: 1, x: 0.5, y: 0.3 } as never);
    app.saveVenue('Club');
    const j = JSON.parse(serializeShow(app.show));
    j.venues[0].patch.h.h = { p3: { x: 'a' }, invertPan: 'yes', panOffset: 7, x: 3 };
    j.venues[0].room = { stage3d: { room: 'nowhere', size: 3 }, marks: [{ id: 'm', name: 'M', p: { x: 0, y: 0, z: 0 } }, { bad: 1 }] };
    j.venues[0].focus = { pp: { values: { pan: 7 } }, broken: 3 };
    const notes: string[] = [];
    const s = parseShow(JSON.stringify(j), notes);
    expect(s.venues![0].patch.h.h).toEqual({ panOffset: 7 });
    expect(s.venues![0].room).toEqual({ marks: [{ id: 'm', name: 'M', p: { x: 0, y: 0, z: 0 } }] });
    expect(s.venues![0].focus).toEqual({ pp: { values: { pan: 1 } } });
    expect(notes.join(' ')).toMatch(/Venue "Club"/);
  });
});

describe('R27-1 focus that travels: positions by preset, per venue', () => {
  const resolvedPositions = async (s: any) => {
    const { resolveValues } = await import('./engine/resolve');
    const pm = new Map(s.presets.map((p: any) => [p.id, p]));
    return JSON.stringify(s.cueLists.map((l: any) => l.cues.map((q: any) => Object.entries(q.values).map(([id, v]: any) => { const r = resolveValues(v, id, pm as never); return [id, r.pan, r.tilt]; }))));
  };

  it('every template: its looks point the heads by presets, the beams where the numbers had them', async () => {
    const { TEMPLATES } = await import('./content/templates');
    const { positionsToPresets } = await import('./model/positionPresets');
    for (const t of TEMPLATES) {
      const s = t.build();
      const plain = s.cueLists.flatMap((l) => l.cues).flatMap((q) => Object.values(q.values)).filter((v) => typeof v.pan === 'number' && typeof v.tilt === 'number');
      const byRef = s.cueLists.flatMap((l) => l.cues).flatMap((q) => Object.values(q.values)).filter((v) => typeof v.pan === 'object');
      if (!plain.length && !byRef.length) continue;
      expect(byRef.length, t.name).toBeGreaterThan(plain.length);
      // (a spot only one look has stays a number: nothing left to share)
      expect(positionsToPresets(s, () => 'x').presets, t.name).toHaveLength(0);
    }
  });

  it('Make positions into presets: repeated spots become presets, the looks play the same, one Undo takes it back', async () => {
    const { app } = await freshApp();
    for (let k = 1; k <= 3; k++) app.show.fixtures.push({ id: `h${k}`, name: `Head ${k}`, typeId: 'gen-mover8', mode: '', universe: 0, address: k * 10, x: k / 4, y: 0.3 } as never);
    app.show.cueLists.push(list([
      cue('Verse', { h1: { intensity: 1, pan: 0.31, tilt: 0.62 }, h2: { intensity: 1, pan: 0.5, tilt: 0.5 }, h3: { intensity: 1, pan: 0.69, tilt: 0.62 } }),
      cue('Chorus', { h1: { intensity: 1, pan: 0.2, tilt: 0.8 }, h2: { intensity: 1, pan: 0.33, tilt: 0.81 }, h3: { intensity: 1, pan: 0.69, tilt: 0.62 } }),
      cue('Bridge', { h1: { intensity: 0.5, pan: 0.31, tilt: 0.62 }, h3: { intensity: 1, pan: 0.69, tilt: 0.62 } }),
      cue('Solo', { h2: { intensity: 1, pan: 0.33, tilt: 0.81 } }),
    ]) as never);
    app.checkpoint();
    const before = JSON.stringify(app.show.cueLists), seen = await resolvedPositions(app.show), presets = app.show.presets.length;
    const r = app.positionsIntoPresets();
    expect(r.presets.map((p: any) => p.name)).toEqual(['Verse focus', 'Chorus focus']);
    const q = app.show.cueLists[0].cues;
    expect(q[0].values.h2.pan, 'Home has 0.5 / 0.5 already').toEqual({ preset: 'pp-home' });
    expect(q[0].values.h1.pan).toEqual({ preset: r.presets[0].id });
    expect(q[2].values.h3.tilt).toEqual({ preset: r.presets[0].id });
    expect(q[1].values.h1.pan, 'a spot only one look has stays a number').toBe(0.2);
    expect(q[3].values.h2.pan).toEqual({ preset: r.presets[1].id });
    expect(await resolvedPositions(app.show)).toBe(seen);
    const { ui } = await import('./ui/ui.svelte');
    expect(ui.toastText).toMatch(/head positions in 4 cues now go by presets \(2 new: Verse focus, Chorus focus\)/);
    app.undo();
    expect(JSON.stringify(app.show.cueLists)).toBe(before);
    expect(app.show.presets).toHaveLength(presets);
    app.redo();
    app.positionsIntoPresets();
    expect(ui.toastText).toMatch(/No head positions in the looks to make into presets/);
  });

  it('starter looks point the heads by Stage and Audience', async () => {
    const { app } = await freshApp();
    for (let k = 1; k <= 2; k++) app.show.fixtures.push({ id: `h${k}`, name: `Head ${k}`, typeId: 'gen-mover8', mode: '', universe: 0, address: k * 10, x: k / 3, y: 0.3 } as never);
    app.checkpoint();
    app.makeStarterLooks();
    const cues = app.show.cueLists.flatMap((l: any) => l.cues);
    expect(cues.find((c: any) => c.name === 'Warm wash').values.h1.pan).toEqual({ preset: 'pp-stage' });
    expect(cues.find((c: any) => c.name === 'Party').values.h1.tilt).toEqual({ preset: 'pp-audience' });
    const st = app.show.presets.find((p: any) => p.id === 'pp-stage');
    expect(typeof st.perFixture.h1.pan).toBe('number');
  });

  it('each venue keeps its own focus: Singer refocused at the hall, the club still has its Singer', async () => {
    const { app, tick } = await freshApp();
    app.show.fixtures.push({ id: 'h', name: 'Head 1', typeId: 'gen-mover8', mode: '', universe: 0, address: 1, x: 0.5, y: 0.3 } as never);
    app.show.presets.push({ id: 'sing', name: 'Singer', kind: 'position', values: {}, perFixture: { h: { pan: 0.4, tilt: 0.6 } } } as never);
    app.show.cueLists.push(list([cue('Ballad', { h: { intensity: 1, pan: { preset: 'sing' }, tilt: { preset: 'sing' } } })]) as never);
    app.checkpoint();
    const club = app.saveVenue('Club');
    const hall = app.saveVenue('Hall');
    // focus at the hall: aim the head, Update Singer
    app.selected = ['h'];
    app.set({ pan: 0.7, tilt: 0.4 });
    tick();
    app.updatePreset('sing');
    const sing = () => { const p = app.show.presets.find((x: any) => x.id === 'sing'); const v = { ...p.values, ...(p.perFixture?.h ?? {}) }; return { pan: v.pan, tilt: v.tilt }; };
    expect(sing()).toEqual({ pan: 0.7, tilt: 0.4 });
    expect(app.venueChanged(), 'a refocused preset is a change to the venue').toBe(true);
    app.saveVenue('Hall', hall);
    app.programmer = {};
    app.useVenue(club);
    expect(sing()).toEqual({ pan: 0.4, tilt: 0.6 });
    expect(app.venueChanged()).toBe(false);
    app.useVenue(hall);
    expect(sing()).toEqual({ pan: 0.7, tilt: 0.4 });
    // a preset made after a venue was saved stays as it is there
    app.show.presets.push({ id: 'drum', name: 'Drums', kind: 'position', values: { pan: 0.1, tilt: 0.1 } } as never);
    app.useVenue(club);
    expect(app.show.presets.find((p: any) => p.id === 'drum').values).toEqual({ pan: 0.1, tilt: 0.1 });
  });

  it('a show saved before opens with every cue value as it was (nothing is turned into presets by itself)', async () => {
    const fs = await import('node:fs');
    const { parseShow } = await import('./model/format');
    const text = fs.readFileSync(`${__dirname}/../test/fixtures/shows/theatre-r23.luxdmx.json`, 'utf8');
    const s = parseShow(text);
    expect(JSON.stringify(s.cueLists)).toBe(JSON.stringify(JSON.parse(text).cueLists));
    expect(s.presets.length).toBe(JSON.parse(text).presets.length);
  });
});

describe('R27-6 next to a house desk', () => {
  it('priority and the channels left to the house desk go into what the box and Link get', async () => {
    const w = await import('./output/wire');
    let pol: any = { priority: { 0: 150 }, yield: { 0: 9, 2: 1 } };
    w.setOutputs(() => pol);
    const d = new Uint8Array(512).fill(7);
    const m = w.dmxMessage(0, d);
    expect(m.prio).toBe(150);
    expect(m.data.length).toBe(8);                      // channels 1 to 8; the house desk has 9 up
    expect(w.dmxMessage(1, d)).toMatchObject({ prio: 100 });
    expect(w.dmxMessage(1, d).data.length).toBe(512);
    const f = w.linkFrame(0, d);
    expect(f[4]).toBe(150);
    expect(f.length).toBe(6 + 8);
    // a universe left to the house desk never goes, heartbeat or not
    const sent = new Map();
    expect(w.due(sent, 2, d, 0)).toBe(false);
    expect(w.due(sent, 2, d, 10_000)).toBe(false);
    expect(w.due(sent, 0, d, 0)).toBe(true);
    pol = undefined;
    expect(w.dmxMessage(0, d)).toMatchObject({ prio: 100 });
    expect(w.dmxMessage(0, d).data.length).toBe(512);
  });

  it('in the app: set per universe, one Undo each, lights on the desk\'s channels said; a hand-edited file mended', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'p1', name: 'PAR 1', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.2, y: 0.5 } as never);
    app.show.fixtures.push({ id: 'p2', name: 'PAR 2', typeId: 'gen-drgb', mode: '', universe: 0, address: 20, x: 0.4, y: 0.5 } as never);
    app.show.fixtures.push({ id: 'p3', name: 'PAR 3', typeId: 'gen-drgb', mode: '', universe: 1, address: 1, x: 0.6, y: 0.5 } as never);
    app.checkpoint();
    expect(app.universesUsed).toEqual([0, 1]);
    app.setPriority(0, 150);
    expect(app.show.outputs.priority).toEqual({ 0: 150 });
    app.setPriority(0, 100);                            // (the default: not kept)
    expect(app.show.outputs.priority).toBeUndefined();
    app.undo();
    expect(app.show.outputs.priority).toEqual({ 0: 150 });
    app.setYield(0, 22);
    expect(app.onDeskChannels).toEqual([{ name: 'PAR 2', uni: 0 }]);
    app.setYield(1, 1);
    expect(app.onDeskChannels.map((c: any) => c.name)).toEqual(['PAR 2', 'PAR 3']);
    const { serializeShow, parseShow } = await import('./model/format');
    const j = JSON.parse(serializeShow(app.show));
    expect(j.outputs).toMatchObject({ priority: { 0: 150 }, yield: { 0: 22, 1: 1 } });
    j.outputs.priority = { 0: 150, 1: 900, x: 5 };
    j.outputs.yield = 'all';
    const notes: string[] = [];
    const s = parseShow(JSON.stringify(j), notes);
    expect(s.outputs.priority).toEqual({ 0: 150 });
    expect(s.outputs.yield).toBeUndefined();
    expect(notes.join(' ')).toMatch(/Universe 1: sACN priority 900 can't be right/);
  });
});

describe('R27-9 the set list on the day', () => {
  const setOf = async () => {
    const { app } = await freshApp();
    const tl = await import('./model/timeline');
    for (const n of ['Opener', 'Ballad', 'Rocker', 'Encore']) tl.addSong(app.show, { name: n, duration: 200, items: [{ id: `i-${n}`, at: 1, lane: 'fx', do: { do: 'blackout', on: false } }] } as never);
    tl.pickSong(app.show, 0);
    app.checkpoint();
    return { app, tl, names: () => tl.songsOf(app.show).map((t: any) => `${tl.songName(t)}${t.skip ? '-' : ''}`) };
  };

  it('not tonight: kept with its cues, Next song passes over it, tonight again brings it back', async () => {
    const { app, tl, names } = await setOf();
    tl.skipSong(app.show, 1, true);
    expect(names()).toEqual(['Opener', 'Ballad-', 'Rocker', 'Encore']);
    expect(tl.songsOf(app.show)[1].items).toHaveLength(1);
    app.nextSong();
    expect(tl.songName(app.show.timeline)).toBe('Rocker');
    const { ui } = await import('./ui/ui.svelte');
    expect(ui.toastText).toMatch(/Up next: Rocker \(1 not tonight passed over\)/);
    tl.skipSong(app.show, 3, true);
    (app as any).songAt = -1e9;
    app.nextSong();
    expect(ui.toastText).toMatch(/That was the last song tonight/);
    tl.skipSong(app.show, 1, false);
    expect(names()).toEqual(['Opener', 'Ballad', 'Rocker', 'Encore-']);
  });

  it('dragged into another order: the song that is up stays up, a cue that plays a song follows it', async () => {
    const { app, tl, names } = await setOf();
    app.show.cueLists.push(list([{ ...cue('go', {}), actions: [{ do: 'song', song: 2 }] }]) as never);
    tl.reorder(app.show, [3, 0, 2, 1]);
    expect(names()).toEqual(['Encore', 'Opener', 'Rocker', 'Ballad']);
    expect(tl.songName(app.show.timeline)).toBe('Opener');
    expect(app.show.cueLists[0].cues[0].actions[0].song).toBe(2);    // (Rocker: still the one it plays)
    tl.moveSong(app.show, 3, 0);
    expect(names()[0]).toBe('Ballad');
  });

  it('saved orders: Tuesday set and the festival set, each picked again; songs not in it are not tonight', async () => {
    const { app, tl, names } = await setOf();
    let n = 0;
    const id = (p: string) => `${p}${++n}`;
    tl.skipSong(app.show, 3, true);
    tl.saveOrder(app.show, 'Tuesday set', id);
    expect(app.show.setlist.orders).toEqual([{ name: 'Tuesday set', songs: ['song1', 'song2', 'song3'] }]);
    tl.skipSong(app.show, 3, false);
    tl.reorder(app.show, [2, 3, 0, 1]);
    tl.skipSong(app.show, 3, true);
    tl.saveOrder(app.show, 'Festival', id);
    expect(app.show.setlist.orders[1].songs).toEqual(['song3', 'song4', 'song1']);
    expect(tl.useOrder(app.show, 'Tuesday set')).toBe(0);
    expect(names()).toEqual(['Opener', 'Ballad', 'Rocker', 'Encore-']);
    tl.useOrder(app.show, 'Festival');
    expect(names()).toEqual(['Rocker', 'Encore', 'Opener', 'Ballad-']);
    // the file keeps it all and opens the same; a broken order is said
    const { serializeShow, parseShow } = await import('./model/format');
    const j = JSON.parse(serializeShow(app.show));
    const again = parseShow(JSON.stringify(j));
    expect(again.setlist).toEqual(j.setlist);
    j.setlist.orders.push({ name: 3 });
    j.setlist.after[0].skip = 'yes';
    const notes: string[] = [];
    const m = parseShow(JSON.stringify(j), notes);
    expect(m.setlist!.orders).toHaveLength(2);
    expect(m.setlist!.after[0].skip).toBeUndefined();
    expect(notes.join(' ')).toMatch(/1 saved order that couldn't be read/);
    tl.forgetOrder(app.show, 'Tuesday set');
    tl.forgetOrder(app.show, 'Festival');
    expect(app.show.setlist.orders).toBeUndefined();
  });
});
