// @vitest-environment happy-dom
// Round 27: the touring band's lighting person. Same show every night, a different house rig every
// day: venue round trips must give back exactly what was there, a swapped head keeps where its beams
// land, broken references are said, and one show between two laptops stays one show.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { parseShow, serializeShow } from './model/format';

const fx = (app: any, id: string) => app.show.fixtures.find((f: { id: string }) => f.id === id)!;
const cuesText = (app: any) => JSON.stringify(app.show.cueLists);
const presetsText = (app: any) => JSON.stringify(app.show.presets);
const list = (cues: unknown[]) => ({ id: 'L', name: 'Show', end: 'stop', cues });
const cue = (id: string, values: unknown) => ({ id, name: id, fade: 0, advance: { mode: 'manual' }, values });
// a head type of our own with a known range
const headType = (app: any, id: string, panDeg: number, tiltDeg: number) => {
  const base = JSON.parse(JSON.stringify(app.types.get('gen-mover8')));
  return { ...base, id, source: 'user', manufacturer: 'Test', model: `Head ${panDeg}`, physical: { panDeg, tiltDeg } };
};

describe('R27-3 venue round trip keeps colours', () => {
  it('own RGB PAR -> white-only house light -> home: red is red, warm is the same warm, byte for byte', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'p', name: 'PAR 1', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    app.show.cueLists.push(list([cue('q1', { p: { intensity: 1, color: { r: 1, g: 0, b: 0 } } }), cue('q2', { p: { intensity: 1, color: { r: 1, g: 0.78, b: 0.5 } } })]) as never);
    app.show.presets.push({ id: 'pre-red', name: 'Red', kind: 'color', values: { color: { r: 1, g: 0, b: 0 } }, perFixture: { p: { color: { r: 0.9, g: 0.1, b: 0 } } } } as never);
    app.checkpoint();
    const home = cuesText(app), homeP = presetsText(app);
    const a = app.saveVenue('Home');
    fx(app, 'p').typeId = 'gen-cct'; fx(app, 'p').mode = '';
    const b = app.saveVenue('House');
    fx(app, 'p').typeId = 'gen-drgb';
    app.useVenue(a);
    app.useVenue(b);
    expect(fx(app, 'p').typeId).toBe('gen-cct');
    expect(app.show.cueLists[0].cues[0].values.p.color).toBeUndefined();    // (the house light can't do red)
    app.useVenue(a);
    expect(fx(app, 'p').typeId).toBe('gen-drgb');
    expect(cuesText(app)).toBe(home);
    expect(presetsText(app)).toBe(homeP);
    expect(app.show.venues.find((v: any) => v.id === a).kept).toBeUndefined();   // (spent once put back)
    app.useVenue(b);
    expect(app.show.cueLists[0].cues[1].values.p).toEqual({ intensity: 1, cct: 0 });   // (the house's own version)
  });

  it('each venue keeps its own version: dimmer at the house stays there, home is as it was', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'p', name: 'PAR 1', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    app.show.cueLists.push(list([cue('q1', { p: { intensity: 1, color: { r: 1, g: 0, b: 0 } } })]) as never);
    app.checkpoint();
    const a = app.saveVenue('Home');
    fx(app, 'p').typeId = 'gen-cct';
    const b = app.saveVenue('House');
    fx(app, 'p').typeId = 'gen-drgb';
    app.useVenue(a);
    app.useVenue(b);
    app.show.cueLists[0].cues[0].values.p.intensity = 0.5;               // dimmer at the house
    app.checkpoint();
    app.useVenue(a);
    expect(app.show.cueLists[0].cues[0].values.p).toEqual({ intensity: 1, color: { r: 1, g: 0, b: 0 } });
    app.useVenue(b);
    expect(app.show.cueLists[0].cues[0].values.p.intensity).toBe(0.5);
  });

  it('two home venues with the own PARs: going to the second one after the house still has the colours', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'p', name: 'PAR 1', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    app.show.cueLists.push(list([cue('q1', { p: { intensity: 1, color: { r: 0, g: 0, b: 1 } } })]) as never);
    app.checkpoint();
    const home = cuesText(app);
    const a = app.saveVenue('Home');
    fx(app, 'p').address = 30;
    const c = app.saveVenue('Other club');
    fx(app, 'p').typeId = 'gen-cct';
    const b = app.saveVenue('House');
    app.useVenue(a); app.useVenue(b); app.useVenue(c);
    expect(cuesText(app)).toBe(home);
    app.useVenue(b); app.useVenue(a);
    expect(cuesText(app)).toBe(home);
  });

  it('a file from before (kept with only raw and cells) still puts them back as before', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'b', name: 'Bar 1', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    app.show.cueLists.push(list([cue('q1', { b: { intensity: 1 } })]) as never);
    app.show.venues = [
      { id: 'club', name: 'Club', patch: { b: { u: 0, a: 1, t: 'gen-bar8', m: '' } }, kept: { b: { 'c:q1': { cells: { 0: { color: { r: 1, g: 0, b: 0 } } } } } } },
      { id: 'hall', name: 'Hall', patch: { b: { u: 0, a: 1, t: 'gen-drgb', m: '' } } },
    ] as never;
    app.show.venue = 'hall';
    app.checkpoint();
    app.useVenue('club');
    expect(app.show.cueLists[0].cues[0].values.b.cells?.[0]?.color).toEqual({ r: 1, g: 0, b: 0 });
  });
});

describe('R27-4 Replace before saving a new venue', () => {
  it('home -> new venue (unsaved, Replace) -> home: every cue byte for byte, the bar its own name again', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'b', name: 'Bar 1', typeId: 'gen-bar8', mode: '', universe: 0, address: 1, x: 0.4, y: 0.5 } as never);
    app.show.fixtures.push({ id: 'h', name: 'Head 1', typeId: 'gen-mover8', mode: '', universe: 0, address: 40, x: 0.6, y: 0.5 } as never);
    app.show.cueLists.push(list([
      cue('q1', { b: { intensity: 1, cells: { 0: { color: { r: 1, g: 0, b: 0 } }, 7: { color: { r: 0, g: 0, b: 1 } } } }, h: { intensity: 1, raw: { 6: 200 }, pan: 0.3 } }),
      cue('q2', { b: { intensity: 0.4, color: { r: 0, g: 1, b: 0 } }, h: { intensity: 0.2, color: { r: 1, g: 1, b: 1 } } }),
    ]) as never);
    app.checkpoint();
    const home = cuesText(app);
    const club = app.saveVenue('Club');
    // tonight: a house PAR where the bar is, 16-bit heads; Replace, the venue not saved yet
    app.replaceLights({ b: 20 }, app.types.get('gen-drgb'), '');
    app.replaceLights({ h: 60 }, app.types.get('gen-mover16'), app.types.get('gen-mover16').modes[0].name);
    expect(app.show.cueLists[0].cues[0].values.b.cells).toBeUndefined();
    expect(app.venueChanged()).toBe(true);
    app.useVenue(club);                                       // back home without saving the new one
    expect(cuesText(app)).toBe(home);
    expect(fx(app, 'b').name).toBe('Bar 1');
    expect(fx(app, 'b').typeId).toBe('gen-bar8');
    expect(fx(app, 'b').address).toBe(1);
  });

  it('the same, saving the new venue after Replace (the GUIDE\'s way): both venues keep their looks', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'b', name: 'Bar 1', typeId: 'gen-bar8', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    app.show.cueLists.push(list([cue('q1', { b: { intensity: 1, cells: { 0: { color: { r: 1, g: 0, b: 0 } }, 7: { color: { r: 0, g: 0, b: 1 } } } } })]) as never);
    app.checkpoint();
    const home = cuesText(app);
    const club = app.saveVenue('Club');
    app.replaceLights({ b: 20 }, app.types.get('gen-drgb'), '');
    app.show.cueLists[0].cues[0].values.b.color = { r: 1, g: 0.5, b: 0 };   // an orange for the house PAR
    app.checkpoint();
    const hallLooks = cuesText(app);
    const hall = app.saveVenue('Hall');
    app.useVenue(club);
    expect(cuesText(app)).toBe(home);
    app.useVenue(hall);
    expect(cuesText(app)).toBe(hallLooks);
    app.useVenue(club);
    expect(cuesText(app)).toBe(home);
  });
});

describe('R27-7 another pan/tilt range', () => {
  it('positions go over by angle in cues, presets and the programmer; a venue round trip gives the fractions back', async () => {
    const { app } = await freshApp();
    const own = headType(app, 'user/own-head', 540, 270), house = headType(app, 'user/house-head', 630, 230);
    app.addType(own); app.addType(house);
    app.show.fixtures.push({ id: 'h', name: 'Head 1', typeId: 'user/own-head', mode: own.modes[0].name, universe: 0, address: 1, x: 0.5, y: 0.3 } as never);
    app.show.fixtures.push({ id: 'k', name: 'Head 2', typeId: 'user/own-head', mode: own.modes[0].name, universe: 0, address: 20, x: 0.6, y: 0.3 } as never);
    app.show.presets.push({ id: 'pos', name: 'Drums', kind: 'position', values: { pan: 0.3, tilt: 0.7 } } as never);
    app.show.cueLists.push(list([
      cue('q1', { h: { intensity: 1, pan: 0.3, tilt: 0.7 } }),
      cue('q2', { h: { intensity: 1, pan: { preset: 'pos' }, tilt: { preset: 'pos' } }, k: { pan: { preset: 'pos' }, tilt: { preset: 'pos' } } }),
    ]) as never);
    app.programmer.h = { pan: 0.2 };
    app.checkpoint();
    const home = cuesText(app), homeP = presetsText(app);
    const a = app.saveVenue('Home');
    app.replaceLights({ h: 1 }, app.types.get('user/house-head'), house.modes[0].name);
    const deg = (v: number, r: number) => (v - 0.5) * r;
    const q1 = app.show.cueLists[0].cues[0].values.h;
    expect(deg(q1.pan, 630)).toBeCloseTo(deg(0.3, 540), 3);       // -108 degrees, as before
    expect(deg(q1.tilt, 230)).toBeCloseTo(deg(0.7, 270), 3);      // 54 degrees
    const pre = app.show.presets.find((p: any) => p.id === 'pos');
    expect(pre.values).toEqual({ pan: 0.3, tilt: 0.7 });           // Head 2 keeps the shared value
    expect(deg(pre.perFixture.h.pan, 630)).toBeCloseTo(-108, 3);
    expect(deg(app.programmer.h.pan, 630)).toBeCloseTo(deg(0.2, 540), 3);
    app.saveVenue('House');
    app.useVenue(a);
    expect(cuesText(app)).toBe(home);
    expect(presetsText(app)).toBe(homeP);
  });

  it('a range nobody knows keeps the fractions; a position past the new range is said', async () => {
    const { app } = await freshApp();
    const wide = headType(app, 'user/wide', 630, 270), narrow = headType(app, 'user/narrow', 360, 270);
    app.addType(wide); app.addType(narrow);
    const blank = { ...headType(app, 'user/blank', 1, 1), physical: undefined };      // a head type that doesn't say its range
    app.addType(blank);
    app.show.fixtures.push({ id: 'g', name: 'Head 1', typeId: 'user/blank', mode: blank.modes[0].name, universe: 0, address: 1, x: 0.5, y: 0.3 } as never);
    app.show.fixtures.push({ id: 'w', name: 'Head 2', typeId: 'user/wide', mode: wide.modes[0].name, universe: 0, address: 20, x: 0.5, y: 0.3 } as never);
    app.show.cueLists.push(list([cue('q1', { g: { pan: 0.3 }, w: { pan: 0.05 } })]) as never);
    app.checkpoint();
    app.replaceLights({ g: 1 }, app.types.get('user/wide'), wide.modes[0].name);
    expect(app.show.cueLists[0].cues[0].values.g.pan).toBe(0.3);
    const { ui } = await import('./ui/ui.svelte');
    app.replaceLights({ w: 20 }, app.types.get('user/narrow'), narrow.modes[0].name);
    expect(app.show.cueLists[0].cues[0].values.w.pan).toBe(0);                      // -283 degrees: as far as 360 goes
    expect(ui.toastText).toMatch(/past what the new head can reach/);
  });
});

describe('R27-12 broken references', () => {
  it('a venue naming a type the show does not have: that light is not here tonight there, and it is said', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'p', name: 'PAR 1', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    const a = app.saveVenue('A');
    const b = app.saveVenue('B');
    app.show.venues.find((v: any) => v.id === b).patch.p = { u: 0, a: 100, t: 'user/gone', m: '8ch' };
    app.useVenue(a);
    app.useVenue(b);
    expect(fx(app, 'p').typeId).toBe('gen-drgb');
    expect(fx(app, 'p').absent).toBe(true);
    expect(app.venueMissing).toEqual(['PAR 1']);
    expect(app.venueChanged()).toBe(false);
    app.useVenue(a);
    expect(fx(app, 'p').absent).toBeUndefined();
    expect(app.venueMissing).toEqual([]);
  });

  it('buttons and set-list moments pointing at lists that are gone: mended on open, with a note', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'p', name: 'PAR 1', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    app.show.cueLists.push(list([cue('q1', { p: { intensity: 1 } })]) as never);
    const s = JSON.parse(serializeShow(JSON.parse(JSON.stringify(app.show))));
    s.pages = [{ id: 'pg', name: 'X', widgets: [{ id: 'w1', type: 'list', list: 'no-such-list' }, { id: 'w2', type: 'cue', list: 'L', cue: 'no-such-cue' }, { id: 'w3', type: 'list', list: 'L' }] }];
    s.timeline = { name: 'Song', duration: 100, bpm: 120, items: [{ id: 'i1', at: 1, lane: 'list:no-such-list', do: { do: 'goto', list: 'no-such-list', cue: 'c1' } }] };
    s.setlist = { before: [], after: [], between: { list: 'no-such-list', cue: 'x' } };
    s.effects = [{ id: 'e1', name: 'Later', kind: 'rainbow', group: 'g-empty', params: {} }];
    s.groups = [{ id: 'g-empty', name: 'Empty for now', fixtures: [] }];
    const notes: string[] = [];
    const m = parseShow(JSON.stringify(s), notes);
    expect(m.pages[0].widgets.map((w: any) => w.id)).toEqual(['w3']);
    expect(m.timeline!.items).toEqual([]);
    expect((m as any).setlist.between).toBeUndefined();
    expect(m.effects.map((e) => e.id)).toEqual(['e1']);              // (an effect waiting for lights isn't broken)
    expect(notes.join(' | ')).toMatch(/2 buttons.*1 moment on the timeline.*look between songs/);
    // and a clean file says nothing
    const n2: string[] = [];
    parseShow(serializeShow(m), n2);
    expect(n2).toEqual([]);
  });
});

describe('R27-2 one show between two laptops', () => {
  const file = (show: unknown, name = 'Tour.luxdmx.json') => new File([JSON.stringify(show)], name, { type: 'application/json' });
  // answers the next question the app asks (and says what it asked)
  const answer = async (ui: any, how: 'ok' | 'other' | null) => {
    for (let i = 0; i < 50 && !ui.question; i++) await new Promise((r) => setTimeout(r, 10));
    const q = ui.question; ui.question = null; q.done(how); return q;
  };
  async function tour() {
    const r = await freshApp();
    r.app.show.meta.name = 'Tour';
    r.app.show.fixtures.push({ id: 'p', name: 'PAR 1', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    r.app.show.cueLists.push(list([cue('q1', { p: { intensity: 1 } })]) as never);
    r.app.checkpoint();
    const { ui } = await import('./ui/ui.svelte');
    return { ...r, ui };
  }

  it('a show has its own id and a last change that a save alone does not move; both are in the file', async () => {
    const { app } = await tour();
    const id = app.show.meta.id;
    expect(id).toMatch(/^show/);
    const t1 = JSON.parse(app.fileText());
    expect(t1.meta.id).toBe(id);
    const changed = t1.meta.changed;
    await new Promise((r) => setTimeout(r, 15));
    const t2 = JSON.parse(app.fileText());
    expect(t2.meta.changed).toBe(changed);                // (saved again, nothing changed)
    expect(t2.meta.modified >= t1.meta.modified).toBe(true);
    app.show.cueLists[0].cues[0].name = 'Opener';
    app.checkpoint();
    expect(JSON.parse(app.fileText()).meta.changed > changed).toBe(true);
  });

  it('the same file opened again: nothing new, that show is open, said', async () => {
    const { app, ui } = await tour();
    const before = app.showId;
    await app.importShow(file(JSON.parse(app.fileText())));
    expect(app.showId).toBe(before);
    expect(app.show.meta.name).toBe('Tour');
    expect(ui.toastText).toMatch(/is here already, just as in the file/);
  });

  it('an older copy: asked, says it is older; Cancel opens nothing, Keep both opens it with an id of its own', async () => {
    const { app, ui } = await tour();
    const old = JSON.parse(app.fileText());
    old.meta.changed = '2026-12-01T18:40:00.000Z';
    old.cueLists[0].cues[0].name = 'OLD COPY';
    const before = app.showId, id = app.show.meta.id;
    let p = app.importShow(file(old));
    let q = await answer(ui, null);
    await p;
    expect(q.title).toBe('"Tour" is here already');
    expect(q.body).toMatch(/the file is older than the one here/);
    expect(q.ok).toBe('Keep both'); expect(q.other).toBe('Replace it');
    expect(app.showId).toBe(before);
    expect(app.show.cueLists[0].cues[0].name).toBe('q1');
    p = app.importShow(file(old));
    q = await answer(ui, 'ok');
    await p;
    expect(app.showId).not.toBe(before);
    expect(app.show.meta.id).not.toBe(id);
    expect(app.show.cueLists[0].cues[0].name).toBe('OLD COPY');
    expect(app.changedAt).toBe('2026-12-01T18:40:00.000Z');    // (its own last change, not "now")
  });

  it('a newer copy: Replace it puts the file\'s in its place, same id, its own last change', async () => {
    const { app, ui } = await tour();
    const theirs = JSON.parse(app.fileText());
    theirs.meta.changed = '2099-01-01T10:00:00.000Z';
    theirs.cueLists[0].cues[0].name = 'Changed at FOH';
    const before = app.showId, id = app.show.meta.id;
    const p = app.importShow(file(theirs));
    const q = await answer(ui, 'other');
    // (and once more, R63-5: it goes over the show here only with a second word)
    const q2 = await answer(ui, 'ok');
    await p;
    expect(q.body).toMatch(/the file is newer/);
    expect(q2.title).toBe('Put the file\'s in place of "Tour"?');
    expect(q2.body).toMatch(/goes into its Versions/);
    expect(app.showId).toBe(before);
    expect(app.show.meta.id).toBe(id);
    expect(app.show.cueLists[0].cues[0].name).toBe('Changed at FOH');
    expect(JSON.parse(app.fileText()).meta.changed).toBe('2099-01-01T10:00:00.000Z');
  });

  it('an old file without an id still opens (gets one); by its name it is asked about too', async () => {
    const { app, ui } = await tour();
    const old = JSON.parse(app.fileText());
    delete old.meta.id; delete old.meta.changed;
    old.meta.name = 'Festival';
    const notes: string[] = [];
    const parsed = parseShow(JSON.stringify(old), notes);
    expect(notes).toEqual([]);
    expect(parsed.meta.id).toBeUndefined();
    await app.importShow(file(old));
    expect(app.show.meta.name).toBe('Festival');
    expect(app.show.meta.id).toMatch(/^show/);
    old.cueLists[0].cues[0].name = 'other';
    const p = app.importShow(file(old));
    const q = await answer(ui, null);
    await p;
    expect(q.body).toMatch(/a show of the same name/);
  });
});

describe('R27 file format 1.3.0', () => {
  it('a show with venues kept the new way, its id and last change: passes the schema, opens the same', async () => {
    const fs = await import('node:fs');
    const { default: Ajv2020 } = await import('ajv/dist/2020');
    const validate = new Ajv2020({ allErrors: true, strict: false }).compile(JSON.parse(fs.readFileSync('schema/luxdmx-show.schema.json', 'utf8')));
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'p', name: 'PAR 1', typeId: 'gen-drgb', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    app.show.cueLists.push(list([cue('q1', { p: { intensity: 1, color: { r: 1, g: 0, b: 0 } } })]) as never);
    app.checkpoint();
    const a = app.saveVenue('Home');
    app.replaceLights({ p: 9 }, app.types.get('gen-cct'), '');
    app.saveVenue('House');
    const text = app.fileText();
    const j = JSON.parse(text);
    expect(j.formatVersion).toBe('1.26.0');
    expect(j.venues.find((v: any) => v.id === a).kept.p['c:q1']).toEqual({ was: { intensity: 1, color: { r: 1, g: 0, b: 0 } }, now: { intensity: 1 } });
    expect(validate(j)).toBe(true);
    const notes: string[] = [];
    const again = parseShow(text, notes);
    expect(notes).toEqual([]);
    expect(again.venues).toEqual(j.venues);
    expect(again.meta.id).toBe(j.meta.id);
    expect(again.meta.changed).toBe(j.meta.changed);
  });
});
