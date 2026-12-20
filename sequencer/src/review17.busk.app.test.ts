// @vitest-environment happy-dom
// Review 17 (app level): busking a show live with nothing prepared. What it needs to do.
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { buskingPage } from './content/busking';

const last = (sent: { uni: number; data: number[] }[]) => sent.filter((s) => s.uni === 0).at(-1)!.data;

describe('R17 changing what is on stage without a jump', () => {

  it('a look tapped on Live moves the picked card: Update goes into the look on stage', async () => {
    const { app, sent, tick } = await freshApp();
    smallShow(app);
    app.currentList = 'L';
    app.selectCue('c1', 'only');                 // picked a card earlier (to rename it, say)
    app.fireWidget({ id: 'w2', type: 'cue', list: 'L', cue: 'c2' } as any, true); tick(3);
    expect(app.engine.status('L').cue).toBe('c2');
    console.log('on stage c2, picked card', app.cueSel);
    expect(app.cueSel).toEqual(['c2']);         // the picked card follows, as with GO
    // tweak the look on stage, press Update (the CueDeck's target: the picked card)
    app.selected = ['p1']; app.set({ intensity: 0.9 }); tick(2);
    expect(last(sent)[0]).toBe(230);
    const target = app.cueSel.at(-1);
    app.updateCue(target);
    tick(1);
    console.log('after Update: p1 =', last(sent)[0], 'c1 p1 =', app.show.cueLists[0].cues[0].values.p1.intensity);
    expect(last(sent)[0]).toBe(230);            // the tweak stays, now in the look on stage
    expect(app.show.cueLists[0].cues[1].values.p1.intensity).toBeCloseTo(0.9);
  });

  it('Ctrl+Z after a programmer tweak takes back the tweak first, then the Record', async () => {
    const { app, tick } = await freshApp();
    smallShow(app);
    app.view = 'program';
    app.currentList = 'L';
    app.selected = ['p1']; app.set({ intensity: 0.6 }); tick();
    expect(app.record()).toBe(true);                       // look 3 recorded
    tick();
    const n = app.show.cueLists[0].cues.length;
    app.selected = ['p2']; app.set({ intensity: 0.05 }); tick();   // a wrong level on another light
    app.undo();                                            // Ctrl+Z: "take that back"
    tick();
    console.log('cues before/after undo', n, app.show.cueLists[0].cues.length, 'programmer', JSON.stringify(app.programmer));
    expect(app.show.cueLists[0].cues.length).toBe(n);      // the recorded look stays
    expect(app.programmer.p2).toBeUndefined();             // the wrong level is taken back
    app.undo(); tick();
    expect(app.show.cueLists[0].cues.length).toBe(n - 1);  // and the next Ctrl+Z takes back the Record
  });
});

describe('R17 the generated live page', () => {
  it('Blinder and Drop have keys; every group flash has one, none twice', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const s = app.show;
    for (let g = 0; g < 6; g++) s.groups.push({ id: `g${g}`, name: `Group ${g + 1}`, fixtures: ['p1'] });
    const p = buskingPage(s);
    const blinder = p.widgets.find((w) => w.id === 'blinder'), drop = p.widgets.find((w) => w.id === 'drop');
    const flashes = p.widgets.filter((w) => w.type === 'group').map((w) => w.key ?? null);
    console.log('blinder key', blinder?.key, 'drop key', drop?.key, 'group flash keys', flashes);
    expect(blinder?.key).toBe(';');
    expect(drop?.key).toBe("'");
    expect(flashes.every((k) => k)).toBe(true);
    expect(new Set(p.widgets.flatMap((w) => (w.key ? [w.key] : []))).size).toBe(p.widgets.filter((w) => w.key).length);   // no key twice
  });
});

describe('R17 effects started on Live and the programmer', () => {
  it('an effect toggled on Live stays out of the next look recorded', async () => {
    const { app, tick } = await freshApp();
    smallShow(app);
    app.view = 'program';
    app.currentList = 'L';
    app.show.effects.push({ id: 'e1', name: 'Chase', kind: 'chase', fixtures: ['p1', 'p2'], params: {} });
    app.checkpoint();
    // a tile on Live toggles the chase (busking it over the looks)
    app.fireWidget({ id: 'wfx', type: 'effect', effect: 'e1', action: 'toggle' } as any, true); tick();
    expect(app.engine.liveEffects()).toContain('e1');
    // build a look on the fog machine only, Clear it: the chase still runs
    app.selected = ['fg']; app.set({ fog: 0.3 }); app.clearProgrammer(); tick();
    expect(app.engine.liveEffects()).toContain('e1');
    // a new look of p2 alone, recorded
    app.selected = ['p2']; app.set({ intensity: 0.4 }); tick();
    expect(app.record()).toBe(true); tick();
    const cue = app.show.cueLists[0].cues.at(-1);
    console.log('new look', cue.name, 'effects', cue.effects, 'live effects now', app.engine.liveEffects());
    expect(cue.effects ?? []).not.toContain('e1');    // the Live chase stays the busk layer
    expect(app.engine.liveEffects()).toContain('e1');
    expect(cue.name).not.toMatch(/Chase/);
  });
});
