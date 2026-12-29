// An iPad in Safari as the only controller, touch only (review 48). Chromium with touch stands in
// for it (hasTouch, isMobile, `pointer: coarse`): what only a real iPad shows (the text selection
// loupe, the picture's Save/Copy menu, the zoom on a small field, the keyboard's height, the notch)
// is checked here by what decides it (the computed styles, the safe-area and keyboard variables set
// by hand), and said so. responsive.spec has the top bar at the iPad's widths (R48-2).
import type { Page } from '@playwright/test';
import { openConnected, patch, selectAll, intensity, resetFake, startTemplate, channels, test, expect } from './helpers';

const IPAD = { viewport: { width: 810, height: 1080 }, hasTouch: true, isMobile: true };
const cdpTouch = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  return (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
};
const raw = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return a.programmer[a.show.fixtures[0].id]?.raw?.['0'] as number | undefined; });
// (an iPad held upright: the programmer is the side's Set tab, beside the stage)
const setTab = (page: Page) => page.locator('.side .tabs').getByRole('tab', { name: /^Set/ }).tap();
async function band(page: Page) {
  await openConnected(page);
  await startTemplate(page, 'Band');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.fixtures.length)).toBeGreaterThan(30);
}

test.beforeEach(async () => { await resetFake(); });

test.describe('an iPad held upright, touch only', () => {
  test.use(IPAD);

  test('R48-1 the cue deck: the touch hint under the cards, several cues in sight', async ({ page }) => {
    await band(page);
    const deck = page.locator('.deck');
    await deck.locator('.card').first().tap();              // (the hint only shows once a finger was used)
    const hint = deck.locator('.touchhint');
    await expect(hint).toHaveText('Tap a card to pick it, double tap to go to it, hold it for more.');
    const cards = deck.locator('.cards'), c = (await cards.boundingBox())!, h = (await hint.boundingBox())!;
    expect(h.y, 'the hint under the cards, not beside them').toBeGreaterThanOrEqual(c.y + c.height - 1);
    expect(c.width).toBeGreaterThan(450);
    // the first row has two cards and more (it was one card in a 269 px column)
    const row = await deck.locator('.card').evaluateAll((els) => { const t = els[0].getBoundingClientRect().top; return els.filter((e) => Math.abs(e.getBoundingClientRect().top - t) < 2).length; });
    expect(row).toBeGreaterThanOrEqual(2);
  });

  test('R48-3 R48-7 what a finger holds selects no words and opens no picture menu, fields stay selectable; no double-tap zoom', async ({ page }) => {
    await band(page);
    const sel = (css: string) => page.locator(css).first().evaluate((e) => getComputedStyle(e).userSelect);
    for (const css of ['.deck .card', '.deck .card img', '.deck .go', '.top .arm', '.top .bo', '.top .out']) expect(await sel(css), css).toBe('none');
    // a finger on a cue card: Overlays makes it draggable=false for the press (R42-5), the rule still holds
    const card = page.locator('.deck .card').first();
    const b = (await card.boundingBox())!;
    const touch = await cdpTouch(page);
    await touch('touchStart', b.x + 20, b.y + 20);
    await expect(card).toHaveAttribute('draggable', 'false');
    expect(await card.evaluate((e) => getComputedStyle(e).userSelect)).toBe('none');
    await touch('touchEnd');
    await expect(card).toHaveAttribute('draggable', 'true');
    // the Live tiles and their pictures
    await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).tap();
    for (const css of ['.live .tile.cue', '.live .tile.cue img', '.live .strip .go']) expect(await sel(css), css).toBe('none');
    // a field is still a field: its text can be selected
    expect(await page.getByLabel('BPM', { exact: true }).evaluate((e) => getComputedStyle(e).userSelect)).not.toBe('none');
    // no double-tap zoom anywhere (a pinch still zooms): two quick GOs zoomed the page
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).touchAction)).toBe('manipulation');
  });

  test('R48-7 holding Arm: it arms, and no help bubble pops up half way through the hold', async ({ page }) => {
    await band(page);
    await page.evaluate(() => {
      (window as any).__tips = 0;
      new MutationObserver(() => { if (document.querySelector('.holdtip, .ctx')) (window as any).__tips++; }).observe(document.body, { childList: true, subtree: true });
    });
    const arm = page.locator('.top .arm'), b = (await arm.boundingBox())!;
    const touch = await cdpTouch(page);
    await touch('touchStart', b.x + b.width / 2, b.y + b.height / 2);
    await expect(arm).toHaveAttribute('aria-pressed', 'true');           // (1.2 s: well past the 550 ms long press)
    await touch('touchEnd');
    expect(await page.evaluate(() => (window as any).__tips)).toBe(0);
    await expect(arm).toHaveAttribute('aria-pressed', 'true');           // (the lift that ended the arming hold isn't a disarm)
  });

  test('R48-4 every field is 16 px or more on a touch screen (iOS zooms in on a smaller one)', async ({ page }) => {
    await openConnected(page);
    await patch(page, 'gen-dimmer', 2, 0, 'P');
    await selectAll(page);
    await setTab(page);
    await page.getByText('All channels').tap();
    await expect(page.locator('#pg-all-ch input[type=number]').first()).toBeVisible();
    const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('input:not([type=range]):not([type=checkbox]):not([type=radio]), select, textarea')]
      .filter((e) => e.offsetParent && parseFloat(getComputedStyle(e).fontSize) < 15.9).map((e) => `${e.getAttribute('aria-label') ?? e.className} ${getComputedStyle(e).fontSize}`));
    expect(small).toEqual([]);
  });

  test('R48-5 R48-6 All channels: a value being typed isn\'t overwritten by the live one; a swipe scrolls, a sideways drag moves it', async ({ page }) => {
    await openConnected(page);
    await patch(page, 'gen-dimmer', 12, 0, 'P');
    await selectAll(page);
    await setTab(page);
    await intensity(page, 1);
    await page.getByText('All channels').tap();
    const row = page.locator('#pg-all-ch .ch').first(), field = row.locator('input[type=number]'), slider = row.locator('input[type=range]');
    await expect(field).toHaveValue('255');
    // typing 17 while the channel moves (the grand master takes it down): the 17 stays as typed
    await field.tap();
    await field.fill('17');
    await page.evaluate(() => { (window as any).__luxdmx.grandMaster = 0.5; });
    await expect(slider).toHaveValue('128');                              // (the live value moved meanwhile)
    await expect.poll(async () => (await channels(0, 1))[0]).toBe(128);
    await expect(field).toHaveValue('17');
    await field.press('Enter');
    await expect.poll(() => raw(page)).toBe(17);
    await expect(field).toHaveValue('17');
    // let go: the field follows what goes out again
    await row.getByRole('button', { name: 'Let go of Dimmer' }).tap();
    await expect(field).toHaveValue('128');
    const touch = await cdpTouch(page);
    let s = (await slider.boundingBox())!;
    // a swipe up over the slider: the value stays
    const before = await slider.inputValue();
    await touch('touchStart', s.x + s.width / 2, s.y + s.height / 2);
    for (let k = 1; k <= 6; k++) await touch('touchMove', s.x + s.width / 2 + k, s.y + s.height / 2 - k * 20);
    await touch('touchEnd');
    expect(await slider.inputValue()).toBe(before);
    expect(await raw(page)).toBeUndefined();
    // a drag to the left: the value goes down from where it was (128), by the distance (four tenths: about 102)
    await slider.scrollIntoViewIfNeeded();
    s = (await slider.boundingBox())!;
    await touch('touchStart', s.x + s.width / 2, s.y + s.height / 2);
    for (let k = 1; k <= 4; k++) await touch('touchMove', s.x + s.width / 2 - k * s.width / 10, s.y + s.height / 2 + 1);
    await touch('touchEnd');
    await expect.poll(async () => (await raw(page)) ?? 999).toBeLessThan(40);
    expect(await raw(page)).toBeGreaterThan(15);
    // (the × to let go is a finger's size)
    const x = (await row.getByRole('button', { name: 'Let go of Dimmer' }).boundingBox())!;
    expect(Math.min(x.width, x.height)).toBeGreaterThanOrEqual(44);
  });

  test('R48-8 Live: Now and Next whole on their own row under the GO bar\'s buttons', async ({ page }) => {
    await band(page);
    await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).tap();
    const strip = page.locator('.live .strip');
    await strip.locator('.go').tap();
    for (const css of ['.now', '.nxt']) {
      const l = strip.locator(css);
      await expect(l).toBeVisible();
      expect(await l.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `${css} not cut`).toBe(true);
    }
    expect((await strip.locator('.info').boundingBox())!.y).toBeGreaterThan((await strip.locator('.go').boundingBox())!.y + 20);
  });

  // (R33-13 gave every light an invisible 44 px hit area on a touch screen, under the drawings; the
  // review measured the drawings, 24 x 15. Here: the hit area is 40 px and more, and a finger 19 px
  // off a machine gets the machine, or a light that's nearer to the finger)
  test('R48-11 the 2D plan: a finger finds each machine within 20 px of it, unless another light is nearer', async ({ page }) => {
    await band(page);
    const stage = page.locator('.stage-wrap');
    const two = stage.getByRole('button', { name: '2D', exact: true });
    if (await two.isVisible()) await two.tap();
    await expect(stage.locator('.fx[data-name="Fog"]')).toBeVisible();
    const missed = await page.evaluate(() => {
      const out: string[] = [];
      for (const n of ['Fog', 'Hazer', 'Confetti', 'Flame 1', 'Bar 1', 'Bar 3']) {
        const g = document.querySelector<SVGGElement>(`.stage-wrap .fx[data-name="${n}"]`);
        if (!g) { out.push(`${n}: not drawn`); continue; }
        const hit = document.querySelector(`.stage-wrap rect.hit[data-hit="${n}"]`)?.getBoundingClientRect();
        if (!hit || hit.width < 40 || hit.height < 40) out.push(`${n}: hit area ${hit ? `${Math.round(hit.width)}x${Math.round(hit.height)}` : 'none'}`);
        const mid = (e: Element) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; };
        const [cx, cy] = mid(g);
        for (const [dx, dy] of [[0, 0], [-19, 0], [19, 0], [0, -19], [0, 19]]) {
          const x = cx + dx, y = cy + dy, el = document.elementFromPoint(x, y);
          const who = el?.closest<SVGElement>('[data-hit]')?.dataset.hit ?? el?.closest<SVGElement>('.fx')?.dataset.name;
          if (who === n) continue;
          const other = who ? document.querySelector(`.stage-wrap .fx[data-name="${who}"]`) : null;
          const d = (p: number[]) => Math.hypot(p[0] - x, p[1] - y);
          if (!other || d(mid(other)) > d([cx, cy]) + 1) out.push(`${n} ${dx},${dy}: ${who ?? el?.tagName}`);
        }
      }
      return out;
    });
    expect(missed).toEqual([]);
  });

  test('R48-10 clear of the notch and the home bar (viewport-fit=cover), nothing twice; a popup above the keyboard', async ({ page }) => {
    expect(await page.request.get('/').then((r) => r.text())).toContain('viewport-fit=cover');
    await band(page);
    // the insets a Face ID iPad in a Home Screen app has (Chromium has none: set as the env() would)
    await page.evaluate(() => { const s = document.documentElement.style; s.setProperty('--sat', '24px'); s.setProperty('--sab', '20px'); s.setProperty('--sal', '10px'); s.setProperty('--sar', '10px'); });
    const top = (await page.locator('header.top').boundingBox())!;
    expect(top.y).toBeGreaterThanOrEqual(24);
    expect(top.x).toBeGreaterThanOrEqual(10);
    expect(top.x + top.width).toBeLessThanOrEqual(810 - 10 + 0.5);
    const app = (await page.locator('.app').evaluate((e) => { const r = e.lastElementChild!.getBoundingClientRect(); return r.bottom; }));
    expect(app).toBeLessThanOrEqual(1080 - 20 + 0.5);
    // the boxes' popup when the keyboard leaves 500 px (--vvh, from the visual viewport): it ends above it
    await page.evaluate(() => { document.documentElement.style.setProperty('--vvh', '500px'); });
    await page.locator('.top').getByRole('button', { name: /LuxDMX boxes/ }).tap();
    const pop = page.locator('.pop.list');
    await expect(pop).toBeVisible();
    const p = (await pop.boundingBox())!;
    expect(p.y + p.height).toBeLessThanOrEqual(500 + 0.5);
  });
});

test.describe('Split View, a third of an iPad (320 px)', () => {
  test.use({ viewport: { width: 320, height: 810 }, hasTouch: true, isMobile: true });
  test('R48-9 Live\'s Edit and the Shows dialog\'s "When the app opens" fit; the moon and the sun are in the page\'s ⋯', async ({ page }) => {
    await band(page);
    await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).tap();
    const edit = page.locator('.live .editbtn');
    await expect(edit).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.live .bar').getByRole('button', { name: 'Dim the screen' })).toHaveCount(0);
    await page.locator('.live').getByRole('button', { name: 'More for this page' }).tap();
    await expect(page.locator('.ctx').getByRole('menuitem', { name: /^Dim the screen/ })).toBeVisible();
    await expect(page.locator('.ctx').getByRole('menuitem', { name: /^Bright for the sun/ })).toBeVisible();
    await page.keyboard.press('Escape');
    // Shows: the choice under its words, inside the dialog
    await page.evaluate(() => { (window as any).__ui.modal = 'shows'; });
    const dlg = page.getByRole('dialog', { name: 'Shows' });
    const opens = dlg.getByLabel('When the app opens');
    await expect(opens).toBeVisible();
    const d = (await dlg.boundingBox())!, o = (await opens.boundingBox())!;
    expect(o.x + o.width).toBeLessThanOrEqual(d.x + d.width + 0.5);
  });
});

test.describe('a desktop (a mouse, no touch)', () => {
  test.use({ viewport: { width: 1400, height: 900 } });
  test('R48-4 the fields keep their desktop size: only a touch screen gets 16 px', async ({ page }) => {
    await openConnected(page);
    await patch(page, 'gen-dimmer', 2, 0, 'P');
    await selectAll(page);
    await page.getByText('All channels').click();
    const f = page.locator('#pg-all-ch input[type=number]').first();
    await expect(f).toBeVisible();
    expect(parseFloat(await f.evaluate((e) => getComputedStyle(e).fontSize))).toBeLessThan(15);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).touchAction)).toBe('auto');
  });
});
