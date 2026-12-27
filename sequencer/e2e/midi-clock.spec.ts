// A DJ's MIDI clock (R41-1), from fake Web MIDI inputs: a mixer and the DJ app both send clock (no
// Start), with a millisecond or two of jitter. One is followed: 128 BPM steady (two read as 256 and
// the tempo jumped every tick), the other is said and can be picked in Live's MIDI menu.
import { openConnected, resetFake, test, expect, startTemplate } from './helpers';

test.beforeEach(async ({ page }) => {
  await resetFake();
  await page.addInitScript(() => {
    const djm: any = { name: 'DJM mixer', onmidimessage: null }, app: any = { name: 'DJ app', onmidimessage: null };
    (window as any).__djm = djm; (window as any).__djapp = app;
    (navigator as any).requestMIDIAccess = async () => ((window as any).__midiAccess ??= { inputs: new Map([['in1', djm], ['in2', app]]), onstatechange: null });
  });
});

test('R41-1: two clocks at 128 with jitter: 128 BPM steady, the second one said and pickable', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: /^MIDI/ }).click();
  await page.getByRole('menuitem', { name: /Follow the MIDI clock/ }).click();
  // both at 128, 7 ms apart, each tick up to 2 ms off (as USB stamps them); the tempo seen meanwhile
  await page.evaluate(() => {
    const a = (window as any).__djm, b = (window as any).__djapp, g = 60000 / 128 / 24, t0 = performance.now();
    let i = 0, seed = 3;
    const jit = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 4;
    (window as any).__seen = [];
    (window as any).__ticker = setInterval(() => {
      while (t0 + i * g <= performance.now()) {
        const t = t0 + i++ * g;
        a.onmidimessage({ data: new Uint8Array([0xf8]), timeStamp: t + jit() });
        b.onmidimessage({ data: new Uint8Array([0xf8]), timeStamp: t + 7 + jit() });
      }
      (window as any).__seen.push((window as any).__luxdmx.midiBpm);
    }, 5);
  });
  const tap = page.locator('.live').getByRole('button', { name: /^Tap \d+ BPM/ });
  await expect(tap).toContainText('128 BPM · clock');
  await expect(page.locator('.toast', { hasText: 'Two MIDI clocks: following "DJM mixer", leaving out "DJ app"' })).toBeVisible();
  // once it has settled (its first beat may read a tenth off), four more beats: 128 all along
  // (never 256, no 126.6 / 129.3)
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.midiBpm)).toBe(128);
  const from = await page.evaluate(() => (window as any).__seen.length);
  await expect.poll(() => page.evaluate(() => (window as any).__seen.length), { timeout: 10_000 }).toBeGreaterThan(from + 300);
  const seen: (number | null)[] = await page.evaluate((f) => (window as any).__seen.slice(f), from);
  expect([...new Set(seen.filter((x) => x !== null))]).toEqual([128]);
  // the DJ app picked in the MIDI menu: that one followed now
  await page.locator('.live').getByRole('button', { name: /^MIDI/ }).click();
  await expect(page.getByRole('menuitem', { name: 'DJ app (sends clock too)' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'DJ app (sends clock too)' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.clockDev)).toBe('DJ app');
  await expect(tap).toContainText('128 BPM · clock');
  expect(await page.evaluate(() => localStorage.getItem('luxdmx.seq.midiClockDev'))).toContain('DJ app');
  await page.evaluate(() => clearInterval((window as any).__ticker));
});
