// @vitest-environment happy-dom
// Review 16: the laptop lid closes / the browser freezes the tab during a 5 s fog burst.
// The box (default lossMode HOLD, src/main.cpp mergeOutput) keeps the last frame it got for as long
// as nothing new comes: the burst's "off" lives in this page (fogUntil, checked in tick()).
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';

const fogOf = (sent: { uni: number; data: number[] }[]) => sent.filter((x) => x.uni === 0).at(-1)!.data[2];

describe('laptop goes to sleep mid fog burst', () => {
  it('pagehide makes fog safe (control: this works)', async () => {
    const { app, sent, tick } = await freshApp();
    smallShow(app);
    app.jump('L', 0); app.fogOn('burst', ['fg'], 1, 5); tick(3);
    expect(fogOf(sent)).toBe(255);
    window.dispatchEvent(new Event('pagehide'));
    expect(fogOf(sent)).toBe(0);
  });
  it('the Page Lifecycle "freeze" event (tab frozen / about to be suspended) sends fog 0 before the page stops', async () => {
    const { app, sent, tick } = await freshApp();
    smallShow(app);
    app.jump('L', 0); app.fogOn('burst', ['fg'], 1, 5); tick(3);
    expect(fogOf(sent)).toBe(255);
    document.dispatchEvent(new Event('freeze'));
    expect(fogOf(sent), 'nothing is sent on freeze: the box holds fog at full until the laptop wakes').toBe(0);
  });
  it('on resume the burst comes back where it should be (it was still on)', async () => {
    const { app, sent, tick } = await freshApp();
    smallShow(app);
    app.jump('L', 0); app.fogOn('burst', ['fg'], 1, 5); tick(3);
    document.dispatchEvent(new Event('freeze'));
    expect(fogOf(sent)).toBe(0);
    document.dispatchEvent(new Event('resume'));
    tick(3);
    expect(fogOf(sent)).toBe(255);
  });
});
