// @vitest-environment happy-dom
// Review 21: things that went wrong in the middle of a gig. A reload during Fade out, list levels
// lost on reload, the Live page's list fader, Tap timed by when it was handled, a patch that ran out
// of room halfway, double taps on Blackout and Fade out.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow, real } from './app.harness';

const uni0 = (sent: { uni: number; data: number[] }[]) => sent.filter((s) => s.uni === 0).at(-1)?.data;
const realNow = performance.now.bind(performance), realDate = Date.now;
let off = 0;
// (both clocks stand still but for `off`: a reload under load took real seconds and the fade had
// moved on by then, so the test failed on a busy machine)
const clock = () => { off = 0; const p0 = realNow(), d0 = realDate(); (performance as any).now = () => p0 + off; Date.now = () => d0 + off; };
afterEach(() => { (performance as any).now = realNow; Date.now = realDate; vi.restoreAllMocks(); });
// what a reload does: the tab's playback is written out (pagehide), the page starts again
async function reload(app: any) {
  app.pbAt = -1e9; app.pbSaved = ''; app.savePlayback(performance.now());
  return freshApp({ keepStorage: true });
}

describe('R21-1 a reload in the middle of Fade out', () => {
  it('carries the fade on to dark from where it would be by now', async () => {
    clock();
    const h = await freshApp();
    smallShow(h.app);
    h.app.go('L'); h.tick(3);
    h.app.fadeOut(5);
    off = 2000; h.tick(2);
    expect(h.app.grandMaster).toBeCloseTo(0.6, 1);
    const b = await reload(h.app);
    b.tick();
    expect(b.app.grandMaster).toBeCloseTo(0.6, 1);      // not stuck there: still on its way
    expect(b.app.fadedOut).toBe(true);
    expect(b.app.gmFade?.to).toBe(0);
    off += 1500; b.tick();
    expect(b.app.grandMaster).toBeCloseTo(0.3, 1);
    off += 2000; b.tick(2);
    expect(b.app.grandMaster).toBe(0);
    expect(b.app.gmFade).toBeNull();
    expect(uni0(b.sent)?.[0]).toBe(0);
  });

  it('lands at the end when the fade would be over by the time the page is back', async () => {
    clock();
    const h = await freshApp();
    smallShow(h.app);
    h.app.go('L'); h.tick(3);
    h.app.fadeOut(5);
    off = 1000; h.tick(2);
    h.app.pbAt = -1e9; h.app.pbSaved = ''; h.app.savePlayback(performance.now());
    const t = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(t + 8000);   // the reload took 8 s
    const b = await freshApp({ keepStorage: true });
    expect(b.app.grandMaster).toBe(0);
    expect(b.app.gmFade).toBeNull();
    expect(b.app.fadedOut).toBe(true);
  });

  it('the level to come back to survives, faded out or on the way back in', async () => {
    clock();
    const h = await freshApp();
    smallShow(h.app);
    h.app.go('L'); h.tick(3);
    h.app.grandMaster = 0.8; h.tick();
    h.app.fadeOut(2);
    off = 3000; h.tick(2);
    expect(h.app.grandMaster).toBe(0);
    const b = await reload(h.app);                      // out: a press brings it back to 80 %
    b.tick();
    expect(b.app.fadedOut).toBe(true);
    b.app.fadeOut(2);
    expect(b.app.gmFade?.to).toBeCloseTo(0.8);
    off += 1000; b.tick();                              // halfway back in
    expect(b.app.grandMaster).toBeCloseTo(0.4, 1);
    const c = await reload(b.app);
    c.tick();
    expect(c.app.fadedOut).toBe(false);
    expect(c.app.gmFade?.to).toBeCloseTo(0.8);
    off += 1500; c.tick(2);
    expect(c.app.grandMaster).toBeCloseTo(0.8);
  });
});

describe('R21-2 a list level below full is kept, playing or not', () => {
  it('pulled down while the list is off: still down after a reload, GO plays it at that level', async () => {
    const h = await freshApp();
    smallShow(h.app);
    h.app.setMaster('L', 0.3);                          // the level slider in Program, the list not playing
    h.app.quiet = false;
    const b = await reload(h.app);
    expect(b.app.engine.status('L').master).toBeCloseTo(0.3);
    b.app.go('L'); b.tick(3);
    expect(uni0(b.sent)?.[0]).toBe(Math.round(0.3 * 255));
  });

  it('let go by its fader (at 0): after a reload GO still plays it at full', async () => {
    const h = await freshApp();
    smallShow(h.app);
    h.app.playbackFader('L', 0.5); h.tick();
    h.app.playbackFader('L', 0); h.tick();
    expect(h.app.engine.status('L').master).toBe(0);
    const b = await reload(h.app);
    expect(b.app.engine.status('L').master).toBe(0);
    b.app.go('L'); b.tick(3);
    expect(uni0(b.sent)?.[0]).toBe(255);
  });
});

describe('R21-3 the Live page list fader works as the console one', () => {
  it('up from 0 starts the list, down to 0 lets it go; it shows 0 while the list is off', async () => {
    const { app, sent, tick } = await freshApp();
    smallShow(app);
    const { faderValue } = await import('./ui/widgetFace');
    const w = { id: 'lvl', type: 'fader', target: 'list', ref: 'L' };
    expect(faderValue(real(app), w as any, true)).toBe(0);
    app.setFader(w, 0.8); tick(3);
    expect(app.engine.status('L').running).toBe(true);
    expect(uni0(sent)?.[0]).toBe(Math.round(0.8 * 255));
    expect(faderValue(real(app), w as any, true)).toBeCloseTo(0.8);
    app.setFader(w, 0); tick(3);
    expect(app.engine.isOn('L')).toBe(false);
    expect(faderValue(real(app), w as any, true)).toBe(0);
    app.go('L'); tick(3);                               // let go by the fader: GO plays it at full
    expect(app.engine.status('L').master).toBe(1);
  });
});

describe('R21-4 Tap goes by when it was pressed, not when it was handled', () => {
  it('a Tap tile with the press time: 120 BPM even when the page handled every other tap late', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const tw = { id: 'tap', type: 'special', do: 'tap' };
    const t0 = realNow();
    [0, 0.5, 1, 1.5, 2, 2.5].forEach((at, i) => {
      (performance as any).now = () => t0 + at * 1000 + (i % 2 ? 250 : 0);   // handled late
      app.fireWidget(tw, true, false, t0 + at * 1000); app.fireWidget(tw, false);
    });
    expect(app.show.settings.bpm).toBe(120);
  });

  it('a MIDI pad: by the message time', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const page = { id: 'pg', name: 'P', widgets: [{ id: 'tap', type: 'special', do: 'tap', midi: { kind: 'note', ch: 1, num: 40 } }] };
    app.show.pages.push(page); app.page = 'pg';
    const t0 = realNow();
    [0, 0.5, 1, 1.5, 2].forEach((at, i) => {
      (performance as any).now = () => t0 + at * 1000 + (i % 2 ? 300 : 0);
      app.midiIn.take({ kind: 'note', ch: 1, num: 40, value: 1, at: t0 + at * 1000 });
      app.midiIn.take({ kind: 'note', ch: 1, num: 40, value: 0, at: t0 + at * 1000 + 80 });
    });
    expect(app.show.settings.bpm).toBe(120);
  });
});

describe('R21-6 adding more lights than fit', () => {
  it('the ones that do not fit go on the next universe, none is lost and nothing says full', async () => {
    const { app } = await freshApp();
    expect(app.addFixtures('gen-mover16', '', 1, 0, 'Probe')).toBe('');
    const w = app.modeOf(app.show.fixtures[0].id).channels.length;
    app.show.fixtures = [];
    const n = Math.floor(512 / w) - 1;                                        // room for one more
    expect(app.addFixtures('gen-mover16', '', n, 0, 'Head')).toBe('');
    const r = app.addFixtures('gen-mover16', '', 3, 0, 'Spot');
    expect(r).toBe('');
    const spots = app.show.fixtures.filter((f: any) => f.name.startsWith('Spot'));
    expect(spots.length).toBe(3);
    expect(spots.map((f: any) => f.universe)).toEqual([0, 1, 1]);
    expect(spots.map((f: any) => f.address)).toEqual([n * w + 1, 1, 1 + w]);
  });

  it('a start address that runs past 512: none goes in, and it says where they would fit', async () => {
    const { app } = await freshApp();
    const r = app.addFixtures('gen-mover16', '', 4, 0, 'Spot', 480);
    expect(r).toMatch(/would run past channel 512 .*start at \d+ at most/);
    expect(app.show.fixtures.length).toBe(0);
  });
});

describe('R21-8 a double tap on Blackout or Fade out does not undo itself', () => {
  it('a second press within 300 ms is the same press; a later one counts', async () => {
    clock();
    const { app, tick } = await freshApp();
    smallShow(app);
    app.go('L'); tick(3);
    const fo = { id: 'fo', type: 'special', do: 'fadeOut', seconds: 5 };
    app.fireWidget(fo, true); app.fireWidget(fo, false);
    off = 120; app.fireWidget(fo, true); app.fireWidget(fo, false);
    expect(app.gmFade?.to).toBe(0);
    expect(app.fadedOut).toBe(true);
    const bo = { id: 'bo', type: 'special', do: 'blackout' };
    app.fireWidget(bo, true); app.fireWidget(bo, false);
    off = 250; app.fireWidget(bo, true); app.fireWidget(bo, false);
    expect(app.blackout).toBe(true);
    off = 700; app.fireWidget(bo, true);
    expect(app.blackout).toBe(false);
    off = 900; app.pressFadeOut(5);                    // and back in, once the guard is over
    expect(app.gmFade?.to).toBe(1);
  });

  it('Blackout from any button can be put back (the press is kept as a moment)', async () => {
    const { app, tick } = await freshApp();
    smallShow(app);
    app.go('L'); tick(3);
    app.pressBlackout();
    expect(app.blackout).toBe(true);
    expect(app.canPutBack).toBe(true);
    app.putBack();
    expect(app.blackout).toBe(false);
  });
});
