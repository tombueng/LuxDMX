// Connecting a box when it doesn't work out (R37-4, R37-5), at an ordinary laptop's 1400 x 900 where
// the boxes fold into the top bar's icon: what went wrong and the next step is a card on the screen,
// not a tooltip on an 18 px icon. No answer (nothing at that address), the box's window blocked by
// the browser, Deny pressed in it. And an address with leading zeros (192.168.010.020 on a router's
// list) is read as the decimal it means, never as another box or an uncaught error.
import type { Page } from '@playwright/test';
import { test, expect, fresh, addDevice, boxReady, connect, FAKE, showBoxes } from './helpers';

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
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.outputs.devices.push({ host: '127.000.000.010:9' }); a.bridges = [...a.bridges, a.makeBridge('127.000.000.010:9')]; a.bridgeRev++; });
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
