// Round 25, batch B (review 25: a youth club volunteer on a tablet, and an accessibility pass).
// R25-7 a cheap PAR whose manual starts "CH1 Red": the colour-first layouts in the list and "My
// manual's list is different"; R25-10 radio groups answer the arrow keys; R25-11 the help in a
// finger's words, a double tap on a cue card goes there, a held finger shows the help; R25-13 the
// type editor on an iPad held upright; R25-14 plain words: the load chip, the output strip, the
// channel wizard, the editor's headings, Blind and the saved tick on a phone.
// (R25-9 contrast: a11y.spec "These are my lights"; R25-12 finger sizes: layout.spec)
import type { Page } from '@playwright/test';
import { channels, fresh, openConnected, resetFake, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const myLights = async (page: Page) => {
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await expect(d).toBeVisible();
  return d;
};

test('R25-7 a PAR whose manual says CH1 Red: RGB + Dimmer is in the list; My manual\'s list is different takes the order channel by channel, and the box gets red on channel 1', async ({ page }) => {
  test.setTimeout(120_000);
  await openConnected(page);
  const d = await myLights(page);
  const sel = d.getByLabel('Channels of the LED PARs');
  for (const o of ['4 · RGB + Dimmer', '5 · RGBW + Dimmer', '6 · RGBW + Dimmer + Strobe', '6 · RGBWA-UV (6-in-1 PAR, 6 ch)', '7 · RGB + Dimmer + Strobe + Mode + Speed', '7 · RGBW + Dimmer + Strobe + Mode'])
    await expect(sel.locator('option', { hasText: o })).toHaveCount(1);
  // the paper manual: CH1 Red, CH2 Green, CH3 Blue, CH4 UV, CH5 Dimmer, CH6 Strobe, CH7 Mode
  await d.getByRole('button', { name: "My manual's list is different" }).click();
  const order = d.getByRole('group', { name: 'The channel list from the manual of the LED PARs' });
  await expect(order.getByRole('combobox')).toHaveCount(7);                 // (starts from the 7 picked)
  await expect(order.getByLabel('Channel 1 of the LED PARs')).toHaveValue('intensity');
  const want = ['red', 'green', 'blue', 'uv', 'intensity', 'strobe', 'mode'];
  for (const [i, v] of want.entries()) await order.getByLabel(`Channel ${i + 1} of the LED PARs`).selectOption(v);
  await order.getByRole('button', { name: 'Use this list' }).click();
  await expect(order).toBeHidden();
  await expect(d.getByRole('group', { name: 'LED PARs' })).toContainText('PAR from my manual (7 ch)');
  // a list that's one of the built-in ones: picked in the list, no type of its own
  await d.getByRole('group', { name: 'LED PARs' }).getByRole('button', { name: 'change the list' }).click();
  await expect(order.getByLabel('Channel 1 of the LED PARs')).toHaveValue('red');   // (opens on the list made)
  await order.getByRole('button', { name: 'One channel less' }).click(); await order.getByRole('button', { name: 'One channel less' }).click(); await order.getByRole('button', { name: 'One channel less' }).click();
  await order.getByLabel('Channel 4 of the LED PARs').selectOption('intensity');
  await order.getByRole('button', { name: 'Use this list' }).click();
  await expect(sel).toHaveValue('gen-rgbd');
  // back to the 7 of the manual, made into the show: the box gets red on channel 1
  await d.getByRole('button', { name: "My manual's list is different" }).click();
  await order.getByRole('button', { name: 'One channel more' }).click(); await order.getByRole('button', { name: 'One channel more' }).click(); await order.getByRole('button', { name: 'One channel more' }).click();
  for (const [i, v] of want.entries()) await order.getByLabel(`Channel ${i + 1} of the LED PARs`).selectOption(v);
  await order.getByRole('button', { name: 'Use this list' }).click();
  await d.getByRole('button', { name: 'Make my show' }).click();
  const done = page.getByRole('dialog', { name: 'Your show is ready' });
  await expect(done.getByRole('row', { name: /PAR 2/ })).toContainText('8');
  await done.getByRole('button', { name: 'Go on in Program' }).click();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = { [a.show.fixtures[0].id]: { intensity: 1, color: { r: 1, g: 0, b: 0 } } }; });
  await expect.poll(() => channels(0, 7)).toEqual([255, 0, 0, 0, 255, 0, 0]);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtureTypes.map((t: any) => t.model))).toContain('PAR from my manual (7 ch)');
});

test('R25-7 nothing that makes light in the list: said, nothing taken; Escape closes it', async ({ page }) => {
  await fresh(page);
  const d = await myLights(page);
  await d.getByRole('button', { name: "My manual's list is different" }).click();
  const order = d.getByRole('group', { name: /channel list from the manual/ });
  for (let i = 1; i <= 7; i++) await order.getByLabel(`Channel ${i} of the LED PARs`).selectOption(i === 1 ? 'strobe' : 'mode');
  await expect(order.getByRole('status')).toContainText('twice: check the manual');
  await order.getByRole('button', { name: 'Use this list' }).click();
  await expect(order.getByRole('alert')).toContainText('brightness or a colour');
  await order.getByLabel('Channel 1 of the LED PARs').press('Escape');
  await expect(order).toBeHidden();
  await expect(d).toBeVisible();                                              // (only the list closed)
  await expect(d.getByLabel('Channels of the LED PARs')).toHaveValue('gen-drgbsms');
});

test('R25-10 radio groups: one Tab stop each, the arrows move and pick (My lights, the console\'s Faders for)', async ({ page }) => {
  await fresh(page);
  const d = await myLights(page);
  const size = d.getByRole('radiogroup', { name: 'How big is the stage' });
  const medium = size.getByRole('radio', { name: /Medium/ }), large = size.getByRole('radio', { name: /Big/ });
  await expect(size.getByRole('radio')).toHaveCount(3);
  expect(await size.getByRole('radio').evaluateAll((bs) => bs.map((b) => (b as HTMLElement).tabIndex))).toEqual([-1, 0, -1]);
  await medium.focus();
  await page.keyboard.press('ArrowRight');
  await expect(large).toBeFocused();
  await expect(large).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowRight');                                    // (round the end)
  await expect(size.getByRole('radio', { name: /Small/ })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(large).toHaveAttribute('aria-checked', 'true');
  // Tab leaves the group: the next control, not the next size
  await page.keyboard.press('Tab');
  await expect(size.getByRole('radio', { name: /Small/ })).not.toBeFocused();
  expect(await page.evaluate(() => document.activeElement?.closest('[role=radiogroup]')?.getAttribute('aria-label') ?? null)).toBeNull();
  // What is it for: Down picks A play
  const what = d.getByRole('radiogroup', { name: 'What is it for' });
  await what.getByRole('radio', { name: /Looks for a DJ/ }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(what.getByRole('radio', { name: /A play/ })).toHaveAttribute('aria-checked', 'true');
  await d.getByRole('button', { name: 'Close' }).click();
  // the console: Faders for Lights / Groups
  await page.evaluate(() => { (window as any).__luxdmx.addFixtures('gen-dimmer', '', 2, 0, 'D'); (window as any).__luxdmx.view = 'console'; });
  const faders = page.getByRole('radiogroup', { name: 'Faders for' });
  await faders.getByRole('radio', { name: 'Lights' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(faders.getByRole('radio', { name: 'Groups' })).toBeFocused();
  await expect(faders.getByRole('radio', { name: 'Groups' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.console input, .console [role=textbox]').first()).not.toBeFocused();   // (the console's own typing didn't take the key)
});

test('R25-14 plain words: the load chip says Smooth, the output strip Sending / Not sent: Blind, the channel wizard asks no universe on a one-universe show, the editor\'s headings and their help', async ({ page }) => {
  await openConnected(page);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.addFixtures('gen-drgb', '', 2, 0, 'PAR'); });
  const chip = page.locator('.stage-wrap').getByRole('button', { name: 'Load and drawing quality' });
  await expect(chip).toHaveText(/^(Smooth|Busy: \d+%)$/);
  await expect(chip).toHaveAttribute('title', /works \d+% of its time/);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selectAll(); a.set({ intensity: 0.6 }); });
  const u = page.locator('.dmx .u[data-u="0"]');
  await expect(u).toHaveText('Sending');
  await page.evaluate(() => { (window as any).__luxdmx.output = 'blind'; });
  await expect(u).toHaveText('Not sent: Blind');
  await expect(u).toHaveAttribute('title', /^Universe 0: blind/);
  // a second universe: the numbers come in, as U0 / U1
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.addFixtures('gen-dimmer', '', 1, 1, 'Far'); a.selectAll(); a.set({ intensity: 0.6 }); });
  await expect(page.locator('.dmx .u[data-u="1"] .un')).toHaveText('U1');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.fixtures = a.show.fixtures.filter((x: any) => x.universe === 0); a.markDirty(0); a.output = 'live'; });
  // the type editor: plain headings, their help in words; the wizard without "Universe 0"
  await page.locator('.side .tabs').getByRole('tab', { name: 'Fixtures' }).click();
  await page.locator('.fl').getByRole('button', { name: 'Add', exact: true }).first().click();
  await page.getByRole('dialog', { name: 'Add fixtures' }).getByRole('button', { name: 'Make my own…' }).click();
  const ed = page.getByRole('dialog', { name: 'New fixture type' });
  await ed.getByLabel('Start from a usual layout').selectOption('gen-rgbwds');
  await expect(ed.locator('thead th')).toHaveText(['#', 'Name', 'What it does', 'Fine', 'Rests at', 'Named values', 'LED no.', 'Move or remove']);
  await expect(ed.locator('.cols')).toContainText('Rests at: what it sends when nothing sets it');
  await expect(ed.getByLabel('Channel 5 function')).toHaveValue('intensity');
  await ed.getByRole('button', { name: 'Check them on the fixture…' }).click();
  const wiz = page.getByRole('dialog', { name: 'Find the channels' });
  await expect(wiz).not.toContainText('DMX mode');
  await expect(wiz.getByLabel('Universe')).toHaveCount(0);
  await wiz.getByRole('button', { name: 'On another output of the box?' }).click();
  await expect(wiz.getByLabel('Universe')).toHaveValue('0');
});

test.describe('touch tablet', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true });

  async function madeShow(page: Page) {
    await fresh(page);
    await page.getByRole('button', { name: 'Tell it what I have' }).tap();
    await page.getByRole('dialog', { name: 'These are my lights' }).getByRole('button', { name: 'Make my show' }).tap();
    await page.getByRole('dialog', { name: 'Your show is ready' }).getByRole('button', { name: 'Go on in Program' }).tap();
    await expect(page.locator('.deck .card').nth(3)).toBeVisible();
    // (the plan in 2D: a software-drawn 3D stage in a headless test held each tap up 200 ms or more)
    const two = page.locator('.stage-wrap').getByRole('button', { name: '2D', exact: true });
    if (await two.isVisible()) await two.tap();
    await expect(page.locator('.stage-wrap .s3 canvas')).toHaveCount(0);
  }
  // (scrolled into view, and still: the deck scrolls smoothly, a box read mid-scroll put the taps beside the card)
  const center = async (page: Page, sel: string, n = 0) => {
    const el = page.locator(sel).nth(n);
    await el.scrollIntoViewIfNeeded();
    let b = (await el.boundingBox())!;
    for (let i = 0; i < 20; i++) { await page.waitForTimeout(100); const c = (await el.boundingBox())!; if (c.x === b.x && c.y === b.y) break; b = c; }
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };

  test('R25-11 a real double tap on a cue card goes to that cue; the deck says what a finger does; the titles say tap and hold', async ({ page }) => {
    test.setTimeout(90_000);
    await madeShow(page);
    await expect(page.locator('.deck .touchhint')).toHaveText('Tap a card to pick it, double tap to go to it, hold it for more.');
    await expect(page.locator('.deck .card .pic').nth(3)).toHaveAttribute('title', 'Double tap to go to this cue');
    await expect(page.locator('.deck .tab').first()).toHaveAttribute('title', 'Double tap to rename, hold for more');
    await expect(page.locator('.deck .card.cur')).toHaveCount(0);
    const cdp = await page.context().newCDPSession(page);
    const p = await center(page, '.deck .card .pic', 3);
    const tap = async () => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
    await tap(); await page.waitForTimeout(120); await tap();
    await expect(page.locator('.deck .card').nth(3)).toHaveClass(/\bcur\b/);
    await expect(page.locator('.deck .card.cur')).toHaveCount(1);              // (once: the browser's own dblclick, if any, dropped)
    // two taps far apart in time: only picked
    const q = await center(page, '.deck .card .pic', 5);
    const tapAt = async () => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [q] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
    await tapAt(); await page.waitForTimeout(700); await tapAt();
    await page.waitForTimeout(300);
    await expect(page.locator('.deck .card').nth(5)).not.toHaveClass(/\bcur\b/);
    await expect(page.locator('.deck .card').nth(3)).toHaveClass(/\bcur\b/);
  });

  test('R25-11 a finger held on something with no menu shows its help, in tap words; a tap puts it away; a card held still gets its menu', async ({ page }) => {
    test.setTimeout(90_000);
    await madeShow(page);
    const cdp = await page.context().newCDPSession(page);
    const hold = async (pt: { x: number; y: number }) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt] }); await page.waitForTimeout(800); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
    await hold(await center(page, '.stage-wrap .lm .chip'));
    const tip = page.locator('.holdtip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('Tap for the numbers and the drawing quality');
    await expect(tip).not.toContainText(/click/i);
    await expect(page.getByRole('dialog', { name: 'Load and quality' })).toHaveCount(0);   // (the hold didn't press it)
    await page.locator('.deck h2').tap();
    await expect(tip).toHaveCount(0);
    await hold(await center(page, '.deck .card .pic', 2));
    await expect(page.locator('.ctx[role=menu]')).toBeVisible();
    await expect(tip).toHaveCount(0);
  });

  test('R25-13 the type editor on an iPad held upright: the channel names have their room', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await fresh(page);
    await page.evaluate(() => { (window as any).__luxdmx.view = 'program'; });
    await page.locator('.side .tabs').getByRole('tab', { name: 'Fixtures' }).tap();
    await page.locator('.fl').getByRole('button', { name: 'Add', exact: true }).first().tap();
    await page.getByRole('dialog', { name: 'Add fixtures' }).getByRole('button', { name: 'Make my own…' }).tap();
    const ed = page.getByRole('dialog', { name: 'New fixture type' });
    await ed.getByLabel('Start from a usual layout').selectOption('gen-drgbwsms');
    await ed.getByLabel('Channel 8 name').fill('CH8 Program speed');
    const widths = await ed.locator('input[aria-label^="Channel "][aria-label$=" name"]').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
    expect(widths.length).toBe(8);
    for (const w of widths) expect(w).toBeGreaterThanOrEqual(100);         // (was 35: "Re", "Gr")
    // nothing runs off the dialog sideways
    expect(await ed.evaluate((el) => { const b = el.querySelector('.body')!; return b.scrollWidth - b.clientWidth; })).toBeLessThanOrEqual(1);
    expect(await ed.getByLabel('Channel 2 name').evaluate((el: HTMLInputElement) => el.scrollWidth <= el.clientWidth)).toBe(true);   // ("Red" whole)
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('R25-14 Blind in its word on the phone\'s switch, the saved tick by the folder (390 px), and the bar still fits; at 360 the tick gives way', async ({ page }) => {
    await fresh(page);
    await page.evaluate(() => { (window as any).__luxdmx.addFixtures('gen-drgb', '', 2, 0, 'PAR'); });
    const out = page.locator('.top .out'), over = () => page.locator('.top').evaluate((el) => el.scrollWidth - el.clientWidth);
    await expect(out.locator('.short')).toBeVisible();
    await expect(out.locator('.short')).toHaveText('Blind');
    await expect(page.locator('.top .saved .tick')).toBeVisible();
    await expect(page.locator('.top .saved .sw')).toHaveText('saved');      // (the word, for a screen reader)
    const [t, sh] = [(await page.locator('.top .saved .tick').boundingBox())!, (await page.locator('.top .show').boundingBox())!];
    expect(t.x + t.width).toBeLessThanOrEqual(sh.x + sh.width + 0.5);          // (inside the show's button, not cut off)
    expect(await over()).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 360, height: 760 });
    await expect(page.locator('.top .saved')).toBeHidden();
    await expect(out.locator('.short')).toHaveText('Blind');
    expect(await over()).toBeLessThanOrEqual(0);
  });
});
