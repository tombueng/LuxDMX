// @vitest-environment happy-dom
// Review 50: a show travels (home, a friend's party, a club). A cold start goes back on stage only
// with the box it played on (R50-1); white and amber come out of lights without that LED (R50-2);
// a newer file keeps what it says (R50-3); Play on another rig keeps the home patch (R50-4); Bring in
// and My looks aim by angle (R50-5); a light whose type is missing is said and keeps its addresses
// (R50-6); a file needing a feature says its name (R50-7).
import { describe, expect, it, vi, afterEach } from 'vitest';
import { freshApp, smallShow } from './app.harness';

const win = () => ({ closed: false, postMessage: vi.fn(), close() { this.closed = true; } });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function said() {
  const { ui } = await import('./ui/ui.svelte');
  const out: string[] = [];
  const acts: { label: string; run: () => unknown }[] = [];
  vi.spyOn(ui, 'toast').mockImplementation(((m: string) => { out.push(m); }) as never);
  vi.spyOn(ui, 'warn').mockImplementation(((m: string, _ms?: number, a?: { label: string; run: () => unknown }) => { out.push(`WARN ${m}`); if (a) acts.push(a); }) as never);
  return { ui, out, acts };
}

// At home: the show on stage with a real box (its page says ready with this id), a look up, saved.
// Then the browser goes (a new tab: only localStorage left), and the app opens again.
async function homeThenReopen(home: Record<string, unknown>, boxWentFirst = false) {
  let r = await freshApp();
  vi.stubGlobal('open', () => win());
  smallShow(r.app);
  r.app.bridges = []; r.app.show.outputs.devices = [];
  r.app.addDevice('home.local');
  const b = r.app.bridges[0];
  b.open(); b.handle({ type: 'ready', outputs: [{ en: true, uni: 0 }], name: 'dmx-gateway', ...home });
  r.app.engine.jumpTo('L', 1, 0); r.tick(3);
  r.app.pbAt = -1e9; r.tick(1);
  expect(r.app.output).toBe('live');
  // (the browser closing: the box's window first, then this page's last write, R54-5)
  if (boxWentFirst) { b.close(); expect(b.state).not.toBe('ready'); r.app.pbAt = -1e9; r.app.pbSaved = ''; r.app.savePlayback(performance.now()); }
  r.app.channel?.close();
  sessionStorage.clear();
  r = await freshApp({ keepStorage: true });
  vi.stubGlobal('open', () => win());
  r.app.bridges = [];                                                // (nothing connected yet: the box needs its Connect)
  await new Promise((ok) => setTimeout(ok, 350));
  r.tick(2);
  return r;
}
// the box that answers at the next place
function answers(app: any, host: string, says: Record<string, unknown>) {
  app.show.outputs.devices = app.show.outputs.devices.filter((d: any) => d.host !== host);
  app.addDevice(host);
  const b = app.bridges.find((x: any) => x.host === host);
  b.open(); b.handle({ type: 'ready', outputs: [{ en: true, uni: 0 }], name: 'dmx-gateway', ...says });
  return b;
}

describe('R50-1 a cold start goes back on stage only with the box it was on stage with', () => {
  it('the same box (same id) at the same address: carries on, as before', async () => {
    const r = await homeThenReopen({ boxId: 'a1a1a1a1a1a1' });
    expect(r.app.engine.status('L').index).toBe(1);
    expect(r.app.output).toBe('blind');                              // (waiting for its box: nothing goes out)
    answers(r.app, 'home.local', { boxId: 'a1a1a1a1a1a1' });
    expect(r.app.output).toBe('live');
  });
  it('the box\'s window closed before the page (a browser restart): still that box, it carries on (R54-5)', async () => {
    for (const home of [{ boxId: 'a1a1a1a1a1a1' }, {}]) {
      const r = await homeThenReopen(home, true);
      expect(r.app.carryOn?.boxes.length, JSON.stringify(home)).toBe(1);
      answers(r.app, 'home.local', home);
      expect(r.app.output, JSON.stringify(home)).toBe('live');
    }
  });
  it('the same box (by its id) at another address: carries on', async () => {
    const r = await homeThenReopen({ boxId: 'a1a1a1a1a1a1' });
    answers(r.app, 'friend.local', { boxId: 'a1a1a1a1a1a1', name: 'Bar box' });
    expect(r.app.output).toBe('live');
  });
  it('another box at the same address: stays blind, sends nothing, says it, and Carry on asks first', async () => {
    const r = await homeThenReopen({ boxId: 'a1a1a1a1a1a1' });
    const { ui, out, acts } = await said();
    const sent: number[] = [];
    const b = answers(r.app, 'home.local', { boxId: 'b2b2b2b2b2b2' });
    b.send = (u: number) => sent.push(u);
    r.tick(5);
    expect(r.app.output).toBe('blind');
    expect(sent).toEqual([]);
    expect(out.join('\n')).toMatch(/WARN Another box answers at home.local now, not the one ".*" was on stage with. It stays blind: nothing goes out to it until you say so./);
    expect(acts.map((a) => a.label)).toEqual(['Carry on on stage']);
    const asked: string[] = [];
    vi.spyOn(ui, 'confirm').mockImplementation((async (t: string) => { asked.push(t); return true; }) as never);
    await acts[0].run();
    expect(asked).toEqual(['Send to the stage?']);
    expect(r.app.output).toBe('live');
  });
  it('a box at another address with no id (older firmware): not taken for the home one', async () => {
    const r = await homeThenReopen({});
    const { out } = await said();
    answers(r.app, 'localhost:8333', {});
    expect(r.app.output).toBe('blind');
    expect(out.join('\n')).toMatch(/dmx-gateway isn't the box ".*" was on stage with/);
  });
  it('older firmware at the same address, same name and universes: the same box as far as anyone can tell', async () => {
    const r = await homeThenReopen({});
    answers(r.app, 'home.local', {});
    expect(r.app.output).toBe('live');
  });
  it('a record from before boxes were kept (no boxes in it) comes back blind', async () => {
    const r = await homeThenReopen({ boxId: 'a1a1a1a1a1a1' });
    expect(r.app.carryOn).not.toBe(null);
    r.app.carryOn = { boxes: [] };
    const { acts } = await said();
    answers(r.app, 'home.local', { boxId: 'a1a1a1a1a1a1' });
    expect(r.app.output).toBe('blind');
    expect(acts[0]?.label).toBe('Carry on on stage');
  });
  it('LuxDMX Link (Art-Net and sACN from this computer): the same nodes are the same rig, other nodes are another', async () => {
    const { playedBox, sameBox } = await import('./app/resume.svelte');
    const link = (ips: string[]) => ({ host: 'link', name: 'LuxDMX Link', outputs: [], pixels: [], nodes: ips.map((ip, i) => ({ ip, proto: i ? 'sacn' : 'artnet' })) }) as never;
    const home = playedBox(link(['10.0.0.20', '10.0.0.9']));
    expect(home).toEqual({ h: 'link', n: 'LuxDMX Link', u: '10.0.0.20,10.0.0.9' });
    expect(sameBox(home, link(['10.0.0.9', '10.0.0.20']))).toBe(true);     // (found in another order)
    expect(sameBox(home, link(['192.168.1.30']))).toBe(false);              // (a friend's network)
    expect(sameBox(home, link(['10.0.0.9']))).toBe(false);                  // (one node less: not the same rig)
  });
  it('a box whose id changed at its address is said even outside a cold start', async () => {
    const { app } = await freshApp({ output: 'blind' });
    vi.stubGlobal('open', () => win());
    app.bridges = []; app.show.outputs.devices = [];
    const first = answers(app, 'bar.local', { boxId: 'a1a1a1a1a1a1' });
    first.handle({ type: 'status', ws: 'closed' });
    const { out } = await said();
    const b = answers(app, 'bar.local', { boxId: 'c3c3c3c3c3c3' });
    expect(b.boxId).toBe('c3c3c3c3c3c3');
    expect(out.join('\n')).toContain("WARN Another box answers at bar.local now, not the one this show knew there. It gets nothing while you're blind.");
  });
});

// a show of its own for these: lights at 1, 5, 9, 13 on universe 0 (the test box keeps 16 channels), one list "L" with one cue
async function rig(app: any, lights: { id: string; typeId: string; mode?: string; name?: string; panDeg?: number; tiltDeg?: number }[], values: Record<string, any>) {
  const { emptyShow } = await import('./model/format');
  const s = emptyShow('Home');
  s.fixtures = lights.map((l, i) => ({ name: l.id, mode: '', universe: 0, address: 1 + i * 4, x: 0.1 + i * 0.1, y: 0.5, ...l })) as never;
  s.cueLists = [{ id: 'L', name: 'Main', end: 'stop', cues: [{ id: 'q', name: 'Warm white', values, fade: 0, advance: { mode: 'manual' } }] }] as never;
  const box = app.bridges;
  app.replaceShow(s);
  app.bridges = box;                                                  // (the test's box, not the show's: it has none)
  return s;
}
const wire = (sent: { uni: number; data: number[] }[], at: number, n: number) => sent.filter((x) => x.uni === 0).at(-1)!.data.slice(at, at + n);

describe('R50-2 white and amber come out of a light without that LED', () => {
  const WHITE = { intensity: 1, color: { r: 0, g: 0, b: 0 }, white: 1 };
  it('white onto red, green and blue; amber onto red and green; the lights with the LED byte for byte as before', async () => {
    const { app, sent, tick } = await freshApp();
    const AMBER = { intensity: 1, color: { r: 0, g: 0, b: 0 }, amber: 1 };
    await rig(app, [{ id: 'rgb', typeId: 'gen-rgb' }, { id: 'drgb', typeId: 'gen-drgb' }, { id: 'rgbw', typeId: 'gen-rgbw' }, { id: 'amb', typeId: 'gen-rgb' }],
      { rgb: WHITE, drgb: WHITE, rgbw: WHITE, amb: AMBER });
    app.quiet = false; app.engine.jumpTo('L', 0, 0); tick(3);
    expect(wire(sent, 0, 3)).toEqual([255, 255, 255]);              // (was 0, 0, 0)
    expect(wire(sent, 4, 4)).toEqual([255, 255, 255, 255]);         // (was 255, 0, 0, 0)
    expect(wire(sent, 8, 4)).toEqual([0, 0, 0, 255]);               // RGBW: its own white, as before
    expect(wire(sent, 12, 3)).toEqual([255, 166, 0]);               // amber's orange from red and green
    await rig(app, [{ id: 'rgba', typeId: 'gen-rgba' }, { id: 'rgbw2', typeId: 'gen-rgbw' }], { rgba: AMBER, rgbw2: { intensity: 1, color: { r: 1, g: 0.5, b: 0.5 } } });
    app.engine.jumpTo('L', 0, 0); tick(3);
    expect(wire(sent, 0, 4)).toEqual([0, 0, 0, 255]);               // RGBA: its own amber
    expect(wire(sent, 4, 4)).toEqual([128, 0, 0, 128]);             // (white taken out of a colour as ever)
  });
  it('a swap to a light without white says it made white from RGB, and the look plays white', async () => {
    const { app, sent, tick } = await freshApp();
    await rig(app, [{ id: 'p1', typeId: 'gen-rgbw' }, { id: 'p2', typeId: 'gen-rgbw' }], { p1: WHITE, p2: WHITE });
    const { out } = await said();
    app.changeType('p1', 'gen-rgb');
    expect(out.join('\n')).toContain('White made from RGB on 1 light');
    app.quiet = false; app.engine.jumpTo('L', 0, 0); tick(3);
    expect(wire(sent, 0, 3)).toEqual([255, 255, 255]);
    expect(wire(sent, 4, 4)).toEqual([0, 0, 0, 255]);
  });
  it('a madeFrom count goes by lights, not cues, and says nothing when nothing is made', async () => {
    const { madeFrom, madeFromSaid } = await import('./model/madeFrom');
    const { modeOf, typeMap } = await import('./model/library');
    const m = (id: string) => modeOf(typeMap({ fixtureTypes: [] }).get(id), '');
    const looks: Record<string, any>[] = [{ a: { white: 1 }, b: { amber: 0.5 } }, { a: { white: 0.5 }, c: { white: 1 } }];
    expect(madeFromSaid(madeFrom([{ id: 'a', mode: m('gen-rgb') }, { id: 'b', mode: m('gen-rgb') }, { id: 'c', mode: m('gen-rgbw') }], looks))).toBe('white made from RGB on 1 light, amber made from red and green on 1 light');
    expect(madeFromSaid(madeFrom([{ id: 'c', mode: m('gen-rgbw') }], looks))).toBe('');
    expect(madeFromSaid(madeFrom([{ id: 'a', mode: m('gen-dimmer') }], looks))).toBe('');  // (no RGB to make it from)
  });
});

describe('R50-5 Bring in and My looks aim by angle', () => {
  const head = (id: string, deg: [number, number], address = 1) => ({ id, name: 'Head 1', typeId: 'gen-mover8', mode: '', universe: 0, address, x: 0.5, y: 0.3, panDeg: deg[0], tiltDeg: deg[1] });
  it("another show's head of 630/230 onto a 540/270 head here: by angle (0.2083 / 0.8407, not 0.25 / 0.9)", async () => {
    const { app } = await freshApp();
    const { emptyShow } = await import('./model/format');
    const { planMerge } = await import('./model/bring');
    const band = emptyShow('Band heads');
    band.fixtures = [head('bh', [630, 230], 100)] as never;
    band.cueLists = [{ id: 'Lb', name: 'Heads set', end: 'stop', cues: [{ id: 'c', name: 'Aim', values: { bh: { intensity: 1, pan: 0.25, tilt: 0.9 } }, fade: 0, advance: { mode: 'manual' } }] }] as never;
    const house = emptyShow('House heads');
    house.fixtures = [head('hh', [540, 270], 1)] as never;
    app.replaceShow(house);
    const plan = planMerge(band, JSON.parse(JSON.stringify(app.show)), { lists: ['Lb'], effects: [], pages: [] });
    expect(plan.lights.by.get('bh')).toBe('name');
    app.bringIn(band, plan);
    const v = app.show.cueLists.find((l: any) => l.name === 'Heads set').cues[0].values.hh;
    expect(v.pan).toBeCloseTo(0.5 + (0.25 - 0.5) * 630 / 540, 4);
    expect(v.tilt).toBeCloseTo(0.5 + (0.9 - 0.5) * 230 / 270, 4);
    expect(plan.lists.add[0].cues[0].values.hh).toEqual({ intensity: 1, pan: 0.25, tilt: 0.9 });   // (the plan itself untouched)
  });
  it('the same light (same range) comes over as it is; raw channels onto another model go', async () => {
    const { app } = await freshApp();
    const { emptyShow } = await import('./model/format');
    const { planMerge } = await import('./model/bring');
    const band = emptyShow('Band');
    band.fixtures = [head('bh', [540, 270], 100), { id: 'bp', name: 'PAR', typeId: 'gen-drgbwauvs', mode: '', universe: 0, address: 120, x: 0.2, y: 0.5 }] as never;
    band.cueLists = [{ id: 'Lb', name: 'Set', end: 'stop', cues: [{ id: 'c', name: 'A', values: { bh: { pan: 0.25 }, bp: { intensity: 1, raw: { 7: 230 } } }, fade: 0, advance: { mode: 'manual' } }] }] as never;
    const house = emptyShow('House');
    house.fixtures = [head('hh', [540, 270], 1), { id: 'hp', name: 'PAR', typeId: 'gen-drgb', mode: '', universe: 0, address: 30, x: 0.2, y: 0.5 }] as never;
    app.replaceShow(house);
    app.bringIn(band, planMerge(band, JSON.parse(JSON.stringify(app.show)), { lists: ['Lb'], effects: [], pages: [] }));
    const vs = app.show.cueLists.find((l: any) => l.name === 'Set').cues[0].values;
    expect(vs.hh).toEqual({ pan: 0.25 });
    expect(vs.hp).toEqual({ intensity: 1 });
  });
  it('My looks: a look kept on a 630/230 head, put on a 540/270 head, by angle; one kept before ranges were kept, as it was', async () => {
    const { app } = await freshApp();
    const { emptyShow } = await import('./model/format');
    const band = emptyShow('Band');
    band.fixtures = [head('bh', [630, 230])] as never;
    app.replaceShow(band);
    const look = app.keepLook({ bh: { intensity: 1, pan: 0.25, tilt: 0.9 } }, 'Aim');
    expect(look.lights[0].range).toEqual({ pan: 630, tilt: 230 });
    const house = emptyShow('House');
    house.fixtures = [head('hh', [540, 270])] as never;
    app.replaceShow(house);
    const v = app.lookHere(look.id).values.hh;
    expect(v.pan).toBeCloseTo(0.5 + (0.25 - 0.5) * 630 / 540, 4);
    expect(v.tilt).toBeCloseTo(0.5 + (0.9 - 0.5) * 230 / 270, 4);
    const { mendLook } = await import('./model/lookLib');
    const old = mendLook({ ...look, id: 'old', lights: look.lights.map((l: any) => ({ ...l, range: undefined })) })!;
    app.addLooks([old]);
    expect(app.lookHere('old').values.hh).toMatchObject({ pan: 0.25, tilt: 0.9 });
  });
  it('My looks: white on a light without a white LED stays in the look and is said', async () => {
    const { app } = await freshApp();
    await rig(app, [{ id: 'w', typeId: 'gen-rgbw' }], {});
    const look = app.keepLook({ w: { intensity: 1, color: { r: 0, g: 0, b: 0 }, white: 1 } }, 'Warm white');
    await rig(app, [{ id: 'p', typeId: 'gen-rgb' }], {});
    const h = app.lookHere(look.id);
    expect(h.values.p).toMatchObject({ white: 1 });
    expect(h.made).toBe('white made from RGB on 1 light');
  });
});

describe('R50-3 a file from a newer app keeps its newer values', () => {
  async function future() {
    const { emptyShow, serializeShow } = await import('./model/format');
    const s: any = JSON.parse(serializeShow(emptyShow('From the future')));
    s.formatVersion = '1.31.0';
    s.settings.stage3d = { room: 'stadium', act: 'choir' };
    s.cueLists = [{ id: 'L', name: 'Main', end: 'stop', priority: 'urgent', restart: 'random', cues: [] }];
    s.outputs.devices = [{ host: 'link', proto: 'artnet', protos: { 2: 'kinet', 3: 'sacn' } }];
    s.pages = [{ id: 'pg', name: 'Songs', widgets: [{ id: 'w', type: 'song', do: 'loop', label: 'Loop it' }, { id: 'w2', type: 'song', do: 'play' }] }];
    s.hologram = { on: true };
    return s;
  }
  it('room, act, priority, restart, the song button and Link\'s protocol stay; said field by field, once', async () => {
    const { parseShow, serializeShow, OLDER_MARK, FORMAT_VERSION } = await import('./model/format');
    const notes: string[] = [];
    const s: any = parseShow(JSON.stringify(await future()), notes);
    expect(s.settings.stage3d).toMatchObject({ room: 'stadium', act: 'choir' });
    expect(s.cueLists[0]).toMatchObject({ priority: 'urgent', restart: 'random' });
    expect(s.outputs.devices[0].protos).toEqual({ 2: 'kinet', 3: 'sacn' });
    expect(s.pages[0].widgets.map((w: any) => w.do)).toEqual(['loop', 'play']);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toBe(`From a newer app (format 1.31.0): Link's protocol "kinet" for universe 2 goes as Art-Net here; the 3D room "stadium" shows as the big stage here; who's on the 3D stage, "choir", shows as the band here; list "Main": priority "urgent" plays as normal here; and 2 more. All of it stays in the file as it is`);
    // saved: the newer number stays (a newer app mustn't redo its upgrades), marked as saved by this one
    const out = JSON.parse(serializeShow(s));
    expect(out.formatVersion).toBe('1.31.0');
    expect(out.extensions[OLDER_MARK]).toMatchObject({ formatVersion: FORMAT_VERSION });
    expect(out.hologram).toEqual({ on: true });
    expect(out.settings.stage3d.room).toBe('stadium');
  });
  it('a file of this version with such values is mended as before (it is damage, not news), and drops the mark', async () => {
    const { parseShow, OLDER_MARK, FORMAT_VERSION } = await import('./model/format');
    const f = await future();
    f.formatVersion = FORMAT_VERSION;
    f.extensions = { [OLDER_MARK]: { formatVersion: '1.0.0' } };
    const notes: string[] = [];
    const s: any = parseShow(JSON.stringify(f), notes);
    expect(s.settings.stage3d.room).toBeUndefined();
    expect(s.cueLists[0].priority).toBeUndefined();
    expect(s.pages[0].widgets.map((w: any) => w.do)).toEqual(['play']);
    expect(s.extensions[OLDER_MARK]).toBeUndefined();
    expect(notes.some((n) => n.startsWith('From a newer app'))).toBe(false);
  });
  it('kept values play as this version can: the list plays at normal priority, the song button does nothing, Link gets only what it knows', async () => {
    const { app } = await freshApp();
    const { parseShow } = await import('./model/format');
    const { knownProtos } = await import('./output/wire');
    const s: any = parseShow(JSON.stringify(await future()), []);
    s.cueLists[0].cues = [{ id: 'q', name: 'A', values: {}, fade: 0, advance: { mode: 'manual' } }];
    const box = app.bridges; app.replaceShow(s); app.bridges = box;
    const played = vi.spyOn(app, 'songPlay');
    const live = await import('./app/livePages.svelte');
    live.fireNow(app as never, s.pages[0].widgets[0], true);
    expect(played).not.toHaveBeenCalled();
    expect(() => { app.go('L'); app.tick(); }).not.toThrow();
    expect(knownProtos({ 2: 'kinet', 3: 'sacn' })).toEqual({ 3: 'sacn' });
  });
});

describe('R50-4 Play it on another show\'s rig keeps the home patch', () => {
  it('Home is kept as a venue, left-out lights are not here tonight, one pick brings it all back', async () => {
    const { app } = await freshApp();
    const { emptyShow } = await import('./model/format');
    const s = await rig(app, [{ id: 'p1', typeId: 'gen-rgbw' }, { id: 'p2', typeId: 'gen-rgbw' }, { id: 'h1', typeId: 'gen-mover8', panDeg: 540, tiltDeg: 270 }, { id: 'd1', typeId: 'gen-dimmer' }],
      { p1: { intensity: 1, white: 1, color: { r: 0, g: 0, b: 0 } }, p2: { intensity: 1 }, h1: { pan: 0.25, tilt: 0.9 }, d1: { intensity: 0.5 } });
    void s;
    app.show.groups.push({ id: 'g', name: 'Heads', fixtures: ['h1'] });
    app.checkpoint();
    const home = () => app.show.fixtures.map((f: any) => `${f.id}:${f.typeId}@${f.universe}.${f.address}${f.absent ? ' absent' : ''}`);
    const looks = () => JSON.stringify(app.show.cueLists[0].cues[0].values);
    const was = home(), wasLooks = looks();
    const house = emptyShow('Club');
    house.fixtures = [{ id: 'c1', name: 'Club PAR', typeId: 'gen-rgb', mode: '', universe: 1, address: 1, x: 0.2, y: 0.5 }, { id: 'c2', name: 'Club head', typeId: 'gen-mover8', mode: '', universe: 1, address: 10, x: 0.5, y: 0.3, panDeg: 630, tiltDeg: 230 }] as never;
    const r = app.fitToRig(house, { p1: 'c1', h1: 'c2' });
    expect(r).toMatchObject({ carried: 2, left: ['p2', 'd1'], home: { name: 'Home' }, there: { name: 'Club' }, made: 'white made from RGB on 1 light' });
    expect(app.show.fixtures.find((f: any) => f.id === 'p2')).toMatchObject({ absent: true });
    expect(app.show.groups[0].fixtures).toEqual(['h1']);
    expect(app.show.venues.map((v: any) => v.name)).toEqual(['Home', 'Club']);
    expect(app.show.venue).toBe(r.there.id);
    // back home: every light as it was, the looks as they were
    app.useVenue(r.home.id);
    expect(home().filter((x: string) => !x.endsWith('absent'))).toEqual(was);
    expect(JSON.parse(looks())).toEqual(JSON.parse(wasLooks));
    // and the club again, the next weekend: the head by angle there, then home once more
    app.useVenue(r.there.id);
    expect(app.show.cueLists[0].cues[0].values.h1.pan).toBeCloseTo(0.5 + (0.25 - 0.5) * 540 / 630, 5);
    expect(app.show.fixtures.find((f: any) => f.id === 'h1').panDeg).toBe(630);
    app.useVenue(r.home.id);
    expect(JSON.parse(looks())).toEqual(JSON.parse(wasLooks));
    expect(app.show.fixtures.find((f: any) => f.id === 'h1').panDeg).toBe(540);
  });
  it('taking the left-out lights out is still there when asked for', async () => {
    const { app } = await freshApp();
    const { emptyShow } = await import('./model/format');
    await rig(app, [{ id: 'p1', typeId: 'gen-rgb' }, { id: 'p2', typeId: 'gen-rgb' }], { p1: { intensity: 1 }, p2: { intensity: 1 } });
    const house = emptyShow('Club');
    house.fixtures = [{ id: 'c1', name: 'Club PAR', typeId: 'gen-rgb', mode: '', universe: 1, address: 1, x: 0.2, y: 0.5 }] as never;
    app.fitToRig(house, { p1: 'c1' }, false, 'remove');
    expect(app.show.fixtures.map((f: any) => f.id)).toEqual(['p1']);
  });
});

describe('R50-6 a light whose type the show lacks', () => {
  it('takes as many channels as its mode says for the clash check, else one', async () => {
    const { app } = await freshApp();
    const { widthOfMissing } = await import('./model/pixelLayout');
    expect([widthOfMissing('16 ch'), widthOfMissing('12-channel'), widthOfMissing('Standard'), widthOfMissing(undefined), widthOfMissing('999 ch')]).toEqual([16, 12, 1, 1, 1]);
    await rig(app, [{ id: 'u1', typeId: 'ofl:acme/mystery-head', mode: '12 ch' }], {});
    app.show.fixtures[0].address = 20;
    app.show.fixtures.push({ id: 'zz', name: 'Dimmer on top', typeId: 'gen-dimmer', mode: '', universe: 0, address: 25, x: 0.2, y: 0.9 });
    expect([...app.clashing()].sort()).toEqual(['u1', 'zz']);
  });
});

describe('R50-7 a file that needs a feature this version lacks', () => {
  it('is refused with its name and the way to open it', async () => {
    const { parseShow, emptyShow, serializeShow, FormatError } = await import('./model/format');
    const { featuresText, isNewer } = await import('./ui/newerFile');
    const s = JSON.parse(serializeShow(emptyShow('Needs holo')));
    s.requiredFeatures = ['hologram'];
    let e: unknown;
    try { parseShow(JSON.stringify(s)); } catch (x) { e = x; }
    expect(e).toBeInstanceOf(FormatError);
    expect((e as InstanceType<typeof FormatError>).features).toEqual(['hologram']);
    expect(isNewer(e)).toBe(true);
    expect(featuresText('needs-holo.luxdmx.json', ['hologram'], false)).toBe(`"needs-holo.luxdmx.json" uses a feature this LuxDMX Sequencer doesn't have (hologram): it was made with a newer one. Nothing here changed. To open it, update this one (best after the show), or open it on the laptop it was made on.`);
  });
});
