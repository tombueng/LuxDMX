// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

// R30-10: steps are patches now (app/history.ts). Through the app, with its own actions mixed with
// plain edits: after any chain of undos and redos the show is byte for byte what it was at that step.
describe('undo is exact with patch steps', () => {
  it('random edits, undos and redos: the show text is always the step\'s', async () => {
    const { app } = await freshApp();
    const { smallShow } = await import('./app.harness');
    smallShow(app);
    app.forgetUndo();
    let seed = 42;
    const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    // the model: the whole text at each depth of the history (an action that made two steps: the
    // one in between isn't known, and isn't checked)
    const texts: (string | undefined)[] = [JSON.stringify(app.show)];
    const at = () => app.history.undoDepth;
    const check = (what: string) => { const t = texts[at()]; if (t !== undefined) expect(JSON.stringify(app.show), what).toBe(t); };
    let checked = 0;
    for (let i = 0; i < 150; i++) {
      const k = r(), L = app.show.cueLists[0];
      if (k < 0.5 || !app.canUndo) {
        app.checkpoint();
        const kind = Math.floor(r() * 6);
        if (kind === 0) app.addFixtures('gen-dimmer', '', 1, 0, 'D' + i);
        else if (kind === 1 && L.cues.length) L.cues[Math.floor(r() * L.cues.length)].fade = Math.round(r() * 50) / 10;
        else if (kind === 2) { app.selected = [app.show.fixtures[0].id]; app.set({ intensity: Math.round(r() * 100) / 100 }); app.record(L.id); app.programmer = {}; }
        else if (kind === 3 && L.cues.length > 2) { app.cueSel = [L.cues[Math.floor(r() * L.cues.length)].id]; app.deleteCues(); }
        else if (kind === 4) app.show.fixtures[Math.floor(r() * app.show.fixtures.length)].name = 'N' + i + 'ü😀';
        else (app.show.settings as any).bpm = 60 + Math.floor(r() * 100);
        app.checkpoint();
        const d = at();
        texts.length = d;
        texts[d] = JSON.stringify(app.show);
      } else if (k < 0.8 && app.canUndo) { app.undo(); check(`undo at ${i}`); checked++; }
      else if (app.canRedo) { app.redo(); check(`redo at ${i}`); checked++; }
    }
    while (app.canUndo) { app.undo(); check('all the way back'); }
    expect(JSON.stringify(app.show)).toBe(texts[0]);
    while (app.canRedo) { app.redo(); check('all the way forward'); }
    expect(JSON.stringify(app.show)).toBe(texts.at(-1));
    expect(checked).toBeGreaterThan(30);
  }, 120000);
});
