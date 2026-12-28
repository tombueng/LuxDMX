// @vitest-environment happy-dom
// R45-8: a look pressed "on the bar" or "on the beat" waits for that beat of the beat clock and goes
// at the first frame on or past it; pressed again while it waits, it doesn't go. Driven by the beat
// count itself, so it's the same every time.
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';

async function rig() {
  const h = await freshApp();
  const { app } = h;
  smallShow(app);
  app.view = 'live';
  let beat = 0;
  Object.defineProperty(app.engine, 'beatCount', { get: () => beat, configurable: true });
  Object.defineProperty(app.engine, 'downbeat', { get: () => 0, configurable: true });
  const w = (cue: string) => ({ id: `w-${cue}`, type: 'cue' as const, list: 'L', cue });
  return { ...h, w, at: (b: number) => { beat = b; h.tick(); } };
}

describe('looks on the beat or the bar (R45-8)', () => {
  it('now (the default): at once', async () => {
    const { app, w, at } = await rig();
    expect(app.lookOn).toBe(0);
    at(1.3); app.fireWidget(w('c2'), true);
    expect(app.engine.status('L').cue).toBe('c2');
  });
  it('on the bar: pressed on beat 5.3 it waits, the tile says so, and it goes on beat 8, not before', async () => {
    const { app, w, at } = await rig();
    app.setLookOn(4);
    at(5.3); app.fireWidget(w('c2'), true);
    expect(app.armed?.at).toBe(8);
    expect(app.engine.status('L').running).toBe(false);
    const { widgetFace } = await import('./ui/widgetFace');
    expect(widgetFace(app as never, w('c2')).sub).toBe('NEXT BAR');
    at(7.99);
    expect(app.engine.status('L').running).toBe(false);
    at(8.02);
    expect(app.engine.status('L').cue).toBe('c2');
    expect(app.armed).toBeNull();
  });
  it('on the beat: the next whole beat; pressed again while it waits: not at all', async () => {
    const { app, w, at } = await rig();
    app.setLookOn(1);
    at(2.5); app.fireWidget(w('c1'), true);
    expect(app.armed?.at).toBe(3);
    app.fireWidget(w('c1'), true);
    expect(app.armed).toBeNull();
    at(3.1); at(4.1);
    expect(app.engine.status('L').running).toBe(false);
    // (a press right on a beat waits for the next one, the same each time)
    at(4); app.fireWidget(w('c1'), true);
    expect(app.armed?.at).toBe(5);
  });
  it('kept in this browser', async () => {
    const { app } = await rig();
    app.setLookOn(4);
    expect(localStorage.getItem('luxdmx.seq.lookOn')).toContain('4');
    app.setLookOn(0);
  });
});

describe('Backspace: the last two looks in turn, never back to the dark start (R45-9)', () => {
  it('Warm, Late, then Backspace, Backspace, Backspace: Warm, Late, Warm; Shift walks; the start stays dark', async () => {
    const { app, w, tick } = await rig();
    const { ui } = await import('./ui/ui.svelte');
    const cue = () => app.engine.status('L').cue;
    app.fireWidget(w('c1'), true); tick();
    app.putBack();
    expect(ui.toastText).toMatch(/dark, as the night started/);
    expect(cue()).toBe('c1');
    app.fireWidget(w('c2'), true); tick();
    app.putBack(); tick(); expect(cue()).toBe('c1');
    app.putBack(); tick(); expect(cue()).toBe('c2');
    app.putBack(); tick(); expect(cue()).toBe('c1');
  });
});
