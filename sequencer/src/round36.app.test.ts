// @vitest-environment happy-dom
// Round 36 (a theatre designer plotting a play, and a blind operator on keyboard and screen reader):
// the back time, what a GO says, Space on Live, the messages that wait while they're read.
import { afterEach, describe, it, expect, vi } from 'vitest';
import { freshApp as fresh, type App } from './app.harness';
import { parseShow, serializeShow, FORMAT_VERSION } from './model/format';
import { parseCommand } from './model/command';
import { runCommand } from './app/command';
import { fadeSaid, goesInSeconds, goesOnSaid, goSaid } from './model/cueSaid';
import { liveSpace, spaceIsGo, ui } from './ui/ui.svelte';
import type { Cue } from './model/types';

afterEach(() => { vi.useRealTimers(); liveSpace.on = false; });
// (the clock moves 25 ms a frame, as it does at 40 Hz)
async function freshApp() {
  vi.useFakeTimers({ toFake: ['performance'] });
  const r = await fresh();
  return { ...r, tick: (n = 1) => { for (let i = 0; i < n; i++) { vi.advanceTimersByTime(25); r.app.tick(); } } };
}
const secs = (s: number) => Math.round(s * 40);
// a play: dark, a 10 s sunrise, a quick blackout
function play(app: App) {
  app.show.fixtures.push({ id: 'A', name: 'A', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.2, y: 0.3 } as any);
  app.show.cueLists.push({ id: 'P', name: 'Play', end: 'stop', play: true, cues: [
    { id: 'c1', name: 'Dark', values: { A: { intensity: 0 } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'c2', name: 'Sunrise', values: { A: { intensity: 1 } }, fade: 10, advance: { mode: 'manual' } },
    { id: 'c3', name: 'Blackout', values: { A: { intensity: 0 } }, fade: 0.5, advance: { mode: 'manual' } },
  ] } as any);
  app.currentList = 'P'; app.checkpoint();
}
const level = (app: App) => app.look.A?.intensity ?? 0;
// settled on the sunrise, then GO by mistake into the blackout, a second later the way back
async function wrongGo(t?: number | 'cue') {
  const h = await freshApp(), { app, tick } = h;
  play(app);
  if (t !== undefined) app.show.settings.backTime = t;
  app.jump('P', 1); tick(secs(11));
  app.go('P'); tick(secs(1));
  expect(level(app)).toBe(0);
  return h;
}

describe('R36-2 back time', () => {
  it('Back after a wrong GO takes 1 s unless set, not the earlier cue\'s 10 s', async () => {
    const { app, tick } = await wrongGo();
    app.back('P');
    tick(secs(0.5));
    expect(level(app)).toBeGreaterThan(0.35); expect(level(app)).toBeLessThan(0.65);
    tick(secs(0.55));
    expect(level(app)).toBeGreaterThan(0.99);                 // (it was 0.10 here, full only at 10 s)
    expect(app.engine.status('P').cue).toBe('c2');
  });
  it('a back time of 3 s, and "cue": the earlier cue\'s own fade as before', async () => {
    let { app, tick } = await wrongGo(3);
    app.back('P'); tick(secs(1.5));
    expect(level(app)).toBeGreaterThan(0.4); expect(level(app)).toBeLessThan(0.6);
    tick(secs(1.6)); expect(level(app)).toBeGreaterThan(0.99);
    ({ app, tick } = await wrongGo('cue'));
    app.back('P'); tick(secs(2));
    expect(level(app)).toBeGreaterThan(0.15); expect(level(app)).toBeLessThan(0.25);
  });
  it('"As it was" (Backspace) takes the same time, never a snap; with "cue" it takes 1 s', async () => {
    let { app, tick } = await wrongGo();
    app.putBack(); tick(secs(0.5));
    expect(level(app)).toBeGreaterThan(0.35); expect(level(app)).toBeLessThan(0.65);
    tick(secs(0.55)); expect(level(app)).toBeGreaterThan(0.99);
    ({ app, tick } = await wrongGo(2));
    app.putBack(); tick(secs(1));
    expect(level(app)).toBeGreaterThan(0.35); expect(level(app)).toBeLessThan(0.65);
    ({ app, tick } = await wrongGo('cue'));
    app.putBack(); tick(secs(1.05));
    expect(level(app)).toBeGreaterThan(0.99);
  });
  it('the command line sets it: back time 2, back time cue, back time alone is 1 s again; one undo each', async () => {
    const { app } = await freshApp();
    expect(parseCommand('back time 2')).toEqual({ action: 'backtime', value: '2' });
    expect(parseCommand('back time 2 s')).toEqual({ action: 'backtime', value: '2' });
    expect(parseCommand('back time 99').error).toMatch(/0 to 60/);
    expect(parseCommand('back')).toEqual({ action: 'back' });
    expect(runCommand(app as any, 'back time 2.5').said).toBe('Back and "As it was" take 2.5 s');
    expect(app.show.settings.backTime).toBe(2.5);
    expect(runCommand(app as any, 'back time cue').said).toMatch(/earlier cue's own fade/);
    expect(app.show.settings.backTime).toBe('cue');
    runCommand(app as any, 'back time');
    expect(app.show.settings.backTime).toBeUndefined();
    app.undo();
    expect(app.show.settings.backTime).toBe('cue');
  });
  it('the format: 1.13.0 keeps it, mend drops what it can\'t be', async () => {
    const { app } = await freshApp();
    expect(FORMAT_VERSION).toBe('1.14.0');
    app.show.settings.backTime = 1.5;
    expect(parseShow(serializeShow(app.show as any)).settings.backTime).toBe(1.5);
    app.show.settings.backTime = 'cue';
    expect(parseShow(serializeShow(app.show as any)).settings.backTime).toBe('cue');
    for (const bad of [-1, 61, 'soon', null]) {
      const j = JSON.parse(serializeShow(app.show as any)); j.settings.backTime = bad;
      expect(parseShow(JSON.stringify(j)).settings.backTime).toBeUndefined();
    }
    // (a 1.11.0 file opens as it was: no back time, so 1 s)
    const old = JSON.parse(serializeShow(app.show as any)); old.formatVersion = '1.11.0'; delete old.settings.backTime;
    expect(parseShow(JSON.stringify(old)).settings.backTime).toBeUndefined();
  });
});

describe('R36-4 what a GO says', () => {
  const cue = (o: Partial<Cue>): Cue => ({ id: 'x', name: 'Storm', values: {}, fade: 3, advance: { mode: 'manual' }, ...o });
  it('the cue up, the next with its standby, and whether it goes by itself', () => {
    const now = cue({ name: 'Curtain up', fade: 2, advance: { mode: 'follow', time: 3 } });
    const next = cue({ name: 'Scene 1', note: 'House lights out' });
    expect(goSaid({ num: '2', cue: now }, { num: '3', cue: next })).toBe('Now 2. Curtain up. Next 3. Scene 1, standby: House lights out. It follows by itself in 5 s.');
    expect(goSaid({ num: '2', cue: cue({ name: 'A' }) }, { num: '3', cue: cue({ name: 'B' }) })).toBe('Now 2. A. Next 3. B.');
    expect(goSaid({ num: '9', cue: cue({ name: 'Bows' }) }, undefined)).toBe('Now 9. Bows. End of the list.');
    expect(goSaid({ num: '2', cue: now }, { num: '3', cue: next }, true)).toMatch(/Held here, GO plays on\.$/);
    expect(goSaid({ num: '4', cue: cue({ advance: { mode: 'beats', beats: 8 } }) }, { num: '5', cue: next })).toMatch(/after 8 beats\.$/);
  });
  it('a row\'s words: the fade and what follows, as the eyes get them', () => {
    expect(fadeSaid(cue({ fade: 2.5 }))).toBe('fade 2.5 s');
    expect(fadeSaid(cue({ fadeBeats: 4 }))).toBe('fade 4 beats');
    expect(goesOnSaid(cue({}))).toBe('');
    expect(goesOnSaid(cue({ advance: { mode: 'follow', time: 2 } }))).toBe('the next follows 2 s after its fade');
    expect(goesOnSaid(cue({ advance: { mode: 'follow', time: 0 } }))).toBe('the next follows when its fade is done');
    expect(goesOnSaid(cue({ advance: { mode: 'wait', time: 3 } }))).toBe('the next goes by itself 3 s after it starts');
    expect(goesInSeconds(cue({ fade: 2, delay: 1, advance: { mode: 'follow', time: 2 } }))).toBe(5);
    expect(goesInSeconds(cue({ advance: { mode: 'wait', time: 4 } }))).toBe(4);
  });
  it('every press counts up once, a follow doesn\'t', async () => {
    const { app, tick } = await freshApp();
    play(app);
    app.show.cueLists[0].cues[1].advance = { mode: 'follow', time: 0 };
    app.show.cueLists[0].cues[1].fade = 0.2;
    const n0 = app.pressSeq;
    app.go('P'); tick(secs(0.5));                             // (past the double-press guard)
    expect(app.pressSeq).toBe(n0 + 1);
    app.go('P'); tick(secs(1));                               // (cue 2, then cue 3 by itself)
    expect(app.engine.status('P').cue).toBe('c3');
    expect(app.pressSeq).toBe(n0 + 2);
  });
});

describe('R36-1 Space on Live', () => {
  const press = (el: HTMLElement) => { let got = false; el.addEventListener('keydown', (e) => { got = spaceIsGo(e); }, { once: true }); el.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true })); return got; };
  it('a button reached by Tab takes Space elsewhere; on Live Space stays GO; the padlock keeps its own', () => {
    const b = document.createElement('button'), lock = document.createElement('button');
    lock.className = 'lockbtn';
    document.body.append(b, lock);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));    // (got there by keys)
    expect(press(b)).toBe(false);
    liveSpace.on = true;
    expect(press(b)).toBe(true);
    expect(press(lock)).toBe(false);
    b.remove(); lock.remove();
  });
});

describe('R36-5 messages', () => {
  it('a message with a button stays while held, goes a few seconds after it\'s let go', () => {
    vi.useFakeTimers();
    ui.toast('It tracks on into cues 3 to 6', 6000, { label: 'Cue only', run: () => {} });
    ui.holdToast(true);
    vi.advanceTimersByTime(20000);
    expect(ui.toastText).toBe('It tracks on into cues 3 to 6');
    ui.holdToast(false);
    vi.advanceTimersByTime(2900);
    expect(ui.toastText).not.toBe('');
    vi.advanceTimersByTime(3200);
    expect(ui.toastText).toBe('');
  });
  it('Alt+M: the last message with a button comes back for a minute after it went', () => {
    vi.useFakeTimers();
    ui.toast('Recorded', 2000);
    ui.toast('Cleared', 2000, { label: 'Undo', run: () => {} });
    ui.toast('Saved', 2000);
    vi.advanceTimersByTime(3000);
    expect(ui.toastText).toBe('');
    expect(ui.messageAction()).toBe(true);
    expect(ui.toastText).toBe('Cleared');
    expect(ui.toastAction?.label).toBe('Undo');
    ui.holdToast(false); vi.advanceTimersByTime(7000);
    vi.setSystemTime(Date.now() + 61000);
    expect(ui.messageAction()).toBe(false);
  });
});
