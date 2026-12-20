// Follow the music, with a kick drum at 120 BPM as a fake microphone (Chrome plays the file in a
// loop): the tempo shows up in the top bar and tempo effects run at it.
import path from 'node:path';
import { openConnected, resetFake, test, expect, channels, patch, selectAll } from './helpers';

test.use({
  launchOptions: {
    executablePath: process.env.CHROME || `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${path.resolve('test/fixtures/audio/kick-120.wav')}`, '--autoplay-policy=no-user-gesture-required'],
  },
});

test.beforeEach(async () => { await resetFake(); });

test('the microphone hears 120 BPM and the show follows it', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await openConnected(page);
  await page.locator('.top input[aria-label="BPM"]').fill('90');
  const btn = page.locator('.top').getByRole('button', { name: 'Follow the music' });
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => Number(await btn.locator('b').textContent()), { timeout: 15000 }).toBeGreaterThan(116);
  expect(Number(await btn.locator('b').textContent())).toBeLessThan(124);
  expect(await page.evaluate(() => (window as any).__luxdmx.bpm)).toBeGreaterThan(116);
  // the field shows the tempo everything runs at (the music's), the show's own stays saved
  await expect(page.locator('.top input[aria-label="BPM"]')).toHaveClass(/frommusic/);
  expect(Number(await page.locator('.top input[aria-label="BPM"]').inputValue())).toBeGreaterThan(116);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.bpm)).toBe(90);
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => (window as any).__luxdmx.bpm)).toBe(90);
  await expect(page.locator('.top input[aria-label="BPM"]')).toHaveValue('90');
});

test('a VU meter on a pixel bar moves with the music', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await openConnected(page);
  await patch(page, 'gen-bar8', 1, 0, 'Bar');
  await selectAll(page);
  await page.locator('.top').getByRole('button', { name: 'Follow the music' }).click();
  await page.locator('.side .tabs').getByRole('tab', { name: 'Effects' }).click();
  await page.locator('.ep').getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('dialog', { name: 'Add an effect' }).locator('[data-effect="vu"]').click();
  // sample how many of the 8 cells are lit (red channel of each cell) for 3 s: it has to change
  const lit = new Set<number>();
  const t0 = Date.now();
  while (Date.now() - t0 < 3000) {
    const c = await channels(0, 24);
    lit.add([0, 1, 2, 3, 4, 5, 6, 7].filter((i) => c[i * 3] > 127).length);
    await page.waitForTimeout(60);
  }
  expect(lit.size).toBeGreaterThan(2);
});

// The effect library with the music on: only the cards on screen move (dozens of them drawing every
// frame, the off screen ones too, put the page at 7 frames a second and a click never landed)
test('the effect library stays smooth with the music on', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await openConnected(page);
  await patch(page, 'gen-bar8', 1, 0, 'Bar');
  await selectAll(page);
  await page.locator('.top').getByRole('button', { name: 'Follow the music' }).click();
  await page.locator('.side .tabs').getByRole('tab', { name: 'Effects' }).click();
  await page.locator('.ep').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Add an effect' })).toBeVisible();
  await page.waitForTimeout(500);
  const fps = await page.evaluate(() => new Promise<number>((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); }; requestAnimationFrame(f); }));
  expect(fps).toBeGreaterThan(25);
});

// The DJ's mixer on a USB interface, not the laptop's mic: right-click ♪ picks the input (kept); one
// that's gone falls back to the browser's own; a "no" from the browser is said plainly
test('which input the music is heard from; a gone one falls back; a denied microphone said plainly', async ({ page, context }) => {
  await context.grantPermissions(['microphone']);
  await openConnected(page);
  const btn = page.locator('.top').getByRole('button', { name: 'Follow the music' });
  await btn.click({ button: 'right' });
  const menu = page.locator('.ctx');
  await expect(menu).toContainText('Listen to');
  const items = menu.getByRole('menuitem');
  expect(await items.count()).toBeGreaterThan(1);
  await items.nth(1).click();                                   // the first real input
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('luxdmx.seq.micInput') || '{}').data)).toBeTruthy();
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await btn.click();
  // an input that's not there any more: the browser's own
  await page.evaluate(() => localStorage.setItem('luxdmx.seq.micInput', JSON.stringify({ v: 1, data: 'gone-device' })));
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__luxdmx);
  const b2 = page.locator('.top').getByRole('button', { name: 'Follow the music' });
  await b2.click();
  await expect(b2).toHaveAttribute('aria-pressed', 'true');
  await b2.click();
  // the browser says no
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('Permission denied', 'NotAllowedError'); }; });
  await b2.click();
  await expect(page.locator('.toast')).toContainText("Can't listen: the browser said no to the microphone");
});

// How easily a beat is heard: a laptop mic across a quiet room, or a mic next to the PA in a club
test('hears a beat easily, normally or only the kick: kept, said', async ({ page }) => {
  await openConnected(page);
  const btn = page.locator('.top').getByRole('button', { name: 'Follow the music' });
  await btn.click({ button: 'right' });
  const menu = page.locator('.ctx');
  await expect(menu).toContainText('Hears a beat');
  await menu.getByRole('menuitem', { name: /^Only the kick/ }).click();
  await expect(page.locator('.toast')).toContainText('only the kick');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('luxdmx.seq.micSens') || '{}').data)).toBe('low');
  await page.reload();
  await page.waitForFunction(() => !!(window as any).__luxdmx);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('luxdmx.seq.micSens') || '{}').data)).toBe('low');   // kept over a reload
});
