// @vitest-environment happy-dom
// Review 52, weak hardware (an old laptop, a Pi, a cheap tablet):
// R52-1 the demo starts in 2D where the app knows 3D is slow here, like a template or My lights; 3D
//       switched on by the person themselves stays theirs.
// R52-9 the double-GO guard is timed by when GO was pressed (the event's timeStamp): two presses a
//       second apart during a freeze, handled a few ms apart, stay two GOs; a nervous double press
//       stays one.
// R52-8 the tab going out of sight keeps what a reload needs (the edits waiting for their checkpoint,
//       what's playing): Chrome may discard it in the background without a pagehide.
// R52-3 a Live page's state is only a new object when a list's state changed (every tile reads it).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';

afterEach(() => { vi.unstubAllGlobals(); });
const said = (v: string) => JSON.stringify({ v: 1, data: v });

describe('R52-1 where the demo starts', { timeout: 30000 }, () => {
  async function demoWith(gl: string, mine?: boolean) {
    vi.stubGlobal('fetch', async () => { throw new TypeError('offline'); });
    const h = await freshApp({ output: 'blind' });
    localStorage.setItem('luxdmx.seq.gl', said(gl));
    if (mine !== undefined) localStorage.setItem('luxdmx.seq.stage3dmine', JSON.stringify({ v: 1, data: mine }));
    const { ui } = await import('./ui/ui.svelte');
    const { startDemo } = await import('./ui/startDemo');
    ui.stage3d = false;
    await startDemo(null, undefined, undefined, undefined, 'festival');
    return { ...h, ui };
  }
  it('drawn in software (or on a weak chip): the demo opens in 2D, and says where the 3D is', async () => {
    const { ui, app } = await demoWith('slow');
    expect(app.show.fixtures.length).toBeGreaterThan(50);
    expect(ui.stage3d).toBe(false);
    expect(ui.toastText).toMatch(/the stage is in 2D here \(3D is slow on this computer\), the 3D button is above it/);
  });
  it('drawn at speed: in 3D, as before', async () => {
    const { ui } = await demoWith('fast');
    expect(ui.stage3d).toBe(true);
    expect(ui.toastText).toMatch(/full screen on the 3D stage/);
  });
  it('3D switched on by the person (the 3D button) stays theirs, even where 3D is slow; 2D pressed takes it back', async () => {
    const { ui } = await demoWith('slow', true);
    expect(ui.stage3d).toBe(true);
    ui.pick3d(false);
    expect(localStorage.getItem('luxdmx.seq.stage3dmine')).toBe(JSON.stringify({ v: 1, data: false }));
    ui.pick3d(true);
    expect(ui.stage3d).toBe(true);
    expect(localStorage.getItem('luxdmx.seq.stage3dmine')).toBe(JSON.stringify({ v: 1, data: true }));
  });
});

describe('R52-9 the double-GO guard goes by when GO was pressed', { timeout: 30000 }, () => {
  async function play() {
    const h = await freshApp();
    smallShow(h.app);
    const l = h.app.show.cueLists[0];
    l.cues = [1, 2, 3, 4].map((n) => ({ id: `c${n}`, name: `Cue ${n}`, values: { p1: { intensity: n / 4 } }, fade: 0, advance: { mode: 'manual' } })) as never;
    h.app.checkpoint();
    return { ...h, l };
  }
  it('two presses a second apart, handled 2 ms apart after a freeze: two GOs', async () => {
    const { app, l } = await play();
    const t = performance.now() - 5000;          // (pressed while the page was stuck, handled now)
    app.go(l.id, 'go', t);
    app.go(l.id, 'go', t + 1000);
    expect(app.engine.status(l.id).cue).toBe('c2');
  });
  it('a nervous double press (150 ms apart by its own time) is one GO, however late it\'s handled', async () => {
    const { app, l } = await play();
    const t = performance.now() - 5000;
    app.go(l.id, 'go', t);
    app.go(l.id, 'go', t + 150);
    expect(app.engine.status(l.id).cue).toBe('c1');
    app.go(l.id, 'go', t + 600);
    expect(app.engine.status(l.id).cue).toBe('c2');
  });
  it('without a press time (Ctrl+K, a command, a phone): by the time it\'s handled, as before', async () => {
    const { app, l } = await play();
    app.go(l.id);
    app.go(l.id);
    expect(app.engine.status(l.id).cue).toBe('c1');
  });
});

describe('R52-8 out of sight: what a reload needs is kept at once', { timeout: 30000 }, () => {
  it('an edit still waiting for its checkpoint and what plays are written when the tab is hidden', async () => {
    const h = await freshApp();
    smallShow(h.app);
    h.app.checkpoint();
    await h.app.flushSave();
    h.app.go(h.app.show.cueLists[0].id);
    h.app.show.fixtures[0].name = 'Renamed just now';
    h.app.markDirty(350, false);                 // (as a click does: the checkpoint comes 350 ms later)
    sessionStorage.removeItem('luxdmx.seq.playing');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    expect(h.app.lastSnap).toContain('Renamed just now');
    expect(sessionStorage.getItem('luxdmx.seq.playing')).toBeTruthy();
    await h.app.flushSave();
    expect(localStorage.getItem('luxdmx.seq.show') ?? '').toContain('Renamed just now');
  });
});

describe('R52-3 the lists\' state is a new object only when it changed', { timeout: 30000 }, () => {
  it('frames with nothing changing keep the same object; a GO makes a new one', async () => {
    const h = await freshApp();
    smallShow(h.app);
    h.app.checkpoint();
    h.tick();
    const a = h.app.status;
    h.tick(); h.tick();
    expect(h.app.status).toBe(a);
    h.app.go(h.app.show.cueLists[0].id);
    h.tick();
    expect(h.app.status).not.toBe(a);
    expect(h.app.status[h.app.show.cueLists[0].id].running).toBe(true);
  });
});
