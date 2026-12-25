// Round 36 batch B (review 36: a theatre designer plotting a 60-cue play with the director, then
// handing it to a volunteer; a blind designer too), on the fake box. Block cues stop an update's
// tracking, on the wire (R36-3); the next cue loaded from Live and the command line (R36-6); what's
// on stage in words, the plan on Live one picture (R36-7); the paperwork, hookup and magic sheet
// (R36-9); Hold on a running fade, on the wire (R36-11); the command line's cue words (R36-12).
// Art-Net and sACN aren't separate here: the bridge sends the same frame, the box puts it out on both.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, patch, skipClock, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const live = (page: Page) => page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
const consoleTab = async (page: Page) => { await page.getByRole('tab', { name: 'Console' }).click(); await expect(page.locator('.console')).toBeVisible(); };
const command = async (page: Page, text: string) => {
  const line = page.locator('.console').getByLabel('Command', { exact: true });
  await line.fill(text); await line.press('Enter');
};
const said = (page: Page) => page.locator('.console .said');
const status = (page: Page) => page.evaluate(() => (window as any).__luxdmx.engine.status('P'));
const wire = async () => (await channels(0, 4)).slice(0, 2);       // D1, D2
// two dimmers and a play that records only changes; Act 2 (cue 4) a block
async function playShow(page: Page, sunrise = 2) {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await page.evaluate((sunrise) => {
    const a = (window as any).__luxdmx, [d1, d2] = a.show.fixtures.map((f: any) => f.id);
    a.show.cueLists.splice(0, a.show.cueLists.length, { id: 'P', name: 'Play', end: 'stop', play: true, record: 'changes', cues: [
      { id: 'c1', name: 'Preset', values: { [d1]: { intensity: 0.5 }, [d2]: { intensity: 0.5 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'c2', name: 'Sunrise', values: { [d2]: { intensity: 1 } }, fade: sunrise, advance: { mode: 'manual' } },
      { id: 'c3', name: 'Lunch', values: { [d2]: { intensity: 0.7 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'c4', name: 'Act 2 top', values: { [d2]: { intensity: 0.8 } }, fade: 0, advance: { mode: 'manual' }, scene: 'Act 2', block: true },
      { id: 'c5', name: 'Night', values: { [d2]: { intensity: 0.2 } }, fade: 0, advance: { mode: 'manual' } },
    ] });
    a.chooseLiveList('P'); a.currentList = 'P'; a.markDirty(0);
  }, sunrise);
}
const jump = async (page: Page, i: number) => { await page.evaluate((i) => (window as any).__luxdmx.jump('P', i), i); await skipClock(page, 3); };

test('R36-3 an update in act 1 tracks up to the block at act 2 and stops there, on the wire; the row and the command line say block', async ({ page }) => {
  await playShow(page);
  await consoleTab(page);
  await command(page, '1 @ 30');
  await command(page, 'update cue 2');
  await expect(said(page)).toContainText('Updated cue 2 in Play');
  await expect(said(page)).toContainText('up to the block at cue 4');
  await command(page, 'clear');
  await jump(page, 2);                                     // cue 3: the 30 % tracked on
  await expect.poll(wire).toEqual([77, 179]);
  await jump(page, 3);                                     // cue 4, the block: as it was
  await expect.poll(wire).toEqual([128, 204]);
  await jump(page, 4);
  await expect.poll(wire).toEqual([128, 51]);
  // the command line takes the block off and on; the Live row says it
  await command(page, 'cue 4 block off');
  await expect(said(page)).toHaveText('Cue 4 isn\'t a block now: edits track through it');
  await command(page, 'cue 4 block');
  await expect(said(page)).toContainText('Cue 4 is a block');
  await live(page);
  await expect(page.locator('.cl li').nth(3).locator('[aria-keyshortcuts="N"]')).toHaveAttribute('aria-label', /^4\. Act 2 top.*, block\./);
  await expect(page.locator('.cl li').nth(3).locator('.blk')).toHaveText('B');
});

test('R36-6 the next cue loaded: N on a row, said and shown, GO plays it on the wire, N again forgets it; next 5 on the command line', async ({ page }) => {
  await playShow(page, 0);
  await live(page);
  await page.evaluate(() => (window as any).__luxdmx.go('P'));
  await expect.poll(wire).toEqual([128, 128]);
  const row = (i: number) => page.locator('.cl li').nth(i).locator('[aria-keyshortcuts="N"]');
  await row(4).focus();
  await page.keyboard.press('n');
  await expect(page.locator('.toast, [role="status"]').filter({ hasText: 'Next: 5. Night, loaded, it skips cues 2 to 4' }).first()).toBeAttached();
  await expect(row(4)).toHaveAttribute('aria-label', /, next, loaded/);
  await expect(row(2)).toHaveAttribute('aria-label', /, skipped/);
  await expect(page.locator('.strip').getByText('loaded', { exact: true })).toBeVisible();
  expect((await status(page)).loaded).toBe('c5');
  await row(4).focus();
  await page.keyboard.press('n');                          // again: back to the one after
  await expect.poll(async () => (await status(page)).loaded ?? '').toBe('');
  await expect(row(1)).toHaveAttribute('aria-label', /, next/);
  await row(4).focus();
  await page.keyboard.press('n');
  await page.waitForTimeout(350);                          // (GO this soon after the last is a double press)
  await page.keyboard.press('Space');                      // GO: Night, not Sunrise
  await expect.poll(async () => (await status(page)).index).toBe(4);
  await expect.poll(wire).toEqual([128, 51]);
  // the command line
  await page.evaluate(() => (window as any).__luxdmx.jump('P', 0));
  await consoleTab(page);
  await command(page, 'next 4');
  await expect(said(page)).toContainText('Next: 4. Act 2 top, loaded, it skips cues 2 to 3');
  await page.waitForTimeout(350);                          // (the GO above was a moment ago: a double press)
  await command(page, 'go');
  await expect.poll(async () => (await status(page)).index).toBe(3);
  await expect.poll(wire).toEqual([128, 204]);
});

test('R36-11 Hold freezes a running fade on the wire, Hold again goes on from there; H on Live and hold on the command line', async ({ page }) => {
  await playShow(page, 10);
  await live(page);
  await page.evaluate(() => (window as any).__luxdmx.go('P'));
  await expect.poll(wire).toEqual([128, 128]);
  await page.waitForTimeout(350);
  await page.evaluate(() => (window as any).__luxdmx.go('P'));     // Sunrise: D2 50 % to full in 10 s
  await skipClock(page, 4);
  await page.keyboard.press('h');
  const hold = page.locator('.strip').getByRole('button', { name: 'Hold' });
  await expect(hold).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Hold: the fades stop where they are. Hold again and they go on; GO goes to the next cue from here').first()).toBeAttached();
  await expect.poll(async () => (await wire())[1]).toBeGreaterThan(170);
  const held = (await wire())[1];
  expect(held).toBeLessThan(195);
  await skipClock(page, 30);
  await page.waitForTimeout(300);
  expect((await wire())[1]).toBe(held);                             // nothing moved, the thread held too
  expect((await status(page)).index).toBe(1);
  await hold.click();                                               // Hold again: on from there
  await expect(hold).toHaveAttribute('aria-pressed', 'false');
  await skipClock(page, 3);
  await expect.poll(async () => (await wire())[1]).toBeGreaterThan(held + 20);
  await skipClock(page, 3.5);
  await expect.poll(async () => (await wire())[1]).toBe(255);
  // the command line holds and goes on too
  await consoleTab(page);
  await command(page, 'hold');
  await expect(said(page)).toContainText('Hold:');
  await command(page, 'hold');
  await expect(said(page)).toHaveText('The fades go on from where they stopped');
});

test('R36-7 on Live the plan is one picture, What\'s on stage says it in words, In words shows it, W says it', async ({ page }) => {
  await playShow(page, 0);
  await page.setViewportSize({ width: 1400, height: 900 });
  await live(page);
  await page.evaluate(() => (window as any).__luxdmx.jump('P', 1));
  await skipClock(page, 1);
  const box = page.locator('.live .stagebox');
  if (!(await box.count())) await page.getByRole('button', { name: 'Show the stage' }).click();
  await page.locator('.stage-wrap').getByRole('button', { name: '2D' }).click();
  const plan = page.getByRole('img', { name: 'The stage plan, 2 lights: in words under What\'s on stage' });
  await expect(plan).toBeVisible();
  await expect(plan).not.toHaveAttribute('tabindex');
  await expect(box.getByRole('button', { name: /^D/ })).toHaveCount(0);   // (not a button per light)
  const words = page.getByRole('region', { name: 'What\'s on stage' });
  await expect(words.getByRole('heading', { name: 'What\'s on stage' })).toBeAttached();
  await expect(words.locator('p')).toHaveText(/^All 2 lights on(, pale amber)?\.$/);   // (a dimmer looks like a lamp)
  await expect(words.getByRole('listitem').first()).toHaveText(/^On: 1 D 1 at about 50 %(, pale amber)?; 2 D 2 at full/);
  await expect(words).not.toBeInViewport();                         // (sr-only until asked)
  await page.locator('.stage-wrap').getByRole('button', { name: 'In words' }).click();
  await expect(words).toBeVisible();
  await page.locator('.stage-wrap').getByRole('button', { name: 'In words' }).click();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('w');
  await expect(page.getByText(/^All 2 lights on/).first()).toBeAttached();
  // Program's plan is still the one that selects and moves: its keys described
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  const app = page.locator('.stage-wrap svg[role="application"]');
  await expect(app).toHaveAttribute('aria-describedby', 'stage-keys stage-said');
  await expect(page.locator('#stage-keys')).toContainText('Arrow keys move the selected lights');
});

test('R36-9 paperwork in the patch dialog, the hookup by purpose and the magic sheet on paper', async ({ page }) => {
  await playShow(page, 0);
  await page.locator('.side .tabs').getByRole('tab', { name: 'Fixtures' }).click();
  await page.locator('.fl li.oitem').first().dblclick();
  const dlg = page.getByRole('dialog', { name: /^Patch: / });
  await dlg.getByLabel('Light\'s purpose').fill('DS wash, area 3');
  await dlg.getByLabel('Light\'s purpose').press('Tab');
  await dlg.getByLabel('Light\'s position').fill('FOH bar');
  await dlg.getByLabel('Light\'s gel').fill('L201');
  await dlg.getByLabel('Light\'s gel').press('Tab');
  await dlg.getByRole('button', { name: 'Done' }).click();
  expect(await page.evaluate(() => { const f = (window as any).__luxdmx.show.fixtures[0]; return [f.purpose, f.position, f.gel]; })).toEqual(['DS wash, area 3', 'FOH bar', 'L201']);
  await page.locator('.top').getByRole('button', { name: 'More' }).click();
  const [hook] = await Promise.all([page.waitForEvent('popup'), page.locator('.ctx').getByRole('menuitem', { name: 'Print the channel hookup by purpose' }).click()]);
  await expect(hook.locator('h2').first()).toHaveText('DS wash, area 3');
  await expect(hook.locator('tr', { hasText: 'FOH bar' })).toContainText('L201');
  await hook.close();
  await page.locator('.top').getByRole('button', { name: 'More' }).click();
  const [magic] = await Promise.all([page.waitForEvent('popup'), page.locator('.ctx').getByRole('menuitem', { name: /Print a magic sheet/ }).click()]);
  await expect(magic.getByRole('img', { name: /each light's number and purpose/ })).toBeVisible();
  await expect(magic.locator('li').first()).toContainText('DS wash, area 3');
  await magic.close();
});

test('R36-12 the command line: note, follow, scene, page, time up/down and an empty cue', async ({ page }) => {
  await playShow(page, 0);
  await consoleTab(page);
  await command(page, 'cue 3 note "standby fly 3"');
  await expect(said(page)).toHaveText('Cue 3\'s note: standby fly 3');
  await command(page, 'cue 3 follow 2');
  await expect(said(page)).toHaveText('Cue 3 goes on by itself 2 s after its fade into 4. Act 2 top');
  await command(page, 'cue 5 scene "Act 3"');
  await expect(said(page)).toHaveText('Cue 5 starts Act 3, a block: tracking stops there');
  await command(page, 'cue 2 page 34');
  await command(page, 'cue 2 time 3/5');
  await expect(said(page)).toHaveText('Cue 2 fades up in 3 s, down in 5 s');
  await command(page, 'record cue 2.5 empty');
  await expect(said(page)).toContainText('Cue 2.5 in Play: empty, it sets nothing');
  const cues = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.map((c: any) => [c.name, c.note ?? '', c.advance.mode, c.scene ?? '', !!c.block, c.page ?? '', c.fade, c.fadeOut ?? '']));
  expect(cues).toEqual([
    ['Preset', '', 'manual', '', false, '', 0, ''],
    ['Sunrise', '', 'manual', '', false, '34', 3, 5],
    ['Cue 2.5', '', 'manual', '', false, '', 0, ''],
    ['Lunch', 'standby fly 3', 'follow', '', false, '', 0, ''],
    ['Act 2 top', '', 'manual', 'Act 2', true, '', 0, ''],
    ['Night', '', 'manual', 'Act 3', true, '', 0, ''],
  ]);
  await command(page, 'help');
  await expect(said(page)).toContainText('cue 5 follow 2');
});
