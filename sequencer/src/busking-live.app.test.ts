// @vitest-environment happy-dom
// R45-12: a busker's small things on Live. The Strobe keeps the look's colours (the Drop's is
// white); B's double-press guard for the keyboard is short, so a quick off and on isn't eaten.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

describe('a busker on Live (R45-12)', () => {
  it('Strobe: the lit lights strobe in the colour they have while held, the dark ones stay dark', async () => {
    const { app, tick } = await freshApp();
    app.addFixtures('gen-drgbws', '', 2, 0, 'P');
    const [a, b] = app.show.fixtures.map((f: { id: string }) => f.id);
    app.show.cueLists.push({ id: 'L', name: 'Looks', end: 'stop', cues: [{ id: 'red', name: 'Red', values: { [a]: { intensity: 1, color: { r: 1, g: 0, b: 0 } } }, fade: 0, advance: { mode: 'manual' } }] } as never);
    app.engine.jumpTo('L', 0, 0); tick(2);
    const w = { id: 'strobe', type: 'special' as const, do: 'strobe' as const, hold: true as const };
    app.fireWidget(w, true, true); tick(2);
    const held = app.engine.tick().stage;
    expect(held[a].strobe).toBeCloseTo(1 / 12);                     // (0.85 asked, held to 3 a second: the show's default limit, R45-2)
    expect(held[a].color).toMatchObject({ r: 1, g: 0, b: 0 });           // (red stays red)
    expect(held[b]?.strobe ?? 0).toBe(0);
    app.fireWidget(w, false, true); tick(2);
    expect(app.engine.tick().stage[a].strobe ?? 0).toBe(0);
  });
  it('B on the keyboard: off and on again 80 ms later both count; two of one key event in 30 ms are one', async () => {
    const { app } = await freshApp();
    expect(app.pressBlackout(1000, true)).toBe(true); expect(app.blackout).toBe(true);
    expect(app.pressBlackout(1080, true)).toBe(true); expect(app.blackout).toBe(false);
    expect(app.pressBlackout(1110, true)).toBe(false); expect(app.blackout).toBe(false);
    // (a button on screen keeps its longer guard: a double tap is one)
    expect(app.pressBlackout(5000)).toBe(true);
    expect(app.pressBlackout(5100)).toBe(false);
  });
});
