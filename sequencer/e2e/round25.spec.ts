// Round 25 (review 25: a youth club volunteer on a tablet, and an accessibility / robustness pass).
// R25-1 the 2D/3D switch gives the old 3D world back; R25-2 one honest message while the box
// reconnects; R25-3 focus after Make my show; R25-4 reduced motion: no autoplay, no flashing strobe
// mark; R25-5 the channel wizard without a box; R25-6 touch dialogs don't pop the keyboard up;
// R25-8 saved, said quietly, and the storage note where it's seen.
import type { CDPSession, Page } from '@playwright/test';
import { addDevice, FAKE, fresh, openConnected, patch, resetFake, test, expect, openLibrary, dimmerNeverFlashes } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// Each 3D world the stage builds, held weakly (WeakRef holds nothing alive): after a forced GC,
// how many of their controls, scenes and renderers are still there. (Not Runtime.queryObjects: the
// inspector keeps the arrays it hands back, so a stage caught a moment before it went stayed for
// good and looked like a leak.)
async function keepWeakly(page: Page) {
  await page.evaluate(() => {
    const i = (window as any).__stage3d.internals, w = ((window as any).__r25 ??= []);
    w.push({ orbit: new WeakRef(i.controls), scene: new WeakRef(i.scene), renderer: new WeakRef(i.renderer) });
  });
}
async function alive(page: Page, cdp: CDPSession) {
  await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage');
  return page.evaluate(() => {
    const w: { orbit: WeakRef<object>; scene: WeakRef<object>; renderer: WeakRef<object> }[] = (window as any).__r25 ?? [];
    return { worlds: w.length, orbits: w.filter((x) => x.orbit.deref()).length, scenes: w.filter((x) => x.scene.deref()).length, renderers: w.filter((x) => x.renderer.deref()).length };
  });
}
// the keydown listeners on the document (OrbitControls puts one there for Ctrl)
async function docKeydowns(cdp: CDPSession) {
  const doc = await cdp.send('Runtime.evaluate', { expression: 'document', objectGroup: 'r25k' });
  const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: doc.result.objectId! });
  await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'r25k' });
  return listeners.filter((l) => l.type === 'keydown' || l.type === 'keyup').length;
}
async function heapMB(cdp: CDPSession) {
  await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage');
  return +((await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6).toFixed(1);
}
const stage = (page: Page) => page.locator('.stage-wrap');
async function to3D(page: Page) {
  await stage(page).getByRole('button', { name: '3D', exact: true }).click();
  await expect(stage(page).locator('.s3 canvas')).toBeVisible({ timeout: 45_000 });
  await expect.poll(() => page.evaluate(() => !!(window as any).__stage3d), { timeout: 15_000 }).toBe(true);
}
async function to2D(page: Page) {
  await stage(page).getByRole('button', { name: '2D', exact: true }).click();
  await expect(stage(page).locator('.s3 canvas')).toHaveCount(0);
}

test('R25-1 switching 2D/3D again and again gives the old 3D worlds back: no scenes, controls or document listeners left over', async ({ page }) => {
  test.setTimeout(240_000);
  await fresh(page);
  await patch(page, 'gen-mover8', 6);
  await page.getByRole('tab', { name: 'Program' }).first().click();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  await to3D(page); await keepWeakly(page); await to2D(page);
  // (a stage that just went can be held a moment longer by a frame or a timer still due: settled first)
  const settled = async () => { await expect.poll(async () => (await alive(page, cdp)).orbits, { timeout: 20_000 }).toBe(0); return alive(page, cdp); };
  const before = await settled(), keys0 = await docKeydowns(cdp), heap0 = await heapMB(cdp);
  for (let i = 0; i < 6; i++) { await to3D(page); await keepWeakly(page); await page.waitForTimeout(600); await to2D(page); }
  const after = await settled(), keys6 = await docKeydowns(cdp), heap6 = await heapMB(cdp);
  console.log(`R25-1 2D after 1 switch: ${JSON.stringify(before)} keys ${keys0} heap ${heap0} MB; after 6 more: ${JSON.stringify(after)} keys ${keys6} heap ${heap6} MB`);
  // in 2D nothing of the seven 3D worlds is alive: their controls, scenes and renderers all went
  // (before the fix every one stayed, held by OrbitControls' keydown listener on the document)
  expect(after).toEqual({ worlds: 7, orbits: 0, scenes: 0, renderers: 0 });
  expect(keys6).toBe(keys0);
  // and the heap is back where it was (a leaked world was about 11 MB a switch)
  expect(heap6 - heap0).toBeLessThan(4);
});

test('R25-2 the box drops on Live: the red bar says it tries again by itself and the Live bar offers no Connect that does nothing; Blind meanwhile offers only Go on stage', async ({ page }) => {
  test.setTimeout(90_000);
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const bar = page.locator('.live .ready');
  await expect(bar).toHaveCount(0);
  await fetch(`http://${FAKE}/ws/test`, { method: 'POST', body: JSON.stringify({ down: 8000 }) });
  await expect(page.getByRole('alert').filter({ hasText: 'trying again by itself' })).toBeVisible();
  // one message: the red one; no "boxes", no Connect the box
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Connect the box/ })).toHaveCount(0);
  // Blind meanwhile: the bar is about Blind, and its one button does what it says
  await page.locator('.top .out').click();
  await expect(page.locator('.top .out')).toHaveAttribute('aria-pressed', 'false');
  await expect(bar).toContainText('Blind');
  await expect(bar).not.toContainText('connected');
  await expect(bar.getByRole('button')).toHaveText('Go on stage');
  await bar.getByRole('button', { name: 'Go on stage' }).click();
  await expect(page.locator('.top .out')).toHaveAttribute('aria-pressed', 'true');
  await expect(bar).toHaveCount(0);
  // the box back by itself: still nothing in the bar
  await expect(page.locator('.dev.ready').or(page.locator('.top .boxes.ready')).first()).toBeAttached({ timeout: 30_000 });
  await expect(bar).toHaveCount(0);
});

test('R25-2 one box added but not connected: the Live bar says "the box", and its button connects it and goes on stage', async ({ page }) => {
  await fresh(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  const popup = await addDevice(page);
  await popup?.close();
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const bar = page.locator('.live .ready');
  await expect(bar).toContainText("Blind, and the box isn't connected");
  await expect(bar).not.toContainText('boxes');
  const [again] = await Promise.all([page.waitForEvent('popup'), bar.getByRole('button', { name: 'Connect the box and go on stage' }).click()]);
  await again.locator('#allow').click();
  await expect(page.locator('.dev.ready').or(page.locator('.top .boxes.ready')).first()).toBeAttached();
  await expect(page.locator('.top .out')).toHaveAttribute('aria-pressed', 'true');
  await expect(bar).toHaveCount(0);
});

// These are my lights with Not sure on the heads, then Find out the channels: the wizard over the
// type editor over Your show is ready
async function notSureWizard(page: Page) {
  await fresh(page);
  await page.getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByRole('button', { name: 'One more: Moving heads' }).click();
  await d.getByLabel('Not sure how many channels the Moving heads have').check();
  await d.getByRole('button', { name: 'Make my show' }).click();
  const done = page.getByRole('dialog', { name: 'Your show is ready' });
  await done.getByRole('button', { name: 'Find out the channels' }).click();
  const wiz = page.getByRole('dialog', { name: 'Find the channels' });
  await expect(wiz).toBeVisible();
  return wiz;
}

test('R25-5 Not sure about the channels, no box yet: the wizard says so in its words, connects the box right there, and has a way in from the paper manual', async ({ page }) => {
  test.setTimeout(90_000);
  const wiz = await notSureWizard(page);
  // the words for someone who doesn't know how many
  await expect(wiz).toContainText("Not sure how many channels it has? That's fine");
  await expect(wiz).not.toContainText('in the manual, or on the');
  await expect(wiz).not.toContainText('channels you have');
  await expect(wiz).not.toContainText('top bar');
  await expect(wiz.getByRole('button', { name: 'Start' })).toBeDisabled();
  // the manual instead: back to the channel table, the show untouched
  await wiz.getByRole('button', { name: 'Type them in from the manual instead' }).click();
  await expect(wiz).toBeHidden();
  const ed = page.getByRole('dialog', { name: 'Adjust a copy' });
  await expect(ed).toBeVisible();
  // and the wizard again from there, the box connected inside it
  await ed.getByRole('button', { name: /Check them on the fixture|Find the channels on the fixture/ }).first().click();
  await expect(wiz).toBeVisible();
  await wiz.getByLabel('LuxDMX address').fill(FAKE);
  const [popup] = await Promise.all([page.waitForEvent('popup'), wiz.getByRole('button', { name: 'Add LuxDMX' }).click()]);
  await popup.locator('#allow').click();
  await expect(wiz.getByLabel('LuxDMX address')).toHaveCount(0);
  // still blind (a new browser starts so): its own button, then Start
  await wiz.getByRole('button', { name: 'Send to the stage…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Go on stage' }).click();
  await expect(wiz.getByRole('button', { name: 'Start' })).toBeEnabled();
  await wiz.getByRole('button', { name: 'Start' }).click();
  await expect(wiz.getByText('Channel 1 of')).toBeVisible();
  // the light does nothing new after its second channel: done with two
  await wiz.getByRole('button', { name: "That's right" }).click();
  if (await wiz.getByRole('button', { name: 'Next channel' }).isVisible()) await wiz.getByRole('button', { name: 'Next channel' }).click();
  if (await wiz.getByRole('button', { name: /^It never flashes/ }).isVisible()) await dimmerNeverFlashes(page);
  await wiz.getByRole('button', { name: 'Nothing happens' }).click();
  await wiz.getByRole('button', { name: /^No more channels: it has 2$/ }).click();
  await expect(wiz).toBeHidden();
  await expect(ed.locator('tbody tr')).toHaveCount(2);
});

const storageSays = (page: Page, grants: boolean) => page.addInitScript((g) => {
  Object.defineProperty(navigator, 'storage', { configurable: true, value: { ...navigator.storage, estimate: () => Promise.resolve({ usage: 0, quota: 1e9 }),
    persisted: () => Promise.resolve(sessionStorage.getItem('__kept') === '1'), persist: () => { if (g) sessionStorage.setItem('__kept', '1'); return Promise.resolve(g); } } });
}, grants);

test.describe('touch tablet', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true });

  test('R25-6 dialogs open without the keyboard: no field focused; the on-screen keyboard up, the dialog fits above it with Make my show in sight', async ({ page }) => {
    await fresh(page);
    await page.getByRole('button', { name: 'Tell it what I have' }).tap();
    const d = page.getByRole('dialog', { name: 'These are my lights' });
    await expect(d).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('dialog');
    // a tap on a field is what brings the keyboard
    const n = d.getByLabel('How many LED PARs');
    await n.tap();
    await expect(n).toBeFocused();
    // the keyboard comes up: what's left of the screen is 380 px (visualViewport, as a tablet says it)
    await page.evaluate(() => { const vv = window.visualViewport!; Object.defineProperty(vv, 'height', { configurable: true, get: () => 380 }); vv.dispatchEvent(new Event('resize')); });
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('kb'))).toBe(true);
    const box = (await d.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(381);
    const make = (await d.getByRole('button', { name: 'Make my show' }).boundingBox())!;
    expect(make.y + make.height).toBeLessThanOrEqual(381);
    expect(make.y).toBeGreaterThanOrEqual(0);
    const f = (await n.boundingBox())!;
    expect(f.y + f.height).toBeLessThanOrEqual(381);
    // down again: the dialog has the whole screen back
    await page.evaluate(() => { const vv = window.visualViewport!; delete (vv as any).height; vv.dispatchEvent(new Event('resize')); });
    await expect.poll(() => page.evaluate(() => document.documentElement.classList.contains('kb'))).toBe(false);
    await page.keyboard.press('Escape');
    // Add fixtures: not the search box either; a typed question still gets its field
    await page.locator('.side .tabs').getByRole('tab', { name: 'Fixtures' }).tap();
    await openLibrary(page, true);
    const add = page.getByRole('dialog', { name: 'Add fixtures' });
    await expect(add).toBeVisible();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.type)).not.toBe('search');
    await page.keyboard.press('Escape');
    await expect(add).toBeHidden();
    // a question that's there to be typed into (a name) keeps its field: that's what it's for
    await page.evaluate(() => { void (window as any).__ui.ask('Save this view', 'View 1', { ok: 'Save the view' }); });
    const q = page.getByRole('dialog', { name: 'Save this view' });
    await expect(q.getByRole('textbox')).toBeFocused();
  });

  test('R25-8 saved, said quietly: a tick by the show name on the tablet; the browser may clear it: said once on Your show is ready and Live, a copy right there', async ({ page }) => {
    await storageSays(page, false);
    await fresh(page);
    await page.getByRole('button', { name: 'Tell it what I have' }).tap();
    await page.getByRole('dialog', { name: 'These are my lights' }).getByRole('button', { name: 'Make my show' }).tap();
    const done = page.getByRole('dialog', { name: 'Your show is ready' });
    const note = (on: import('@playwright/test').Locator) => on.getByRole('note').filter({ hasText: 'Your show is saved in this browser' });
    await expect(note(done)).toBeVisible();
    await expect(note(done).getByRole('button', { name: 'Back up all shows' })).toBeVisible();
    await done.getByRole('button', { name: 'Try the looks' }).tap();
    // the tick, the word for a screen reader; orange-ish with what the browser may do in its title
    const saved = page.locator('.top .saved');
    await expect(saved.locator('.tick')).toBeVisible();
    await expect(saved).toHaveText('saved');
    await expect(saved).toHaveClass(/loose/);
    await expect(saved).toHaveAttribute('title', /may clear it one day/);
    // on Live: Back up all shows saves the backup (R38-7: every show, not just this one), and it's not said again
    const live = page.locator('.live');
    await expect(note(live)).toBeVisible();
    const [dl] = await Promise.all([page.waitForEvent('download'), note(live).getByRole('button', { name: 'Back up all shows' }).tap()]);
    expect(dl.suggestedFilename()).toMatch(/^luxdmx-backup-/);
    await expect(note(live)).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.live')).toBeVisible();
    await page.waitForTimeout(800);
    await expect(note(page.locator('.live'))).toHaveCount(0);
  });

  test('R25-8 the browser keeps the shows for good: no note, the tick green', async ({ page }) => {
    await storageSays(page, true);
    await fresh(page);
    await page.getByRole('button', { name: 'Tell it what I have' }).tap();
    await page.getByRole('dialog', { name: 'These are my lights' }).getByRole('button', { name: 'Make my show' }).tap();
    const done = page.getByRole('dialog', { name: 'Your show is ready' });
    await expect(done).toBeVisible();
    await page.waitForTimeout(500);
    await expect(done.getByRole('note').filter({ hasText: 'saved in this browser' })).toHaveCount(0);
    await done.getByRole('button', { name: 'Try the looks' }).tap();
    await expect(page.locator('.top .saved .tick')).toBeVisible();
    await expect(page.locator('.top .saved')).not.toHaveClass(/loose/);
  });
});
