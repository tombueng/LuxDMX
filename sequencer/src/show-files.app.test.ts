// @vitest-environment happy-dom
// Show files between laptops at a festival (review 43): cues pasted from another show find their
// lights by what they are and bring their presets (R43-5); what a newer app put on a light survives
// an Update (R43-6); a laser or pyro show is refused by an app that doesn't know them (R43-7); a show
// just opened from a file isn't nagged about backups (R43-8); a file that names no box doesn't take
// the box of the show before (R43-9).
import { describe, it, expect } from 'vitest';
import { freshApp, smallShow } from './app.harness';

const X = (tag: string) => ({ ['x_' + tag]: { from: 'newer app', tag } });

describe('unknown fields survive edits (R43-6)', () => {
  it('a file with unknown fields everywhere: opened, a cue updated, a preset updated, a light moved, saved: all still there', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const { parseShow, serializeShow } = await import('./model/format');
    const s = JSON.parse(serializeShow(app.show));
    Object.assign(s, X('top')); Object.assign(s.meta, X('meta')); Object.assign(s.settings, X('settings'));
    Object.assign(s.fixtures[0], X('fixture')); Object.assign(s.cueLists[0], X('list')); Object.assign(s.cueLists[0].cues[0], X('cue'));
    Object.assign(s.cueLists[0].cues[0].values.p1, X('value')); Object.assign(s.cueLists[0].cues[0].advance, X('advance'));
    s.presets.push({ id: 'pv', name: 'Half', kind: 'intensity', values: { intensity: 0.5, ...X('presetvalue') }, ...X('preset') });
    s.groups = [{ id: 'g1', name: 'G', fixtures: ['p1'], ...X('group') }];
    app.replaceShow(parseShow(JSON.stringify(s)));
    app.currentList = 'L'; app.go('L'); app.tick();
    app.selected = ['p1']; app.set({ intensity: 0.3 });
    expect(app.update({ list: 'L', cue: 'c1' }).ok).toBe(true);
    expect(app.show.cueLists[0].cues[0].values.p1.intensity).toBeCloseTo(0.3);
    app.selected = ['p1']; app.set({ intensity: 0.7 });
    app.updatePreset('pv');
    app.moveFixture('p1', 0.5, 0.5);
    const text = serializeShow(JSON.parse(JSON.stringify(app.show)));
    const lost = ['top', 'meta', 'settings', 'fixture', 'list', 'cue', 'value', 'advance', 'preset', 'presetvalue', 'group'].filter((k) => !text.includes(`"x_${k}"`));
    expect(lost).toEqual([]);
  });
});

describe('laser and pyro are required features (R43-7)', () => {
  it('a show with a laser says so; an app that knows only cells refuses it; one without has none', async () => {
    const { serializeShow, parseShow, emptyShow, usedFeatures, KNOWN_FEATURES, FORMAT_VERSION } = await import('./model/format');
    expect(FORMAT_VERSION).toBe('1.26.0');
    expect(KNOWN_FEATURES).toEqual(['cells', 'laser', 'pyro', 'handout']);
    const s = emptyShow('Lasers');
    s.fixtureTypes = [{ id: 'user:las', manufacturer: 'M', model: 'L', source: 'user', modes: [{ name: '4', laser: true, channels: [{ name: 'Mode', attr: 'intensity' }] }] }] as never;
    s.fixtures = [{ id: 'l1', name: 'Laser', typeId: 'user:las', mode: '4', universe: 0, address: 1, x: 0.5, y: 0.5 }];
    const out = JSON.parse(serializeShow(s));
    expect(out.requiredFeatures).toEqual(['laser']);
    expect(usedFeatures(emptyShow())).toEqual([]);
    // an older app: refuses it (every reader since 1.0 refuses an unknown required feature)
    const older = { ...out, requiredFeatures: ['laser', 'not-known-yet'] };
    expect(() => parseShow(JSON.stringify(older))).toThrow(/not-known-yet/);
    // and it reads here (this version knows laser)
    expect(parseShow(JSON.stringify(out)).fixtures).toHaveLength(1);
    // a laser taken out: the feature goes too (one a newer file brought stays)
    const kept = parseShow(JSON.stringify({ ...out, requiredFeatures: ['laser'] }));
    kept.fixtures = [];
    expect(JSON.parse(serializeShow(kept)).requiredFeatures).toEqual([]);
  });

  it('a pyro node in the patch or a cue that fires jacks: pyro', async () => {
    const { usedFeatures, emptyShow } = await import('./model/format');
    const s = emptyShow('Pyro');
    s.fixtureTypes = [{ id: 'user:node', manufacturer: 'O', model: 'N', source: 'user', modes: [{ name: 'n', pyro: 'openfireworks', channels: [{ name: 'S', attr: 'intensity' }] }] }] as never;
    s.fixtures = [{ id: 'n1', name: 'Node', typeId: 'user:node', mode: 'n', universe: 0, address: 1, x: 0.5, y: 0.5 }];
    expect(usedFeatures(s)).toEqual(['pyro']);
    s.fixtures = [];
    s.cueLists = [{ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'c', name: 'c', values: {}, fade: 0, advance: { mode: 'manual' }, pyro: [{ fixture: 'n1', jack: 1 }] }] }] as never;
    expect(usedFeatures(s)).toEqual(['pyro']);
  });
});

describe('opening a show file (R43-8, R43-9)', () => {
  const fileOf = async (app: any, name: string, devices: { host: string }[] = []) => {
    const { serializeShow, emptyShow } = await import('./model/format');
    const s = emptyShow(name);
    s.meta.created = '2026-01-01T10:00:00.000Z'; s.meta.modified = '2026-01-02T10:00:00.000Z';
    s.fixtures = [{ id: 'f1', name: 'PAR', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 }];
    s.cueLists = [{ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'c', name: 'c', values: { f1: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } }] }];
    s.outputs.devices = devices;
    void app;
    return new File([serializeShow(s)], `${name}.luxdmx.json`, { type: 'application/json' });
  };

  it('a show opened from a file a month old counts as backed up: no "changes in no file" right away', async () => {
    const { app } = await freshApp();
    await app.importShow(await fileOf(app, 'Good show'));
    await app.refreshShows();
    const { atRisk } = await import('./ui/backupNudge');
    expect(app.fileSaved[app.showId]).toBeTruthy();
    expect(atRisk(app.shows, app.fileSaved).map((m: any) => m.name)).toEqual([]);
  });

  it('a file that names no box, opened with no box connected here: no box (not the one of the show before), and said', async () => {
    const { app } = await freshApp();
    app.bridges = [];
    app.show.outputs.devices = [{ host: 'stage-a.local' }];
    app.replaceShow(JSON.parse(JSON.stringify(app.show)));
    expect(app.bridges[0].state).toBe('closed');
    const { ui } = await import('./ui/ui.svelte');
    const warned: string[] = [];
    ui.warn = ((t: string) => warned.push(t)) as never;
    await app.importShow(await fileOf(app, 'Stage B'));
    expect(app.show.meta.name).toBe('Stage B');
    expect(app.show.outputs.devices).toEqual([]);
    expect(app.bridges).toEqual([]);
    app.sayOpened();
    expect(warned.join(' ')).toContain('"Stage B" names no box, so the lights get nothing from it yet. Pick the box for it (the show before played on stage-a.local).');
  });

  it('a file that names no box, opened with a box connected in this tab: that box stays', async () => {
    const { app } = await freshApp();
    // (the harness's box is connected: it's the tab's)
    app.show.outputs.devices = [{ host: 'box' }];
    await app.importShow(await fileOf(app, 'Stage B'));
    expect(app.show.outputs.devices).toEqual([{ host: 'box' }]);
  });
});

describe('cues pasted from another show (R43-5)', () => {
  const mk = async (name: string, id: string, presetId: string, rgb: [number, number, number], uniq: boolean) => {
    const { parseShow, emptyShow } = await import('./model/format');
    const s: any = emptyShow(name); s.meta.id = id;
    s.fixtureTypes = [{ id: 'user:rgb', manufacturer: 'M', model: 'RGB', source: 'user', modes: [{ name: '4', channels: [{ name: 'D', attr: 'intensity' }, { name: 'R', attr: 'red' }, { name: 'G', attr: 'green' }, { name: 'B', attr: 'blue' }] }] }];
    s.fixtures = [1, 2, 3].map((i) => ({ id: `${id}-f${i}`, name: uniq ? `Wash ${i}` : i < 3 ? 'Wash' : 'Spot', typeId: 'user:rgb', mode: '4', universe: 0, address: i * 4 - 3, x: i / 4, y: 0.5 }));
    s.presets.push({ id: presetId, name: name + ' red', kind: 'color', values: { color: { r: rgb[0], g: rgb[1], b: rgb[2] } } });
    s.cueLists = [{ id: 'L', name: 'Main', end: 'stop', cues: [{ id: 'c1', name: name + ' look', values: { [`${id}-f1`]: { intensity: 1, color: { preset: presetId } }, [`${id}-f2`]: { intensity: 0.2 }, [`${id}-f3`]: { intensity: 0.6 } }, fade: 0, advance: { mode: 'manual' } }] }];
    return parseShow(JSON.stringify(s));
  };
  const pasteBandIntoHouse = async (uniq: boolean, houseFirst?: (s: any) => void) => {
    const { app } = await freshApp();
    app.replaceShow(await mk('Band', 'band', 'p-band-red', [1, 0, 0], uniq));
    app.showId = 'band-tab'; app.currentList = 'L';
    await app.copyCues(['c1']);
    const house = await mk('House', 'house', 'p-house-blue', [0, 0, 1], uniq);
    houseFirst?.(house);
    app.replaceShow(house);
    app.showId = 'house-tab'; app.currentList = 'L'; app.cueSel = [];
    const n = await app.pasteCues();
    return { app, n, pasted: app.show.cueLists[0].cues.at(-1) };
  };

  it('two lights of the same name stay two (by address), the band\'s red comes along, said', async () => {
    const { app, n, pasted } = await pasteBandIntoHouse(false);
    expect(n).toBe(1);
    expect(Object.keys(pasted.values).sort()).toEqual(['house-f1', 'house-f2', 'house-f3']);
    const red = app.show.presets.find((p: any) => p.name === 'Band red');
    expect(red).toBeTruthy();
    expect(pasted.values['house-f1']).toEqual({ intensity: 1, color: { preset: red.id } });
    expect(pasted.values['house-f2']).toEqual({ intensity: 0.2 });
    expect(app.cuePasteNote).toContain('its preset came along ("Band red")');
    // played: the band's red, not the house's blue
    app.go('L'); app.tick(); app.jump('L', 1); for (let k = 0; k < 3; k++) app.tick();
    expect(app.stage['house-f1'].color).toEqual({ r: 1, g: 0, b: 0 });
  });

  it('lights moved to other addresses here are found by name in order, and said; a preset with the same name here but other values comes renamed', async () => {
    const { app, pasted } = await pasteBandIntoHouse(false, (h) => {
      h.fixtures.forEach((f: any, i: number) => { f.address = 100 + i * 4; });
      h.presets[0].name = 'Band red';         // (a preset of that name here, blue)
    });
    expect(Object.keys(pasted.values).sort()).toEqual(['house-f1', 'house-f2', 'house-f3']);
    expect(pasted.values['house-f1'].intensity).toBe(1);
    expect(pasted.values['house-f2'].intensity).toBe(0.2);
    expect(app.cuePasteNote).toContain('3 lights found only by name');
    expect(app.cuePasteNote).toContain('renamed, the name was taken: "Band red (Band)"');
    const p = app.show.presets.find((x: any) => x.id === pasted.values['house-f1'].color.preset);
    expect(p.name).toBe('Band red (Band)');
    expect(p.values.color).toEqual({ r: 1, g: 0, b: 0 });
  });

  it('a clip without the preset (an older tab): the reference is left out and said, never another preset played', async () => {
    const { app } = await freshApp();
    app.replaceShow(await mk('Band', 'band', 'p-band-red', [1, 0, 0], true));
    app.showId = 'band-tab'; app.currentList = 'L';
    await app.copyCues(['c1']);
    const { readClip, copyClip } = await import('./store/clipboard');
    const clip = (await readClip('cues'))!;
    await copyClip('cues', clip.items, undefined, { show: clip.show, names: clip.names, lights: clip.lights });   // (no presets in it)
    app.replaceShow(await mk('House', 'house', 'p-band-red', [0, 0, 1], true));   // (the house has an id like it, blue)
    app.showId = 'house-tab'; app.currentList = 'L'; app.cueSel = [];
    await app.pasteCues();
    const pasted = app.show.cueLists[0].cues.at(-1);
    expect(pasted.values['house-f1']).toEqual({ intensity: 1 });
    expect(app.cuePasteNote).toContain(`a preset it uses ("p-band-red") isn't here: those values were left out`);
  });
});
