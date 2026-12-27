// A tablet as the only device (review 42): an iPad in Safari, an Android tablet in Chrome. There's
// no real WebKit here: Chromium with touch (hasTouch, `pointer: coarse`), an iPad's user agent
// (it says "Macintosh") and a Safari shim (no Web MIDI, no element full screen, no
// requestIdleCallback, five touch points). What's verified only this way, not on a real iPad: that
// the box page is a tab iOS stops off screen (modelled by pausing its page in the debugger, the
// review's "blocked main thread" sleep model), Silent Mode, the Home Screen app's own storage, and
// that a long press on a draggable item lifts it natively in WebKit (here: that nothing draggable is
// left under a finger, and the menu comes).
import type { Page } from '@playwright/test';
import { test, expect, fresh, FAKE, goLive, channels, resetFake, wireLikePage } from './helpers';

const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function safari(page: Page, o: { noWake?: boolean; session?: boolean; standalone?: boolean } = {}) {
  await page.addInitScript((o) => {
    try { delete (Navigator.prototype as any).requestMIDIAccess; } catch { /* */ }
    try { Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5, configurable: true }); } catch { /* */ }
    try { Object.defineProperty(navigator, 'userAgentData', { value: undefined, configurable: true }); } catch { /* */ }
    try { (window as any).requestIdleCallback = undefined; } catch { /* */ }
    try { (Element.prototype as any).requestFullscreen = undefined; (Element.prototype as any).webkitRequestFullscreen = undefined; } catch { /* */ }
    if (o.noWake) try { delete (Navigator.prototype as any).wakeLock; } catch { /* */ }
    if (o.session) (navigator as any).audioSession = { type: 'auto' };
    if (o.standalone) Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true });
  }, o);
}
// a show of 4 PARs by touch, and Your show is ready
async function madeShow(page: Page) {
  await fresh(page);
  await page.getByRole('button', { name: 'Tell it what I have' }).tap();
  const ml = page.getByRole('dialog', { name: 'These are my lights' });
  await ml.getByRole('button', { name: 'Make my show' }).tap();
  await expect(page.getByRole('dialog', { name: 'Your show is ready' })).toBeVisible();
}
// Your show is ready, Connect your box, the address, Add LuxDMX, Allow on the box page
async function connectByTouch(page: Page) {
  await page.getByRole('dialog', { name: 'Your show is ready' }).getByRole('button', { name: 'Connect your box' }).tap();
  const addr = page.getByLabel('LuxDMX address');
  await expect(addr).toBeVisible();
  await addr.fill(FAKE);
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Add LuxDMX' }).tap()]);
  await popup.locator('#allow').click();
  await expect(page.locator('.top .boxes.ready')).toBeVisible();
  return popup;
}

test.describe('iPad', () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, userAgent: IPAD });

  test('R42-1 the box page asleep (a tab off screen): said as it is, with Open the box page and Split View; awake again, the lights come back', async ({ page }) => {
    test.setTimeout(90_000);
    await resetFake();
    await safari(page);
    await madeShow(page);
    // before the first Add: the box page is a second tab, and why the two belong side by side
    await page.getByRole('dialog', { name: 'Your show is ready' }).getByRole('button', { name: 'Connect your box' }).tap();
    const note = page.getByTestId('box-tab-note');
    await expect(note).toContainText('second tab');
    await expect(note).toContainText('Split View');
    await note.getByRole('button', { name: 'How?' }).tap();
    await expect(page.locator('.pop.list')).toContainText('three dots at the top of the screen');
    await expect(page.locator('.pop.list')).toContainText("a tablet can't run it");
    await page.getByLabel('LuxDMX address').fill(FAKE);
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Add LuxDMX' }).tap()]);
    await popup.locator('#allow').click();
    await expect(page.locator('.top .boxes.ready')).toBeVisible();
    await goLive(page);
    // a look on stage, and on the wire
    await page.evaluate(() => { const a = (window as any).__luxdmx; a.grandMaster = 1; a.go(a.show.cueLists.find((l: any) => l.cues.length).id); });
    await expect.poll(async () => (await channels(0, 32)).some((v) => v > 0), { timeout: 10_000 }).toBe(true);
    // the box page goes to sleep: its main thread held (as iOS does to a background tab)
    const cdp = await page.context().newCDPSession(popup);
    await cdp.send('Debugger.enable');
    await cdp.send('Debugger.pause');
    const bar = page.getByTestId('box-asleep');
    await expect(bar).toBeVisible({ timeout: 15_000 });
    await expect(bar).toContainText('the box page is asleep');
    await expect(bar).toContainText('Split View');
    const alert = page.getByRole('alert').filter({ has: bar });
    await expect(alert).not.toContainText('trying again by itself');
    await expect(alert.getByRole('button', { name: 'Open the box page' })).toBeVisible();
    await alert.getByRole('button', { name: 'How?' }).tap();
    await expect(alert).toContainText('three dots at the top of the screen');
    await expect(alert).toContainText('come back to this tab');
    // nothing reaches the box meanwhile: a new look on the page, the wire keeps the old one
    // (Blackout pressed meanwhile: the wire keeps the look, the page's Blackout never gets there; the
    // moment it would have is the page's next few frames, a second is plenty for 40 a second)
    const before = (await channels(0, 32)).join();
    await page.evaluate(() => { (window as any).__luxdmx.blackout = true; });
    const t0 = await page.evaluate(() => performance.now());
    await expect.poll(() => page.evaluate((t) => performance.now() - t, t0)).toBeGreaterThan(1000);
    const pageFrame = await page.evaluate(() => [...((window as any).__luxdmx.frames.get(0) ?? [])].slice(0, 32).join());
    expect(pageFrame).not.toBe(before);                         // (the page has the Blackout)
    expect((await channels(0, 32)).join()).toBe(before);        // (the wire doesn't)
    // on screen again: its queued hellos are answered, the bar goes, the wire gets the Blackout
    await cdp.send('Debugger.resume');
    await expect(bar).toHaveCount(0, { timeout: 15_000 });
    await wireLikePage(page, 0, 1, 32);
    expect((await channels(0, 32)).join()).not.toBe(before);
    await page.evaluate(() => { (window as any).__luxdmx.blackout = false; });
  });

  test('R42-1 the box page says it is in the background (newer firmware): a note before it stops; this page back after a while off screen: said', async ({ page }) => {
    test.setTimeout(90_000);
    await safari(page);
    await madeShow(page);
    const popup = await connectByTouch(page);
    await goLive(page);
    // (what a bridge page that reports its visibility would say: posted from the box page itself)
    await popup.evaluate(() => window.opener.postMessage({ luxdmx: 1, type: 'visibility', hidden: true }, '*'));
    const doze = page.getByTestId('box-dozing');
    await expect(doze).toBeVisible();
    await expect(doze).toContainText('box page is in the background');
    await expect(doze).toContainText('Split View');
    await popup.evaluate(() => window.opener.postMessage({ luxdmx: 1, type: 'visibility', hidden: false }, '*'));
    await expect(doze).toHaveCount(0);
    // this page off screen for 5 s while it sends to the stage (the clock moved on while hidden)
    await page.evaluate(() => {
      const vis = (v: string) => { Object.defineProperty(document, 'visibilityState', { get: () => v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); };
      vis('hidden');
      const real = Date.now, at = real();
      Date.now = () => real() + 5000 + (real() - at);
      vis('visible');
      Date.now = real;
    });
    await expect.poll(() => page.evaluate(() => (window as any).__ui.said)).toContain('This page was off screen for 5 s');
  });

  test('R42-4 the screen-awake request missing: a quiet chip on Live, a tap says to turn off auto-lock', async ({ page }) => {
    await safari(page, { noWake: true });
    await madeShow(page);
    await page.getByRole('dialog', { name: 'Your show is ready' }).getByRole('button', { name: /Try the looks|To the Live page/ }).tap();
    const chip = page.getByTestId('awake-failed');
    await expect(chip).toBeVisible();
    await expect(chip).toContainText('Screen may lock');
    await chip.tap();
    await expect.poll(() => page.evaluate(() => (window as any).__ui.said)).toContain('Auto-Lock, Never');
  });

  test('R42-3 Silent Mode: where the browser has an audio session it is set to playback; where not, the first song says the silent switch', async ({ page }) => {
    await safari(page, { session: true });
    await fresh(page);
    await page.evaluate(async () => { const a = (window as any).__luxdmx; a.timeline.ensure().demo = true; await a.timeline.play(); });
    await expect.poll(() => page.evaluate(() => (navigator as any).audioSession.type)).toBe('playback');
    expect(await page.evaluate(() => (window as any).__ui.said)).not.toContain('Silent Mode');
  });
  test('R42-3 Silent Mode, no audio session (Safari before 16.4): said once when a song plays', async ({ page }) => {
    await safari(page);
    await fresh(page);
    await page.evaluate(async () => { const a = (window as any).__luxdmx; a.timeline.ensure().demo = true; await a.timeline.play(); });
    await expect.poll(() => page.evaluate(() => (window as any).__ui.said)).toContain('Silent Mode mutes the browser');
  });

  test('R42-9 help as an iPad does it: no MIDI in any browser (said, not hidden), Full screen explained, pop-ups in Settings', async ({ page }) => {
    await page.addInitScript(() => { window.open = () => null; });
    await safari(page);
    await madeShow(page);
    await page.getByRole('dialog', { name: 'Your show is ready' }).getByRole('button', { name: /Try the looks|To the Live page/ }).tap();
    const noMidi = page.getByTestId('no-midi');
    await expect(noMidi).toBeVisible();
    await noMidi.tap();
    await expect.poll(() => page.evaluate(() => (window as any).__ui.said)).toContain('no MIDI in any browser');
    // Full screen: no button where it can't; the menu's item says how instead
    await expect(page.locator('.live > .bar').getByRole('button', { name: 'Full screen', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'More for this page' }).tap();
    await page.getByRole('menuitem', { name: 'Full screen' }).tap();
    await expect.poll(() => page.evaluate(() => (window as any).__ui.said)).toContain('Add to Home Screen');
    // the box page blocked: where an iPad allows pop-ups
    await page.locator('.top').getByRole('button', { name: /LuxDMX boxes/ }).tap();
    await page.getByLabel('LuxDMX address').fill(FAKE);
    await page.getByRole('button', { name: 'Add LuxDMX' }).tap();
    const card = page.locator(`[data-box-trouble="${FAKE}"]`);
    await expect(card).toContainText('Settings, Apps, Safari');
    await expect(card).toContainText('Block Pop-ups');
    await expect(card).not.toContainText('right end of the address bar');
    await expect(card).toContainText('in a second tab');
  });

  test('R42-5 a finger held on a cue card: nothing draggable under it (no native lift), the menu comes, and it can be dragged with a mouse again after', async ({ page }) => {
    test.setTimeout(90_000);
    await safari(page);
    await madeShow(page);
    await page.getByRole('dialog', { name: 'Your show is ready' }).getByRole('button', { name: 'Go on in Program' }).tap();
    const card = page.locator('.deck .card').nth(1);
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute('draggable', 'true');
    await card.scrollIntoViewIfNeeded();
    const b = (await card.locator('.pic').boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const pt = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt] });
    await expect(card).toHaveAttribute('draggable', 'false');
    // (held for longer than the long press: the time is the point)
    await page.waitForTimeout(800);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('.ctx[role=menu]')).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Move later' })).toBeVisible();
    await expect(card).toHaveAttribute('draggable', 'true');
  });

  test('R42-12 the address field asks for no capitals or corrections and a URL keyboard; touch targets 44 px, Hide hints too', async ({ page }) => {
    await safari(page);
    await fresh(page);
    await page.locator('.top').getByRole('button', { name: /LuxDMX boxes/ }).tap();
    const addr = page.getByLabel('LuxDMX address');
    for (const [k, v] of [['autocapitalize', 'off'], ['autocorrect', 'off'], ['spellcheck', 'false'], ['inputmode', 'url']]) await expect(addr).toHaveAttribute(k, v);
    await page.keyboard.press('Escape');
    // the top bar under a finger: nothing under 44 px
    const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.top button, .top [role=tab], .top select, .top input:not([type=range]):not([type=checkbox])')]
      .map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && r.height > 0 && r.top < innerHeight && (r.height < 44 || r.width < 44))
      .map(({ e, r }) => `${e.getAttribute('aria-label') || e.textContent?.trim().slice(0, 20)} ${Math.round(r.width)}x${Math.round(r.height)}`));
    expect(small).toEqual([]);
    const hide = page.getByRole('button', { name: 'Hide hints' }).first();
    if (await hide.count()) {
      const r = (await hide.boundingBox())!;
      expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe('iPad from the Home Screen', () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true, userAgent: IPAD });
  test('R42-2 the Home Screen app starts empty: it says so once, with Open a backup', async ({ page }) => {
    await safari(page, { standalone: true });
    await fresh(page);
    await expect.poll(() => page.evaluate(() => (window as any).__ui.said), { timeout: 15_000 }).toContain('This Home Screen app keeps its own storage');
    await expect(page.locator('.toast').getByRole('button', { name: 'Open a backup' })).toBeVisible();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('luxdmx.seq.homescreensaid') ?? '{}').data)).toBe(true);
  });
  test('R42-2 in Safari, the keep note walks through carrying the shows over to the Home Screen app', async ({ page }) => {
    await safari(page);
    await page.addInitScript(() => { const s = (navigator as any).storage; if (s) { s.persisted = async () => false; s.persist = async () => false; } });
    await madeShow(page);
    const keep = page.locator('.keep[role=note]').first();
    await expect(keep).toContainText('The Home Screen app starts empty');
    await expect(keep).toContainText('Open a backup');
    await expect(keep).toContainText('Back up all shows');
  });
});

test.describe('Android tablet', () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true, userAgent: ANDROID });
  test('R42-1 and R42-9 Chrome on Android: the box page is a tab there too, and the pop-up help is its bottom bar', async ({ page }) => {
    await page.addInitScript(() => { window.open = () => null; Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5, configurable: true }); });
    await fresh(page);
    const boxes = page.locator('.top').getByRole('button', { name: /LuxDMX boxes/ });
    if (await boxes.isVisible()) await boxes.tap(); else await page.getByRole('button', { name: 'Add a LuxDMX' }).tap();
    await expect(page.getByTestId('box-tab-note')).toContainText('second tab');
    await page.getByLabel('LuxDMX address').fill(FAKE);
    await page.getByRole('button', { name: 'Add LuxDMX' }).tap();
    const card = page.locator(`[data-box-trouble="${FAKE}"]`);
    await expect(card).toContainText('Always show');
  });
});
