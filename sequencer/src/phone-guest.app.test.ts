// @vitest-environment happy-dom
// What the phones get (R41-7): a page picked and a guest phone (the DJ's) without the Grand master,
// Blackout, Fade out and never the machines, without locking the show. No setting: as before.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { mendRules, phoneMay, GUEST_PHONE } from './remote/phoneRules';
import { emptyShow, parseShow, serializeShow } from './model/format';

const manual = { mode: 'manual' };
async function club() {
  const { app, tick } = await freshApp();
  const s = app.show;
  s.fixtures.push(
    { id: 'a', name: 'PAR', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 },
    { id: 'cf', name: 'Confetti', typeId: 'gen-confetti', mode: '', universe: 0, address: 11, x: 0.5, y: 0.1 } as never);
  s.groups.push({ id: 'g', name: 'PARs', fixtures: ['a'] } as never, { id: 'gm', name: 'Cannons', fixtures: ['cf'] } as never);
  s.cueLists.push(
    { id: 'L', name: 'Looks', end: 'stop', cues: [{ id: 'l1', name: 'Warm', values: { a: { intensity: 1 } }, fade: 0, advance: manual }, { id: 'l2', name: 'Shot', values: { cf: { confetti: 1 } }, fade: 0, advance: manual }] },
    { id: 'M', name: 'Confetti', end: 'stop', cues: [{ id: 'm1', name: 'Shot', values: { cf: { confetti: 1 } }, fade: 0, advance: manual }] } as never);
  s.effects.push({ id: 'e', name: 'Cannon chase', kind: 'chase', fixtures: ['cf'], params: { speed: 1 } } as never);
  (s as any).pages = [
    { id: 'dj', name: 'For the DJ', widgets: [
      { id: 'look', type: 'cue', list: 'L', cue: 'l1' }, { id: 'boom', type: 'cue', list: 'L', cue: 'l2' }, { id: 'mgo', type: 'list', list: 'M', action: 'go' },
      { id: 'fx', type: 'effect', effect: 'e', action: 'toggle' }, { id: 'fl', type: 'group', group: 'g', level: 1 }, { id: 'flm', type: 'group', group: 'gm', level: 1 },
      { id: 'gmf', type: 'fader', target: 'grand' }, { id: 'bo', type: 'special', do: 'blackout' }, { id: 'fo', type: 'special', do: 'fadeOut' },
      { id: 'ra', type: 'special', do: 'releaseAll' }, { id: 'tap', type: 'special', do: 'tap' }, { id: 'sp', type: 'fader', target: 'fxSpeed' }] },
    { id: 'mine', name: 'Mine', widgets: [{ id: 'mine1', type: 'special', do: 'tap' }] },
  ];
  app.checkpoint();
  app.remote.start();
  const phone = (m: Record<string, unknown>) => app.remote.handle({ relay() {} } as never, { code: app.remote.code, rid: 'dj', ...m });
  const seen = () => (app.remote as any).pages().map((p: any) => [p.id, p.widgets.map((w: any) => w.id)]);
  return { app, tick, phone, seen };
}

describe('R41-7 what the phones get', () => {
  it('no setting: every page and every control, as before', async () => {
    const { seen } = await club();
    expect(seen()).toEqual([['dj', ['look', 'boom', 'mgo', 'fx', 'fl', 'flm', 'gmf', 'bo', 'fo', 'ra', 'tap', 'sp']], ['mine', ['mine1']]]);
  });
  it('a page picked: only that one (the show not locked)', async () => {
    const { app, seen } = await club();
    app.show.settings.phones = { page: 'dj' };
    expect(seen().map((p: any) => p[0])).toEqual(['dj']);
    expect(app.locked).toBe(false);
  });
  it('a guest phone: the looks and a flash; no machines, no masters, no tempo or FX (R61-3)', async () => {
    const { app, seen } = await club();
    app.show.settings.phones = { page: 'dj', ...GUEST_PHONE };
    expect(seen()).toEqual([['dj', ['look', 'fl']]]);
  });
  it('ticked: the Grand master, Blackout, Fade out (never the machines)', async () => {
    const { app, seen } = await club();
    app.show.settings.phones = { page: 'dj', guest: true, gm: true, blackout: true, fadeOut: true };
    expect(seen()).toEqual([['dj', ['look', 'fl', 'gmf', 'bo', 'fo', 'ra']]]);
    app.show.settings.phones = { page: 'dj', guest: true, gm: true, blackout: true, fadeOut: true, feel: true };
    expect(seen()).toEqual([['dj', ['look', 'fl', 'gmf', 'bo', 'fo', 'ra', 'tap', 'sp']]]);
  });
  it('a press for what it may not have does nothing, armed or not; its Blackout neither', async () => {
    const { app, phone } = await club();
    app.show.settings.phones = { page: 'dj', ...GUEST_PHONE };
    app.armMachines?.(true);
    phone({ k: 'hello' });
    phone({ k: 'down', w: 'mgo' }); phone({ k: 'down', w: 'boom' }); phone({ k: 'down', w: 'fx' });
    expect(app.engine.status('M').running).toBe(false);
    expect(app.engine.status('L').running).toBe(false);
    expect(app.show.effects[0].id in app.fx && app.fx.e > 0).toBe(false);
    phone({ k: 'bo', on: true });
    expect(app.blackout).toBe(false);
    phone({ k: 'fader', w: 'gmf', v: 0 });
    expect(app.grandMaster).toBe(1);
    // what it has works
    phone({ k: 'down', w: 'look' });
    expect(app.engine.status('L').running).toBe(true);
  });
  it('its GO doesn\'t step onto a cue that fires a machine', async () => {
    const { app, phone } = await club();
    app.show.settings.phones = { page: 'dj', ...GUEST_PHONE };
    app.goList = 'L';
    phone({ k: 'hello' });
    phone({ k: 'down', w: 'look' });
    expect(app.engine.status('L').index).toBe(0);
    phone({ k: 'go' });
    expect(app.engine.status('L').index).toBe(0);              // the next one fires confetti
    app.show.settings.phones = undefined;
    phone({ k: 'go' });
    expect(app.engine.status('L').index).toBe(1);              // your own phone does
  });
  it('the file: only what means something; nothing is as before', () => {
    expect(mendRules({ page: 'dj', guest: true, gm: true, blackout: 'yes', x: 1 })).toEqual({ page: 'dj', guest: true, gm: true });
    expect(mendRules({ gm: true })).toBeUndefined();            // (the masters only mean something on a guest phone)
    expect(mendRules('x')).toBeUndefined();
    const s = emptyShow();
    s.settings.phones = { guest: true, fadeOut: true };
    expect(parseShow(serializeShow(s)).settings.phones).toEqual({ guest: true, fadeOut: true });
    expect(phoneMay(undefined, { id: 'x', type: 'special', do: 'blackout' } as never, s, () => false)).toBe(true);
  });
});

// R61-F1: Undo after a guest said "Undone: a change" (review 61, three times): a guest's tempo or haze
// level goes into the undo step it came in (no step of its own, R35-6), and the texts' difference was
// all Undo had to say. The step says it now, and the phone rules have a name too.
describe('R61-F1 Undo after a guest says what it took back', () => {
  it('the rules ticked, then a guest\'s tempo and haze level: Undo names them and the phone', async () => {
    const { app, phone } = await club();
    (app.show as any).pages[0].widgets.push({ id: 'hl', type: 'fader', target: 'haze' });
    app.checkpoint();
    app.show.settings.phones = { page: 'dj', guest: true, feel: true };
    app.checkpoint();
    phone({ k: 'hello', dev: 'iPhone' });
    phone({ k: 'bpm', v: 200 });
    phone({ k: 'fader', w: 'hl', v: 1 });
    expect(app.show.settings.bpm).toBe(200);
    // (no step of their own, and none from the settings' keys in another order: that was the "a change")
    const depth = app.history.undoDepth;
    app.checkpoint();
    expect(app.history.undoDepth).toBe(depth);
    app.undo();
    expect(app.show.settings.bpm).toBe(120);
    expect(app.show.settings.phones).toBeUndefined();
    expect(app.stepSaid).toMatch(/^what the phones get; tempo 200 BPM and haze level \d+ % from a guest's iPhone$/);
    // (and Redo the same way)
    app.redo();
    expect(app.show.settings.bpm).toBe(200);
    expect(app.stepSaid).toContain('tempo 200 BPM and haze level');
  });
  it('the laptop\'s own tap: the tempo named, no phone', async () => {
    const { app } = await club();
    app.show.groups[0].name = 'Front';
    app.checkpoint();
    app.setLiveTempo(140);
    app.undo();
    expect(app.stepSaid).toBe('group “Front” changed; tempo 140 BPM');
  });
});
