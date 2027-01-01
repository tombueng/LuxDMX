// Connecting a box when it doesn't work out (R37-4, R37-5), at an ordinary laptop's 1400 x 900 where
// the boxes fold into the top bar's icon: what went wrong and the next step is a card on the screen,
// not a tooltip on an 18 px icon. No answer (nothing at that address), the box's window blocked by
// the browser, Deny pressed in it. And an address with leading zeros (192.168.010.020 on a router's
// list) is read as the decimal it means, never as another box or an uncaught error.
import type { Page } from '@playwright/test';
import { test, expect, fresh, addDevice, boxReady, connect, FAKE, showBoxes, openConnected, resetFake, channels, patch } from './helpers';

const card = (page: Page, host: string) => page.locator(`[data-box-trouble="${host}"]`);
const port = FAKE.split(':')[1];

test('no answer: a card says so with the steps (same network, the address, its page, firmware), Try again and Can\'t find your box?', async ({ page }) => {
  test.setTimeout(90_000);
  await fresh(page);
  const popup = await addDevice(page, '127.0.0.1:9');          // (nothing listens there)
  const c = card(page, '127.0.0.1:9');
  await expect(c).toBeVisible({ timeout: 15000 });
  await expect(c).toHaveAttribute('role', 'alert');
  await expect(c.getByRole('heading')).toHaveText('No answer from 127.0.0.1:9');
  await expect(c).toContainText('same network as the box');
  await expect(c).toContainText("This site can't be reached");
  await expect(c).toContainText('firmware may be too old');
  await expect(c.getByRole('link', { name: 'Open its page' })).toHaveAttribute('href', 'http://127.0.0.1:9');
  // (seen without hovering anything, on the screen at this size)
  const box = await c.boundingBox();
  expect(box!.width).toBeGreaterThan(250);
  expect(box!.y + box!.height).toBeLessThan(900);
  await popup?.close();
  // Can't find your box? opens Basics on Find the box
  await c.getByRole('button', { name: "Can't find your box?" }).click();
  await expect(page.getByRole('dialog', { name: /Basics|First steps/ })).toBeVisible();
  await page.keyboard.press('Escape');
  // put away: gone until the box has trouble again
  await c.getByRole('button', { name: /^Put away the note about/ }).click();
  await expect(c).toHaveCount(0);
});

test('the box\'s window blocked: the card says where the browser\'s pop-up switch is; Try again opens it once allowed', async ({ page }) => {
  test.setTimeout(90_000);
  // (a browser that blocks the window: window.open gives nothing back, until "allowed")
  await page.addInitScript(() => { const real = window.open.bind(window); (window as any).__allow = false; window.open = ((...a: Parameters<typeof window.open>) => ((window as any).__allow ? real(...a) : null)) as typeof window.open; });
  await fresh(page);
  await addDevice(page);
  const c = card(page, FAKE);
  await expect(c).toBeVisible();
  await expect(c.getByRole('heading')).toContainText("stopped");
  await expect(c).toContainText('Allow pop-ups for this page');
  await expect(c).toContainText('Always allow');
  await page.evaluate(() => ((window as any).__allow = true));
  const [popup] = await Promise.all([page.waitForEvent('popup'), c.getByRole('button', { name: 'Try again' }).click()]);
  await popup.locator('#allow').click();
  await expect(c).toHaveCount(0);
  await showBoxes(page);
  await expect(page.locator('.dev.ready').or(page.locator('.top .boxes.ready')).first()).toBeVisible();
});

test('Deny pressed in the box\'s window: the card says to choose Allow; Try again and Allow connects', async ({ page }) => {
  test.setTimeout(90_000);
  await fresh(page);
  const popup = (await addDevice(page))!;
  await popup.locator('#deny').click();
  const c = card(page, FAKE);
  await expect(c).toBeVisible();
  await expect(c).toContainText('choose Allow');
  // (the box's window is still open: Try again asks in that one)
  await c.getByRole('button', { name: 'Try again' }).click();
  await popup.locator('#allow').click();
  await expect(c).toHaveCount(0);
});

test.describe('on a touch screen', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  test('the card\'s buttons are big enough for a finger', async ({ page }) => {
    await fresh(page);
    const popup = (await addDevice(page))!;
    await popup.locator('#deny').click();
    const c = card(page, FAKE);
    await expect(c).toBeVisible();
    for (const b of await c.getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});

test('leading zeros: 127.000.000.001 is added as 127.0.0.1 and connects to that box; one kept from before is said, never thrown', async ({ page }) => {
  test.setTimeout(90_000);
  await fresh(page);
  const popup = (await addDevice(page, `127.000.000.001:${port}`))!;
  expect(new URL(popup.url()).host).toBe(`127.0.0.1:${port}`);
  await popup.locator('#allow').click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.outputs.devices.map((d: any) => d.host))).toEqual([`127.0.0.1:${port}`]);
  // (R51-F1: ready first, then the list. The boxes' list closes by itself the moment the box is
  // ready: opened while it was still connecting (slow under load), its pill went from under the check)
  await expect(boxReady(page)).toBeVisible({ timeout: 20000 });
  await showBoxes(page);
  await expect(page.locator(`[data-box="127.0.0.1:${port}"]`)).toHaveClass(/ready/);
  // an address like that in a show from before: the browser would read it as octal (another box)
  await page.keyboard.press('Escape');
  // (R61-F2: the boxes fold into one button when the pills don't fit, and that was looked at in the
  // next frame: the pills stood on the bar till then, seconds on a busy page, and a click on one went
  // to a pill that folded away. Folded or not is settled before the page gives up the task now: the
  // same a couple of frames on)
  const now = await page.evaluate(async () => {
    const a = (window as any).__luxdmx; a.show.outputs.devices.push({ host: '127.000.000.010:9' }); a.bridges = [...a.bridges, a.makeBridge('127.000.000.010:9')]; a.bridgeRev++;
    for (let i = 0; i < 5; i++) await new Promise<void>((r) => queueMicrotask(r));
    return !!document.querySelector('.top .boxes');
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(await page.locator('.top .boxes').count() > 0).toBe(now);
  await showBoxes(page);
  await page.locator('[data-box="127.000.000.010:9"]').getByRole('button', { name: 'Connect' }).click();
  await expect(page.locator('[data-box="127.000.000.010:9"]')).toContainText("address can't be opened");
  const c = card(page, '127.000.000.010:9');
  await expect(c).toContainText('without leading zeros');
  await expect(c.getByRole('button', { name: 'Try again' })).toHaveCount(0);
});

// R45-10: "names no box" goes once a box connects and gets frames (it stayed up over a working show)
test('a show that names no box: the warning goes once a box is connected', async ({ page }) => {
  await fresh(page);
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx;
    const s = JSON.parse(JSON.stringify(a.show));
    s.meta = { ...s.meta, name: 'Stage B', id: 'stage-b' }; s.outputs = { ...s.outputs, devices: [] };
    s.fixtures = [{ id: 'f1', name: 'PAR', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 }];
    await a.importShow(new File([JSON.stringify(s)], 'Stage B.luxdmx.json', { type: 'application/json' }));
    a.sayOpened();
  });
  const warn = page.locator('.toast', { hasText: '"Stage B" names no box' });
  await expect(warn).toBeVisible();
  const opened = await addDevice(page);
  await connect(page, opened);
  await expect(warn).toHaveCount(0);
});

// R61-9: a party Wi-Fi drops for 25 s. The bar keeps saying it's trying by itself with the time
// counted (a quiet Reconnect now after 10 s), never "hasn't helped" in the first minute, and the
// frames come back without a click.
test('R61-9: a 25 s drop: trying again by itself with the time counted, no "hasn\'t helped", back without a click', async ({ page }) => {
  test.setTimeout(120_000);
  await resetFake();
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selectAll(); a.set({ intensity: 1 }); });
  await expect.poll(async () => (await channels(0, 1))[0], { timeout: 8000 }).toBeGreaterThan(0);
  await fetch(`http://${FAKE}/ws/test`, { method: 'POST', body: JSON.stringify({ down: 25000 }) });
  const t0 = Date.now();
  const bar = page.getByRole('alert').filter({ hasText: 'trying again by itself' });
  await expect(bar).toBeVisible({ timeout: 10000 });
  await expect(bar.getByRole('button', { name: 'Reconnect now' })).toBeVisible({ timeout: 16000 });
  await expect(bar).toContainText(/trying again by itself \(0:1\d\)/);
  await expect(bar.getByRole('button', { name: 'Reconnect', exact: true })).toHaveCount(0);
  const said: string[] = [];
  while (Date.now() - t0 < 24000) { said.push((await page.getByRole('alert').allInnerTexts()).join(' ')); await page.waitForTimeout(1000); }
  expect(said.some((x) => /hasn't helped/.test(x))).toBe(false);
  // back by itself: the bar goes, the box gets frames again
  await expect(page.getByRole('alert').filter({ hasText: 'lost its connection' })).toHaveCount(0, { timeout: 30000 });
  await fetch(`http://${FAKE}/ws/test`, { method: 'POST', body: JSON.stringify({ down: 0 }) });
  await page.evaluate(() => (window as any).__luxdmx.grandMaster = 0.5);
  await expect.poll(async () => (await channels(0, 1))[0], { timeout: 8000 }).toBeLessThan(200);
});
