// @vitest-environment happy-dom
// Round 34 (review 34: a rental company's files, and the app's own safety and data safety):
// R34-1 a type's channel default never fogs, strobes or fires a machine on its own (mend + engine),
// R34-3 a broken fixture type from a backup, an MVR or the store never breaks Add fixtures,
// R34-4 a bundle never replaces another show's song or venue, R34-5 zip limits, R34-12 friendly
// import errors and a mode's size.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deflateSync, strToU8, zipSync } from 'fflate';
import { freshApp } from './app.harness';
import { parseShow, serializeShow } from './model/format';
import { mendFixtureType } from './model/mend';
import { safeDefault } from './model/safety';
import { readBackup, makeBackup } from './store/backup';
import { keepBundled, remapStore, unbundle } from './store/bundle';
import { inflateCapped, unzipSafe, ZipLimitError, ENTRY_LIMITS } from './store/zipLimits';
import { fromOfl } from './import/ofl';
import { readFixture, importFixtureFile } from './import/file';
import { fromQxf } from './import/qxf';
import { fromGdtf } from './import/gdtf';
import type { FixtureType } from './model/types';

afterEach(() => { vi.doUnmock('./store/shows'); });

// A colleague's show: a PAR whose strobe and fog channels default to full, a fogger and a flame
// projector at full, a machine whose program defaults to "Auto 1", a strobe whose default is in its
// "Open" range (that one is fine). One look: the PAR at 10 %.
const PAR: FixtureType = { id: 'user:par', manufacturer: 'Cheap', model: 'Par', source: 'user', modes: [{ name: '3ch', channels: [
  { name: 'Dim', attr: 'intensity', default: 255 }, { name: 'Strobe', attr: 'strobe', default: 255 }, { name: 'Fog', attr: 'fog', default: 255 }] }] };
const FOGGER: FixtureType = { id: 'user:fogger', manufacturer: 'Cheap', model: 'Fogger', source: 'user', modes: [{ name: '1ch', channels: [{ name: 'Fog', attr: 'fog', default: 255 }] }] };
const FLAME: FixtureType = { id: 'user:flame', manufacturer: 'Cheap', model: 'Flame', source: 'user', modes: [{ name: '2ch', channels: [
  { name: 'Fire', attr: 'flame', default: 255 }, { name: 'Program', attr: 'effectMacro', default: 200, ranges: [{ from: 0, to: 9, label: 'Off' }, { from: 10, to: 255, label: 'Auto 1' }] }] }] };
const OPEN: FixtureType = { id: 'user:open', manufacturer: 'Cheap', model: 'Strobe open', source: 'user', modes: [{ name: '2ch', channels: [
  { name: 'Dim', attr: 'intensity' }, { name: 'Strobe', attr: 'strobe', default: 5, ranges: [{ from: 0, to: 9, label: 'Open' }, { from: 10, to: 255, label: 'Strobe slow to fast' }] }] }] };
const types = () => JSON.parse(JSON.stringify([PAR, FOGGER, FLAME, OPEN])) as FixtureType[];
const fixtures = () => [
  { id: 'a', name: 'Par', typeId: 'user:par', mode: '3ch', universe: 0, address: 1, x: 0.2, y: 0.2 },
  { id: 'c', name: 'Fog', typeId: 'user:fogger', mode: '1ch', universe: 0, address: 10, x: 0.6, y: 0.2 },
  { id: 'b', name: 'Flame', typeId: 'user:flame', mode: '2ch', universe: 0, address: 20, x: 0.4, y: 0.2 },
  { id: 'o', name: 'Open', typeId: 'user:open', mode: '2ch', universe: 0, address: 30, x: 0.8, y: 0.2 },
];
function hostile(extra: Record<string, unknown> = {}) {
  return {
    format: 'luxdmx-show', formatVersion: '1.8.0', minReaderVersion: '1.0.0', requiredFeatures: [],
    meta: { name: 'Nice bar show', created: '2026-01-01T00:00:00Z', modified: '2026-01-01T00:00:00Z' },
    fixtureTypes: types(), fixtures: fixtures(), groups: [], presets: [], effects: [], pages: [],
    cueLists: [{ id: 'L', name: 'Moods', end: 'stop', cues: [{ id: 'c1', name: 'Warm', values: { a: { intensity: 0.1 } }, fade: 0, advance: { mode: 'manual' } }] }],
    outputs: { devices: [] }, settings: { bpm: 120, ...extra }, extensions: {},
  };
}
// what goes out on universe 0, the whole frame
async function wired() {
  const r = await freshApp();
  const frames: number[][] = [];
  r.app.bridges[0].send = (uni: number, data: Uint8Array) => { if (uni === 0) frames.push([...data]); };
  return { ...r, frames, last: () => frames.at(-1) ?? [] };
}
const pick = (d: number[]) => ({ parInt: d[0], parStrobe: d[1], parFog: d[2], fogger: d[9], flame: d[19], program: d[20], openStrobe: d[30] });

describe('R34-1 a channel default never fogs, strobes or fires on its own', () => {
  it('safeDefault: off for fog, fire, enable; a strobe only at a quiet default; a shutter out of its strobe range; a machine program at off', () => {
    expect(safeDefault({ name: '', attr: 'fog', default: 255 }, false)).toBe(0);
    expect(safeDefault({ name: '', attr: 'haze', default: 40 }, false)).toBe(0);
    expect(safeDefault({ name: '', attr: 'flame', default: 255 }, true)).toBe(0);
    expect(safeDefault({ name: '', attr: 'enable', default: 255 }, true)).toBe(0);
    expect(safeDefault({ name: '', attr: 'strobe', default: 255 }, false)).toBe(0);
    expect(safeDefault(OPEN.modes[0].channels[1], false)).toBe(5);
    expect(safeDefault({ name: '', attr: 'strobe', default: 200, ranges: [{ from: 0, to: 7, label: 'No strobe' }, { from: 8, to: 255, label: 'Strobe' }] }, false)).toBe(0);
    expect(safeDefault({ name: '', attr: 'strobe', default: 200, ranges: [{ from: 0, to: 7, label: 'Strobe fast' }, { from: 8, to: 20, label: 'Off' }, { from: 21, to: 255, label: 'Strobe' }] }, false)).toBe(8);
    expect(safeDefault({ name: '', attr: 'shutter', default: 200, ranges: [{ from: 0, to: 9, label: 'Closed', kind: 'closed' }, { from: 10, to: 19, label: 'Open', kind: 'open' }, { from: 20, to: 255, label: 'Strobe', kind: 'strobe' }] }, false)).toBe(15);
    expect(safeDefault({ name: '', attr: 'shutter', default: 15, ranges: [{ from: 10, to: 19, label: 'Open', kind: 'open' }, { from: 20, to: 255, label: 'Strobe', kind: 'strobe' }] }, false)).toBe(15);
    expect(safeDefault(FLAME.modes[0].channels[1], true)).toBe(0);
    expect(safeDefault({ ...FLAME.modes[0].channels[1], default: 5 }, true)).toBe(5);
    // (a light's own program, not a machine's: as it is; plain channels: as they are)
    expect(safeDefault(FLAME.modes[0].channels[1], false)).toBe(200);
    expect(safeDefault({ name: '', attr: 'pan', default: 128 }, false)).toBe(128);
  });

  it('mend takes those defaults back, said once per type, the quiet strobe default stays', () => {
    const notes: string[] = [];
    const s = parseShow(JSON.stringify(hostile()), notes);
    const ch = (id: string) => s.fixtureTypes.find((t) => t.id === id)!.modes[0].channels;
    expect(ch('user:par').map((c) => c.default)).toEqual([255, undefined, undefined]);
    expect(ch('user:fogger')[0].default).toBeUndefined();
    expect(ch('user:flame').map((c) => c.default)).toEqual([undefined, undefined]);
    expect(ch('user:open')[1].default).toBe(5);
    expect(notes.filter((n) => n.includes('sit at off now') || n.includes('sits at off now'))).toHaveLength(3);
    expect(notes.join('\n')).toContain('Fixture type "Par": its strobe and fog channels had a default that would fog the room with nothing asking');
    // (read again, nothing more to say)
    const again: string[] = [];
    parseShow(serializeShow(s), again);
    expect(again.filter((n) => n.includes('at off now'))).toEqual([]);
  });

  it('engine: a type that never went through mend (pushed in place) still sends nothing dangerous on the first GO, and the strobe limit holds', async () => {
    const { app, tick, last } = await wired();
    app.show.fixtureTypes.push(...types());
    app.show.fixtures.push(...fixtures());
    app.show.cueLists.push(hostile().cueLists[0]);
    app.show.settings.strobeMax = 0;
    app.go('L'); tick(5);
    expect(pick(last())).toEqual({ parInt: 26, parStrobe: 0, parFog: 0, fogger: 0, flame: 0, program: 0, openStrobe: 5 });
    // armed: the machine still waits for a look that asks, its default doesn't fire it
    app.sfxArmed = true; tick(5);
    expect(pick(last())).toMatchObject({ flame: 0, program: 0, fogger: 0, parFog: 0 });
  });

  it('opening the file while another show plays: the first frame after the open has no fog or strobe, nor after its first GO', async () => {
    const { app, tick, last, frames } = await wired();
    const { smallShow } = await import('./app.harness');
    smallShow(app);
    app.go('L'); tick(3);
    const box = app.bridges[0], h = hostile();
    h.cueLists[0].id = 'H';
    app.replaceShow(parseShow(JSON.stringify(h)));
    app.bridges = [box];
    frames.length = 0;
    tick(1);
    expect(pick(last())).toMatchObject({ parStrobe: 0, parFog: 0, fogger: 0, flame: 0, program: 0 });
    tick(4);
    for (const f of frames) expect([f[1], f[2], f[9], f[19], f[20]]).toEqual([0, 0, 0, 0, 0]);
    app.go('H'); tick(5);
    expect(pick(last())).toEqual({ parInt: 26, parStrobe: 0, parFog: 0, fogger: 0, flame: 0, program: 0, openStrobe: 5 });
  });

  it('a look that asks for fog or a strobe still gets it (the default is off, not the channel)', async () => {
    const { app, tick, last } = await wired();
    const box = app.bridges[0];
    app.replaceShow(parseShow(JSON.stringify(hostile())));
    app.bridges = [box];
    app.show.cueLists[0].cues[0].values = { a: { intensity: 1, strobe: 0.5 }, c: { fog: 1 } };
    app.show.settings.strobeMax = 1;      // (the channel's own value, not the strobe limit: none, R45-2)
    app.go('L'); tick(5);
    const d = last();
    expect(d[1]).toBeGreaterThan(100);
    expect(d[9]).toBe(255);
  });
});

describe('R34-3 broken fixture types never break Add fixtures', () => {
  const broken = [
    { id: 'user:evil', manufacturer: 'Evil', model: 'Broken modes', source: 'user', modes: 'nope' },
    { id: 'user:evil2', manufacturer: 'Evil', model: 'No modes', source: 'user' },
    { id: 'user:evil3', manufacturer: 'Evil', model: 'Null channels', source: 'user', modes: [{ name: 'x', channels: null }] },
    { manufacturer: 'Evil', model: 'No id', modes: [] },
    'not even an object',
    { id: 'user:ok', manufacturer: 'Fine', model: 'Par', source: 'user', modes: [{ name: '1ch', channels: [{ name: 'Fog', attr: 'fog', default: 200 }] }] },
  ];
  it('mendFixtureType: the usable one comes back mended, the rest undefined with a note', () => {
    const notes: string[] = [];
    const out = broken.map((t) => mendFixtureType(t, notes));
    expect(out.map((t) => t?.id)).toEqual([undefined, undefined, undefined, undefined, undefined, 'user:ok']);
    expect(out[5]!.modes[0].channels[0].default).toBeUndefined();
    expect(notes.join('\n')).toContain('"Broken modes" has no mode with channels in it: left out');
  });
  it('a backup with them: only the good one comes in, the rest said', () => {
    const zip = zipSync({
      'backup.json': strToU8(JSON.stringify({ format: 'luxdmx-backup', version: 1, made: '2026-01-01', shows: [], types: 'my-fixtures.json' })),
      'my-fixtures.json': strToU8(JSON.stringify(broken)),
    });
    const b = readBackup(zip);
    expect(b.types.map((t) => t.id)).toEqual(['user:ok']);
    expect(b.notes?.length).toBeGreaterThan(2);
  });
  it('My fixtures with a broken one stored: listed without it, offered to forget, Forget takes it out of the store', async () => {
    const mem = new Map<string, unknown>(broken.filter((t) => typeof t === 'object' && (t as { id?: string }).id).map((t) => [(t as { id: string }).id, t]));
    vi.doMock('./store/shows', async (orig) => ({ ...(await orig<object>()),
      listMyTypes: async () => [...mem.values()], saveMyType: async (t: { id: string }) => { mem.set(t.id, t); }, deleteMyType: async (id: string) => { mem.delete(id); } }));
    const { app } = await freshApp();
    await app.refreshMyTypes();
    expect(app.myTypes.map((t: FixtureType) => t.id)).toEqual(['user:ok']);
    expect(app.brokenTypes.map((b: { id: string }) => b.id).sort()).toEqual(['user:evil', 'user:evil2', 'user:evil3']);
    // (the mended one written back: next time nothing to say)
    expect((mem.get('user:ok') as FixtureType).modes[0].channels[0].default).toBeUndefined();
    await app.forgetBrokenTypes();
    expect([...mem.keys()]).toEqual(['user:ok']);
    expect(app.brokenTypes).toEqual([]);
  });
  it('an MVR whose own types file is broken: opens, the light found as any other', async () => {
    const { fromMvrFile } = await import('./import/mvr');
    const { mvrArchive } = await import('./export/mvr');
    const { emptyShow } = await import('./model/format');
    const s = emptyShow('Rig');
    s.fixtureTypes = [{ id: 'user:p', manufacturer: 'Me', model: 'Par', source: 'user', modes: [{ name: '3ch', channels: [{ name: 'R', attr: 'red' }, { name: 'G', attr: 'green' }, { name: 'B', attr: 'blue' }] }] }];
    s.fixtures = [{ id: 'f1', name: 'Par 1', typeId: 'user:p', mode: '3ch', universe: 0, address: 1, x: 0.5, y: 0.5 } as never];
    const { unzipSync } = await import('fflate');
    const files = unzipSync(mvrArchive(s).bytes);
    const own = JSON.parse(new TextDecoder().decode(files['luxdmx-types.json']));
    for (const t of own.types) t.modes = [{ name: '3ch', channels: 'nope' }];
    files['luxdmx-types.json'] = strToU8(JSON.stringify(own));
    const { show, report } = await fromMvrFile(zipSync(files), async () => undefined, 'rig');
    expect(show.fixtures).toHaveLength(1);
    expect(report.notes.join(' ')).toContain('no mode with channels');
  });
});

describe('R34-4 a bundle never replaces somebody else\'s song or venue', () => {
  const key = async (b: Blob) => `sha256-${[...new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer())).subarray(0, 16)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
  const deps = (songs: Map<string, Blob>, models: Map<string, Blob>) => ({
    contentKey: key, isContentKey: (k: string) => /^(sha256|h53)-/.test(k),
    getSong: async (k: string) => songs.get(k), putSong: async (k: string, b: Blob) => { songs.set(k, b); },
    getModel: async (k: string) => models.get(k), putModel: async (k: string, b: Blob) => { models.set(k, b); },
  });
  const text = (b?: Blob) => b?.text();
  it('a content key naming another recording: kept under its own key, the old one untouched, the show told', async () => {
    const real = new Blob(['the couple\'s first dance, the real recording']);
    const songs = new Map([[await key(real), real]]), models = new Map<string, Blob>();
    const k0 = await key(real), evil = new Blob(['SOMETHING ELSE ENTIRELY']);
    const r = await keepBundled({ songs: [{ key: k0, blob: evil }] }, deps(songs, models));
    expect(await text(songs.get(k0))).toBe('the couple\'s first dance, the real recording');
    expect(r.wrong).toBe(1);
    const k1 = await key(evil);
    expect(r.remap.get(k0)).toBe(k1);
    expect(await text(songs.get(k1))).toBe('SOMETHING ELSE ENTIRELY');
    const json = remapStore(JSON.stringify({ timeline: { audio: { store: k0, name: 'x.mp3' } } }), r.remap);
    expect(JSON.parse(json).timeline.audio.store).toBe(k1);
  });
  it('the right key: stored as it is, nothing said', async () => {
    const songs = new Map<string, Blob>(), b = new Blob(['a song']);
    const r = await keepBundled({ songs: [{ key: await key(b), blob: b }] }, deps(songs, new Map()));
    expect(r.remap.size).toBe(0); expect(r.wrong).toBe(0);
    expect(await text(songs.get(await key(b)))).toBe('a song');
  });
  it('an old-style key and the venue: never over a different file under that key', async () => {
    const songs = new Map([['show1:song.mp3', new Blob(['theirs'])], ['show1:same.mp3', new Blob(['same'])]]), models = new Map([['show1:club.glb', new Blob(['their venue'])]]);
    const r = await keepBundled({ songs: [{ key: 'show1:song.mp3', blob: new Blob(['mine']) }, { key: 'show1:same.mp3', blob: new Blob(['same']) }], model: { key: 'show1:club.glb', blob: new Blob(['my venue']) } }, deps(songs, models));
    expect(await text(songs.get('show1:song.mp3'))).toBe('theirs');
    expect(await text(songs.get(r.remap.get('show1:song.mp3')!))).toBe('mine');
    expect(r.remap.has('show1:same.mp3')).toBe(false);
    expect(await text(models.get('show1:club.glb'))).toBe('their venue');
    expect(await text(models.get(r.remap.get('show1:club.glb')!))).toBe('my venue');
  });
});

describe('R34-5 zip limits', () => {
  const MB = 1 << 20;
  it('a deflated 150 MB show in a 150 KB bundle is refused from the directory, before anything is unpacked', async () => {
    const body = new Uint8Array(150 * MB).fill(0x20);
    const zip = zipSync({ 'show.luxdmx.json': [body, { level: 9 }], 'manifest.json': strToU8(JSON.stringify({ format: 'luxdmx-bundle', version: 1, show: 'show.luxdmx.json', songs: [] })) });
    expect(zip.length).toBeLessThan(400 * 1024);
    const t0 = performance.now();
    await expect(unbundle(zip)).rejects.toThrow(/unpacks to 150 MB, more than such a file can be \(64 MB at most\)/);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
  it('a ratio over 200:1 under the size cap is refused too; a real show packs and opens', async () => {
    const zip = zipSync({ 'show.luxdmx.json': [new Uint8Array(20 * MB).fill(0x20), { level: 9 }], 'manifest.json': strToU8('{"format":"luxdmx-bundle","version":1,"show":"show.luxdmx.json","songs":[]}') });
    await expect(unbundle(zip)).rejects.toThrow(/would unpack to 20 MB from .* times its size/);
    const fine = zipSync({ 'show.luxdmx.json': strToU8(JSON.stringify({ meta: { name: 'ok' }, pad: 'x'.repeat(1000) })) });
    expect(JSON.parse((await unbundle(fine)).json).meta.name).toBe('ok');
  });
  it('a directory that lies about the size: the unpacking stops at what it said', () => {
    const data = deflateSync(new Uint8Array(4 * MB));
    expect(() => inflateCapped(data, 100 * 1024, 'x')).toThrow(ZipLimitError);
    expect(inflateCapped(data, 4 * MB, 'x').length).toBe(4 * MB);
  });
  it('too many files, and only what is wanted is unpacked', () => {
    const many: Record<string, Uint8Array> = {};
    for (let i = 0; i < 5001; i++) many[`f${i}`] = new Uint8Array(0);
    expect(() => unzipSafe(zipSync(many), () => 1)).toThrow(/5001 files/);
    const z = zipSync({ 'a.txt': strToU8('a'), 'big.bin': [new Uint8Array(30 * MB), { level: 9 }] });
    expect(Object.keys(unzipSafe(z, (n) => (n === 'a.txt' ? 10 : undefined)))).toEqual(['a.txt']);
  });
  it('a backup whose show is a bomb, a GDTF whose description is: refused in words', () => {
    const backup = zipSync({ 'backup.json': strToU8(JSON.stringify({ format: 'luxdmx-backup', version: 1, made: 'x', shows: [{ id: 's', name: 'S', file: 'shows/S.luxdmx.json' }] })), 'shows/S.luxdmx.json': [new Uint8Array(70 * MB), { level: 9 }] });
    expect(() => readBackup(backup)).toThrow(/more than such a file can be/);
    const gdtf = zipSync({ 'description.xml': [new Uint8Array(ENTRY_LIMITS.gdtfDescription + 1), { level: 9 }], 'models/huge.glb': [new Uint8Array(1024), { level: 9 }] });
    expect(() => fromGdtf(gdtf)).toThrow(/more than such a file can be/);
    // (a real backup still opens)
    const ok = makeBackup({ shows: [{ id: 's', name: 'S', json: '{"meta":{"name":"S"}}' }], types: [] });
    expect(readBackup(ok).shows).toHaveLength(1);
  });
  it('a plain show file over 64 MB: refused before it is read', async () => {
    const { app } = await freshApp();
    const big = { size: 65 * MB, name: 'huge.luxdmx.json', slice: () => new Blob([new Uint8Array(4)]), text: async () => { throw new Error('read'); } } as unknown as File;
    await expect(app.importShow(big)).rejects.toThrow(/more than a show file can be \(64 MB at most\)/);
  });
});

describe('R34-12 imports say what is wrong, and a mode has a sane size', () => {
  it('an OFL file naming a channel "constructor": no JavaScript error, the name stays a name', () => {
    const j = JSON.parse('{"name":"X","categories":["Color Changer"],"availableChannels":{"Red":{"capability":{"type":"ColorIntensity","color":"Red"}}},"modes":[{"name":"m","channels":["constructor","toString","Red"]}]}');
    const t = readFixture(() => fromOfl('user/x', j, 'Me'), 'x.json', 'Open Fixture Library');
    expect(t.modes[0].channels.map((c) => [c.name, c.attr])).toEqual([['constructor', 'raw'], ['toString', 'raw'], ['Red', 'red']]);
  });
  it('a converter that trips over the file: said in words, not a TypeError', () => {
    expect(() => readFixture(() => { throw new TypeError("Cannot read properties of undefined (reading 'type')"); }, 'odd.json', 'Open Fixture Library')).toThrow(/^odd\.json: this Open Fixture Library file has something in it that isn't where a fixture file has it/);
    expect(() => readFixture(() => fromOfl('user/x', { name: 'X', modes: [{ name: 'm', channels: 7 }] }, 'Me'), 'x.json', 'Open Fixture Library')).toThrow(/^x\.json: /);
  });
  it('a QLC+ mode of 3000 channels without pixels is refused, said', () => {
    const chans = Array.from({ length: 3000 }, (_, i) => `<Channel Name="c${i}"><Group Byte="0">Intensity</Group></Channel>`).join('');
    const mode = `<Mode Name="big">${Array.from({ length: 3000 }, (_, i) => `<Channel Number="${i}">c${i}</Channel>`).join('')}</Mode><Mode Name="small"><Channel Number="0">c0</Channel></Mode>`;
    const x = `<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition"><Manufacturer>A</Manufacturer><Model>B</Model><Type>Dimmer</Type>${chans}${mode}</FixtureDefinition>`;
    const notes: string[] = [];
    const t = readFixture(() => fromQxf(x, 'b.qxf'), 'b.qxf', 'QLC+', notes);
    expect(t.modes.map((m) => m.name)).toEqual(['small']);
    expect(notes[0]).toContain('mode "big" has 3000 channels, more than one universe (512) and no pixels to split it by: left out');
    const only = x.replace(/<Mode Name="small">.*?<\/Mode>/, '');
    expect(() => readFixture(() => fromQxf(only, 'b.qxf'), 'b.qxf', 'QLC+')).toThrow(/^b\.qxf: .*3000 channels/);
  });
  it('a pixel mode over a universe stays (whole pixels on each universe)', () => {
    const t = mendFixtureType({ id: 'px', manufacturer: 'A', model: 'Matrix', modes: [{ name: 'rgb', channels: Array.from({ length: 900 }, (_, i) => ({ name: `c${i}`, attr: ['red', 'green', 'blue'][i % 3], cell: Math.floor(i / 3) })) }] }, []);
    expect(t?.modes[0].channels).toHaveLength(900);
  });
  it('importFixtureFile: a JSON that is no fixture, a file too big', async () => {
    await expect(importFixtureFile(new File(['{"name": 3}'], 'x.json'))).rejects.toThrow('this JSON is not an Open Fixture Library fixture');
    const big = { name: 'big.qxf', size: 9 << 20, text: async () => '' } as unknown as File;
    await expect(importFixtureFile(big)).rejects.toThrow(/more than a fixture file can be/);
  });
});
