// Round 36 (review 36: a theatre designer plotting a play, and a blind operator on keyboard and a
// screen reader), on the fake box. Space on Live is GO even on a tabbed Blackout or effect, Enter
// presses (R36-1); Back after a wrong GO comes back in the back time, and As it was too (R36-2); a GO
// says what's next and the rows read their fade and follow (R36-4); messages have their live regions
// before the words, wait while they're held and Alt+M / F6 reach their button (R36-5); a play's phone
// bar holds GO and Back (R36-10); deck Home/End, headings on Live, Fade unit, no glide with reduced
// motion, a screen reader's Enter on a locked row (R36-13). Contrast of done rows: a11y.spec (R36-8).
// Art-Net and sACN aren't separate here: the bridge sends the same frame, the box puts it out on both.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, history, patch, skipClock, lockPage, test, expect, startTemplate } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const live = (page: Page) => page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
const status = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status('P'); });
const at = async (page: Page) => (await status(page)).index as number;
const dimmer = async (page: Page) => (await channels(0, 4))[0];
// one dimmer and a play of four: dark, a 10 s sunrise that follows on (cue 3 comes by itself), a quick
// blackout, a last cue with a standby note
async function playShow(page: Page, follow = false) {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await page.evaluate((follow) => {
    const a = (window as any).__luxdmx, id = a.show.fixtures[0].id;
    a.show.cueLists.splice(0, a.show.cueLists.length, { id: 'P', name: 'Play', end: 'stop', play: true, cues: [
      { id: 'c1', name: 'Dark', values: { [id]: { intensity: 0 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'c2', name: 'Sunrise', values: { [id]: { intensity: 1 } }, fade: follow ? 0.3 : 10, advance: follow ? { mode: 'follow', time: 30 } : { mode: 'manual' } },
      { id: 'c3', name: 'Blackout', values: { [id]: { intensity: 0 } }, fade: 0.5, advance: { mode: 'manual' }, note: 'when the gun goes off' },
      { id: 'c4', name: 'Bows', values: { [id]: { intensity: 0.6 } }, fade: 2, advance: { mode: 'manual' } },
    ] });
    a.chooseLiveList('P'); a.currentList = 'P'; a.markDirty(0);
  }, follow);
  await live(page);
  await expect(page.getByRole('region', { name: /Cue list Play/ })).toBeVisible();
}
// every value the dimmer took on the wire from t0 (the fake box's clock is Date.now())
const since = async (t0: number) => (await history(0, 1)).filter(([t]) => t >= t0);   // (channel 1: the fake box counts from 1)

test('R36-1 Space on Live: on a tabbed Blackout it is GO, Enter presses Blackout (on the wire); a tabbed effect tile waits for Enter', async ({ page }) => {
  await playShow(page);
  await page.evaluate(() => (window as any).__luxdmx.jump('P', 1));
  await skipClock(page, 11);
  await expect.poll(() => dimmer(page)).toBe(255);
  const bo = page.locator('.strip').getByRole('button', { name: /^Blackout/ });
  await expect(bo).toHaveAttribute('aria-keyshortcuts', 'B');
  await expect(page.locator('.strip').getByRole('button', { name: /^GO/ })).toHaveAttribute('aria-keyshortcuts', 'Space');
  await bo.focus();
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');   // (got there by keys, as a screen reader does)
  await expect(bo).toBeFocused();
  await page.keyboard.press('Space');                                      // GO: cue 3, Blackout the cue, not the button
  await expect.poll(() => at(page)).toBe(2);
  expect(await page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(false);
  await page.evaluate(() => (window as any).__luxdmx.jump('P', 3));         // Bows at 60 %
  await skipClock(page, 3);
  await expect.poll(() => dimmer(page)).toBe(153);
  await bo.focus();
  await page.keyboard.press('Enter');                                      // Enter presses the button
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(true);
  await expect.poll(() => dimmer(page)).toBe(0);
  await page.waitForTimeout(350);                                          // (a second Blackout this soon is a double tap)
  await page.keyboard.press('Enter');
  await expect.poll(() => dimmer(page)).toBe(153);
  // a tile on the page: the Theatre template's effect, reached by Tab
  await startTemplate(page, 'Theatre');
  await live(page);
  const fx = page.locator('.live .grid .tile').filter({ hasText: /Lightning|Strobe|strobe/ }).first();
  await expect(fx).toBeVisible();
  const running = () => page.evaluate(() => (window as any).__luxdmx.engine.liveEffects().length as number);
  const step = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status(a.liveList.id).index as number; });
  const before = await step();
  await fx.focus();
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
  await expect(fx).toBeFocused();
  await page.keyboard.press('Space');
  await expect.poll(step).not.toBe(before);                                // GO, not the strobe
  expect(await running()).toBe(0);
  await page.keyboard.press('Enter');
  await expect.poll(running).toBe(1);
  await page.keyboard.press('Enter');
  await expect.poll(running).toBe(0);
});

test('R36-2 Back after a wrong GO comes back in 1 s on the wire (it took the sunrise\'s 10 s), As it was too, and back time cue is the old way', async ({ page }) => {
  test.setTimeout(90_000);
  await playShow(page);
  const settle = async () => { await page.evaluate(() => (window as any).__luxdmx.jump('P', 1)); await skipClock(page, 11); await expect.poll(() => dimmer(page)).toBe(255); };
  const oops = async () => { await page.waitForTimeout(350); await page.keyboard.press('Space'); await skipClock(page, 1); await expect.poll(() => dimmer(page)).toBe(0); };
  // a fade, not a snap, and up within the back time (with room for a busy machine)
  const cameBack = async (t0: number) => {
    await expect.poll(() => dimmer(page), { timeout: 4000 }).toBe(255);
    const h = await since(t0), up = h.find(([, v]) => v === 255)!;
    expect(up[0] - t0, 'full again within the back time').toBeLessThan(2500);
    expect(h.some(([, v]) => v > 20 && v < 235), 'faded up, no snap').toBe(true);
    const near = (ms: number) => h.reduce((b, x) => (Math.abs(x[0] - t0 - ms) < Math.abs(b[0] - t0 - ms) ? x : b))[1];
    test.info().annotations.push({ type: 'wire', description: `full at ${up[0] - t0} ms; 0.25 s ${near(250)}, 0.5 s ${near(500)}, 0.75 s ${near(750)}` });
  };
  await settle();
  await oops();
  let t0 = Date.now();
  await page.locator('.strip').getByRole('button', { name: 'Back' }).click();
  await cameBack(t0);
  expect(await at(page)).toBe(1);
  // As it was (Backspace): the same back time, it used to snap in half a second
  await oops();
  t0 = Date.now();
  await page.keyboard.press('Backspace');
  await cameBack(t0);
  // typed on the console: back time cue, and Back takes the sunrise's own 10 s again
  await page.evaluate(() => (window as any).__luxdmx.setBackTime('cue'));
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.backTime)).toBe('cue');
  await oops();
  t0 = Date.now();
  await page.locator('.strip').getByRole('button', { name: 'Back' }).click();
  await expect.poll(async () => (await since(t0)).some(([t]) => t - t0 > 1800)).toBe(true);
  const slow = Math.max(...(await since(t0)).filter(([t]) => t - t0 <= 1800).map(([, v]) => v));
  test.info().annotations.push({ type: 'wire', description: `back time cue: ${slow} at 1.8 s` });
  expect(slow, 'still creeping up at 1.8 s').toBeLessThan(110);
  // Ctrl+K has it too
  await page.keyboard.press('Control+k');
  const pal = page.getByRole('dialog', { name: 'Find anything' });
  await pal.getByRole('combobox').fill('back time');
  await expect(pal).toContainText("Back time: the cue's own fade (change)");
  await page.keyboard.press('Escape');
});

test('R36-4 a GO says the cue, what\'s next with its standby and that it follows; a follow says itself briefly; the rows read fade and follow', async ({ page }) => {
  await playShow(page, true);
  const said = page.getByTestId('go-said');
  await expect(page.getByTestId('go-said')).toHaveAttribute('role', 'status');
  await expect(page.locator('.strip .now')).not.toHaveAttribute('role', 'status');   // (the bar's words aren't read again on each frame)
  await page.keyboard.press('Space');                                      // cue 1
  await expect(said).toHaveText('Now 1. Dark. Next 2. Sunrise.');
  await page.waitForTimeout(350);
  await page.keyboard.press('Space');                                      // cue 2, which goes on by itself into 3
  await expect(said).toHaveText('Now 2. Sunrise. Next 3. Blackout, standby: when the gun goes off. It follows by itself in 30.3 s.');
  await skipClock(page, 31);
  await expect.poll(() => at(page)).toBe(2);
  await expect(said).toHaveText('Now 3. Blackout.');                       // (came by itself: just that)
  // the rows read what the eyes get: on stage / done / next, the fade, what follows, the standby
  const rows = page.getByRole('region', { name: /Cue list Play/ }).getByRole('button');
  await expect(rows.nth(1)).toHaveAccessibleName(/^2\. Sunrise, done\. fade 0\.3 s, the next follows 30 s after its fade\./);
  await expect(rows.nth(2)).toHaveAccessibleName(/^3\. Blackout, on stage\. fade 0\.5 s\. when the gun goes off\./);
  await expect(rows.nth(3)).toHaveAccessibleName(/^4\. Bows, next\. fade 2 s\./);
  // headings: the GO strip and the play's list (the H key jumps there)
  await expect(page.getByRole('heading', { name: 'Playback' })).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Play', exact: true, level: 2 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Playback' })).toBeVisible();
});

test('R36-5 messages: live regions there before the words, held while focused, Alt+M and F6 reach the button, Escape goes back', async ({ page }) => {
  await page.clock.install();
  await playShow(page);
  const box = page.getByRole('region', { name: 'Messages' });
  // (nothing to say: the box and both regions are there, empty)
  await page.clock.fastForward(10_000);                                    // (Added 1 × D… has gone)
  await expect(box.getByRole('status')).toHaveText('');
  await expect(box.getByRole('alert')).toHaveText('');
  let ran = 0;
  await page.exposeFunction('__ran', () => { ran++; });
  const say = () => page.evaluate(() => (window as any).__ui.toast('Cleared the programmer', 2000, { label: 'Undo', run: () => (window as any).__ran() }));
  await say();
  await expect(box.getByRole('status')).toContainText('Cleared the programmer');
  // Alt+M: the focus on its button, and it stays while there
  const row = page.getByRole('region', { name: /Cue list Play/ }).getByRole('button').first();
  await row.focus();
  await page.keyboard.press('Alt+m');
  const undo = box.getByRole('button', { name: 'Undo' });
  await expect(undo).toBeFocused();
  await page.clock.fastForward(20_000);
  await expect(undo).toBeVisible();
  // Escape: back to the row, and the message goes a few seconds later
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  await page.clock.fastForward(7000);
  await expect(box.getByRole('status')).toHaveText('');
  // gone: Alt+M brings it back with its button; on Live Space there is still GO, Enter presses it
  await page.keyboard.press('Alt+m');
  await expect(undo).toBeFocused();
  const was = await at(page);
  await page.keyboard.press('Space');
  await expect.poll(() => at(page)).not.toBe(was);
  expect(ran).toBe(0);
  await page.keyboard.press('Enter');
  await expect.poll(() => ran).toBe(1);
  await expect(row).toBeFocused();                                         // (back where it was)
  // F6 goes round to the message box while it has a button
  await say();
  for (let i = 0; i < 16 && !(await undo.evaluate((b) => b === document.activeElement).catch(() => false)); i++) await page.keyboard.press('F6');
  await expect(undo).toBeFocused();
  // nothing with a button for a minute: Alt+M says so
  await page.keyboard.press('Escape');
  await page.clock.fastForward(70_000);
  await page.keyboard.press('Alt+m');
  await expect(box.getByRole('status')).toContainText('No message with a button just now');
});

test('R36-10 a play on a tablet: the bottom bar holds GO and Back, Blackout once (in the GO strip)', async ({ page }) => {
  await playShow(page);
  await page.setViewportSize({ width: 600, height: 960 });
  const bar = page.getByRole('group', { name: 'Hits' });
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('button')).toHaveCount(2);
  await expect(bar).toContainText('GO');
  await expect(bar).toContainText('Back');
  await expect(bar).not.toContainText(/Fog|Blackout/);
  await expect(page.locator('.live').getByRole('button', { name: /^Blackout/ })).toHaveCount(1);
  await bar.getByRole('button', { name: /GO/ }).click();
  await expect.poll(() => at(page)).toBe(0);
  await page.waitForTimeout(350);
  await bar.getByRole('button', { name: /GO/ }).click();
  await expect.poll(() => at(page)).toBe(1);
  await bar.getByRole('button', { name: /Back/ }).click();
  await expect.poll(() => at(page)).toBe(0);
});

test('R36-13 deck Home/End, Fade unit, no glide with reduced motion, and a screen reader\'s Enter on a locked row asks, then jumps', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await playShow(page);
  // a longer play, so its list has to scroll
  await page.evaluate(() => { const a = (window as any).__luxdmx, l = a.show.cueLists[0], id = a.show.fixtures[0].id;
    for (let i = 5; i <= 20; i++) l.cues.push({ id: `x${i}`, name: `Scene ${i}`, values: { [id]: { intensity: i / 20 } }, fade: 1, advance: { mode: 'manual' } });
    a.markDirty(0); });
  // Program: Home and End in the deck, the seconds/beats choice is "Fade unit"
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  const card = (i: number) => page.locator('.deck .card').nth(i);
  await card(1).click();
  await page.locator('.deck .cards').focus();
  await page.keyboard.press('End');
  await expect(card(19)).toHaveAttribute('aria-selected', 'true');
  await expect(card(1)).toHaveAttribute('aria-selected', 'false');
  await page.keyboard.press('Home');
  await expect(card(0)).toHaveAttribute('aria-selected', 'true');
  await expect(card(19)).toHaveAttribute('aria-selected', 'false');
  await page.keyboard.press('Shift+End');
  await expect(page.locator('.deck .card[aria-selected="true"]')).toHaveCount(20);
  await card(2).click();
  await expect(page.getByLabel('Fade unit')).toBeVisible();
  await expect(page.getByLabel('Fade in', { exact: true })).toHaveCount(0);
  // Live: the play's list scrolls without the glide on every GO
  await live(page);
  await page.setViewportSize({ width: 1280, height: 560 });
  await page.evaluate(() => { const w = window as any; w.__how = []; const orig = Element.prototype.scrollBy; Element.prototype.scrollBy = function (this: Element, ...a: any[]) { if (typeof a[0] === 'object') w.__how.push(a[0].behavior); return (orig as any).apply(this, a); }; });
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(330); }   // (past the double-press guard)
  await expect.poll(() => at(page)).toBe(11);
  const how = await page.evaluate(() => (window as any).__how as string[]);
  expect(how.length, 'the list scrolled').toBeGreaterThan(0);
  expect(how.filter((b) => b === 'smooth')).toEqual([]);
  // locked: a click with no pointer (a screen reader's Enter) asks first, the second one jumps
  await lockPage(page);
  const row = page.getByRole('region', { name: /Cue list Play/ }).getByRole('button').nth(1);
  await expect(row).toHaveAccessibleName(/press it twice/);
  await row.dispatchEvent('click', { detail: 0 });
  await expect(page.locator('.toast')).toContainText('Jump to 2. Sunrise? Press it again to jump');
  expect(await at(page)).toBe(11);
  await row.dispatchEvent('click', { detail: 0 });
  await expect.poll(() => at(page)).toBe(1);
});
