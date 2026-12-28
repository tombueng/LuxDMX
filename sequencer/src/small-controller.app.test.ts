// @vitest-environment happy-dom
// R45-5: a small controller (8 pads, 8 knobs) learned in a minute: what goes on it, the page gets
// what it lacks, the same plan every time
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { smallPlan, SMALL_KNOBS, SMALL_PADS } from './content/smallController';

describe('a small controller (R45-5)', () => {
  it('the moves: GO, Blackout, Autopilot, Drop, then the looks; the knobs the Master, speed, size, tempo and the list', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.ownPages();
    const pg = app.show.pages[0], L = app.show.cueLists[0];
    const p = smallPlan(app.show, pg.widgets, L, 'moves');
    const all = [...pg.widgets, ...p.add], by = (id: string) => all.find((w) => w.id === id)!;
    const said = p.order.map((id) => { const w = by(id); return w.type === 'special' ? w.do : w.type === 'list' ? `list:${w.action}` : w.type === 'fader' ? `fader:${w.target}` : w.type; });
    expect(said.slice(0, 4)).toEqual(['list:go', 'blackout', 'autopilot', 'drop']);
    expect(said.filter((x) => x === 'cue')).toHaveLength(L.cues.length);           // (two looks: both, the rest left free)
    expect(said.filter((x) => x.startsWith('fader:'))).toEqual(['fader:grand', 'fader:fxSpeed', 'fader:fxSize', 'fader:bpm', 'fader:list']);
    expect(p.order.length).toBeLessThanOrEqual(SMALL_PADS + SMALL_KNOBS);
    // (what the page had already is used, nothing twice)
    expect(new Set(p.order).size).toBe(p.order.length);
    for (const w of p.add) expect(pg.widgets.some((x: { id: string }) => x.id === w.id)).toBe(false);
    // the same page, the same plan
    expect(smallPlan(app.show, pg.widgets, L, 'moves')).toEqual(p);
  });
  it('only looks on the pads: eight of them when there are eight', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const L = app.show.cueLists[0];
    for (let i = 3; i <= 12; i++) L.cues.push({ id: `c${i}`, name: `Look ${i}`, values: { p1: { intensity: i / 12 } }, fade: 0, advance: { mode: 'manual' } });
    const p = smallPlan(app.show, [], L, 'looks');
    const pads = p.order.slice(0, SMALL_PADS).map((id) => p.add.find((w) => w.id === id)!);
    expect(pads.every((w) => w.type === 'cue')).toBe(true);
    expect(pads.map((w) => (w.type === 'cue' ? w.cue : ''))).toEqual(L.cues.slice(0, 8).map((c: { id: string }) => c.id));
    expect(p.order.length).toBe(SMALL_PADS + 5);
  });
  it('a pad nobody learned says where Learn is, with a button for it', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const { ui } = await import('./ui/ui.svelte');
    app.midiIn.take({ kind: 'note', ch: 1, num: 40, value: 1 });
    expect(ui.toastText).toContain("isn't on a button of this page yet. Learn puts your pads and knobs");
    const n = ui.learnAsk;
    ui.toastAction?.run();
    expect(ui.learnAsk).toBe(n + 1);
    expect(app.view).toBe('live');
  });
});
