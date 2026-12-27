// Lights earlier by N ms (R41-6), on the wire: a MIDI clock at 120 from a fake Web MIDI input, a
// 4-light tempo chase. With no lead the steps reach the box where they did; set to 60 ms in Live's
// MIDI menu they come 60 ms sooner against the same clock, every one (the beat shown moves with
// them: the wire and the page draw from one beat line).
import type { Page } from '@playwright/test';
import { openConnected, patch, history, resetFake, test, expect } from './helpers';

test.beforeEach(async ({ page }) => {
  await resetFake();
  await page.addInitScript(() => {
    const dev: any = { name: 'DAW', onmidimessage: null };
    (window as any).__daw = dev;
    (navigator as any).requestMIDIAccess = async () => ((window as any).__midiAccess ??= { inputs: new Map([['in1', dev]]), onstatechange: null });
  });
});

// where each step on the wire sits against the clock's beats, in ms (the clock's beat k at t0 + k * 500)
async function offsets(page: Page, since: number) {
  const { t0 } = await page.evaluate(() => ({ t0: (window as any).__t0 + Date.now() - performance.now() }));
  const out: number[] = [];
  for (let ch = 1; ch <= 4; ch++) {
    const h = (await history(0, ch)).filter(([t]) => t >= since);
    for (let k = 1; k < h.length; k++) if (h[k][1] > 127 && h[k - 1][1] <= 127) { const x = (h[k][0] - t0) / 500; out.push((x - Math.round(x)) * 500); }
  }
  return out;
}
const med = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
async function steps(page: Page, n: number) {
  const from = Date.now() + 300;
  await expect.poll(async () => (await offsets(page, from)).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(n);
  return offsets(page, from);
}

test('R41-6: lights 60 ms earlier: every chase step 60 ms sooner against the MIDI clock', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 4, 0, 'D');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.show.effects.push({ id: 'ch', name: 'Chase', kind: 'chase', fixtures: a.show.fixtures.map((f: any) => f.id), params: { speed: 4, tempo: true, size: 1, spread: 1, level: 1 } });
    a.markDirty(0);
    a.toggleEffect('ch');
  });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: /^MIDI/ }).click();
  await page.getByRole('menuitem', { name: /Follow the MIDI clock/ }).click();
  // the clock at 120, on its own timer, ticks stamped on the grid
  await page.evaluate(() => {
    const d = (window as any).__daw, g = 500 / 24, t0 = performance.now();
    (window as any).__t0 = t0;
    let i = 0;
    (window as any).__ticker = setInterval(() => { while (t0 + i * g <= performance.now()) d.onmidimessage({ data: new Uint8Array([0xf8]), timeStamp: t0 + i++ * g }); }, 4);
  });
  const tap = page.locator('.live').getByRole('button', { name: /^Tap \d+ BPM/ });
  await expect(tap).toContainText('120 BPM · clock');
  await page.waitForFunction(() => Math.abs(((window as any).__luxdmx.engine.beatCount % 1 + 1) % 1) < 0.5, undefined, { polling: 50 });
  const before = await steps(page, 8);
  // 60 ms, set in Live's MIDI menu
  await page.locator('.live').getByRole('button', { name: /^MIDI/ }).click();
  await page.getByRole('menuitem', { name: 'Lights earlier: none…' }).click();
  const d = page.getByRole('dialog', { name: 'Lights earlier' });
  await d.getByLabel('Milliseconds (0 to 300)').fill('60');
  await d.getByRole('button', { name: 'Set it' }).click();
  await expect(page.locator('.toast', { hasText: 'Lights 60 ms ahead of the music and the clock' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('luxdmx.seq.lightsEarly'))).toContain('60');
  // (the beat glides there at half a beat a beat: a beat or two)
  const b0 = await page.evaluate(() => (window as any).__luxdmx.engine.beatCount);
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.engine.beatCount), { timeout: 10_000 }).toBeGreaterThan(b0 + 3);
  const after = await steps(page, 8);
  // (on the wire to the output's frame: a step goes out with the frame it falls in, 25 ms apart)
  expect(med(before) - med(after)).toBeGreaterThan(60 - 26);
  expect(med(before) - med(after)).toBeLessThan(60 + 26);
  for (const x of after) expect(Math.abs(x - med(after))).toBeLessThan(10);
  // the beat line itself (the page's, which the output thread follows): 0.12 beat ahead of the clock
  const ahead = await page.evaluate(() => { const a = (window as any).__luxdmx, clock = (performance.now() - (window as any).__t0) / 500, d = a.engine.beatAt(a.engine.now()) - clock; return d - Math.round(d); });
  expect(ahead).toBeCloseTo(0.12, 1);
  await page.evaluate(() => clearInterval((window as any).__ticker));
});
