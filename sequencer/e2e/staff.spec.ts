// A bar's tablet (the bar persona): a lock staff can't get out of without the PIN, Blackout that
// takes holding, the lights-not-connected bar, and a fresh start that doesn't black out the room.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, frames, channels, showBoxes, test, expect, startTemplate, allLooksOnPage, lockPage, FAKE } from './helpers';

test.beforeEach(async () => { await resetFake(); });

async function bar(page: Page) {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Bar');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
}

test('locked with a PIN: no master, no Release, Blackout by holding, the phone dialog only shows; the PIN unlocks', async ({ page }) => {
  await bar(page);
  await page.keyboard.press('Space');
  await page.locator('.live').getByRole('button', { name: 'Lock page' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Lock with a PIN…' }).click();
  const ask = page.getByRole('dialog', { name: 'Lock with a PIN' });
  // a PIN that can't be one is said there; the dialog waits (it closed, the typing lost)
  await ask.getByLabel(/PIN/).fill('12');
  await expect(ask.getByRole('status')).toHaveText('A PIN is 3 to 8 digits');
  await expect(ask.getByRole('button', { name: 'Lock' })).toBeDisabled();
  await ask.getByLabel(/PIN/).fill('ab12');
  await expect(ask.getByRole('status')).toHaveText('Digits only');
  await ask.getByLabel(/PIN/).fill('4711');
  await expect(ask.getByRole('status')).toHaveCount(0);
  await ask.getByRole('button', { name: 'Lock' }).click();
  await expect(page.locator('.live').getByRole('button', { name: /Unlock page/ })).toBeVisible();
  await expect(page.locator('.top input[aria-label="Grand master"]')).toHaveCount(0);
  await expect(page.locator('.strip').getByRole('button', { name: 'Release' })).toHaveCount(0);
  // no way into the rig either (its Scan and Patch it changed the show behind the lock)
  await showBoxes(page);                                              // (folded into the boxes button: open it)
  await expect(page.locator('.top').getByRole('button', { name: /^(Rig|The rig)/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // a tap on Blackout only says how; holding it blacks out; a tap brings it back
  const bo = page.locator('.strip').getByRole('button', { name: 'Blackout' });
  await expect(bo).toContainText('hold');                                 // (said on the button: a tap alone does nothing there)
  await bo.click();
  await expect(page.locator('.toast')).toContainText('Hold Blackout');
  expect(await page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(false);
  await bo.hover(); await page.mouse.down(); await page.waitForTimeout(550); await page.mouse.up();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(true);
  await bo.click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(false);
  // from the keyboard: Enter held on it does the same (Space is GO on Live, R36-1)
  await bo.focus(); await page.keyboard.down('Enter'); await page.waitForTimeout(550); await page.keyboard.up('Enter');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(true);
  await bo.click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(false);
  // the phone dialog: nothing to change
  await page.locator('.live').getByRole('button', { name: 'Phone as a remote' }).click();
  const ph = page.getByRole('dialog', { name: 'Phone as a remote' });
  await expect(ph).toContainText('unlock to change this');
  await expect(ph.getByRole('button', { name: /Switch/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // the show keeps the PIN's hash, not the digits (a shared show file doesn't tell it)
  const kept = await page.evaluate(() => (window as any).__luxdmx.show.settings.lockPin as string);
  expect(kept).toMatch(/^h1:[0-9a-f]{14}$/);
  expect(await page.evaluate(() => JSON.stringify((window as any).__luxdmx.show))).not.toContain('4711');
  // holding the padlock asks for the PIN: a wrong one keeps it locked, the right one unlocks
  const lock = page.locator('.live').getByRole('button', { name: /Unlock page/ });
  const hold = async () => { await lock.hover(); await page.mouse.down(); await page.waitForTimeout(1200); await page.mouse.up(); };
  await hold();
  const pin = page.getByRole('dialog', { name: 'Unlock' });
  await pin.getByLabel('PIN').fill('1234');
  await pin.getByRole('button', { name: 'Unlock' }).click();
  await expect(pin).toContainText("That wasn't it");                 // still asking, still locked
  await expect(lock).toBeVisible();
  await pin.getByLabel('PIN').fill('4711');
  await pin.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.locator('.live').getByRole('button', { name: 'Lock page' })).toBeVisible();
  await expect(page.locator('.top input[aria-label="Grand master"]')).toHaveCount(1);
});

test('when the lights stop getting anything a red bar says so, and Reconnect brings them back', async ({ page }) => {
  const popup = await openConnected(page);
  await page.evaluate(() => (window as any).__luxdmx.programmer = {});
  await expect(page.getByRole('alert').filter({ hasText: "aren't getting anything" })).toHaveCount(0);
  await popup.close();                                             // the cleaner closed the box's little window
  await page.evaluate(() => (window as any).__luxdmx.grandMaster = 0.9);   // something to send
  const bar = page.getByRole('alert').filter({ hasText: "aren't getting anything" });
  await expect(bar).toBeVisible({ timeout: 5000 });
  const [again] = await Promise.all([page.waitForEvent('popup'), bar.getByRole('button', { name: 'Reconnect' }).click()]);
  await again.waitForLoadState();
  await expect(bar).toHaveCount(0, { timeout: 5000 });
});

test('a fresh start sends nothing until something plays: the box keeps the look it had', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Bar');
  await page.waitForTimeout(1500);
  expect(Object.keys(await frames())).toEqual([]);                  // lights patched, nothing played: no frames
  await page.keyboard.press('Space');                                // the first GO: now it sends
  await expect.poll(async () => (await channels(0, 8)).some((v) => v > 0)).toBe(true);
});

test('a page with just the looks for staff, in one go: the looks with their keys, nothing else', async ({ page }) => {
  await bar(page);
  const looks = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.length);
  await page.locator('.live').getByRole('button', { name: 'New page' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Just the looks (for staff)' }).click();
  await allLooksOnPage(page);
  await expect(page.locator('.toast')).toContainText('just the looks');
  const w = await page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.pages.find((p: any) => p.id === a.page).widgets.map((x: any) => x.type); });
  expect(w).toEqual(Array(looks).fill('cue'));
  await expect(page.locator('.strip').getByRole('button', { name: /^GO/ })).toHaveCount(0);   // tapped, not stepped into "All off"
  await page.keyboard.press('2');                                    // its keys play
  await expect.poll(() => page.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status(a.show.cueLists[0].id).index; })).toBe(1);
  // undo takes it away again; the page built from the show is still there
  await page.keyboard.press('Control+z');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.pages.length)).toBe(1);
});

test('a second tab doesn\'t start a second copy of the show; with the first one closed, a new one picks it up', async ({ page, context }) => {
  await bar(page);
  await page.keyboard.press('Space');
  const running = (p: typeof page) => p.evaluate(() => { const a = (window as any).__luxdmx; return a.show.cueLists.some((l: any) => a.engine.status(l.id).running); });
  await expect.poll(() => running(page)).toBe(true);
  await page.waitForTimeout(1200);                                  // (what plays is saved)
  const b = await context.newPage();
  await b.goto('/');
  await b.waitForTimeout(1200);
  expect(await running(b)).toBe(false);                               // the first tab holds the show: this one stays quiet
  await b.close();
  await page.close();                                                 // the tablet's tab is gone
  const c = await context.newPage();
  await c.goto('/');
  await expect.poll(() => running(c), { timeout: 5000 }).toBe(true);  // switched on again: what was playing is back
  await expect(c.locator('.toast')).toContainText('Back on as it was');
});

// The church volunteer's own three, not the ten starters and Party: ticked when the page is made
test('just the looks: tick which go on the staff page, keys 1, 2, 3 on those', async ({ page }) => {
  await bar(page);
  const names = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.map((c: any) => c.name));
  expect(names.length).toBeGreaterThan(4);
  await page.locator('.live').getByRole('button', { name: 'New page' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Just the looks (for staff)' }).click();
  const d = page.getByRole('dialog', { name: 'Which looks go on the page' });
  await d.getByRole('button', { name: 'None', exact: true }).click();
  await expect(d.getByRole('button', { name: /^Make the page with/ })).toBeDisabled();
  await d.getByLabel(names[2]).check();
  await d.getByLabel(names[4]).check();
  await d.getByRole('button', { name: 'Make the page with 2' }).click();
  const w = await page.evaluate(() => { const a = (window as any).__luxdmx, l = a.show.cueLists[0]; return a.show.pages.find((p: any) => p.id === a.page).widgets.map((x: any) => [l.cues.find((c: any) => c.id === x.cue)?.name, x.key]); });
  expect(w).toEqual([[names[2], '1'], [names[4], '2']]);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.length)).toBe(names.length);   // the others stay in the show
});

// A laptop keyboard in reach of the kids (or a cleaning cloth): locked "touch only", 1, 2 do nothing,
// a tap still plays, Space is still GO
test('locked touch only: the button keys do nothing, a tap still plays', async ({ page }) => {
  await bar(page);
  await page.locator('.live').getByRole('button', { name: 'New page' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Just the looks (for staff)' }).click();
  await allLooksOnPage(page);
  const idx = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status(a.show.cueLists[0].id).index; });
  await page.locator('.live').getByRole('button', { name: 'Lock page' }).click();
  await page.getByRole('menuitem', { name: /^Locked, keys do nothing/ }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.lockTouch)).toBe(true);
  await lockPage(page);
  const before = await idx();
  await page.keyboard.press('2');
  await expect(page.locator('.toast')).toContainText('touch only');
  expect(await idx()).toBe(before);
  await page.locator('.live .tile').nth(1).click();
  await expect.poll(idx).toBe(1);
});

// A play's staff page is its GO and its list, not looks: named for the play, the menu says so
test('the staff page for a play: "Just GO for the play", named after the play', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'New page' }).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Just the looks (for staff)' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Just GO for the play (for staff)' }).click();
  await expect(page.locator('.toast')).toContainText('just GO for');
  const pg = await page.evaluate(() => { const a = (window as any).__luxdmx, p = a.show.pages.find((x: any) => x.id === a.page); return [p.name, p.widgets.map((w: any) => w.type), a.show.cueLists.find((l: any) => l.play)?.name]; });
  expect(pg[1]).toEqual(['cuelist']);
  expect(pg[0]).toBe(pg[2]);
});

// Review 16: the box's little window hangs (or shows an error page) and never answers: after a few
// seconds of "trying again by itself" the red bar offers Reconnect, which opens that window afresh
test('a box window that hangs gets a Reconnect button after a while', async ({ page }) => {
  const popup = await openConnected(page);
  await page.evaluate(() => (window as any).__luxdmx.programmer = {});
  await popup.goto('about:blank');                                    // open, but nothing in it answers
  await page.evaluate(() => (window as any).__luxdmx.grandMaster = 0.9);
  const bar = page.getByRole('alert').filter({ hasText: 'trying again by itself' });
  await expect(bar).toBeVisible({ timeout: 8000 });
  await expect(bar.getByRole('button', { name: 'Reconnect' })).toHaveCount(0);   // first it tries by itself
  // (after 10 s a quiet Reconnect now, the minute counted; "hasn't helped" only after a minute, R61-9)
  await expect(bar.getByRole('button', { name: 'Reconnect now' })).toBeVisible({ timeout: 16000 });
  await expect(bar).toContainText(/trying again by itself \(0:\d\d\)/);
  await expect(bar).not.toContainText("hasn't helped");
  await bar.getByRole('button', { name: 'Reconnect now' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'lost its connection' })).toHaveCount(0, { timeout: 8000 });
});

// R37-3: the box itself off the network (a router reboot, a new address after a power cut) while
// its little window stays open and keeps reporting every second: the red bar still gets to "hasn't
// helped" with Reconnect and Nothing lights up? (the window's reports restarted the bar's clock
// before, so the buttons never came)
test('a box gone from the network, its window still reporting: Reconnect and Nothing lights up? come', async ({ page }) => {
  test.setTimeout(150_000);
  await resetFake();
  await openConnected(page);
  await page.evaluate(() => (window as any).__luxdmx.grandMaster = 0.9);
  await fetch(`http://${FAKE}/ws/test`, { method: 'POST', body: JSON.stringify({ down: 90000 }) });
  const bar = page.getByRole('alert').filter({ hasText: 'trying again by itself' });
  await expect(bar).toBeVisible({ timeout: 10000 });
  await expect(bar.getByRole('button', { name: 'Reconnect' })).toHaveCount(0);   // first it tries by itself
  // (the window is open and talking all the while: its reports keep coming)
  const rev = await page.evaluate(() => (window as any).__luxdmx.bridgeRev);
  await expect(bar).toContainText("hasn't helped", { timeout: 70000 });       // (a minute: R61-9)
  expect(await page.evaluate(() => (window as any).__luxdmx.bridgeRev)).toBeGreaterThan(rev + 3);
  await expect(bar.getByRole('button', { name: 'Reconnect' })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Nothing lights up?' })).toBeVisible();
  await fetch(`http://${FAKE}/ws/test`, { method: 'POST', body: JSON.stringify({ down: 0 }) });
  await bar.getByRole('button', { name: 'Reconnect' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'lost its connection' })).toHaveCount(0, { timeout: 15000 });
});
