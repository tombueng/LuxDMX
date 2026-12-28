// @vitest-environment happy-dom
// Undo and Redo never take what's on stage away without a word (R45-1): every Undo a person presses
// goes through app.stepAsked. On Live a step that takes cues out isn't done; in Program one that takes
// the playing look (or its list) out of the show asks first, and the step right back puts it on stage.
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';

async function rig() {
  const { app, tick } = await freshApp();
  const { ui } = await import('./ui/ui.svelte');
  app.checkpoint();
  smallShow(app);                       // (the list "Moods" comes in one step: Undo takes it out)
  app.engine.go('L'); tick();
  const lvl = () => { app.frame(); return app.engine.tick().look.p1?.intensity ?? 0; };
  return { app, ui, tick, lvl };
}

describe('undo and the stage (R45-1)', () => {
  it('on Live: the arrow, the menu and Ctrl+Z all refuse a step that takes cues out; the stage stays', async () => {
    const { app, ui, lvl } = await rig();
    app.view = 'live';
    expect(lvl()).toBeCloseTo(1);
    expect(app.stepRemovesCues()).toBe(true);
    expect(await app.stepAsked(false)).toBe(false);
    expect(ui.toastText).toMatch(/do it in Program/);
    expect(app.show.cueLists.length).toBe(1);
    expect(lvl()).toBeCloseTo(1);
  });
  it('in Program: it asks; Cancel keeps it all; yes takes it out, Redo puts "Warm" on stage again', async () => {
    const { app, ui, tick, lvl } = await rig();
    app.view = 'program';
    expect(app.stepTakesStage()).toMatch(/"Warm".*"Moods"/);
    const no = app.stepAsked(false);
    expect(ui.question?.title).toMatch(/^Undo takes "Warm"/);
    ui.question!.done(null);
    expect(await no).toBe(false);
    expect(app.show.cueLists.length).toBe(1);
    expect(lvl()).toBeCloseTo(1);
    const yes = app.stepAsked(false);
    ui.question!.done('ok');
    expect(await yes).toBe(true);
    expect(app.show.cueLists.length).toBe(0);
    tick();
    expect(lvl()).toBe(0);
    // the redo: nothing it takes off the stage, so no question; the list and its look are back
    expect(app.stepTakesStage(true)).toBe('');
    expect(await app.stepAsked(true)).toBe(true);
    expect(app.show.cueLists.length).toBe(1);
    expect(app.engine.status('L')).toMatchObject({ running: true, cue: 'c1' });
    expect(ui.toastText).toMatch(/"Warm" is on stage again/);
    tick();
    expect(lvl()).toBeCloseTo(1);
  });
  it('a step that leaves what plays alone asks nothing', async () => {
    const { app, ui } = await rig();
    app.view = 'program';
    app.show.fixtures[0].name = 'Renamed'; app.checkpoint();
    expect(app.stepTakesStage()).toBe('');
    expect(await app.stepAsked(false)).toBe(true);
    expect(ui.question).toBeFalsy();
    expect(app.show.fixtures[0].name).toBe('P1');
  });
});
