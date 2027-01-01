// @vitest-environment happy-dom
// Round 34, batch B (review 34: a rental company / installer with many shows for many clients):
// R34-11 the patch as a CSV, out and back in (tolerant columns, a preview, one undo step);
// R34-8 a show file's own types stay in the show unless kept, My fixtures managed, types as a file;
// R34-10 who a show is for (meta.client), the backup nudge.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { parseCsv, columnsOf, readPatchCsv, planPatch, patchCsv } from './model/patchCsv';
import { typeMap } from './model/library';
import type { FixtureType, Show } from './model/types';
import { readTypesFile, typesFileText } from './store/typesFile';
import { parseShow, serializeShow } from './model/format';

afterEach(() => { vi.doUnmock('./store/shows'); });
// the browser's store for My fixtures and the shows, in memory
function memStore(shows: Record<string, string> = {}) {
  const types = new Map<string, unknown>();
  vi.doMock('./store/shows', async (orig) => ({ ...(await orig<object>()),
    listMyTypes: async () => [...types.values()], saveMyType: async (t: { id: string }) => { types.set(t.id, JSON.parse(JSON.stringify(t))); }, deleteMyType: async (id: string) => { types.delete(id); },
    listShows: async () => Object.keys(shows).map((id) => ({ id, name: JSON.parse(shows[id]).meta.name, modified: '2026-01-01T00:00:00Z', fixtures: 0, cues: 0, thumb: '' })),
    readShow: async (id: string) => shows[id], writeShow: async () => {} }));
  return types;
}
const BAR: FixtureType = { id: 'user:bar7', manufacturer: 'Stairville', model: 'Bar 7', source: 'user', modes: [{ name: '7ch', channels: [{ name: 'D', attr: 'intensity' }, { name: 'R', attr: 'red' }, { name: 'G', attr: 'green' }, { name: 'B', attr: 'blue' }, { name: 'S', attr: 'strobe', default: 255 }, { name: 'M', attr: 'control' }, { name: 'Sp', attr: 'raw' }] }] };
function fileWith(types: FixtureType[], name = 'Colleague show') {
  return JSON.stringify({ format: 'luxdmx-show', formatVersion: '1.8.0', minReaderVersion: '1.0.0', requiredFeatures: [], meta: { name, created: '2026-01-01T00:00:00Z', modified: '2026-01-01T00:00:00Z', id: `id-${name}` },
    fixtureTypes: types, fixtures: types.map((t, i) => ({ id: `f${i}`, name: t.model, typeId: t.id, mode: t.modes[0].name, universe: 0, address: 1 + i * 10, x: 0.5, y: 0.5 })), groups: [], presets: [], effects: [], pages: [], cueLists: [], outputs: { devices: [] }, settings: { bpm: 120 }, extensions: {} });
}

describe('R34-11 the patch as a spreadsheet', () => {
  it('reads cells the way spreadsheets write them: quotes, a semicolon or tab, a byte-order mark, blank lines', () => {
    expect(parseCsv('\uFEFFName;Address\r\n"Front, left";1\r\n\r\n"say ""hi""";2\n')).toEqual([['Name', 'Address'], ['Front, left', '1'], ['say "hi"', '2']]);
    expect(parseCsv('Name\tUniverse\tDMX\nPar 1\t0\t17')).toEqual([['Name', 'Universe', 'DMX'], ['Par 1', '0', '17']]);
    expect(parseCsv('a,"two\nlines",c')).toEqual([['a', 'two\nlines', 'c']]);
  });
  it('finds the columns by what people call them, in any order', () => {
    expect(columnsOf(['Fixture', 'Manufacturer', 'Model', 'Univ', 'DMX', 'Group'])).toEqual({ name: 0, maker: 1, type: 2, universe: 3, address: 4, groups: 5 });
    expect(columnsOf(['Name', 'Fixture', 'Start address'])).toMatchObject({ name: 0, type: 1, address: 2 });
    expect(readPatchCsv('Colour,Size\nred,3').problem).toMatch(/Name/);
    expect(readPatchCsv('Name,Fun\nP1,yes').problem).toMatch(/headings like/);
    // "1.101" in the address column: universe 1, address 101; a bad number said on its row
    const r = readPatchCsv('Name,Address\nA,1.101\nB,600\nC,x');
    expect(r.rows.map((x) => [x.universe, x.address, x.bad.length])).toEqual([[1, 101, 0], [undefined, undefined, 1], [undefined, undefined, 1]]);
  });
  it('out and in again changes nothing; a changed sheet says what each row does before anything changes', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.groups.push({ id: 'g1', name: 'Front', fixtures: ['p1', 'p2'] });
    const types = (id: string) => typeMap(app.show).get(id);
    const csv = patchCsv(app.show as Show, types);
    expect(csv.split('\r\n')[0]).toBe('No,Name,Maker,Type,Mode,Universe,Address,Groups,Channels');
    expect(csv).toContain('P1,Generic,Dimmer,1 ch,0,1,Front,1');
    const same = app.patchPlan(csv);
    expect(same.items.map((i: any) => i.kind)).toEqual(['same', 'same', 'same']);
    const before = JSON.stringify(app.show);
    // a German sheet: semicolons, its own headings, P2 moved to universe 1, a new PAR, a bad type, a bad address
    const sheet = 'Nr;Name;Typ;Modus;Universum;Adresse;Gruppe\n2;P2;Dimmer;;1;5;Back\n;Wash 1;RGBW;4 ch;0;20;Front, Wash\n;Ghost;Nonexistent 3000;;0;30;\n;Late;Dimmer;;0;512\n;Over;RGBW;;0;510';
    const plan = app.patchPlan(sheet);
    expect(plan.problem).toBe('');
    const by = (n: string) => plan.items.find((i: any) => i.name === n);
    expect(by('P2')).toMatchObject({ kind: 'change', universe: 1, address: 5 });
    expect(by('P2').said).toMatch(/Universe 0 to 1, address 2 to 5, into Back, out of Front/);
    expect(by('Wash 1')).toMatchObject({ kind: 'new', typeId: 'gen-rgbw', universe: 0, address: 20 });
    expect(by('Ghost')).toMatchObject({ kind: 'skip' });
    expect(by('Ghost').said).toMatch(/No type "Nonexistent 3000"/);
    expect(by('Late')).toMatchObject({ kind: 'new', address: 512 });
    expect(by('Over').kind).toBe('skip');
    expect(by('Over').said).toMatch(/run past 512/);
    // nothing changed yet
    expect(JSON.stringify(app.show)).toBe(before);
    const r = app.applyPatchPlan(plan.items);
    expect(r).toEqual({ added: 2, changed: 1, said: '' });
    const p2 = app.show.fixtures.find((f: any) => f.id === 'p2');
    expect([p2.universe, p2.address]).toEqual([1, 5]);
    const wash = app.show.fixtures.find((f: any) => f.name === 'Wash 1');
    expect([wash.typeId, wash.mode, wash.universe, wash.address]).toEqual(['gen-rgbw', '4 ch', 0, 20]);
    const g = (n: string) => app.show.groups.find((x: any) => x.name === n)?.fixtures;
    expect(g('Front')).toEqual(['p1', wash.id]);
    expect(g('Back')).toEqual(['p2']);
    expect(g('Wash')).toEqual([wash.id]);
    // one undo step takes it all back
    app.undo();
    expect(app.show.fixtures.map((f: any) => f.id)).toEqual(['p1', 'p2', 'fg']);
    expect(app.show.fixtures.find((f: any) => f.id === 'p2').universe).toBe(0);
    expect(app.show.groups.map((x: any) => x.name)).toEqual(['Front']);
  });
  it('two lights on the same channels are said on the row; a mode that isn\'t there takes the first, said', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const plan = app.patchPlan('Name,Type,Mode,Address\nNew one,Dimmer + RGBW,9 ch,2\nP1,,,1');
    expect(plan.items[0].warn).toMatch(/no mode "9 ch".*shares channels with P2/);
    expect(plan.items[1].kind).toBe('same');
    // a type from My fixtures goes into the show when it's used
    app.myTypes = [{ id: 'user:bar', manufacturer: 'Rent', model: 'Bar 4', source: 'user', modes: [{ name: '4ch', channels: [{ name: 'R', attr: 'red' }, { name: 'G', attr: 'green' }, { name: 'B', attr: 'blue' }, { name: 'D', attr: 'intensity' }] }] }];
    const p = app.patchPlan('Name,Maker,Type,Universe,Address\nBar A,Rent,Bar 4,2,1\nBar B,Other,Bar 4,2,5');
    expect(p.items.map((i: any) => i.kind)).toEqual(['new', 'skip']);
    app.applyPatchPlan(p.items);
    expect(app.show.fixtureTypes.some((t: any) => t.id === 'user:bar')).toBe(true);
    expect(planPatch([], app.show, [])).toEqual([]);
  });
});

describe('R34-8 My fixtures: asked, managed, shared', () => {
  it('a colleague\'s file keeps its 40 types in the show; Keep in My fixtures takes them, mended', async () => {
    const store = memStore();
    const { app } = await freshApp();
    const many = Array.from({ length: 40 }, (_, i) => ({ ...BAR, id: `user:t${i}`, model: `Par ${i}` }));
    await app.importShow(new File([fileWith(many)], 'Colleague show.luxdmx.json', { type: 'application/json' }));
    expect(store.size).toBe(0);
    expect(app.myTypes).toEqual([]);
    expect(app.show.fixtureTypes).toHaveLength(40);          // (the show has them all the same)
    expect(app.typesOffer.types).toHaveLength(40);
    expect(await app.keepFileTypes()).toBe(40);
    expect(app.myTypes).toHaveLength(40);
    // (kept as the show had them, defaults made safe on the way in: the strobe default taken back)
    expect(app.myTypes[0].modes[0].channels[4].default ?? 0).toBe(0);
    expect(app.typesOffer.types).toEqual([]);
    // the same file again: nothing new to offer
    await app.importShow(new File([fileWith(many, 'Second')], 'Second.luxdmx.json', { type: 'application/json' }));
    expect(app.typesOffer.types).toEqual([]);
  });
  it('which shows use a type, rename (My fixtures only), forget', async () => {
    const store = memStore({ s1: fileWith([BAR], 'Bar gig'), s2: fileWith([], 'Empty one') });
    const { app } = await freshApp();
    await app.addMyTypes([BAR, { ...BAR, id: 'user:other', model: 'Other' }]);
    expect(app.myTypes.map((t: FixtureType) => t.model)).toEqual(['Bar 7', 'Other']);
    const use = await app.typeUse();
    expect(use.get('user:bar7')).toEqual({ shows: ['Bar gig'], lights: 1 });
    expect(use.get('user:other')).toBeUndefined();
    await app.renameMyType('user:bar7', '  Bar 7 (rental stock)  ');
    expect((store.get('user:bar7') as FixtureType).model).toBe('Bar 7 (rental stock)');
    await app.forgetMyType('user:other');
    expect([...store.keys()]).toEqual(['user:bar7']);
  });
  it('a types file: out and back in, mended, generic and broken ones left out and said', () => {
    const text = typesFileText([BAR]);
    expect(JSON.parse(text)).toMatchObject({ format: 'luxdmx-types', version: 1 });
    const notes: string[] = [];
    const back = readTypesFile(JSON.stringify({ format: 'luxdmx-types', version: 1, types: [BAR, { id: 'user:x', modes: 'nope' }, { id: 'gen-dimmer', source: 'generic', model: 'Dimmer', manufacturer: 'Generic', modes: [{ name: '1', channels: [{ name: 'D', attr: 'intensity' }] }] }, BAR] }), notes);
    expect(back.map((t) => t.id)).toEqual(['user:bar7']);
    expect(notes.join('; ')).toMatch(/3 of its types couldn't be used/);
    expect(() => readTypesFile('{"format":"luxdmx-show"}')).toThrow(/isn't a LuxDMX fixture types file/);
    expect(() => readTypesFile('nope')).toThrow(/readable JSON/);
  });
});

describe('R34-10 many shows: client, search and sort, a backup nudge', () => {
  it('who a show is for: kept in the file (1.9.0), mended, in the list record; an old file opens and saves as it was', async () => {
    const { app } = await freshApp();
    await app.setClient(app.showId, '  Hotel Krone, bar  ');
    expect(app.show.meta.client).toBe('Hotel Krone, bar');
    expect((app as any).metaOf().client).toBe('Hotel Krone, bar');
    app.undo();
    expect(app.show.meta.client).toBeUndefined();
    const notes: string[] = [];
    const s = parseShow(JSON.stringify({ ...JSON.parse(fileWith([])), meta: { name: 'X', created: '2026-01-01T00:00:00Z', modified: '2026-01-01T00:00:00Z', client: 42 }, settings: { bpm: 120, contact: '   ' } }), notes);
    expect(s.meta.client).toBeUndefined();
    expect(s.settings.contact).toBeUndefined();
    const long = parseShow(JSON.stringify({ ...JSON.parse(fileWith([])), meta: { name: 'X', created: '2026-01-01T00:00:00Z', modified: '2026-01-01T00:00:00Z', client: 'c'.repeat(300) }, settings: { bpm: 120, contact: 'k'.repeat(900) } }));
    expect([long.meta.client!.length, long.settings.contact!.length]).toEqual([120, 500]);
    // an old file without them: the same file but its version
    const old = JSON.parse(fileWith([BAR]));
    const again = JSON.parse(serializeShow(parseShow(JSON.stringify(old))));
    expect(again.formatVersion).toBe('1.25.0');
    expect(again.meta.client).toBeUndefined();
    expect(again.settings.contact).toBeUndefined();
  });
  it('the nudge: shows with changes in no file for two weeks, never empty ones; put off for a week', async () => {
    const { atRisk, nudgeText, nudgeOff, putOff } = await import('./ui/backupNudge');
    const day = 864e5, now = Date.parse('2026-12-25T12:00:00Z');
    const m = (id: string, modified: number, created?: number, fixtures = 3) => ({ id, name: id, modified: new Date(modified).toISOString(), ...(created ? { created: new Date(created).toISOString() } : {}), fixtures, cues: 1, thumb: '' });
    const shows = [
      m('never old', now - 1 * day, now - 20 * day), m('never new', now - 1 * day, now - 3 * day), m('empty', now - 30 * day, now - 30 * day, 0),
      m('saved old changed', now - 2 * day), m('saved old same', now - 30 * day), m('saved new changed', now - 1 * day), m('no created', now - 15 * day),
    ].map((x) => (x.name === 'empty' ? { ...x, cues: 0 } : x));
    const saved = { 'saved old changed': new Date(now - 20 * day).toISOString(), 'saved old same': new Date(now - 20 * day).toISOString(), 'saved new changed': new Date(now - 3 * day).toISOString() };
    const r = atRisk(shows, saved, now);
    expect(r.map((x) => x.id)).toEqual(['never old', 'saved old changed', 'no created']);
    expect(nudgeText(r)).toBe('3 shows ("never old", "saved old changed", "no created") have had changes in no file for over 14 days: they\'re only in this browser. A backup keeps them if this laptop goes');
    expect(nudgeText(r.slice(0, 1))).toMatch(/^"never old" has had changes/);
    expect(nudgeOff(now)).toBe(false);
    putOff(7, now);
    expect(nudgeOff(now + 6 * day)).toBe(true);
    expect(nudgeOff(now + 8 * day)).toBe(false);
  });
});

describe('R34-7 the install handover for the client', () => {
  it('their buttons, the timetable with sunset and days, the power cut said honestly, the address and boxes, the child lock, who to call', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.pages = [{ id: 'pg', name: 'Bar', widgets: [
      { id: 'w1', type: 'cue', list: 'L', cue: 'c1', key: 'q' }, { id: 'w2', type: 'special', do: 'blackout' }, { id: 'w3', type: 'fader', target: 'grand' }, { id: 'w4', type: 'label', label: 'Hello' },
    ] }];
    app.show.settings.schedule = [
      { id: 's1', at: '17:00', do: { do: 'goto', list: 'L', cue: 'c1' }, days: [1, 2, 3, 4, 5] },
      { id: 's2', at: '18:00', sun: 'set', offset: 30, do: { do: 'goto', list: 'L', cue: 'c2' } },
      { id: 's3', at: '02:00', days: [6, 0], do: { do: 'off' } },
    ];
    app.show.settings.place = { lat: 48.1, lon: 11.6 };
    app.show.outputs.devices = [{ host: '192.168.1.40' }, { host: 'link' }];
    app.show.meta.client = 'Hotel <Krone>';
    app.setContact('  Lichtverleih Maier\n0171 2345678 ');
    expect(app.show.settings.contact).toBe('Lichtverleih Maier\n0171 2345678');
    app.undo();
    expect(app.show.settings.contact).toBeUndefined();
    app.setContact('Lichtverleih Maier\n0171 2345678');
    app.show.settings.lockPin = 'h1:00000000000000';
    const h = app.installSheet();
    expect(h.pages[0].buttons).toEqual([
      { label: 'Warm', key: 'q', what: 'puts this look on' }, { label: 'Blackout', key: '', what: 'everything dark, tap again to come back' }, { label: 'Grand master', key: '', what: 'a slider: drag it up and down' }]);
    expect(h.boxes).toEqual(['192.168.1.40', 'LuxDMX Link on this computer']);
    const { installSheetHtml, daysSaid, whenSaid } = await import('./export/installSheet');
    expect([daysSaid([1, 2, 3, 4, 5]), daysSaid([6, 0]), daysSaid(), daysSaid([5, 1])]).toEqual(['Monday to Friday', 'weekends', 'every day', 'Mo Fr']);
    expect(whenSaid(app.show.settings.schedule[1], h.place, new Date('2026-06-21T12:00:00'))).toMatch(/^30 min after sunset \(today 2\d:\d\d\)$/);
    const html = installSheetHtml(app.show, h, new Date('2026-06-21T12:00:00'));
    expect(html).toContain('Your lights: ');
    expect(html).toContain('Hotel &lt;Krone&gt;');                // (escaped)
    expect(html).not.toContain('<Krone>');
    expect(html).toContain('<kbd>Q</kbd>');
    expect(html).toMatch(/<b>17:00<\/b><\/td><td[^>]*>Monday to Friday<\/td><td>play 1\. Warm \(Moods\)/);
    expect(html).toContain('weekends');
    expect(html).toContain('Skip tonight');
    expect(html).toContain('after a power cut the box starts with nothing to send');
    expect(html).toContain('LuxDMX Link');
    expect(html).toContain('The lock is a child lock, not security');
    expect(html).toContain('type the PIN');
    expect(html).toContain('Lichtverleih Maier<br>0171 2345678');
    expect(html).toContain('<svg');                                // (the address as a QR code)
    expect(html).not.toMatch(/<script|onclick=/);                  // (the CSP: nothing inline that runs)
    // no buttons and no timetable: the looks of the list, no clock part, a line to write a number on
    app.show.pages = []; app.show.settings.schedule = []; app.setContact(''); delete app.show.settings.lockPin;
    const bare = installSheetHtml(app.show, app.installSheet());
    expect(bare).toContain('tap a look');
    expect(bare).not.toContain('By the clock');
    expect(bare).toContain('Call: <span class="line">');
  });
});

describe('R34-9 My looks: kept across shows, put on another show\'s lights', () => {
  // a show with a front of 2 RGB PARs (group Front), a head, a fog machine; a look on all of them
  async function source() {
    const r = await freshApp();
    const { app } = r;
    app.show.meta.name = 'Bar A';
    app.show.fixtures.push(
      { id: 'a1', name: 'Front L', typeId: 'gen-rgb', mode: '', universe: 0, address: 1, x: 0.2, y: 0.3 },
      { id: 'a2', name: 'Front R', typeId: 'gen-rgb', mode: '', universe: 0, address: 4, x: 0.8, y: 0.3 },
      { id: 'h1', name: 'Head', typeId: 'gen-mover8', mode: '', universe: 0, address: 10, x: 0.5, y: 0.7 },
      { id: 'fg', name: 'Fog', typeId: 'gen-fog', mode: '', universe: 0, address: 20, x: 0.5, y: 0.9 },
    );
    app.show.groups.push({ id: 'g', name: 'Front', fixtures: ['a1', 'a2'] });
    app.show.presets.push({ id: 'pr', name: 'Amber', kind: 'color', values: { color: { r: 1, g: 0.5, b: 0 } } });
    app.show.cueLists.push({ id: 'L', name: 'Moods', end: 'stop', cues: [{ id: 'c1', name: 'Warm bar', fade: 3, advance: { mode: 'manual' }, values: {
      a1: { intensity: 1, color: { preset: 'pr' } }, a2: { intensity: 0.5, color: { r: 0, g: 0, b: 1 } }, h1: { intensity: 0.8, pan: 0.25, tilt: 0.6, gobo: 0.3, raw: { 5: 200 } }, fg: { fog: 1 } } }] });
    app.checkpoint();
    return r;
  }
  it('kept by kind, group and place, presets looked up, no fog, no gobo or raw', async () => {
    const { app } = await source();
    const look = app.keepCueLook('L', 'c1');
    expect(look.name).toBe('Warm bar');
    expect(look.fade).toBe(3);
    expect(look.from).toBe('Bar A');
    expect(look.lights.map((l: any) => [l.name, l.kind, l.groups])).toEqual([['Front L', 'par', ['Front']], ['Front R', 'par', ['Front']], ['Head', 'mover', []]]);
    expect(look.lights[0].values).toEqual({ intensity: 1, color: { r: 1, g: 0.5, b: 0 } });
    expect(look.lights[2].values).toEqual({ intensity: 0.8, pan: 0.25, tilt: 0.6 });
    // kept in this browser: a new app (another show) has it
    const { app: b } = await freshApp({ keepStorage: true });
    expect(b.myLooks.map((l: any) => l.name)).toEqual(['Warm bar']);
  });
  it('another show: by group name, then by kind spread over all, fog never; one undo step; into the programmer', async () => {
    const { app } = await source();
    const look = app.keepCueLook('L', 'c1');
    const { app: b } = await freshApp({ keepStorage: true });
    await b.newShow();
    // 8 PARs: 2 in a group "front" (other case), 6 in a row behind; an RGBW bar; a fog machine
    for (let i = 0; i < 8; i++) b.show.fixtures.push({ id: `p${i}`, name: `PAR ${i + 1}`, typeId: i < 2 ? 'gen-rgb' : 'gen-drgbw', mode: '', universe: 0, address: 1 + i * 5, x: i < 2 ? 0.3 + i * 0.4 : (i - 2) / 5, y: i < 2 ? 0.2 : 0.6 });
    b.show.fixtures.push({ id: 'fog', name: 'Fog', typeId: 'gen-fog', mode: '', universe: 0, address: 100, x: 0.5, y: 0.9 });
    b.show.groups.push({ id: 'gf', name: 'front', fixtures: ['p0', 'p1'] });
    b.show.cueLists.push({ id: 'M', name: 'Main', end: 'stop', cues: [] });
    b.checkpoint();
    const here = b.lookHere(look.id);
    // the group: left gets the left one (amber, full), right the right one (blue, half)
    expect(here.values.p0).toEqual({ intensity: 1, color: { r: 1, g: 0.5, b: 0 } });
    expect(here.values.p1).toEqual({ intensity: 0.5, color: { r: 0, g: 0, b: 1 } });
    // the row behind: left half from the left PAR, right half from the right one
    expect([2, 3, 4, 5, 6, 7].map((i) => here.values[`p${i}`].intensity)).toEqual([1, 1, 1, 0.5, 0.5, 0.5]);
    expect(here.values.fog).toBeUndefined();
    expect(here.none).toEqual([]);
    const r = b.insertLook(look.id, 'M');
    expect(r).toMatchObject({ list: 'M', lights: 8 });
    const cue = b.show.cueLists[0].cues[0];
    expect([cue.name, cue.fade, Object.keys(cue.values).length]).toEqual(['Warm bar', 3, 8]);
    b.undo();
    expect(b.show.cueLists[0].cues).toEqual([]);
    expect(b.lookToProgrammer(look.id)).toBe(8);
    expect(Object.keys(b.programmer)).toHaveLength(8);
    // a show with no list: a list "My looks" is made for it
    const { app: c } = await freshApp({ keepStorage: true });
    await c.newShow();
    c.show.fixtures.push({ id: 'd', name: 'Dim', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 });
    c.checkpoint();
    const r2 = c.insertLook(look.id);
    expect(c.show.cueLists.map((l: any) => l.name)).toEqual(['My looks']);
    expect(c.show.cueLists[0].cues[0].values.d).toEqual({ intensity: 1 });       // (a dimmer: the PAR's level, no colour)
    expect(r2.lights).toBe(1);
  });
  it('a looks file: out and in, mended; a backup carries them', async () => {
    const { app } = await source();
    const look = app.keepCueLook('L', 'c1');
    const { looksFileText, readLooksFile, mendLook } = await import('./model/lookLib');
    const notes: string[] = [];
    const back = readLooksFile(looksFileText([look, { id: 'x', name: 'bad', lights: 'no' } as any, { ...look, id: 'fogonly', lights: [{ kind: 'fog', values: { fog: 1 } }] }]), notes);
    expect(back.map((l) => l.id)).toEqual([look.id]);
    expect(notes[0]).toMatch(/2 of its looks couldn't be used/);
    expect(mendLook({ id: 'h', name: 'H', lights: [{ kind: 'par', x: 9, values: { intensity: 7, fog: 1, color: { r: 2, g: 0, b: 0 } } }] })!.lights[0]).toMatchObject({ x: 1, values: { intensity: 1, color: { r: 1, g: 0, b: 0 } } });
    expect(() => readLooksFile('{"format":"luxdmx-types"}')).toThrow(/isn't a LuxDMX looks file/);
    app.forgetLook(look.id);
    expect(app.myLooks).toEqual([]);
    expect(app.addLooks(back)).toBe(1);
    const { makeBackup, readBackup } = await import('./store/backup');
    const b = readBackup(makeBackup({ shows: [], types: [], looks: app.myLooks }));
    expect(b.looks?.map((l) => l.name)).toEqual(['Warm bar']);
    expect(readBackup(makeBackup({ shows: [], types: [] })).looks).toBeUndefined();
  });
});
