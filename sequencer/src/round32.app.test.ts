// @vitest-environment happy-dom
// Round 32, batch A (review 32: a festival stage, the house operator and guest lighting people). The
// lock words the round 31 move broke and the phone's tempo while locked; a guest's file that named
// its own box (the house box stays, asked); handing the box over (nothing sent, a fade to take it
// back); two windows of one browser sending to one box; someone guessing the phone code; a newer
// file on a pinned laptop; Check the patch's colours.
import { describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { freshApp, settle, smallShow } from './app.harness';
import { colourSteps } from './model/colourCheck';
import type { FormatError } from './model/format';
import { Senders } from './app/boxShare.svelte';

// what the app says, as it says it
async function said() {
  const { ui } = await import('./ui/ui.svelte');
  const out: string[] = [];
  vi.spyOn(ui, 'toast').mockImplementation(((m: string) => { out.push(m); }) as never);
  vi.spyOn(ui, 'warn').mockImplementation(((m: string) => { out.push(`WARN ${m}`); }) as never);
  return { ui, out };
}

describe('R32-12 the lock says "this", and the phone can\'t change the tempo while locked', () => {
  it('the three messages read "this page", "this one", "Unlock this show?"', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const { ui, out } = await said();
    const asked: string[] = [];
    vi.spyOn(ui, 'confirm').mockImplementation((async (t: string) => { asked.push(t); return false; }) as never);
    const live = await import('./app/livePages.svelte');
    app.view = 'live';
    live.ownPages(app as never);
    app.show.pages.push({ id: 'p2', name: 'Two', widgets: [] });
    live.lockShow(app as never, true);
    app.stepPage(1);
    live.fireNow(app as never, { id: 'gm', type: 'fader', target: 'grand', label: 'Master' } as never, true);
    await live.unlockByLink(app as never);
    expect(out).toContain('Locked for the show: this page only');
    expect(out).toContain('Locked for the show: this one is out of reach until you unlock');
    expect(asked).toEqual(['Unlock this show?']);
  });
  it('no "app" for "this" is left in the modules the bodies moved into', () => {
    const dir = `${__dirname}/app`;
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts') && !x.endsWith('.test.ts'))) {
      const text = readFileSync(`${dir}/${f}`, 'utf8');
      expect(text.match(/\bapp (page only|one is|show\?|list(?:'s)?\b|cue's|tab is|never reads|too\)|one's)|not app\.\)/g), f).toBeNull();
    }
  });
  it('a phone\'s tempo is ignored while the show is locked, taken when it isn\'t', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const live = await import('./app/livePages.svelte');
    app.view = 'live';
    live.ownPages(app as never);
    app.remote.start();
    const phone = (v: number, n: number) => app.remote.handle({ relay() {} } as never, { k: 'bpm', v, code: app.remote.code, rid: 'r1', n });
    const was = app.show.settings.bpm;
    live.lockShow(app as never, true);
    phone(200, 1);
    expect(app.show.settings.bpm).toBe(was);
    live.lockShow(app as never, false);
    phone(140, 2);
    expect(app.show.settings.bpm).toBe(140);
  });
});

// a copy of the show as a guest's file: their own box at home, and a mend note (an address too high)
function guestFile(app: { fileText: () => string }, devices = [{ host: '192.168.77.7' }]) {
  const s = JSON.parse(app.fileText());
  s.meta.name = 'Guest DJ'; delete s.meta.id;
  s.outputs.devices = devices;
  s.fixtures[0].address = 600;
  return new File([JSON.stringify(s)], 'guest.luxdmx.json', { type: 'application/json' });
}

describe('R32-3 a guest\'s file keeps the house box', () => {
  it('Keep my boxes (and closing the question): the box here stays, the file\'s is left out, both messages are said', async () => {
    const { app, sent, tick } = await freshApp();
    smallShow(app);
    app.show.outputs.devices = [{ host: 'box' }];
    const box = app.bridges[0];
    box.close = vi.fn();
    const { ui, out } = await said();
    const asked: string[] = [];
    vi.spyOn(ui, 'choose').mockImplementation((async (t: string, body: string) => { asked.push(`${t}: ${body}`); return 'ok'; }) as never);
    app.sayImported(await app.importShow(guestFile(app)));
    expect(asked[0]).toMatch(/^The file names other boxes: This laptop plays on box\. The file was made for 192\.168\.77\.7\./);
    expect(box.close).not.toHaveBeenCalled();
    expect(app.show.outputs.devices.map((d: { host: string }) => d.host)).toEqual(['box']);
    expect(app.bridges).toEqual([box]);
    expect(out.join('\n')).toMatch(/Opened "Guest DJ" on box \(the file's box 192\.168\.77\.7 left out\), with one thing put right: /);
    // and the frames still reach it
    sent.length = 0;
    app.programmer = { p1: { intensity: 1 } };
    tick(); tick();
    expect(sent.length).toBeGreaterThan(0);
  });
  it('closed without an answer: the boxes here too', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.outputs.devices = [{ host: 'box' }];
    const { ui } = await said();
    vi.spyOn(ui, 'choose').mockImplementation((async () => null) as never);
    await app.importShow(guestFile(app));
    expect(app.show.outputs.devices.map((d: { host: string }) => d.host)).toEqual(['box']);
  });
  it('Use the file\'s: the box here goes, and that nothing goes out is a warning of its own next to the mend note', async () => {
    const { app } = await freshApp({ output: 'live' });
    smallShow(app);
    app.show.outputs.devices = [{ host: 'box' }];
    const box = app.bridges[0];
    box.close = vi.fn();
    const { ui, out } = await said();
    vi.spyOn(ui, 'choose').mockImplementation((async () => 'other') as never);
    app.sayImported(await app.importShow(guestFile(app)));
    expect(box.close).toHaveBeenCalled();
    expect(app.bridges.map((b: { host: string }) => b.host)).toEqual(['192.168.77.7']);
    expect(out).toContain('WARN The lights don\'t get "Guest DJ" yet: its box (192.168.77.7) isn\'t connected, so nothing goes out');
    expect(out.some((m) => /^Opened "Guest DJ", with one thing put right/.test(m))).toBe(true);
  });
  it('a file that names the box here (or none) asks nothing', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.outputs.devices = [{ host: 'box' }];
    const { ui } = await said();
    const choose = vi.spyOn(ui, 'choose');
    await app.importShow(guestFile(app, [{ host: 'box' }, { host: '10.0.0.9' }]));
    await app.importShow(guestFile(app, []));
    expect(choose).not.toHaveBeenCalled();
  });
});

describe('R32-2 hand the box over', () => {
  it('nothing goes out at all (not the frozen look), on stage is refused until Take it back, which fades in from dark', async () => {
    const { app, sent, tick } = await freshApp({ output: 'live' });
    smallShow(app);
    const { ui, out } = await said();
    app.programmer = { p1: { intensity: 1 } };
    tick(); tick();
    expect(sent.length).toBeGreaterThan(0);
    app.handOver();
    expect(app.handedOver).toBe(true);
    expect(app.output).toBe('blind');
    expect(sessionStorage.getItem('luxdmx.seq.handedOver')).toContain('true');
    expect(out.at(-1)).toMatch(/^Handed over: this laptop sends nothing to box now\. The box lets go of it within about 4 seconds/);
    sent.length = 0;
    for (let i = 0; i < 20; i++) tick();
    app.blackout = true;                       // (Blackout too: the box is the other computer's)
    for (let i = 0; i < 5; i++) tick();
    app.blackout = false;
    expect(sent).toEqual([]);
    // nothing takes the stage by itself: a goLive (a timetable, a restart) is refused and said
    expect(app.goLive()).toBe(false);
    expect(app.output).toBe('blind');
    expect(out.at(-1)).toBe('Handed over: this laptop sends nothing to the box. Take it back first.');
    // Take it back: asked; on stage, the master from 0 up to where it was
    app.grandMaster = 0.8;
    const asked: string[] = [];
    vi.spyOn(ui, 'confirm').mockImplementation((async (t: string, b: string) => { asked.push(`${t} ${b}`); return true; }) as never);
    expect(await app.askOnStage()).toBe(true);
    expect(asked[0]).toMatch(/^Take the box back\? What you do here goes out again, faded in from dark over 3 seconds\./);
    expect(app.handedOver).toBe(false);
    expect(app.output).toBe('live');
    expect(app.grandMaster).toBe(0);
    expect(app.gmFade).toMatchObject({ from: 0, to: 0.8, dur: 3000 });
    expect(sessionStorage.getItem('luxdmx.seq.handedOver')).toBeNull();
    tick(); tick();
    expect(sent.length).toBeGreaterThan(0);
  });
  it('a reload of the tab stays handed over', async () => {
    const first = await freshApp({ output: 'live' });
    first.app.handOver();
    const { app, sent, tick } = await freshApp({ keepStorage: true });
    expect(app.handedOver).toBe(true);
    smallShow(app);
    app.programmer = { p1: { intensity: 1 } };
    for (let i = 0; i < 5; i++) tick();
    expect(sent).toEqual([]);
  });
});

// one BroadcastChannel for "windows" in a test (happy-dom's may not deliver between instances)
function channels() {
  const all = new Set<{ name: string; onmessage: ((e: { data: unknown }) => void) | null }>();
  class Ch {
    onmessage: ((e: { data: unknown }) => void) | null = null;
    constructor(public name: string) { all.add(this); }
    postMessage(data: unknown) { const copy = JSON.parse(JSON.stringify(data)); for (const c of all) if (c !== this && c.name === this.name) c.onmessage?.({ data: copy }); }
    close() { all.delete(this); }
  }
  return Ch;
}

describe('R32-1 another window of this browser sending to the same box', () => {
  it('each says which boxes it sends to; the other one sees it, and it goes when that one stops or goes quiet', () => {
    const real = globalThis.BroadcastChannel;
    (globalThis as any).BroadcastChannel = channels();
    try {
      const gave: string[] = [];
      const a = new Senders('A', () => gave.push('A')), b = new Senders('B', () => gave.push('B'));
      a.start(); b.start();
      a.tick(0, ['box'], 'House');
      expect(b.on(['box'])).toMatchObject([{ tab: 'A', show: 'House', hosts: ['box'] }]);
      expect(b.on(['other'])).toEqual([]);
      // asked to let go: that window's own callback, nobody else's
      b.askToLetGo('A');
      expect(gave).toEqual(['A']);
      a.tick(100, [], 'House');                     // (stopped: said at once)
      expect(b.others).toEqual([]);
      a.tick(200, ['box'], 'House');
      expect(b.others.length).toBe(1);
      b.tick(performance.now() + 4000, [], '');     // (not heard from: gone)
      expect(b.others).toEqual([]);
    } finally { (globalThis as any).BroadcastChannel = real; }
  });
  it('a tab that started on the show playing next door, then went to one of its own, may go on stage', async () => {
    const { app } = await freshApp({ output: 'blind' });
    app.othersPlay = true;
    await app.newShow();
    expect(app.othersPlay).toBe(false);
  });
  it('the Go on stage question says so', async () => {
    const { app } = await freshApp({ output: 'blind' });
    (app.senders as any).heard.set('X', { tab: 'X', show: 'Guest DJ', hosts: ['box'], at: performance.now() });
    (app.senders as any).refresh();
    const { ui } = await said();
    const asked: string[] = [];
    vi.spyOn(ui, 'confirm').mockImplementation((async (_t: string, b: string) => { asked.push(b); return false; }) as never);
    await app.askOnStage();
    expect(asked[0]).toContain('Another window in this browser sends to box now ("Guest DJ"): the box would get both. Hand it over there first.');
  });
});

describe('R32-13 someone guessing the phone code', () => {
  it('a phone trying different codes is shut out, even with the right one; many phones: no new ones for a while', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const { out } = await said();
    const r = app.remote;
    r.start();
    const relay = { relay() {} } as never;
    const wrong = (c: string, rid: string) => { if (c === r.code) c = c === '1111' ? '2222' : '1111'; r.handle(relay, { k: 'hello', code: c, rid, n: 1 }); };
    // the same wrong code again and again (a phone on an old code) is no guess
    for (let i = 0; i < 20; i++) wrong('4321', 'old');
    expect(out.filter((m) => m.startsWith('WARN'))).toEqual([]);
    for (const c of ['1001', '1002', '1003', '1004', '1005']) wrong(c, 'g1');
    expect(out.at(-1)).toMatch(/^WARN Someone is guessing the phone remote's code: \d+ wrong codes/);
    r.handle(relay, { k: 'hello', code: r.code, rid: 'g1', n: 2 });
    expect(r.phones).toBe(0);                                     // (the right code at last: still out)
    // a new id for each try: after enough, no new phone gets in; the ones in stay
    r.handle(relay, { k: 'hello', code: r.code, rid: 'mine', n: 1 });
    expect(r.phones).toBe(1);
    for (let i = 0; i < 12; i++) wrong(String(2000 + i), `x${i}`);
    expect(out.at(-1)).toMatch(/No new phone gets in for \d+ min \(the ones in stay\)/);
    r.handle(relay, { k: 'hello', code: r.code, rid: 'late', n: 1 });
    expect(r.phones).toBe(1);
    // a new code: a fresh start, phones with it get in
    r.newCode();
    r.handle(relay, { k: 'hello', code: r.code, rid: 'late', n: 2 });
    expect(r.phones).toBe(1);
    expect(r.guessed).toBe(0);
  });
});

describe('R32-14 a newer file on a laptop that stays on its version', () => {
  it('says what to do, and carries what it needs for the Update button', async () => {
    const { app } = await freshApp();
    const { ui } = await import('./ui/ui.svelte');
    const s = JSON.parse(app.fileText());
    s.minReaderVersion = '99.0.0'; s.meta.name = 'From the future'; delete s.meta.id;
    ui.holdUpdates = true;
    const e = await app.importShow(new File([JSON.stringify(s)], 'future.luxdmx.json')).catch((x: unknown) => x);
    expect((e as FormatError).needs).toBe('99.0.0');           // (the app's FormatError: modules reset per test)
    expect((e as Error).message).toMatch(/^"future\.luxdmx\.json" was made with a newer LuxDMX Sequencer \(it needs format 99\.0\.0, this one reads [\d.]+\)\. Nothing here changed\. To open it, switch off Stay on this version and update \(best after the show\), or open it on the laptop it was made on\.$/);
    ui.holdUpdates = false;
    const { newerText, updateLabel } = await import('./ui/newerFile');
    expect(newerText('x', '9')).toContain('To open it, update this one (best after the show)');
    expect(updateLabel()).toBe('Update now');
  });
});

describe('R32-9 Check the patch walks the colours', () => {
  it('a 7 channel PAR: red, green, blue, then its dimmer; a dimmer has no colours; an RGBWAUV all of them', async () => {
    const { app } = await freshApp();
    const steps = (id: string) => colourSteps(app.types.get(id).modes[0]).map((s) => s.key);
    expect(steps('gen-drgbsms')).toEqual(['red', 'green', 'blue', 'dim']);
    expect(steps('gen-dimmer')).toEqual([]);
    expect(steps('gen-rgbwauv')).toEqual(['red', 'green', 'blue', 'white', 'amber', 'uv']);
  });
  it('the highlighted light shows the step\'s colour on the wire: red is red, not the white every mode shows', async () => {
    const { app, tick } = await freshApp();
    app.show.fixtures.push({ id: 'a', name: 'PAR 1', typeId: 'gen-drgbsms', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    app.show.settings.strobeMax = 1;      // (not about the strobe limit: none, on purpose; 3 a second is every show's default, R45-2)
    app.rev++;
    app.selected = ['a']; app.highlight = true; app.highlightSolo = true;
    const wire = () => { for (let k = 0; k < 4; k++) tick(); return [...(app.frames.get(0) ?? [])].slice(0, 4); };
    expect(wire()).toEqual([255, 255, 255, 255]);
    const [red, green, , dim] = colourSteps(app.modeOf('a'));
    app.highlightTint = red.look;
    expect(wire()).toEqual([255, 255, 0, 0]);
    app.highlightTint = green.look;
    expect(wire()).toEqual([255, 0, 255, 0]);
    app.highlightTint = dim.look;
    expect(wire()[0]).toBe(64);
    app.highlightTint = null;
    await settle();
    expect(wire()).toEqual([255, 255, 255, 255]);
  });
});
