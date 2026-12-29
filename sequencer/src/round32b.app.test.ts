// @vitest-environment happy-dom
// Round 32, batch B (review 32: a festival stage with guests, and a first-timer from zero). A show
// opened from the Shows list asks about the boxes like a file does; guest mode and the pinned house
// version; a guest's show fitted onto the house rig; the sun scheme; finding the box; the words.
import { describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';

// (no IndexedDB here: the shows "stored" in this browser are a map the Shows list reads from)
const stored = new Map<string, string>();
vi.mock('./store/shows', async (orig) => ({ ...(await orig<typeof import('./store/shows')>()), readShow: async (id: string) => stored.get(id) }));

// what the app says, as it says it
async function said() {
  const { ui } = await import('./ui/ui.svelte');
  const out: string[] = [];
  vi.spyOn(ui, 'toast').mockImplementation(((m: string) => { out.push(m); }) as never);
  vi.spyOn(ui, 'warn').mockImplementation(((m: string) => { out.push(`WARN ${m}`); }) as never);
  return { ui, out };
}

describe('a show from the Shows list that names other boxes asks, like a file', () => {
  it('Keep my boxes: the box here stays and the show plays on it; Use the show\'s lets go of it', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.outputs.devices = [{ host: 'box' }];
    const box = app.bridges[0];
    box.close = vi.fn();
    const g = JSON.parse(app.fileText());
    g.meta.name = 'Guest DJ'; g.meta.id = 'show-guest'; g.outputs.devices = [{ host: '192.168.77.7' }];
    stored.set('sg', JSON.stringify(g));
    const { ui, out } = await said();
    const asked: string[] = [];
    vi.spyOn(ui, 'choose').mockImplementation((async (t: string) => { asked.push(t); return 'ok'; }) as never);
    await app.openShow('sg');
    expect(asked).toEqual(['The file names other boxes']);
    expect(box.close).not.toHaveBeenCalled();
    expect(app.show.meta.name).toBe('Guest DJ');
    expect(app.show.outputs.devices.map((d: { host: string }) => d.host)).toEqual(['box']);
    expect(app.bridges).toEqual([box]);
    expect(out.join('\n')).toMatch(/Opened "Guest DJ" on box \(the file's box 192\.168\.77\.7 left out\)/);
  });
  it('Use the file\'s: the box here goes', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.outputs.devices = [{ host: 'box' }];
    const box = app.bridges[0];
    box.close = vi.fn();
    const g = JSON.parse(app.fileText());
    g.meta.name = 'Guest DJ'; g.meta.id = 'show-guest'; g.outputs.devices = [{ host: '192.168.77.7' }];
    stored.set('sg', JSON.stringify(g));
    const { ui } = await said();
    vi.spyOn(ui, 'choose').mockImplementation((async () => 'other') as never);
    await app.openShow('sg');
    expect(box.close).toHaveBeenCalled();
    expect(app.bridges.map((b: { host: string }) => b.host)).toEqual(['192.168.77.7']);
  });
});

describe('R32-7 bright for the sun', () => {
  it('kept per browser, never with Dim, the class on the page', async () => {
    await freshApp();
    const { ui } = await import('./ui/ui.svelte');
    const { SUN, DIM } = await import('./store/kept');
    ui.setDim(true);
    ui.setSun(true);
    expect([ui.sun, ui.dim, SUN.get(), DIM.get()]).toEqual([true, false, true, false]);
    expect(document.documentElement.classList.contains('sun')).toBe(true);
    expect(document.documentElement.classList.contains('dim')).toBe(false);
    ui.setDim(true);
    expect([ui.sun, ui.dim, SUN.get()]).toEqual([false, true, false]);
    expect(document.documentElement.classList.contains('sun')).toBe(false);
    ui.setDim(false);
  });
});

describe('R32-11 the words and "nothing lights up"', () => {
  it('a word by its other names; every word short enough for a tooltip', async () => {
    const { WORDS, word } = await import('./content/basics');
    expect(word('universes')?.term).toBe('Universe');
    expect(word('DMX address')?.term).toBe('Address');
    expect(word('From address')?.term).toBe('Address');
    expect(word('channels')?.term).toBe('Channel');
    expect(word('nonsense')).toBeUndefined();
    for (const w of WORDS) expect(w.short.length, w.term).toBeLessThan(200);
    expect(WORDS.map((w) => w.term)).toEqual([...WORDS.map((w) => w.term)].sort((a, b) => a.localeCompare(b)));
    // (the words named in the review: all there)
    for (const t of ['DMX', 'Address', 'Universe', 'Mode', 'Channel', 'Fixture', 'Cue', 'Preset', 'Terminator']) expect(word(t), t).toBeTruthy();
  });
  it('what the app can see, each wrong one with its fix', async () => {
    const { app } = await freshApp({ output: 'blind' });
    const { darkChecks } = await import('./ui/darkCheck');
    const bad = () => darkChecks(app as never).filter((c) => !c.ok).map((c) => c.id);
    expect(bad()).toEqual(['patch', 'out']);
    smallShow(app);
    app.grandMaster = 0;
    expect(bad()).toEqual(['out', 'master']);
    darkChecks(app as never).find((c) => c.id === 'master')!.fix!.run();
    expect(app.grandMaster).toBe(1);
    app.setBlackout(true);
    expect(darkChecks(app as never).find((c) => c.id === 'master')).toMatchObject({ ok: false, text: 'Blackout is on' });
    app.setBlackout(false);
    // a box that doesn't play the lights' universe
    app.bridges[0].wants = (u: number) => u === 3;
    expect(darkChecks(app as never).find((c) => c.id === 'uni')).toMatchObject({ ok: false, text: expect.stringContaining('No box plays universe 0') });
    app.bridges[0].wants = () => true;
    // no box at all
    app.bridges[0].state = 'closed';
    expect(darkChecks(app as never).find((c) => c.id === 'box')).toMatchObject({ ok: false, fix: { label: 'Connect' } });
  });
});

describe('R32-4 guest mode and the house version', () => {
  async function guestApp(rules: Partial<import('./app/guest.svelte').GuestRules> = {}, pin = '') {
    const { app, tick } = await freshApp();
    smallShow(app);
    app.show.outputs.devices = [{ host: 'box' }];
    app.checkpoint();
    const s = await said();
    const { GUEST_DEFAULT } = await import('./app/guest.svelte');
    expect(await app.guest.start({ ...GUEST_DEFAULT, ...rules }, 'House Friday', pin)).toBe(true);
    await app.versions.settled();
    return { app, tick, ...s };
  }
  it('starting keeps a pinned, named house version and a list of the guest\'s own; Record goes there', async () => {
    const { app, out } = await guestApp();
    const v = app.versions.list.find((x: { pinned?: boolean }) => x.pinned);
    expect(v).toMatchObject({ label: 'House Friday', why: 'house', pinned: true });
    expect(app.guest.state).toMatchObject({ label: 'House Friday', lists: ['L'], rules: { record: true, patch: false } });
    expect(app.list.name).toBe('Guest');
    expect(app.canUndo).toBe(false);                    // (a guest's undo doesn't reach the house's work)
    expect(out.at(-1)).toMatch(/^Guest mode: the guest can busk and record their own cues, not patch, the house's lists, boxes, safety\. "House Friday" is kept/);
    app.programmer = { p1: { intensity: 0.7 } };
    expect(app.record()).toBe(true);
    expect(app.list.cues.length).toBe(1);
    expect(app.show.cueLists.find((l: { id: string }) => l.id === 'L').cues.length).toBe(2);
  });
  it('the patch, the house\'s lists, the boxes and the safety settings go back as the house had them, said', async () => {
    const { app, out } = await guestApp();
    app.checkpoint();
    app.show.fixtures[0].address = 99;
    app.show.fixtures[1].x = 0.9;                       // (moving a light on the plan is fine)
    app.checkpoint();
    expect(app.show.fixtures[0].address).toBe(1);
    expect(app.show.fixtures[1].x).toBe(0.9);
    expect(out.at(-1)).toMatch(/^Guest mode: the patch stays as the house has it/);
    app.removeList('L');
    expect(app.show.cueLists.map((l: { id: string }) => l.id)[0]).toBe('L');
    expect(out.at(-1)).toContain("the house's lists stay as they are");
    // (and taken out some other way: back with the next step)
    app.show.cueLists = app.show.cueLists.filter((l: { id: string }) => l.id !== 'L');
    app.checkpoint();
    expect(app.show.cueLists.map((l: { id: string }) => l.id)[0]).toBe('L');
    app.checkpoint();
    app.show.cueLists[0].cues[0].fade = 9;
    app.checkpoint();
    expect(app.show.cueLists[0].cues[0].fade).toBe(0);
    app.checkpoint();
    app.show.settings.strobeMax = 1;
    app.show.settings.lockPin = 'h1:00000000000000';
    app.checkpoint();
    expect(app.show.settings.strobeMax).toBeUndefined();
    expect(app.show.settings.lockPin).toBeUndefined();
    expect(app.addDevice('10.0.0.9')).toMatch(/^Guest mode/);
    expect(app.show.outputs.devices.map((d: { host: string }) => d.host)).toEqual(['box']);
    // (a PIN lock by the guest is refused where it's asked)
    const live = await import('./app/livePages.svelte');
    expect(await live.pinLock(app as never)).toBe(false);
  });
  it('what the house allowed stays', async () => {
    const { app } = await guestApp({ patch: true, lists: true });
    app.checkpoint();
    app.show.fixtures[0].address = 99;
    app.show.cueLists[0].cues[0].fade = 9;
    app.checkpoint();
    expect(app.show.fixtures[0].address).toBe(99);
    expect(app.show.cueLists[0].cues[0].fade).toBe(9);
  });
  it('End guest mode: the house version back in one step, the guest\'s list gone, Undo brings the guest back', async () => {
    const { app, out, ui } = await guestApp();
    app.programmer = { p1: { intensity: 0.7 } };
    app.record();
    const actions: { label: string; run: () => unknown }[] = [];
    (ui.toast as unknown as { mockImplementation: (f: unknown) => void }).mockImplementation(((m: string, _ms: number, a?: { label: string; run: () => unknown }) => { out.push(m); if (a) actions.push(a); }) as never);
    expect(await app.guest.end()).toBe(true);
    expect(app.guest.on).toBe(false);
    expect(app.show.cueLists.map((l: { name: string }) => l.name)).toEqual(['Moods']);
    expect(out.at(-1)).toMatch(/^Guest mode ended: back to "House Friday"/);
    expect(app.show.outputs.devices.map((d: { host: string }) => d.host)).toEqual(['box']);
    actions.at(-1)!.run();
    expect(app.guest.on).toBe(true);
    expect(app.show.cueLists.map((l: { name: string }) => l.name)).toEqual(['Moods', 'Guest']);
  });
  it('with a PIN: a wrong one keeps guest mode, the right one ends it; the PIN is kept as a hash', async () => {
    const { app, ui } = await guestApp({}, '4711');
    expect(app.guest.state.pin).toMatch(/^h1:/);
    const ask = vi.spyOn(ui, 'ask');
    ask.mockResolvedValueOnce('1234');
    expect(await app.guest.end()).toBe(false);
    expect(app.guest.on).toBe(true);
    ask.mockResolvedValueOnce('4711');
    expect(await app.guest.end()).toBe(true);
    expect(app.guest.on).toBe(false);
  });
  it('a pinned version never goes for the limits', async () => {
    const { app } = await guestApp();
    const id = app.guest.state.version;
    const { MAX_PER_SHOW } = await import('./store/versions');
    for (let i = 0; i < MAX_PER_SHOW + 5; i++) await app.versions.keep(app.showId, `{"meta":{"name":"x${i}"},"fixtures":[],"cueLists":[]}`, 'hand');
    await app.versions.settled();
    expect(app.versions.list.some((v: { id: string }) => v.id === id)).toBe(true);
    expect(app.versions.list.filter((v: { pinned?: boolean }) => !v.pinned).length).toBe(MAX_PER_SHOW);
  });
});

describe("a guest's show on the house rig (R32-5)", () => {
  it('proposes by name, then kind and place: 2 PARs spread over 4, a head on a head, a fog left out when the house has none', async () => {
    const { proposeFit } = await import('./model/fitRig');
    const L = (id: string, kind: any, x: number, name = id) => ({ id, name, kind, x, y: 0.2 });
    const m = proposeFit(
      [L('g1', 'par', 0.1), L('g2', 'par', 0.9), L('gh', 'mover', 0.5), L('gf', 'fog', 0.5), L('gs', 'par', 0.5, 'Spot left')],
      [L('h1', 'par', 0.1), L('h2', 'par', 0.3), L('h3', 'par', 0.6), L('h4', 'par', 0.9), L('hh', 'mover', 0.5), L('hs', 'par', 0.2, 'spot left ')]);
    expect(m).toEqual({ gs: 'hs', g1: 'h1', g2: 'h4', gh: 'hh' });
  });

  it("fits: type, address and place from the house, positions by their angle, colours refitted, what's lost said, the rest of the house in, one Undo", async () => {
    const { app } = await freshApp();
    // the house: a 540/270 head at 1, an RGB PAR at 20, a dimmer-only light at 30, a spare PAR at 40
    const house = JSON.parse(app.fileText());
    house.meta.id = 'show-house'; house.meta.name = 'House';
    house.fixtures = [
      { id: 'H1', name: 'House head', typeId: 'gen-mover8', mode: '', universe: 1, address: 1, x: 0.5, y: 0.2, panDeg: 540, tiltDeg: 270, rot: 90 },
      { id: 'H2', name: 'House PAR', typeId: 'gen-rgb', mode: '', universe: 1, address: 20, x: 0.2, y: 0.5 },
      { id: 'H3', name: 'House dimmer', typeId: 'gen-dimmer', mode: '', universe: 1, address: 30, x: 0.8, y: 0.5 },
      { id: 'H4', name: 'Spare PAR', typeId: 'gen-rgb', mode: '', universe: 1, address: 40, x: 0.9, y: 0.9 },
    ];
    // the guest's: a 360/180 head, a PAR with colour, a colour light that goes onto the dimmer, a fog
    const s = app.show;
    s.fixtures.push(
      { id: 'g1', name: 'Their head', typeId: 'gen-mover8', mode: '', universe: 0, address: 100, x: 0.5, y: 0.3, panDeg: 360, tiltDeg: 180 } as any,
      { id: 'g2', name: 'Their PAR', typeId: 'gen-drgb', mode: '', universe: 0, address: 120, x: 0.3, y: 0.6 } as any,
      { id: 'g3', name: 'Their wash', typeId: 'gen-rgbw', mode: '', universe: 0, address: 130, x: 0.7, y: 0.6 } as any,
      { id: 'gf', name: 'Their fog', typeId: 'gen-fog', mode: '', universe: 0, address: 140, x: 0.5, y: 0.9 } as any,
    );
    s.cueLists.push({ id: 'G', name: 'Theirs', end: 'stop', cues: [
      { id: 'q1', name: 'One', values: { g1: { intensity: 1, pan: 0.75, tilt: 0.25 }, g2: { intensity: 1, color: { r: 1, g: 0, b: 0 } }, g3: { color: { r: 0, g: 0, b: 1 } }, gf: { fog: 1 } }, fade: 0, advance: { mode: 'manual' } },
    ] } as any);
    app.checkpoint();
    const body = () => { const j = JSON.parse(app.fileText()); delete j.meta; return j; };
    const before = body();
    const r = app.fitToRig(house, { g1: 'H1', g2: 'H2', g3: 'H3' });
    expect(r).toMatchObject({ carried: 3, left: ['Their fog'], lost: ['Their wash: colour (in 1 look)'], added: 1, made: '', home: { name: 'Home' }, there: { name: 'House' } });
    const f = (id: string) => app.show.fixtures.find((x: any) => x.id === id);
    expect([f('g1').universe, f('g1').address, f('g1').rot, f('g1').panDeg]).toEqual([1, 1, 90, 540]);
    expect([f('g2').typeId, f('g2').address, f('g3').typeId, f('g3').address]).toEqual(['gen-rgb', 20, 'gen-dimmer', 30]);
    expect(f('gf')).toMatchObject({ absent: true, address: 140 });     // (not here tonight, kept: R50-4)
    expect(app.show.fixtures.find((x: any) => x.name === 'Spare PAR')).toMatchObject({ universe: 1, address: 40 });
    const q = app.show.cueLists.find((l: any) => l.id === 'G').cues[0];
    // (pan 0.75 of 360 = 90 degrees right; of 540 that's 0.5 + 0.25 * 360/540)
    expect(q.values.g1.pan).toBeCloseTo(0.5 + 0.25 * (360 / 540), 5);
    expect(q.values.g1.tilt).toBeCloseTo(0.5 - 0.25 * (180 / 270), 5);
    expect(q.values.g2.color).toEqual({ r: 1, g: 0, b: 0 });
    expect(q.values.gf).toEqual({ fog: 1 });
    app.undo();
    expect(body()).toEqual(before);
  });
});
