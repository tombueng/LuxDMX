// @vitest-environment happy-dom
// Review 63 in the app: a class handout plays on the stage only and keeps its limits until the
// teacher's PIN (R63-3); the box's count of senders and what this laptop makes of it (R63-2).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { HANDOUT_SAID, lockFrom } from './model/handout';
import { emptyShow } from './model/format';

afterEach(() => vi.restoreAllMocks());
async function answer(ui: any, v: string | null) {
  for (let i = 0; i < 400 && !ui.question; i++) await new Promise((r) => setTimeout(r, 0));
  const q = ui.question; ui.question = null;
  q.done(v);
  return q.title as string;
}

describe('a class handout (R63-3)', () => {
  it('sends nothing, refuses a box and the stage, and ends only with the teacher\'s PIN', async () => {
    const { app, sent, tick } = await freshApp();
    smallShow(app);
    app.show.settings.handout = lockFrom(emptyShow().settings, '2468');
    app.go('L'); tick(4);
    expect(sent.length).toBe(0);                                   // (the harness's box gets nothing)
    expect(app.addDevice('192.168.1.50')).toBe(HANDOUT_SAID);
    expect(app.show.outputs.devices).toHaveLength(0);
    expect(app.goLive()).toBe(false);
    expect(await app.askOnStage()).toBe(false);
    const { ui } = await import('./ui/ui.svelte');
    let p = app.endHandout();
    expect(await answer(ui, '1111')).toBe('End the class handout?');
    expect(await p).toBe(false);
    expect(app.handout).toBeTruthy();
    p = app.endHandout();
    await answer(ui, '2468');
    expect(await p).toBe(true);
    expect(app.handout).toBeUndefined();
    app.markDirty(0); tick(4);
    expect(sent.length).toBeGreaterThan(0);
  });
});

describe('the box counts senders (R63-2)', () => {
  it('this laptop is left out of the count while it sends; nothing said without a count', async () => {
    const { app, tick } = await freshApp();
    smallShow(app);
    app.go('L'); tick(2);
    const b = app.bridges[0] as any;
    b.senders = null;
    expect(app.boxOthers(b)).toBe(0);
    expect(app.boxFights).toEqual([]);
    b.senders = 2;
    expect(app.sendsTo(b)).toBe(true);
    expect(app.boxOthers(b)).toBe(1);
    expect(app.boxFights.map((x: any) => x.n)).toEqual([1]);
    app.handOver();
    expect(app.sendsTo(b)).toBe(false);
    expect(app.boxOthers(b)).toBe(2);                              // (both are others now: the box still counts this one for 5 s)
    expect(app.boxFights).toEqual([]);
    expect(app.otherSendersSaid()).toContain('2 other computers send');
  });
});
