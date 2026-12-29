// The layouts people will actually use: a laptop, a tablet on a stand (touch), a phone in a hand.
import type { Locator, Page } from '@playwright/test';
import { openConnected, resetFake, channels, patch, test, expect, startTemplate, openLibrary } from './helpers';

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test.beforeEach(async () => { await resetFake(); });

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  // (the laptop's "show the stage" isn't the phone's: on a phone Live starts with the buttons)
  test('Live on a phone starts without the stage, whatever the laptop had', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('luxdmx.seq.liveview', JSON.stringify({ v: 1, data: { stage: true, tile: 130 } })));
    await openConnected(page);
    await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
    await expect(page.locator('.live')).toBeVisible();
    await expect(page.locator('.live .stagebox')).toHaveCount(0);
  });
  // (a message while a dialog is open: at the top, the dialog's own buttons at its bottom stay free)
  test('a message with a dialog open sits at the top, clear of the dialog\'s buttons', async ({ page }) => {
    await openConnected(page);
    await page.getByRole('navigation', { name: 'Program panes' }).getByRole('button', { name: 'Lights' }).click();
    await openLibrary(page);
    const dlg = page.getByRole('dialog', { name: 'Add fixtures' });
    await expect(dlg).toBeVisible();
    await page.evaluate(() => (window as any).__ui.toast('A message that would sit over the buttons', 8000));
    const toast = page.locator('.toast');
    await expect(toast).toBeVisible();
    const t = (await toast.boundingBox())!;
    expect(t.y).toBeLessThan(80);
    for (const b of await dlg.getByRole('button').all()) {
      const r = await b.boundingBox(); if (!r || r.y < 200) continue;
      expect(r.y > t.y + t.height || r.y + r.height < t.y, 'a button under the message').toBe(true);
    }
  });
  test('one pane at a time: add lights, set them, record, GO, all from the bottom bar', async ({ page }) => {
    await openConnected(page);
    expect(await noSideScroll(page)).toBe(true);
    const nav = page.getByRole('navigation', { name: 'Program panes' });
    await nav.getByRole('button', { name: 'Lights' }).click();
    await openLibrary(page);          // (the list's own Add: its empty state only says it)
    const dlg = page.getByRole('dialog', { name: 'Add fixtures' });
    await dlg.locator('[data-type="gen-dimmer"]').click();
    await dlg.getByLabel('How many').fill('2');
    await dlg.getByRole('button', { name: /^Add 2 × / }).click();
    await nav.getByRole('button', { name: 'Set' }).click();
    await expect(page.locator('.actionbar')).toContainText('2 selected');
    await page.locator('.prog').getByLabel('Intensity', { exact: true }).fill('1');
    await expect.poll(() => channels(0, 2)).toEqual([255, 255]);
    await page.locator('.actionbar').getByRole('button', { name: 'Record' }).click();
    await nav.getByRole('button', { name: 'Cues' }).click();
    await expect(page.locator('.deck .card')).toHaveCount(1);
    // (one Record and one GO there: the deck's, not the bottom bar's as well)
    await expect(page.getByRole('button', { name: /^GO/ })).toHaveCount(1);
    await expect(page.locator('.actionbar').getByRole('button', { name: 'Record' })).toHaveCount(0);
    await nav.getByRole('button', { name: 'Stage' }).click();
    await expect(page.locator('.stage-wrap .fx')).toHaveCount(2);
    expect(await noSideScroll(page)).toBe(true);
    // Live works on the phone too
    await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
    await expect(page.locator('.strip').getByRole('button', { name: /^GO/ })).toBeVisible();
    expect(await noSideScroll(page)).toBe(true);
  });
});

test.describe('a phone on Live', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('the GO bar says what comes next too; the buttons have no key badges (a finger has no keys)', async ({ page }) => {
    await openConnected(page);
    await startTemplate(page, 'Wedding');
    // (on the cue before the speeches: next says them)
    await page.evaluate(() => { const a = (window as any).__luxdmx, l = a.show.cueLists[0]; a.view = 'live'; a.jump(l.id, l.cues.findIndex((c: any) => c.name === 'Speeches') - 1); });
    await expect(page.locator('.strip .nxt')).toBeVisible();
    await expect(page.locator('.strip .nxt')).toContainText('Speeches');
    const keys = page.locator('.live .tile .key');
    expect(await keys.count()).toBeGreaterThan(0);
    for (const k of await keys.all()) await expect(k).toBeHidden();
  });
});

test.describe('tablet', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  test('stage and the programmer side by side, the other lists one tab away', async ({ page }) => {
    await openConnected(page);
    await page.locator('.side .tabs').getByRole('tab', { name: 'Fixtures' }).click();
    await openLibrary(page);
    const dlg = page.getByRole('dialog', { name: 'Add fixtures' });
    await dlg.locator('[data-type="gen-rgb"]').click();
    await dlg.getByLabel('How many').fill('3');
    await dlg.getByRole('button', { name: /^Add 3 × / }).click();
    await page.locator('.side .tabs').getByRole('tab', { name: /^Set/ }).click();
    const stage = (await page.locator('.stage-wrap').boundingBox())!, prog = (await page.locator('.side').boundingBox())!;
    expect(prog.x).toBeGreaterThan(stage.x + stage.width - 5);          // next to each other
    expect(prog.y).toBeLessThan(stage.y + 40);
    await page.locator('.prog .sw[aria-label="Red"]').click();
    await page.locator('.prog .quick').getByRole('button', { name: 'Full' }).click();
    await expect.poll(() => channels(0, 3)).toEqual([255, 0, 0]);
    expect(await noSideScroll(page)).toBe(true);
  });
});

test.describe('touch', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  test('drag a fixture by its grip with a finger to reorder', async ({ page }) => {
    await openConnected(page);
    await page.locator('.side .tabs').getByRole('tab', { name: 'Fixtures' }).click();
    await openLibrary(page);
    const dlg = page.getByRole('dialog', { name: 'Add fixtures' });
    await dlg.locator('[data-type="gen-dimmer"]').click();
    await dlg.getByLabel('How many').fill('3');
    await dlg.getByLabel('Name', { exact: true }).fill('D');
    await dlg.getByRole('button', { name: /^Add 3 × / }).click();
    const items = page.locator('.fl li.oitem');
    await items.nth(0).click();
    const g = (await items.nth(0).locator('.grip').boundingBox())!, last = (await items.nth(2).boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const at = (x: number, y: number) => [{ x, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(g.x + g.width / 2, g.y + g.height / 2) });
    for (let k = 1; k <= 6; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(g.x + g.width / 2, g.y + (last.y + last.height - 4 - g.y) * k / 6) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(items.locator('.nm')).toHaveText(['D 2', 'D 3', 'D 1']);
  });
  test('holding a light on the stage with a finger opens its menu, like a right-click', async ({ page }) => {
    await openConnected(page);
    await patch(page, 'gen-dimmer', 1, 0, 'D');
    const g = (await page.locator('.stage-wrap g.fx').first().boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: g.x + g.width / 2, y: g.y + g.height / 2 }] });
    await page.waitForTimeout(800);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('.ctx')).toBeVisible();
    await expect(page.locator('.ctx [role=menuitem]').first()).toBeVisible();
  });
});

test.describe('touch on the live page', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  test('Edit: a finger moves a control by its grip; Alt+arrows move the focused one', async ({ page }) => {
    await openConnected(page);
    await page.locator('.top .show').click();
    await startTemplate(page, 'Bar');
    await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
    await page.locator('.live').getByRole('button', { name: 'Edit' }).click();
    const ids = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.livePage.widgets.map((w: any) => w.id); });
    const before = await ids();
    const grip = (await page.locator(`.live .cell[data-w="${before[2]}"] .grip`).boundingBox())!;
    const to = (await page.locator(`.live .cell[data-w="${before[0]}"]`).boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const t = (type: string, x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await t('touchStart', grip.x + grip.width / 2, grip.y + grip.height / 2);
    for (let k = 1; k <= 6; k++) await t('touchMove', grip.x + (to.x + 20 - grip.x) * k / 6, grip.y + (to.y + 20 - grip.y) * k / 6);
    await t('touchEnd');
    await expect.poll(ids).toEqual([before[2], before[0], before[1], ...before.slice(3)]);
    // keys: Alt+Right moves it back one, the focus stays on it
    await page.locator(`.live .cell[data-w="${before[2]}"] [data-widget]`).focus();
    await page.keyboard.press('Alt+ArrowRight');
    await expect.poll(ids).toEqual([before[0], before[2], before[1], ...before.slice(3)]);
    await expect(page.locator(`.live .cell[data-w="${before[2]}"] [data-widget]`)).toBeFocused();
  });
  test('a swipe across a look does not fire it, a tap does; holding fog never opens a menu', async ({ page }) => {
    await openConnected(page);
    await page.locator('.top .show').click();
    await startTemplate(page, 'DJ / Party');
    await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
    const cdp = await page.context().newCDPSession(page);
    const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const look = page.locator('.live .tile.cue').nth(2);
    const b = (await look.boundingBox())!;
    // a swipe that starts on the look
    await touch('touchStart', b.x + b.width / 2, b.y + b.height / 2);
    for (let k = 1; k <= 5; k++) await touch('touchMove', b.x + b.width / 2, b.y + b.height / 2 - k * 30);
    await touch('touchEnd', 0, 0);
    await page.waitForTimeout(1200);                            // let the scroll come to rest (a tap would only stop it)
    await expect(look).not.toHaveClass(/\bon\b/);
    // a tap (the swipe scrolled the buttons: bring it back and find it again)
    await look.scrollIntoViewIfNeeded();
    const c = (await look.boundingBox())!;
    await touch('touchStart', c.x + c.width / 2, c.y + c.height / 2);
    await touch('touchEnd', 0, 0);
    await expect(look).toHaveClass(/\bon\b/);
    // hold fog for a second: fog runs, no menu
    await page.locator('.live [data-widget="fog"]').scrollIntoViewIfNeeded();
    const fog = (await page.locator('.live [data-widget="fog"]').boundingBox())!;
    await touch('touchStart', fog.x + fog.width / 2, fog.y + fog.height / 2);
    await page.waitForTimeout(1000);
    await expect.poll(async () => (await channels(0, 91))[90]).toBe(255);
    await expect(page.locator('.ctx')).toHaveCount(0);
    await touch('touchEnd', 0, 0);
    await expect.poll(async () => (await channels(0, 91))[90]).toBe(0);
    await expect(page.locator('.ctx')).toHaveCount(0);
  });
});

test.describe('faders on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('a swipe over a fader scrolls the page; hold it a moment and it moves', async ({ page }) => {
    await openConnected(page);
    await page.locator('.top .show').click();
    await startTemplate(page, 'DJ / Party');
    await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
    const cdp = await page.context().newCDPSession(page);
    const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    // (the grand master: a list's fader sits at 0 while its list isn't playing, review 21)
    const fader = page.locator('.live [data-widget="gm"]');
    await fader.scrollIntoViewIfNeeded();
    const value = async () => Number(await fader.getAttribute('aria-valuenow'));
    const before = await value();
    // a quick swipe down over it (it was scrolled into view, so the page can scroll back up)
    let b = (await fader.boundingBox())!;
    await touch('touchStart', b.x + b.width / 2, b.y + 10);
    for (let k = 1; k <= 6; k++) await touch('touchMove', b.x + b.width / 2, b.y + 10 + k * 25);
    await touch('touchEnd', 0, 0);
    await page.waitForTimeout(800);
    expect(await value()).toBe(before);
    expect((await fader.boundingBox())!.y).toBeGreaterThan(b.y + 40);        // the page moved, not the fader
    // hold still, then pull down: the fader follows
    await fader.scrollIntoViewIfNeeded();
    b = (await fader.boundingBox())!;
    await touch('touchStart', b.x + b.width / 2, b.y + 12);
    await page.waitForTimeout(300);
    await expect(fader).toHaveClass(/grabbed/);
    for (let k = 1; k <= 6; k++) await touch('touchMove', b.x + b.width / 2, b.y + 12 + k * 12);
    await touch('touchEnd', 0, 0);
    expect(await value()).toBeLessThan(before);
    await expect(fader).not.toHaveClass(/grabbed/);
  });
});

test.describe('a laptop (1366 x 768)', () => {
  test.use({ viewport: { width: 1366, height: 768 } });
  test('the top bar stays one row with a machine to arm and a box connected, and doesn\'t jump on save; a big rig\'s universes fold into one line', async ({ page }) => {
    await openConnected(page);
    // (on stage now: the "you are blind" note from connecting is gone)
    await expect(page.getByText('Connected. You are blind')).toHaveCount(0);
    await patch(page, 'gen-flame', 1, 0, 'Flame');
    for (const u of [1, 2, 3, 4, 5]) await patch(page, 'gen-dimmer', 2, u, `Dim U${u}`);
    const bar = page.locator('header.top');
    await expect(page.locator('.top .arm')).toBeVisible();
    const box = await bar.boundingBox();
    expect(box!.height).toBeLessThan(56);                                       // one row
    expect(await bar.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    for (const sel of ['.top .out', '.top .arm', '[role=tab][aria-label=Timeline]']) await expect(page.locator(sel)).toBeInViewport();
    // "saved" and "…" take the same room
    const w = await page.evaluate(async () => {
      const s = document.querySelector('.top .saved .sw')!, b = document.querySelector('.top .show')!;
      const a = b.getBoundingClientRect().width, t = s.textContent;
      s.textContent = t === 'saved' ? '…' : 'saved';
      await new Promise((r) => requestAnimationFrame(r));
      const z = b.getBoundingClientRect().width; s.textContent = t; return Math.abs(a - z);
    });
    expect(w).toBeLessThan(1);
    // six universes: one line, the lights stay in view
    const fl = page.locator('.fl');
    await expect(fl.locator('.usage summary')).toHaveText(/^6 universes · \d+ channels/);
    await expect(fl.locator('.usage .unis')).toBeHidden();
    expect((await fl.locator('ul').first().boundingBox())!.height).toBeGreaterThan(120);   // (rows of lights, not a stub)
    await fl.locator('.usage summary').click();
    await expect(fl.locator('.usage .unis .chip')).toHaveCount(6);
  });
});

for (const width of [768, 834]) {
  test.describe(`a tablet held upright (${width} px)`, () => {
    test.use({ viewport: { width, height: 1024 }, hasTouch: true });
    test('every top bar control is on the screen with a machine to arm and a box connected; undo is in the ⋯ menu', async ({ page }) => {
      await openConnected(page);
      await patch(page, 'gen-flame', 1, 0, 'Flame');
      const bar = page.locator('header.top');
      await expect(page.locator('.top .arm')).toBeVisible();
      expect(await bar.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
      const off = await bar.evaluate((t) => [...t.querySelectorAll('button, input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 0.5 || r.left < -0.5); }).map((e) => e.getAttribute('aria-label') ?? e.textContent));
      expect(off).toEqual([]);
      const bpm = page.getByLabel('BPM', { exact: true });
      expect(await bpm.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);        // (120 whole)
      await page.locator('.top').getByRole('button', { name: 'More' }).click();
      await expect(page.getByRole('menuitem', { name: 'Undo' })).toBeVisible();
    });
  });
}

test.describe('the 2D plan on a tablet held upright', () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true });
  test('the Band stage\'s four pixel bars stay apart, from each other and from the machines beside them', async ({ page }) => {
    await openConnected(page);
    await page.locator('.top .show').click();
    await startTemplate(page, 'Band');
    await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.fixtures.length)).toBeGreaterThan(30);
    const stage = page.locator('.stage-wrap');
    const two = stage.getByRole('button', { name: '2D', exact: true });
    if (await two.isVisible()) await two.click();
    await expect(stage.locator('.fx[data-name="Bar 1"]')).toBeVisible();
    await page.waitForTimeout(500);
    const touching = await page.evaluate(() => {
      const bodies = [...document.querySelectorAll<SVGGElement>('.stage-wrap .fx')].flatMap((g) => { const b = g.querySelector('[stroke-width]'); return b ? [{ n: g.dataset.name ?? '', r: b.getBoundingClientRect() }] : []; });
      const out: string[] = [];
      for (const a of bodies.filter((x) => /^Bar /.test(x.n))) for (const b of bodies) {
        if (a === b) continue;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w > 1 && h > 1) out.push(`${a.n}/${b.n}`);
      }
      return out;
    });
    expect(touching).toEqual([]);
  });
});

test.describe('a bigger interface (120 %) on a wide screen', () => {
  test.use({ viewport: { width: 1600, height: 1000 } });
  test('the top bar takes the bigger size into account: the show\'s name stays readable, one row, nothing off the edge', async ({ page }) => {
    await page.addInitScript(() => { try { localStorage.setItem('luxdmx.seq.zoom', '1.2'); } catch { /* */ } });
    await openConnected(page);
    await patch(page, 'gen-flame', 1, 0, 'Flame');
    await expect(page.locator('.top .arm')).toBeVisible();
    const bar = page.locator('header.top');
    expect(await bar.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    expect((await page.locator('.top .show .name').boundingBox())!.width).toBeGreaterThan(30);
  });
});

// A tablet in the teacher's hand: the small buttons review 10 measured (13 to 22 px high) are big
// enough for a finger now
test.describe('a tablet', () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true });
  test('Show it off and the timeline\'s small buttons are at least 36 px for a finger', async ({ page }) => {
    await openConnected(page);
    await patch(page, 'gen-dimmer', 2, 0, 'P');
    const off = page.locator('.showoff');
    await expect(off).toBeVisible();
    expect((await off.boundingBox())!.height).toBeGreaterThanOrEqual(36);
    await page.locator('.top .modes').getByRole('tab', { name: 'Timeline' }).click();
    const small = page.locator('.octave button, .nl .open, .vol .snd');
    await expect(small.first()).toBeVisible();
    for (const b of await small.all()) if (await b.isVisible()) { const r = (await b.boundingBox())!; expect(Math.min(r.width, r.height), await b.getAttribute('aria-label') ?? '').toBeGreaterThanOrEqual(36); }
  });
});

// R48-2 (safety): an iPad on its side (1024 to 1180 px) and in Split View (half, a third), in every
// view, the Console's too: the top bar folds what's less important until it fits, and Blind/On stage,
// Safe/ARMED, ⋯ and the boxes are whole on the screen, with a Blackout and a GO (where the view has
// one) beside them. On the Console an iPad mini on its side had Safe/ARMED half past the edge.
const wholeOnScreen = (l: Locator) => l.evaluateAll((els) => els.some((e) => {
  const r = e.getBoundingClientRect(), s = getComputedStyle(e);
  return r.width > 0 && s.visibility !== 'hidden' && !e.closest('[inert]') && r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
}));
for (const [width, height] of [[1024, 768], [1080, 810], [1180, 820], [507, 810], [320, 810]]) {
  test.describe(`an iPad, every view (${width} x ${height})`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test('Blind/On stage, Safe/ARMED, Blackout, GO, ⋯ and the boxes stay whole on the screen in every view; the bar one row', async ({ page }) => {
      await openConnected(page);
      await startTemplate(page, 'Band');
      await expect(page.locator('.top .arm')).toBeVisible();
      const bar = page.locator('header.top');
      // safe, then armed (ARMED is said in its word, it's wider than Safe's icon)
      for (const armed of [false, true]) {
      if (armed) { await page.evaluate(() => (window as any).__luxdmx.armMachines(true)); await expect(page.locator('.top .arm')).toHaveAttribute('aria-pressed', 'true'); }
      for (const view of ['program', 'live', 'timeline', 'console'] as const) {
        await page.evaluate((v) => { (window as any).__luxdmx.view = v; }, view);
        await expect(page.locator('main.view')).toHaveAttribute('aria-label', new RegExp(view, 'i'));
        // (the bar measures itself a frame after it changed: polled)
        for (const [what, l] of [['On stage', page.locator('.top .out')], ['Safe/ARMED', page.locator('.top .arm')], ['⋯', bar.getByRole('button', { name: 'More', exact: true })],
          ['the boxes', page.locator('header.top > :last-child')], ['Blackout', page.getByRole('button', { name: 'Blackout', exact: true })]] as const)
          await expect.poll(() => wholeOnScreen(l), `${what} in ${view}${armed ? ', armed' : ''}`).toBe(true);
        // GO: on Live, in Program where the deck is on screen (a phone has it one tab away), on the Console's playbacks
        if (view === 'live' || view === 'console' || (view === 'program' && width > 760))
          await expect.poll(() => wholeOnScreen(page.getByRole('button', { name: /^GO\b/ })), `GO in ${view}`).toBe(true);
        expect((await bar.boundingBox())!.height, `one row in ${view}`).toBeLessThan(64);
        expect(await bar.evaluate((e) => e.scrollWidth - e.clientWidth), `nothing scrolled away in ${view}`).toBeLessThanOrEqual(1);
      }
      }
      // what folded away is in the ⋯ menu: undo, wherever it went
      await page.evaluate(() => { (window as any).__luxdmx.view = 'console'; });
      if (!(await bar.getByRole('button', { name: 'Undo', exact: true }).isVisible())) {
        await bar.getByRole('button', { name: 'More', exact: true }).click();
        await expect(page.locator('.ctx').getByRole('menuitem', { name: 'Undo' })).toBeVisible();
      }
    });
  });
}
