// A school play (the theatre persona): house lights that come up at the end, "back to cue 9"
// showing cue 9, a nervous double GO, a cue added between two at the tech, and haze that stops.
// Measured on the wire (the fake box's frames).
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, selectFixtures, skipClock, test, expect, startTemplate, openLibrary } from './helpers';

test.beforeEach(async () => { await resetFake(); });

async function theatre(page: Page) {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
}
// the first DMX channel of a light, 0-based, and what's on it
const chan = (page: Page, name: string) => page.evaluate((n) => (window as any).__luxdmx.show.fixtures.find((f: any) => f.name === n).address - 1, name);
// (the big stage's rig fills the first universe: read all of it)
const level = async (page: Page, name: string) => (await channels(0, 512))[await chan(page, name)];
const lists = (page: Page) => page.evaluate(() => (window as any).__luxdmx.show.cueLists.map((l: any) => l.id) as string[]);
const status = (page: Page, i: number) => page.evaluate((i) => { const a = (window as any).__luxdmx; return a.engine.status(a.show.cueLists[i].id); }, i);
// the play's cues, and their numbers as the deck shows them (1 to n, with `at` replaced or put in)
const cueCount = (page: Page) => page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.length as number);
const nums = (n: number, edit: (a: string[]) => string[] = (a) => a) => edit(Array.from({ length: n }, (_, i) => String(i + 1)));

test('the house lights come up with the last cue and go out with the first scene, whatever they were on', async ({ page }) => {
  await theatre(page);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.keyboard.press('Space');                                  // Preset: house full
  await expect.poll(() => level(page, 'House 1'), { timeout: 6000 }).toBe(255);
  await page.waitForTimeout(450);
  await page.keyboard.press('Space');                                  // Curtain up: house out (8 s)
  await expect.poll(() => level(page, 'House 1'), { timeout: 12000 }).toBe(0);
  const n = await cueCount(page);
  for (let i = 0; i < n - 2; i++) { await page.waitForTimeout(450); await page.keyboard.press('Space'); }   // to the End
  await expect(page.locator('.strip .now')).toContainText('End');
  await expect.poll(() => level(page, 'House 1'), { timeout: 6000 }).toBe(255);
});

test('back to a cue shows that cue; a double GO plays one cue and leaves nothing halfway', async ({ page }) => {
  await theatre(page);
  const [show] = await lists(page);
  // play to Sunrise (cyc orange), then jump back to Night: the cyc is Night's blue, not Sunrise's orange
  const at = (n: string) => page.evaluate((n) => (window as any).__luxdmx.show.cueLists[0].cues.findIndex((c: any) => c.name === n), n);
  const cyc = await chan(page, 'Cyc 1');
  const cycNow = async () => (await channels(0, 512)).slice(cyc, cyc + 4);
  // (the engine's clock moved past each fade, Sunrise 10 s and Night 6 s, instead of sleeping through
  // them: then the wire, once it has the cue's colour, orange and blue)
  await page.evaluate(([id, i]) => (window as any).__luxdmx.jump(id, i), [show, await at('Sunrise')] as const);
  await skipClock(page, 11);
  await expect.poll(async () => (await status(page, 0)).progress).toBe(1);
  await expect.poll(async () => { const [r, , b] = await cycNow(); return r > b; }).toBe(true);
  const sunrise = await cycNow();
  await page.evaluate(([id, i]) => (window as any).__luxdmx.jump(id, i), [show, await at('Night')] as const);
  await skipClock(page, 7);
  await expect.poll(async () => (await status(page, 0)).progress).toBe(1);
  await expect.poll(async () => { const [r, , b] = await cycNow(); return b > r; }).toBe(true);
  const night = await cycNow();
  expect(night).not.toEqual(sunrise);
  expect(night[2]).toBeGreaterThan(night[0]);                           // blue over red
  // two GOs a quarter of a second apart: one cue
  await page.evaluate((id) => (window as any).__luxdmx.jump(id, 0), show);
  await expect.poll(async () => (await status(page, 0)).index).toBe(0);
  const goBtn = page.locator('.deck').getByRole('button', { name: /^GO/ });
  // a nervous double press, well under 0.3 s: both clicks in one go (two Playwright clicks wait for
  // the button to sit still in between, which on a busy page can take longer than the guard)
  await goBtn.evaluate((el: HTMLElement) => { el.click(); el.click(); });
  await expect.poll(async () => (await status(page, 0)).index).toBe(1);
  await page.waitForTimeout(500);
  expect((await status(page, 0)).index).toBe(1);
});

test('a cue recorded mid-show goes after the one on stage; GO carries on; undo puts the stage back on its cue', async ({ page }) => {
  await theatre(page);
  const [show] = await lists(page);
  await page.evaluate((id) => (window as any).__luxdmx.jump(id, 2, 0), show);           // Scene 1 (after Preset and Curtain up)
  await selectFixtures(page, ['Front 1']);
  await page.locator('.prog .quick').getByRole('button', { name: 'Full' }).click();
  await page.locator('.deck').getByRole('button', { name: /^Record/ }).click();
  const names = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.map((c: any) => c.name) as string[]);
  expect(names[2]).toBe('Scene 1');
  expect(names[4]).toBe('Forest');                                       // the new one goes between Scene 1 and the Forest...
  // ...numbered like the script: 3.5, and the Forest is still 4
  const n = names.length - 1;
  await expect(page.locator('.deck .card .num')).toHaveText(nums(n, (a) => [...a.slice(0, 3), '3.5', ...a.slice(3)]));
  // (the deck here in Program; the Live strip is kept hidden once Live has been built)
  await expect(page.locator('.strip .now, .deck').filter({ visible: true })).toContainText('3.5');
  expect((await status(page, 0)).index).toBe(3);
  await page.waitForTimeout(450);
  await page.locator('body').press('Control+z');
  await expect.poll(async () => (await status(page, 0)).index).toBe(2);   // back on Scene 1, not the last cue
  await expect(page.locator('.deck .card .num')).toHaveText(nums(n));
  await page.waitForTimeout(450);
  await page.locator('.deck').getByRole('button', { name: /^GO/ }).click();   // and GO carries on with what was next
  await expect.poll(async () => (await status(page, 0)).index).toBe(3);
  expect(await page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.cueLists[0].cues[a.engine.status(a.show.cueLists[0].id).index].name; })).toBe('Forest');
});

test('Off on a hazer stops its haze, Record keeps a running haze out of other cues, and Live offers to stop haze', async ({ page }) => {
  await openConnected(page);
  await page.locator('.side .tabs').getByRole('tab', { name: 'Fixtures' }).click();
  for (const [type, name] of [['gen-dimmer', 'D'], ['gen-haze1', 'Hazer']] as const) {
    await openLibrary(page);
    const dlg = page.getByRole('dialog', { name: 'Add fixtures' });
    await dlg.locator(`[data-type="${type}"]`).click();
    await dlg.getByLabel('How many').fill('1');
    await dlg.getByLabel('Name', { exact: true }).fill(name);
    await dlg.getByRole('button', { name: /^Add 1 × / }).click();
  }
  // the stage calls it what it is
  await expect(page.locator('.stage-wrap .fx[data-name="Hazer"] text.glyph')).toHaveText('HAZE');
  // cue 1: haze on
  await selectFixtures(page, ['Hazer']);
  await page.locator('.prog .fogq .quick').getByRole('button', { name: 'Full' }).click();
  await page.locator('.deck').getByRole('button', { name: /^Record/ }).click();
  // cue 2: only the dimmer, recorded with the haze still running: the cue doesn't take the haze
  await selectFixtures(page, ['D']);
  await page.locator('.prog .quick').first().getByRole('button', { name: 'Full' }).click();
  await page.locator('.deck').getByRole('button', { name: /^Record/ }).click();
  const c2 = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues[1].values);
  expect(Object.values(c2).some((v: any) => 'haze' in v || 'fog' in v)).toBe(false);
  // haze runs only in the cue that sets it: on cue 2 it's off
  const hz0 = await chan(page, 'Hazer');
  await expect.poll(async () => (await channels(0, 8))[hz0]).toBe(0);
  // back on cue 1 it hazes; Live says so, and stops it until the next cue
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.jump(a.show.cueLists[0].id, 0); });
  await expect.poll(async () => (await channels(0, 8))[hz0]).toBe(255);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const chip = page.locator('.live').getByRole('button', { name: /Stop the (fog|haze)/ });
  await expect(chip).toBeVisible();
  await chip.click();
  const hz = await chan(page, 'Hazer');
  await expect.poll(async () => (await channels(0, 8))[hz]).toBe(0);
  await expect(chip).toHaveCount(0);
  // back in Program: Select all, Off: the hazer's haze is part of "off"
  // the stop sits on the live layer, not in the programmer: nothing to Clear, and the next cue's
  // haze would haze again
  expect(await page.evaluate(() => Object.keys((window as any).__luxdmx.programmer).length)).toBe(0);
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = a.show.fixtures.map((f: any) => f.id); });   // (a fogging light's glow never stands still for a click)
  await page.locator('.prog .quick').first().getByRole('button', { name: 'Off' }).click();
  const prog = await page.evaluate(() => { const a = (window as any).__luxdmx; return a.programmer[a.show.fixtures.find((f: any) => f.name === 'Hazer').id]; });
  expect(prog).toMatchObject({ fog: 0, haze: 0 });
});

test('cue numbers: typed into a cue, on the cue sheet, Renumber puts 1, 2, 3 back', async ({ page }) => {
  await theatre(page);
  const n = await cueCount(page);
  await page.locator('.deck .card').nth(2).click();                     // Night
  await page.getByLabel('Cue number').fill('20');
  await page.getByLabel('Cue number').press('Enter');
  // (it moves to where 20 belongs, after 11: a number puts the cue in its place, as on a desk)
  await expect(page.locator('.deck .card .num')).toHaveText(nums(n, (a) => [...a.slice(0, 2), ...a.slice(3), '20']));
  // the cue sheet carries them
  const [sheet] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => (window as any).__luxdmx.printCueSheet())]);
  await expect(sheet.locator('table').first()).toContainText('20');
  await sheet.close();
  await page.locator('.deck .tab').first().click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: /Renumber/ }).click();
  await expect(page.locator('.deck .card .num')).toHaveText(nums(n));
});

test('a play\'s live page: the whole cue list, the cue on stage lit and next marked, hold a row to jump, no DJ buttons', async ({ page }) => {
  await theatre(page);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const panel = page.getByRole('region', { name: /Cue list Show/ });
  await expect(panel.locator('li')).toHaveCount(await cueCount(page));
  await expect(panel.locator('li .note').first()).toHaveText('Audience coming in');
  await expect(page.locator('.live [data-widget="blinder"], .live [data-widget="drop"], .live [data-widget="bpm"]')).toHaveCount(0);
  await expect(page.locator('.live .tile.cue')).toHaveCount(0);                 // no look buttons with number keys
  await page.keyboard.press('Space');
  await expect(panel.locator('li.live .nm')).toContainText('Preset');
  await expect(panel.locator('li.next .nm')).toContainText('Curtain up');
  // a tap on a row does nothing; holding it jumps there
  await panel.locator('li').nth(3).locator('.row').click();
  await page.waitForTimeout(300);
  await expect(panel.locator('li.live .nm')).toContainText('Preset');
  const row = panel.locator('li').nth(3).locator('.row');
  await row.hover(); await page.mouse.down(); await page.waitForTimeout(750); await page.mouse.up();
  await expect(panel.locator('li.live .nm')).toContainText('Forest');
  await expect(page.locator('.strip .now')).toContainText('4. Forest');
  // the house lights step with GO and Back
  await expect(page.locator('.live [data-widget^="go-"]')).toHaveCount(1);
  await expect(page.locator('.live [data-widget^="back-"]')).toHaveCount(1);
});

test('a play picked for GO on Live is the one the whole-list panel shows', async ({ page }) => {
  await theatre(page);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, show = a.show.cueLists.find((l: any) => l.name === 'Show');
    a.show.cueLists.push({ id: 'qa-play', name: 'The Play', end: 'stop', play: true, cues: show.cues.slice(0, 3).map((c: any, i: number) => ({ ...JSON.parse(JSON.stringify(c)), id: `qa-c${i}`, name: `Scene ${i + 1}` })) });
    a.checkpoint();
  });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.getByRole('region', { name: /Cue list Show/ })).toBeVisible();
  await page.getByLabel('Cue list for GO').selectOption({ label: 'The Play' });
  await expect(page.getByRole('region', { name: /Cue list The Play/ })).toBeVisible();
  await expect(page.getByRole('region', { name: /Cue list The Play/ }).locator('li')).toHaveCount(3);
});

test('a list\'s own cue sheet: from its tab\'s menu, that list only, with each light\'s level', async ({ page }) => {
  await theatre(page);
  await page.locator('.deck .tab').first().click({ button: 'right' });
  const name = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].name as string);
  const [sheet] = await Promise.all([page.waitForEvent('popup'), page.locator('.ctx').getByRole('menuitem', { name: new RegExp(`^Print ${name}'s cue sheet`) }).click()]);
  await expect(sheet.locator('h2')).toHaveCount(1);
  await expect(sheet.locator('h2')).toHaveText(name);
  await expect(sheet.locator('table').first()).toContainText('@');                 // (levels: "@ 30 %", "@ full")
  await sheet.close();
});

test('a scene change that flies a drop is marked as a winch, not as a machine that fires; the battle\'s sparks still say machine', async ({ page }) => {
  await theatre(page);
  const card = (n: string) => page.locator('.deck .card', { has: page.locator('.name', { hasText: new RegExp(`^${n}$`) }) });
  // (Night flies the stars in: the play tracks since R36-3, the Forest keeps the drop Scene 1 set)
  await expect(card('Night').locator('.chip.winch')).toHaveAttribute('title', /Moves scenery on a winch/);
  await expect(card('Night').locator('.chip.orange')).toHaveCount(0);
  await expect(card('Forest').locator('.chip.winch')).toHaveCount(0);
  await expect(card('Battle').locator('.chip.orange')).toHaveAttribute('title', /Fires a machine/);
  await expect(card('Battle').locator('.chip.winch')).toHaveCount(0);
  // (the preset shuts the curtain and sets the first drop: a winch too)
  await expect(card('Preset').locator('.chip.winch')).toHaveCount(1);
});

test('on the plan the curtain and the drops are cloths across the stage: the curtain solid while shut, a drop solid while it\'s in', async ({ page }) => {
  await theatre(page);
  await page.locator('.stage-wrap').getByRole('button', { name: '2D' }).click();
  const cloth = (name: string) => page.locator(`.stage-wrap g.fx[data-name="${name}"]`);
  const box = async (name: string) => (await cloth(name).locator('rect.cloth').boundingBox())!;
  const plan = (await page.locator('.stage-wrap svg').first().boundingBox())!;
  // (as wide as their cloth: the curtain the opening and a bit, a drop 30 m of the 42 m plan)
  expect((await box('House curtain')).width).toBeGreaterThan(plan.width * 0.4);
  expect((await box('Fly 1')).width).toBeGreaterThan(plan.width * 0.4);
  // (the drops hang upstage, behind the curtain's line)
  expect((await box('Fly 1')).y).toBeLessThan((await box('House curtain')).y);
  // (how solid the cloth is drawn: 1 hanging in view, faint when it's out of the way)
  const solid = (name: string) => cloth(name).evaluate((g) => Math.max(0, ...[...g.querySelectorAll('rect:not(.cloth)')].map((r) => +(r.getAttribute('opacity') ?? 1))));
  const l = (await lists(page))[0];
  // (played into, not jumped to: a jump by hand leaves the winches where they are)
  await page.evaluate((id) => (window as any).__luxdmx.engine.jumpTo(id, 0), l);          // Preset: shut, the forest in
  await expect.poll(() => solid('House curtain')).toBeGreaterThan(0.9);
  await expect.poll(() => solid('Fly 1')).toBeGreaterThan(0.9);
  await expect.poll(() => solid('Fly 3')).toBeLessThan(0.3);
  await page.evaluate((id) => { const a = (window as any).__luxdmx; a.engine.jumpTo(id, a.show.cueLists[0].cues.findIndex((c: any) => c.name === 'Night')); }, l);
  await expect.poll(() => solid('Fly 3'), { timeout: 15000 }).toBeGreaterThan(0.9);       // the stars in
  await expect.poll(() => solid('House curtain'), { timeout: 15000 }).toBeLessThan(0.3);  // the curtain out
});
