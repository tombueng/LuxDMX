// @vitest-environment happy-dom
// Round 25 (review 25) in the app: what Live's ready bar says and offers while a box reconnects, is
// closed, or there's none (R25-2), and the first visit with less motion asked for (R25-4).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { readyBar } from './ui/readyBar';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
// a box as the bar sees it: its state, whether it was live and dropped (lostAt), its name
const box = (host: string, state: string, o: { lostAt?: number; name?: string } = {}) => ({ host, state, name: o.name ?? '', lostAt: o.lostAt ?? 0, outputs: [{ uni: 0, en: true }], pixels: [] as number[], wants: () => true, open: vi.fn() });

describe('R25-2 the ready bar on Live', () => {
  it('a box that was live and is trying again by itself: the red bar speaks for it, this one stays away (no Connect that does nothing)', async () => {
    const { app } = await freshApp(); smallShow(app);
    app.bridges = [box('a', 'reconnecting', { lostAt: Date.now() - 2000, name: 'Fake LuxDMX' })];
    expect(app.alarmed(app.bridges[0])).toBe(true);
    expect(readyBar(app).show).toBe(false);
  });
  it('reconnecting and Blind: it says Blind and offers Go on stage, nothing about connecting', async () => {
    const { app } = await freshApp({ output: 'blind' }); smallShow(app);
    app.bridges = [box('a', 'reconnecting', { lostAt: Date.now() - 2000 })];
    const r = readyBar(app);
    expect([r.show, r.what, r.label, r.boxHere]).toEqual([true, 'Blind', 'Go on stage', false]);
  });
  it('one box, closed before it was ever live: "the box", and its button opens that box', async () => {
    const { app } = await freshApp(); smallShow(app);
    app.bridges = [box('a', 'closed')];
    const r = readyBar(app);
    expect([r.show, r.what, r.label]).toEqual([true, "The box isn't connected", 'Connect the box']);
    expect(r.off.map((b) => b.host)).toEqual(['a']);
  });
  it('Blind as well: one button for both, in the singular', async () => {
    const { app } = await freshApp({ output: 'blind' }); smallShow(app);
    app.bridges = [box('a', 'closed')];
    const r = readyBar(app);
    expect([r.what, r.label]).toEqual(["Blind, and the box isn't connected", 'Connect the box and go on stage']);
  });
  it('two boxes closed: "the boxes"; one of two, with its name; the other one reconnecting is left to the red bar', async () => {
    const { app } = await freshApp(); smallShow(app);
    app.bridges = [box('a', 'closed'), box('b', 'closed')];
    expect([readyBar(app).what, readyBar(app).label]).toEqual(["The boxes aren't connected", 'Connect the boxes']);
    app.bridges = [box('a', 'reconnecting', { lostAt: Date.now() - 2000, name: 'Front' }), box('b', 'closed', { name: 'Back' })];
    const r = readyBar(app);
    expect([r.what, r.label]).toEqual(["Back isn't connected", 'Connect the box']);
    expect(r.off.map((b) => b.host)).toEqual(['b']);
  });
  it('no box at all: says so and asks for one; a box ready and on stage: nothing; no lights: nothing', async () => {
    const { app } = await freshApp(); smallShow(app);
    app.bridges = [];
    expect([readyBar(app).what, readyBar(app).label, readyBar(app).none]).toEqual(['No LuxDMX box', 'Connect the box', true]);
    app.bridges = [box('a', 'ready')];
    expect(readyBar(app).show).toBe(false);
    app.bridges = [];
    app.show.fixtures.length = 0;
    expect(readyBar(app).show).toBe(false);
  });
});

describe('R25-4 less motion asked for', () => {
  const motion = (reduce: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('prefers-reduced-motion: reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
  it('the first visit offers the demo in the welcome instead of playing it', async () => {
    const { app } = await freshApp({ output: 'blind' });
    motion(true);
    const { opening, calm } = await import('./ui/opening');
    const { ui } = await import('./ui/ui.svelte');
    expect(calm()).toBe(true);
    await opening();
    expect(ui.modal).toBe('welcome');
    expect(ui.intro).toBe(false);
    expect(app.show.fixtures.length).toBe(0);
    expect(app.timeline.playing).toBe(false);
  });
  it('without it: calm() is false (the demo plays as before, e2e/intro.spec.ts)', async () => {
    await freshApp();
    motion(false);
    const { calm } = await import('./ui/opening');
    expect(calm()).toBe(false);
  });
});
