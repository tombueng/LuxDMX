// @vitest-environment happy-dom
// What review 8 ran into: a keyboard player running the lights from the stage with a pad and a pedal.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { parseMidi, sameBinding } from './input/midi';

async function page() {
  const { app } = await freshApp(), { ui } = await import('./ui/ui.svelte');
  const s = app.show;
  s.fixtures.push({ id: 'a', name: 'A', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
  s.cueLists.push({ id: 'L', name: 'Looks', end: 'stop', cues: [{ id: 'c1', name: 'Verse', values: { a: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } }] } as never);
  s.pages.push({ id: 'P', name: 'Band', widgets: [{ id: 'w', type: 'cue', list: 'L', cue: 'c1', midi: { kind: 'note', ch: 1, num: 36, dev: 'Pad' } }] } as never);
  app.page = 'P';
  return { app, ui };
}
const on = (app: any) => app.engine.status('L').running;

describe('MIDI from the stage', () => {
  it('a binding learned from the pad ignores the stage piano on the same channel and note', async () => {
    const { app } = await page();
    app.midiIn.take({ kind: 'note', ch: 1, num: 36, value: 0.8, dev: 'Stage piano' });
    expect(on(app)).toBeFalsy();
    app.midiIn.take({ kind: 'note', ch: 1, num: 36, value: 0.8, dev: 'Pad' });
    expect(on(app)).toBe(true);
  });
  it('an old binding without a device still answers any', () => {
    expect(sameBinding({ kind: 'note', ch: 1, num: 36 }, { kind: 'note', ch: 1, num: 36, value: 1, dev: 'X' })).toBe(true);
  });
  it('a ghost note at velocity 1 is no press', async () => {
    const { app } = await page();
    app.midiIn.take({ kind: 'note', ch: 1, num: 36, value: 1 / 127, dev: 'Pad' });
    expect(on(app)).toBeFalsy();
  });
  it('a foot switch\'s program change is read and presses its button', async () => {
    expect(parseMidi(new Uint8Array([0xc0, 5]))).toEqual({ kind: 'pc', ch: 1, num: 5, value: 1 });
    const { app } = await page();
    (app.show.pages[app.show.pages.length - 1].widgets[0] as any).midi = { kind: 'pc', ch: 1, num: 5, dev: 'Pedal' };
    app.midiIn.take({ kind: 'pc', ch: 1, num: 5, value: 1, dev: 'Pedal' });
    expect(on(app)).toBe(true);
  });
  it('a key nothing is on: said once, and never for a device nothing was learned from', async () => {
    const { app, ui } = await page();
    ui.toastText = '';
    app.midiIn.take({ kind: 'note', ch: 1, num: 60, value: 0.8, dev: 'Stage piano' });
    expect(ui.toastText).toBe('');
    app.midiIn.take({ kind: 'note', ch: 1, num: 40, value: 0.8, dev: 'Pad' });
    expect(ui.toastText).toContain("isn't on a button");
    ui.toastText = '';
    app.midiIn.take({ kind: 'note', ch: 1, num: 41, value: 0.8, dev: 'Pad' });
    expect(ui.toastText).toBe('');
  });
  it('a pad learned on one page plays there while another page is on screen, unless that page has it', async () => {
    const { app } = await page();
    app.show.pages.push({ id: 'Q', name: 'Ballads', widgets: [] } as never);
    app.page = 'Q';
    app.midiIn.take({ kind: 'note', ch: 1, num: 36, value: 0.8, dev: 'Pad' });
    expect(on(app)).toBe(true);
  });
});

describe('limits that hold whatever asks', () => {
  it('a group never brighter than its limit, its other lights untouched; the show\'s strobe limit', async () => {
    const { app } = await freshApp();
    app.addFixtures('gen-drgbws', '', 2, 0, 'P');
    app.show.settings.strobeMax = 1;      // (no limit to start from, on purpose: 3 a second is the default, R45-2)
    const [a, b] = app.show.fixtures.map((f: any) => f.id);
    app.show.groups.push({ id: 'gb', name: 'Blinders', fixtures: [a], max: 0.6 } as never);
    const out = () => { app.frame(); return [...app.engine.tick().frames.get(0)!.slice(0, 12)]; };
    app.selected = [a, b]; app.set({ intensity: 1, strobe: 1 });
    const o = out();
    expect(o[0]).toBe(153);
    expect(o[6]).toBe(255);
    const fast = o[11];
    app.show.settings.strobeMax = 0.2;
    expect(out()[11]).toBeLessThan(fast);
  });
});

describe('hold to fire', () => {
  it('a tap does nothing and says so; held 400 ms it goes; letting go after that is a normal release', async () => {
    const { vi } = await import('vitest');
    vi.useFakeTimers();
    try {
      const { app, ui } = await page();
      const w = app.show.pages[app.show.pages.length - 1].widgets[0] as any;
      w.hold = true;
      app.fireWidget(w, true); vi.advanceTimersByTime(150); app.fireWidget(w, false);
      expect(on(app)).toBeFalsy();
      expect(ui.toastText).toContain('hold it a moment');
      app.fireWidget(w, true); app.fireWidget(w, true); vi.advanceTimersByTime(399);
      expect(on(app)).toBeFalsy();
      vi.advanceTimersByTime(2);
      expect(on(app)).toBe(true);
      app.fireWidget(w, false);
      // a foot switch's program change has no hold
      app.engine.release('L');
      w.midi = { kind: 'pc', ch: 1, num: 5, dev: 'Pedal' };
      app.midiIn.take({ kind: 'pc', ch: 1, num: 5, value: 1, dev: 'Pedal' });
      expect(on(app)).toBe(true);
    } finally { vi.useRealTimers(); }
  });
});
