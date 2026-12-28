// @vitest-environment happy-dom
// R45-3: what's on stage now kept as a new look (K on Live, Keep on the GO bar): the look with what
// was pressed over it, at the end of the list, the stage untouched, one Undo takes it back
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';

describe('keep the stage as a look (R45-3)', () => {
  it('"Warm" with a light set over it: a new look at the end, named after it, the stage as it was', async () => {
    const { app, tick } = await freshApp();
    smallShow(app);
    app.show.settings.strobeMax = 1;      // (not about the strobe limit)
    app.checkpoint();
    app.view = 'live';
    app.engine.jumpTo('L', 0, 0); tick(2);
    app.programmer = { p2: { intensity: 0.4 } };       // (set over it by hand)
    tick(2);
    const before = JSON.stringify(app.engine.tick().frames.get(0));
    const L = app.show.cueLists[0], n = L.cues.length;
    const r = app.keepStage()!;
    expect(r.list.id).toBe('L');
    expect(L.cues.length).toBe(n + 1);
    expect(L.cues.at(-1)!.name).toBe('Warm 2');          // (named after it, "Warm" is taken)
    expect(L.cues.at(-1)!.values.p1.intensity).toBeCloseTo(1);
    expect(L.cues.at(-1)!.values.p2.intensity).toBeCloseTo(0.4);
    // (the stage didn't move, the list still plays Warm)
    tick(2);
    expect(JSON.stringify(app.engine.tick().frames.get(0))).toBe(before);
    expect(app.engine.status('L').at).toBe(0);
    // a second keep: its own name
    expect(app.keepStage()!.cue.name).toBe('Warm 3');
    // one Undo each
    app.undo(); app.undo();
    expect(app.show.cueLists[0].cues.length).toBe(n);
  });
  it('a play takes no kept look; the fog machine stays out of one', async () => {
    const { app, tick } = await freshApp();
    smallShow(app);
    app.engine.jumpTo('L', 0, 0); tick(2);
    const r = app.keepStage()!;
    expect(Object.keys(r.cue.values)).not.toContain('fg');
    (app.show.cueLists[0] as { play?: boolean }).play = true;
    expect(app.keepStage()).toBeNull();
  });
});
