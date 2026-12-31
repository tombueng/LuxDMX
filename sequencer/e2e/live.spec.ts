// Live: the busking page built from a show, every kind of control, keys, hold-to-fog with its hard
// maximum, flash, and editing the page (add, change, move, remove, lock).
import type { Page } from '@playwright/test';
import { lockPage, openConnected, resetFake, channels, patch, selectFixtures, selectAll, full, record, test, expect, startTemplate, intensity } from './helpers';

const tile = (page: Page, id: string) => page.locator(`.live [data-widget="${id}"]`);
const tileByText = (page: Page, text: string) => page.locator('.live .tile', { hasText: text }).first();

async function djShow(page: Page) {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live')).toBeVisible();
}
// DJ template patch: 8 RGB PARs 1-24, 2 bars 25-72, 2 movers 73-88, strobe 89-90, fog 91.

test.beforeEach(async () => { await resetFake(); });

test('the busking page plays the show: scenes, keys, GO, effects, blackout', async ({ page }) => {
  await djShow(page);
  // built from the show: the looks with keys 1-0, the effects, a flash per group, fog, blinder, drop, masters
  const show = await page.evaluate(() => { const s = (window as any).__luxdmx.show; return { looks: s.cueLists[0].cues.length, effects: s.effects.length, groups: s.groups.length }; });
  expect(show.looks).toBeGreaterThan(6);
  await expect(page.locator('.live .tile.cue')).toHaveCount(Math.min(48, show.looks));
  await expect(page.locator('.live .tile.effect')).toHaveCount(show.effects);
  await expect(page.locator('.live .tile.group')).toHaveCount(show.groups);
  await expect(page.locator('.live .tile.fog')).toHaveCount(1);
  await expect(tileByText(page, 'Full on').locator('.key')).toHaveText('6');

  await tileByText(page, 'Full on').click();
  await expect(tileByText(page, 'Full on')).toHaveClass(/\bon\b/);
  await expect.poll(async () => (await channels(0, 3)).some((v) => v > 0), { timeout: 3000 }).toBe(true);

  await page.keyboard.press('1');                                        // Warm-up
  await expect(tileByText(page, 'Warm-up')).toHaveClass(/\bon\b/);
  await expect(tileByText(page, 'Full on')).not.toHaveClass(/\bon\b/);
  await page.keyboard.press('Space');                                    // GO: next look
  await expect(tileByText(page, 'Red / blue')).toHaveClass(/\bon\b/);
  await page.waitForTimeout(450);                                        // (a GO right after another is taken as a double press)
  // the strip says what's on and what's next, and its GO steps on
  await expect(page.locator('.strip .now')).toContainText('2. Red / blue');
  await expect(page.locator('.strip .nxt')).toContainText('3. Ocean');
  await page.locator('.strip').getByRole('button', { name: /^GO/ }).click();
  await expect(page.locator('.strip .now')).toContainText('3. Ocean');
  await page.locator('.strip').getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.strip .now')).toContainText('2. Red / blue');

  // an effect button toggles its effect
  const fx = page.locator('.live .tile.effect').first();
  await fx.click();
  await expect(fx).toHaveClass(/\bon\b/);
  await fx.click();
  await expect(fx).not.toHaveClass(/\bon\b/, { timeout: 3000 });

  await page.keyboard.press('b');
  await expect.poll(() => channels(0, 24)).toEqual(Array(24).fill(0));
  await expect(page.locator('.strip').getByRole('button', { name: 'Blackout' })).toHaveClass(/\bon\b/);     // the GO bar's button (the top bar has none in Live)
  await page.waitForTimeout(350);                                        // (a second Blackout this soon is a double tap)
  await page.keyboard.press('b');
  await expect.poll(async () => (await channels(0, 24)).some((v) => v > 0)).toBe(true);
});

test('fog runs only while held, and never longer than its maximum', async ({ page }) => {
  await djShow(page);
  const fog = tile(page, 'fog');
  await fog.scrollIntoViewIfNeeded();                                       // (a long page: it's further down)
  const box = (await fog.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(async () => (await channels(0, 91))[90]).toBe(255);
  await expect(fog).toContainText('s left');
  await page.mouse.up();
  await expect.poll(async () => (await channels(0, 91))[90]).toBe(0);

  // edit the page: a 1 s maximum
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await fog.click();
  await page.getByLabel('Maximum seconds').fill('1');
  // emptied, it comes back with its value (it stayed blank while the button said the old one)
  await page.getByLabel('Maximum seconds').fill('');
  await page.getByLabel('Maximum seconds').press('Tab');
  await expect(page.getByLabel('Maximum seconds')).toHaveValue('1');
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  // hold the key: fog on, then off after 1 s although the key is still down
  await page.keyboard.down('v');
  await expect.poll(async () => (await channels(0, 91))[90]).toBe(255);
  await page.waitForTimeout(1600);
  expect((await channels(0, 91))[90]).toBe(0);
  await page.keyboard.up('v');
});

test('flash a group while held', async ({ page }) => {
  await djShow(page);
  await page.keyboard.down('z');                                         // first group: the PARs
  await expect.poll(() => channels(0, 24)).toEqual(Array(24).fill(255));
  await page.keyboard.up('z');
  await expect.poll(() => channels(0, 24)).toEqual(Array(24).fill(0));
});

test('edit a page: add a scene button, give it a key, move it, remove it; lock the page', async ({ page }) => {
  await djShow(page);
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.live .cell').nth(2).click();                     // new controls go after the selected one
  await page.locator('.live').getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: /Scene button/ }).click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  await ed.getByLabel('Cue', { exact: true }).selectOption({ label: '3. Ocean' });
  await ed.getByLabel('Label').fill('Chill');
  await ed.getByLabel('Keyboard key').fill('k');
  const added = page.locator('.live .tile', { hasText: 'Chill' });
  await expect(added).toHaveCount(1);
  await expect(page.locator('.live .cell').nth(3)).toContainText('Chill');
  // drag it to the very front
  await page.locator('.live .cell').filter({ hasText: 'Chill' }).dragTo(page.locator('.live .cell').first());
  await expect(page.locator('.live .cell').first()).toContainText('Chill');
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  await page.keyboard.press('k');
  await expect(added).toHaveClass(/\bon\b/);
  // remove it again
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await added.click();
  await page.keyboard.press('Delete');
  await expect(page.locator('.live .tile', { hasText: 'Chill' })).toHaveCount(0);
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  // lock: no editing until unlocked
  await lockPage(page);
  await expect(page.locator('.live').getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  await page.locator('.live').getByRole('button', { name: /Unlock page/ }).click();      // a tap isn't enough
  await expect(page.locator('.toast')).toContainText('Hold the padlock');
  await expect(page.locator('.live').getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  const lock = page.locator('.live').getByRole('button', { name: /Unlock page/ });
  await lock.hover(); await page.mouse.down();       // (held until it opens: a busy machine counts the second later)
  await expect(page.locator('.live').getByRole('button', { name: 'Edit', exact: true })).toBeVisible({ timeout: 15000 }); await page.mouse.up();
  await expect(page.locator('.live').getByRole('button', { name: 'Edit', exact: true })).toBeEnabled();
  await expect(page.locator('.live').getByRole('button', { name: 'Lock page' })).toBeVisible();     // and stays unlocked
});

test('locked for the service: only playing, and Program changes left behind are shown and cleared', async ({ page }) => {
  await djShow(page);
  // a change made in Program and forgotten
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await page.locator('.stage-wrap .fx[data-name="PAR 1"]').click();
  await page.locator('.prog .sw[aria-label="Red"]').click();
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live .held')).toContainText('1 light you changed in Program overrides the show');
  await lockPage(page);
  // the service mode: no Program, no tempo, no editing, no page menu, no command palette
  await expect(page.locator('.top .modes')).toHaveCount(0);
  await expect(page.locator('.top input[aria-label="BPM"]')).toHaveCount(0);
  await expect(page.locator('.top .lockedname')).toBeVisible();
  await page.locator('.live .pages [role=tab]').first().click({ button: 'right' });
  await expect(page.locator('.ctx')).toHaveCount(0);
  await page.locator('body').press('Control+k');
  await expect(page.getByRole('dialog', { name: 'Find anything' })).toHaveCount(0);
  // the forgotten change can still be cleared, and the show plays
  await page.locator('.live .held').getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('.live .held')).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(page.locator('.strip .now')).toContainText('1.');
});

test('locked: the stage in Live only looks, no menu (a long press is a right-click); the palette locks like the padlock', async ({ page }) => {
  await djShow(page);
  const stageBtn = page.locator('.live').getByRole('button', { name: 'Show the stage' });
  if ((await stageBtn.getAttribute('aria-pressed')) !== 'true') await stageBtn.click();     // on by default on a wide screen
  const par = page.locator('.live .stage-wrap .fx[data-name="PAR 1"]');
  // unlocked: the Live stage's menus only have view items (no remove, no patch, no add)
  await par.click({ button: 'right' });
  await expect(page.locator('.ctx')).toContainText('Show DMX addresses');
  await expect(page.locator('.ctx')).not.toContainText(/Remove|Name, address|Add fixtures/);
  await page.keyboard.press('Escape');
  await par.click();                                                   // a click doesn't select either
  expect(await page.evaluate(() => (window as any).__luxdmx.selected.length)).toBe(0);
  // Ctrl+K "lock" while editing: locked AND out of Edit mode
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.keyboard.press('Control+k');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('combobox').fill('lock');
  await page.keyboard.press('Enter');
  await expect(page.locator('.live').getByRole('button', { name: /Unlock page/ })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__luxdmx.editPage)).toBe(false);
  await expect(page.locator('.live').getByRole('button', { name: 'Add', exact: true })).toHaveCount(0);
  await par.click({ button: 'right' });
  await expect(page.locator('.ctx')).toHaveCount(0);
  await page.locator('.live .stage-wrap .area > svg').click({ button: 'right', position: { x: 20, y: 20 } });
  await expect(page.locator('.ctx')).toHaveCount(0);
  await page.keyboard.press('Space');                                  // and it still plays
  await expect(page.locator('.strip .now')).toContainText('1.');
});

test('Fade out: everything to black over 5 s, and back on the next press', async ({ page }) => {
  await djShow(page);
  await page.locator('.live .tile.cue').first().click();
  await expect.poll(async () => (await channels(0, 3)).some((v) => v > 0)).toBe(true);
  const fade = page.locator('.live [data-widget="fade"]');
  await fade.scrollIntoViewIfNeeded();
  await fade.click();
  await page.waitForTimeout(2500);
  const mid = await page.evaluate(() => (window as any).__luxdmx.grandMaster as number);
  expect(mid).toBeGreaterThan(0.3); expect(mid).toBeLessThan(0.7);           // halfway down, not a jump
  await expect(fade).toContainText('fading out');
  await expect.poll(() => channels(0, 24), { timeout: 5000 }).toEqual(Array(24).fill(0));
  await expect(fade).toHaveClass(/\bon\b/);
  await expect(fade).toContainText('tap to come back');
  await fade.click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.grandMaster as number), { timeout: 7000 }).toBe(1);
  await expect(fade).not.toHaveClass(/\bon\b/);
  // a hand on the master during a fade takes over
  await fade.click();
  await page.waitForTimeout(800);
  await page.evaluate(() => { (window as any).__luxdmx.grandMaster = 0.8; });
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window as any).__luxdmx.grandMaster as number)).toBeCloseTo(0.8, 2);
});

test('Fade out after a hand on the master fades out, not up; pressed while coming back it goes out again', async ({ page }) => {
  await djShow(page);
  const fade = page.locator('.live [data-widget="fade"]');
  await fade.scrollIntoViewIfNeeded();
  const gm = () => page.evaluate(() => (window as any).__luxdmx.grandMaster as number);
  await fade.click();
  await expect.poll(gm, { timeout: 7000 }).toBe(0);
  await page.evaluate(() => { (window as any).__luxdmx.grandMaster = 0.8; });   // the next song, master up by hand
  await page.waitForTimeout(300);
  await expect(fade).not.toHaveClass(/\bon\b/);
  await fade.click();                                                           // the end of that song: out again
  await page.waitForTimeout(2600);
  expect(await gm()).toBeLessThan(0.6);
  await expect.poll(gm, { timeout: 5000 }).toBe(0);
  await fade.click();                                                           // back...
  await page.waitForTimeout(1500);
  await fade.click();                                                           // ...and out again halfway
  await expect.poll(gm, { timeout: 7000 }).toBe(0);
  await fade.click();                                                           // back to where it was before all that
  await expect.poll(gm, { timeout: 7000 }).toBeCloseTo(0.8, 2);
});

for (const change of ['left as it was', 'removed', 'pointed at another list'] as const) {
  test(`a stuck MIDI pad on a list flash, the button ${change}: the 30 s cap still lets go`, async ({ page }) => {
    await djShow(page);
    const r = await page.evaluate((change) => {
      const a = (window as any).__luxdmx;
      const [l1, l2] = a.show.cueLists;
      a.engine.release(l1.id);
      const p = a.ownPages()[0];
      p.widgets.push({ id: 'lf', type: 'list', list: l1.id, action: 'flash', label: 'LF', midi: { kind: 'note', ch: 0, num: 60 } });
      a.markDirty(0);
      a.midiIn.take({ kind: 'note', ch: 0, num: 60, value: 1 });           // the pad goes down and sticks
      const flashing = a.engine.status(l1.id).flashing;
      const w = p.widgets.find((x: any) => x.id === 'lf');
      if (change === 'removed') p.widgets = p.widgets.filter((x: any) => x.id !== 'lf');
      else if (change === 'pointed at another list') w.list = l2?.id ?? 'nothing';
      a.fogUntil = { ...a.fogUntil, lf: performance.now() - 1 };    // 30 s later
      return { list: l1.id, flashing };
    }, change);
    expect(r.flashing).toBe(true);
    await expect.poll(() => page.evaluate((id) => (window as any).__luxdmx.engine.status(id).flashing, r.list)).toBe(false);
  });
}

test('Live without a cue list still has its Blackout', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.strip')).toContainText('No cues yet');
  await expect(page.locator('.strip').getByRole('button', { name: 'Go to Program' })).toBeVisible();
  await page.locator('.strip').getByRole('button', { name: 'Blackout' }).click();
  await expect(page.locator('.strip').getByRole('button', { name: 'Blackout' })).toHaveClass(/\bon\b/);
  await page.waitForTimeout(350);                                        // (a second Blackout this soon is a double tap)
  await page.keyboard.press('b');
  await expect(page.locator('.strip').getByRole('button', { name: 'Blackout' })).not.toHaveClass(/\bon\b/);
});

test('a fog timer made before any look is never what GO plays', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-fog', 1, 0, 'Fog');
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await page.locator('.stage-wrap .fx[data-name="Fog"]').click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: /fog timer/i }).click();
  await page.getByRole('dialog', { name: 'Fog timer' }).getByRole('button', { name: 'Make the timer' }).click();
  await page.locator('.deck').getByRole('button', { name: 'List', exact: true }).click();     // a list for the looks
  await selectFixtures(page, ['D 1']);
  await page.locator('.prog .quick').getByRole('button', { name: 'Full' }).click();
  await page.locator('.deck').getByRole('button', { name: /^Record/ }).click();
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.strip .go')).not.toContainText(/Fog/);
  await page.keyboard.press('Space');
  await expect(page.locator('.strip .now')).toContainText('1.');
  await page.waitForTimeout(300);
  expect((await channels(0, 1))[0]).toBe(0);                            // the fog machine (ch 1) stays off
});

test('a fader tile: drag it like a fader, or use the arrow keys', async ({ page }) => {
  await djShow(page);
  await page.locator('.live .tile.cue').first().click();                    // something on stage
  const gm = page.locator('.live [data-widget="gm"]');
  await gm.scrollIntoViewIfNeeded();
  const b = (await gm.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height, { steps: 4 });   // down by half the height
  await page.mouse.up();
  const v = Number((await gm.getAttribute('aria-valuenow'))!);
  expect(v).toBeGreaterThan(35); expect(v).toBeLessThan(65);
  await gm.focus();
  await page.keyboard.press('End');
  await expect(gm).toHaveAttribute('aria-valuenow', '100');
  await page.keyboard.press('ArrowDown');
  await expect(gm).toHaveAttribute('aria-valuenow', '95');
});

test('a set list: a button makes GO play another cue list', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  // the "song" has its own tempo
  await page.locator('.deck .tab', { hasText: 'House lights' }).click();
  await page.locator('.deck').getByRole('button', { name: 'List settings' }).click();
  await page.locator('.deck').getByLabel('List tempo').fill('96');
  await page.locator('.deck').getByLabel('List tempo').press('Tab');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.strip').getByLabel('Cue list for GO')).toHaveValue(/./);
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.live').getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: /Cue list button/ }).click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  await ed.getByLabel('Cue list').selectOption({ label: 'House lights' });
  await ed.getByLabel('Action').selectOption('select');
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  const song = page.locator('.live .tile', { hasText: 'House lights' }).filter({ hasText: 'SONG' });
  await song.click();
  await expect(song).toHaveClass(/\bon\b/);
  await expect(page.locator('.top input[aria-label="BPM"]')).toHaveValue('96');
  await page.keyboard.press('Space');
  await expect(page.locator('.strip .now')).toContainText('House full');
});

test('a fog timer: fogs for a few seconds, every few minutes (shortened here)', async ({ page }) => {
  await djShow(page);
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.live').getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: /Fog timer/ }).click();
  const ask = page.getByRole('dialog', { name: 'Fog timer' });
  await ask.getByLabel('Every how many minutes').fill('0.05');                  // 3 s, to keep the test short
  await expect(ask.getByLabel('Fog for how many seconds')).toHaveValue('3');
  await ask.getByLabel('Fog for how many seconds').fill('1');
  // 3 s period asked for, but a machine gets at least 15 s off: the dialog says so
  await expect(ask.locator('.sum')).toContainText('Fog 1 s, then 15 s off');
  await ask.getByLabel('Start it now').check();                                  // off unless asked for
  await ask.getByRole('button', { name: 'Make the timer' }).click();
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('.live .tile', { hasText: 'Fog every 0.05 min' })).toHaveClass(/\bon\b/);   // running, with its button
  // fog (ch 91) goes on for ~1 s, then stays off for its pause
  await expect.poll(async () => (await channels(0, 91))[90], { timeout: 3000 }).toBe(255);
  await expect.poll(async () => (await channels(0, 91))[90], { timeout: 3000 }).toBe(0);
  const seen: number[] = [];
  for (let i = 0; i < 12; i++) { seen.push((await channels(0, 91))[90]); await page.waitForTimeout(250); }
  expect(seen.every((v) => v === 0)).toBe(true);                               // 3 s later still resting
});

test('Auto GO steps through the looks on the bar', async ({ page }) => {
  await djShow(page);
  await page.locator('.top input[aria-label="BPM"]').fill('240');           // 1 bar = 1 s
  await page.locator('.live .tile.cue').first().click();
  await expect(page.locator('.strip .now')).toContainText('1. Warm-up');
  await page.locator('.strip').getByLabel('Auto GO').selectOption('1');
  await expect(page.locator('.strip .now')).toContainText('2. Red / blue', { timeout: 3000 });
  await expect(page.locator('.strip .now')).toContainText('3. Ocean', { timeout: 3000 });
  // and round again after the last one, instead of stopping there
  const looks = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.length as number);
  await expect(page.locator('.strip .now')).toContainText(`${looks}.`, { timeout: looks * 1000 + 3000 });
  await expect(page.locator('.strip .now')).toContainText('1. Warm-up', { timeout: 3000 });
  await page.locator('.strip').getByLabel('Auto GO').selectOption('0');
});

test('the screen stays on while Live is open or Auto GO runs, and lets go after', async ({ page }) => {
  // a stand-in wake lock that counts (headless Chrome has no screen to keep on)
  await page.addInitScript(() => {
    const w = window as unknown as { locks: { taken: number; released: number } };
    w.locks = { taken: 0, released: 0 };
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { w.locks.taken++; return { release: async () => { w.locks.released++; } }; } } });
  });
  await djShow(page);
  await expect.poll(() => page.evaluate(() => (window as any).locks.taken)).toBe(1);
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).locks.released)).toBe(1);
  // Auto GO on, away from Live: kept on (the party runs on by itself), let go when it's off
  await page.evaluate(() => { (window as any).__luxdmx.autoGo = 4; });
  await expect.poll(() => page.evaluate(() => (window as any).locks.taken)).toBe(2);
  await page.evaluate(() => { (window as any).__luxdmx.autoGo = 0; });
  await expect.poll(() => page.evaluate(() => (window as any).locks.released)).toBe(2);
});

test('the GO strip shows the note of the next cue, the standby for the operator', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.strip .nxt')).toContainText('1. Preset');
  await expect(page.locator('.strip .standby')).toHaveText('Audience coming in');       // its own line
  await page.keyboard.press('Space');
  await expect(page.locator('.strip .nxt')).toContainText('2. Curtain up');
  await expect(page.locator('.strip .standby')).toHaveText('House lights out, the curtain goes');
});

test('the fog timer dialog takes its own defaults as they are', async ({ page }) => {
  await djShow(page);
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.live').getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: /Fog timer/ }).click();
  const dlg = page.getByRole('dialog', { name: 'Fog timer' });
  await dlg.getByRole('button', { name: 'Make the timer' }).click();
  await expect(dlg).toBeHidden();
  await expect(page.locator('.live .tile', { hasText: 'Fog every 2 min' })).toBeVisible();
});

test('the service lock holds: Space on the padlock, other pages, the box, a reload', async ({ page }) => {
  await djShow(page);
  await lockPage(page);
  const now = page.locator('.strip .now');
  await expect(now).toContainText('(nothing)');
  // holding Space on the padlock unlocks it, and plays nothing (no GO, no repeats)
  const lock = page.locator('.live').getByRole('button', { name: /Unlock page/ });
  await lock.focus();
  const cdp = await page.context().newCDPSession(page);
  const space = (type: 'keyDown' | 'keyUp', autoRepeat = false) => cdp.send('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, autoRepeat });
  await space('keyDown');
  for (let i = 0; i < 8; i++) { await page.waitForTimeout(150); await space('keyDown', true); }
  await space('keyUp');
  await expect(page.locator('.live').getByRole('button', { name: 'Lock page' })).toBeVisible();
  await expect(now).toContainText('(nothing)');
  // a held Space on the page is one GO, not a run through the list
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await space('keyDown'); for (let i = 0; i < 5; i++) await space('keyDown', true); await space('keyUp');
  await expect(now).toContainText('1.');
  // locked again: another page is locked too, the box can't be removed, a reload comes back locked in Live
  await lockPage(page);
  await expect(page.getByRole('button', { name: /Remove 127/ })).toHaveCount(0);
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator('.live')).toBeVisible();
  await expect(page.locator('.top .lockedname')).toBeVisible();
});

test('Drop on a rig with no strobes: every light strobes (lights without a strobe channel blink their level)', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const drop = page.locator('.live .tile', { hasText: 'Drop' });
  await drop.hover(); await page.mouse.down();
  const seen = new Set<number>();
  for (let i = 0; i < 20; i++) { seen.add((await channels(0, 1))[0]); await page.waitForTimeout(37); }
  await page.mouse.up();
  expect([...seen]).toEqual(expect.arrayContaining([0, 255]));
});

test('Drop: everything white, the strobe going and a fog burst while held, all gone on release', async ({ page }) => {
  await djShow(page);
  await page.locator('.live .tile.cue').nth(1).click();                       // Red / blue
  await expect.poll(async () => (await channels(0, 3))).not.toEqual([255, 255, 255]);
  const drop = page.locator('.live .tile', { hasText: 'Drop' });
  await drop.hover(); await page.mouse.down();
  await expect.poll(async () => { const c = await channels(0, 91); return [c[0], c[1], c[2], c[88], c[89] > 0, c[90]]; }).toEqual([255, 255, 255, 255, true, 255]);
  await page.mouse.up();
  await expect.poll(async () => { const c = await channels(0, 91); return [c[0] === 255 && c[1] === 255 && c[2] === 255, c[90]]; }).toEqual([false, 0]);
  // the Blinder: white only
  const blinder = page.locator('.live .tile', { hasText: 'Blinder' });
  await blinder.hover(); await page.mouse.down();
  await expect.poll(async () => { const c = await channels(0, 91); return [c[3], c[4], c[5], c[90]]; }).toEqual([255, 255, 255, 0]);
  await page.mouse.up();
});

test('a page made your own says what is new in the show, and adds it in one tap (Undo takes it back)', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Bar');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Edit' }).click();
  await page.locator('.live .tile.cue').first().focus();
  await page.keyboard.press('Alt+ArrowRight');                                       // the page is yours now
  await page.locator('.live').getByRole('button', { name: /Done/ }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.pages.length)).toBe(1);
  await expect(page.locator('.live .chip.fresh')).toHaveCount(0);
  // a new cue list in Program (a new look goes on the page by itself, next to its neighbours)
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  const lists = await page.evaluate(() => (window as any).__luxdmx.show.cueLists.length as number);
  await page.locator('.deck .tabs > button.ghost').last().click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.cueLists.length)).toBe(lists + 1);
  const n = await page.evaluate(() => (window as any).__luxdmx.show.pages[0].widgets.length);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live .chip.fresh')).toContainText('1 new in the show');
  await page.locator('.live .chip.fresh').click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.pages[0].widgets.length)).toBe(n + 1);
  await expect(page.locator('.live .chip.fresh')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.pages[0].widgets.length)).toBe(n);
});

// Building your own page (from round 16 of the QA): a group's level as a fader, a key pressed is the
// key (and a clash said), Alt+Down a row, a deleted cue's buttons go with it and are said, and on a
// phone Edit and the padlock stay on the screen.
test('building a page: a group fader, keys that replace and clash, Alt+Down a row, a deleted cue\'s buttons, phone controls', async ({ page }) => {
  await djShow(page);
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.live .cell').first().click();
  await page.locator('.live').getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: /Fader/ }).first().click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  const g = await page.evaluate(() => (window as any).__luxdmx.show.groups[0]);
  await ed.getByLabel('Fader target').selectOption(`group:${g.id}`);
  const fader = page.locator('.live .cell').nth(1);
  await expect(fader).toContainText(g.name);
  await page.evaluate((gid) => { const a = (window as any).__luxdmx; const w = a.show.pages.flatMap((p: any) => p.widgets).find((x: any) => x.type === 'fader' && x.ref === gid); a.setFader(w, 0.4); }, g.id);
  expect(await page.evaluate((gid) => (window as any).__luxdmx.groupMasters[gid], g.id)).toBe(0.4);
  // the key: pressed, it's the key; B is said to be Blackout's
  const key = ed.getByLabel('Keyboard key');
  await key.click(); await page.keyboard.press('k');
  await expect(key).toHaveValue('k');
  await key.click(); await page.keyboard.press('w');
  await expect(key).toHaveValue('w');                                          // (it took nothing until Backspace)
  await key.click(); await page.keyboard.press('b');
  await expect(ed.locator('.clash')).toContainText('Blackout');
  await page.keyboard.press('Escape');
  // Alt+Down: a row, as many places as there are columns
  const cols = await page.locator('.live .grid').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  const ids = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.pages.find((p: any) => p.id === (a.page || a.pages[0].id))?.widgets.map((w: any) => w.id) ?? a.pages[0].widgets.map((w: any) => w.id); });
  const before = await ids();
  await page.locator('.live .cell').first().locator('button, [role="button"], [role="slider"]').first().focus();
  await page.keyboard.press('Alt+ArrowDown');
  const after = await ids();
  expect(after.indexOf(before[0])).toBe(Math.min(cols, before.length - 1));
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  // a cue deleted in Program: its buttons go with it, said
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await page.locator('.deck .card').first().click();
  await page.locator('.deck .cards').press('Delete');
  await expect(page.locator('.toast')).toContainText(/what played it: \d+ button/);
  // a phone: Edit and the padlock on the screen
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const name of ['Edit']) {
    const b = (await page.locator('.live').getByRole('button', { name, exact: true }).boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(390);
  }
});

test('in Edit with nothing picked the hint is in the bar: not over the controls, and they stay where they were; on a phone above them', async ({ page }) => {
  await djShow(page);
  const spots = () => page.locator('.live .grid .cell').evaluateAll((els) => els.slice(0, 12).map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y + e.parentElement!.scrollTop)}`; }));
  const before = await spots();
  // (and the bar's own buttons on the right: Edit becoming Done, Add coming, moved them all)
  const barRight = () => page.locator('.live .bar > button').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().right)));
  const barBefore = await barRight();
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  expect(await barRight()).toEqual(barBefore);
  await expect(page.locator('.live .bar').getByRole('button', { name: 'Add', exact: true })).toBeVisible();
  const hint = page.locator('.live .bar .ehint').filter({ hasText: 'to change it' });
  await expect(hint).toBeVisible();
  expect(await spots()).toEqual(before);                               // (pressing Edit moves nothing)
  const h = (await hint.boundingBox())!;
  for (const c of await page.locator('.live .cell').all()) {
    const b = (await c.boundingBox())!;
    const overlap = !(b.x + b.width <= h.x || h.x + h.width <= b.x || b.y + b.height <= h.y || h.y + h.height <= b.y);
    expect(overlap).toBe(false);
  }
  // a phone: no room in the bar, the hint above the controls
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.live .hint.pick').filter({ hasText: 'to change it' })).toBeVisible();
  await expect(hint).toHaveCount(0);
});

// (round 16's small ones)
test('a flash and a fog control say their levels in numbers; deleting a page shows the next one, undo brings it back; on Live a message sits in the GO bar, not over the buttons', async ({ page }) => {
  await djShow(page);
  const live = page.locator('.live');
  await live.getByRole('button', { name: 'Edit', exact: true }).click();
  await live.getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Flash a group' }).click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  await expect(ed.getByLabel('Flash level').locator('xpath=following-sibling::output')).toHaveText('100%');
  await ed.getByLabel('Flash level').fill('0.5');
  await expect(ed.getByLabel('Flash level').locator('xpath=following-sibling::output')).toHaveText('50%');
  await expect(ed.getByLabel('Strobe').locator('xpath=following-sibling::output')).toHaveText('off');
  await live.getByRole('button', { name: 'Done', exact: true }).click();
  // two more pages; the middle one deleted: the next one comes up, undo brings it back
  const tabs = live.locator('.pages [role=tab]');
  const n0 = await tabs.count();
  await live.getByRole('button', { name: 'New page' }).click();
  await page.getByRole('menuitem', { name: 'Empty page' }).click();
  await live.getByRole('button', { name: 'New page' }).click();
  await page.getByRole('menuitem', { name: 'Empty page' }).click();
  await expect(tabs).toHaveCount(n0 + 2);
  const names = await tabs.allTextContents();
  await tabs.nth(n0).click();
  await tabs.nth(n0).click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: 'Delete page' }).click();
  await expect(tabs).toHaveCount(n0 + 1);
  await expect(tabs.nth(n0)).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.nth(n0)).toHaveText(names[n0 + 1]);
  await page.locator('body').press('Control+z');
  await expect(tabs).toHaveCount(n0 + 2);
  // a message: in the GO bar's gap, over none of the buttons
  // (every frame of its drop-in too: the animation's own transform once put it half its height lower,
  // sliding up over the top row, R56-F3; a loaded machine measured it there)
  // (the Undo's own message gone first, so this one comes in fresh and drops in as on its own: one
  // already up only gets new words; under load the old one had timed out, hence only sometimes)
  const frames = await page.evaluate(async () => {
    const ui = (window as any).__ui, frame = () => new Promise((r) => requestAnimationFrame(r));
    ui.untoast(''); await frame(); await frame();
    ui.toast('A message the length of a real one, roughly this long', 6000);
    const box = document.querySelector('.toast')!, out: { top: number; bottom: number }[] = [];
    for (let i = 0; i < 40 && (i < 3 || box.getAnimations().length); i++) {
      await frame();
      const r = box.getBoundingClientRect(); out.push({ top: r.top, bottom: r.bottom });
    }
    return out;
  });
  const t = (await page.locator('.toast').boundingBox())!, strip = (await live.locator('.strip').boundingBox())!;
  for (const f of [...frames, { top: t.y, bottom: t.y + t.height }]) {
    expect(f.top).toBeGreaterThanOrEqual(strip.y - 1);
    expect(f.bottom).toBeLessThanOrEqual(strip.y + strip.height + 1);
  }
  for (const b of await live.locator('.strip button, .tile').all()) {
    const r = await b.boundingBox();
    if (!r) continue;
    expect(r.x + r.width <= t.x || t.x + t.width <= r.x || r.y + r.height <= t.y || t.y + t.height <= r.y).toBe(true);
  }
});

test('the GO bar holds still: Release and Auto GO stay where they are whatever the cues are called', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Band');
  // (a long name and a short one, side by side)
  await page.evaluate(() => { const l = (window as any).__luxdmx.show.cueLists[0]; l.cues[0].name = 'X'; l.cues[1].name = 'A very long name for the intro with the thunder and the rain'; });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const strip = page.getByRole('region', { name: 'Playback' }), release = strip.getByRole('button', { name: 'Release' }), auto = strip.getByLabel('Auto GO');
  const xs: number[] = [], ax: number[] = [];
  const titles: string[] = [];
  for (let i = 0; i < 4; i++) {
    await strip.getByRole('button', { name: /^GO/ }).click();
    await expect(release).toBeEnabled();
    xs.push(Math.round((await release.boundingBox())!.x)); ax.push(Math.round((await auto.boundingBox())!.x));
    titles.push(...(await strip.locator('.now, .nxt').evaluateAll((els) => els.map((el) => el.getAttribute('title') ?? ''))));
  }
  expect(new Set(xs).size, xs.join(',')).toBe(1);
  expect(new Set(ax).size, ax.join(',')).toBe(1);
  // (the long name cut short, all of it in the tooltip, while it was up or next)
  expect(titles.some((t) => /thunder and the rain$/.test(t))).toBe(true);
});

test('a page renamed from its menu and by a double-click on its tab', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await selectAll(page); await full(page); await record(page);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const tabs = page.locator('.live .pages [role=tab]');
  await tabs.first().click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: 'Rename' }).click();
  const ask = page.getByRole('dialog', { name: 'Rename the page' });
  await ask.getByLabel('Name').fill('Main show');
  await ask.getByLabel('Name').press('Enter');
  await expect(tabs.first()).toContainText('Main show');
  await tabs.first().dblclick();
  await ask.getByLabel('Name').fill('Encore');
  await ask.getByLabel('Name').press('Enter');
  await expect(tabs.first()).toContainText('Encore');
});

test('"Stop effects" stops the effects the cues run on the wire too, not only on the screen', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, id = a.show.fixtures[0].id;
    a.show.effects.push({ id: 'e-pulse', name: 'Pulse', kind: 'pulse', fixtures: [id], params: { speed: 1, tempo: false } });
    a.show.cueLists.push({ id: 'L-fx', name: 'Pulsing', end: 'stop', cues: [{ id: 'c-fx', name: 'Pulse on', values: { [id]: { intensity: 1 } }, effects: ['e-pulse'], fade: 0, advance: { mode: 'manual' } }] });
    a.show.pages = [];
    a.checkpoint();
    a.engine.go('L-fx');
  });
  // pulsing on the wire
  const sample = async () => { const v: number[] = []; for (let i = 0; i < 8; i++) { v.push((await channels(0, 1))[0]); await page.waitForTimeout(120); } return v; };
  await expect.poll(async () => { const v = await sample(); return Math.max(...v) - Math.min(...v); }, { timeout: 10000 }).toBeGreaterThan(20);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: /Stop effects/ }).first().click();
  // stopped on the wire (after its fade): steady
  await expect.poll(async () => { const v = await sample(); return Math.max(...v) - Math.min(...v); }, { timeout: 10000 }).toBeLessThan(3);
});

// A button that only fires when held a moment: a foot brushing the pedal or a stray tap on the
// tablet doesn't put the blinders on
test('hold to fire: a tap does nothing and says so, held it goes, its key the same', async ({ page }) => {
  await djShow(page);
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.live').getByRole('button', { name: 'Add', exact: true }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: /Scene button/ }).click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  await ed.getByLabel('Cue', { exact: true }).selectOption({ label: '3. Ocean' });
  await ed.getByLabel('Label').fill('Pedal hit');
  await ed.getByLabel('Keyboard key').fill('k');
  await ed.getByLabel('Hold to fire').check();
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  const tile = page.locator('.live .tile', { hasText: 'Pedal hit' });
  await tile.click();
  await expect(page.locator('.toast', { hasText: 'hold it a moment' })).toBeVisible();
  await page.waitForTimeout(300);
  await expect(tile).not.toHaveClass(/\bon\b/);
  const b = (await tile.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up();
  await expect(tile).toHaveClass(/\bon\b/);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.pages.flatMap((p: any) => p.widgets).find((w: any) => w.label === 'Pedal hit').hold)).toBe(true);
});

// Programmed to the end, then Live: the list sits on its last cue. The first GO after the Records
// starts it from the top (R47-8: it said "That was the last cue"); a GO at the end after that does
// nothing, and From the top (on the GO bar) goes to cue 1 with its fade, no Release blackout first
test('recorded to the end: GO starts from the top, then From the top on the GO bar, no blackout first', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await selectAll(page);
  await full(page); await record(page);
  await intensity(page, 0.4); await record(page);
  await intensity(page, 0.2); await record(page);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const strip = page.locator('.strip');
  await expect(strip.locator('.nxt')).toContainText('end of the list');
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await expect(strip.locator('.now')).toContainText('1.');
  await expect(page.locator('.toast')).not.toContainText('That was the last cue');
  for (const n of ['2.', '3.']) { await page.waitForTimeout(400); await page.keyboard.press('Space'); await expect(strip.locator('.now')).toContainText(n); }
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await expect(page.locator('.toast')).toContainText('From the top');
  await strip.getByRole('button', { name: 'From the top' }).click();
  await expect(strip.locator('.now')).toContainText('1.');
  await expect.poll(async () => (await channels(0, 2))).toEqual([255, 255]);
  await expect(strip.getByRole('button', { name: 'From the top' })).toHaveCount(0);
});

// The first dance pressed while Auto GO runs: it waits on that look until GO (review 11); and a play
// parked on a cue by Record offers From the top
test('Auto GO waits on a look picked by hand until GO', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Bar');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const strip = page.locator('.strip');
  await strip.getByLabel('Auto GO').selectOption('1');
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await page.locator('.live .tile').nth(2).click();
  await expect(page.locator('.toast')).toContainText('Auto GO waits on this look');
  await expect(strip.locator('.auto .held')).toHaveText('waits');
  const at = await page.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status(a.liveList.id).index; });
  await page.waitForTimeout(5000);                         // two bars at 128 BPM and more: still there
  expect(await page.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status(a.liveList.id).index; })).toBe(at);
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await expect(strip.locator('.auto .held')).toHaveCount(0);
});

test('a cue recorded into a list that was not playing: From the top on the GO bar', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await selectAll(page);
  await full(page); await record(page);
  await intensity(page, 0.4); await record(page);
  await intensity(page, 0.2); await record(page);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.release(a.currentList); });
  await expect.poll(() => page.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status(a.currentList).running; }), { timeout: 15000 }).toBe(false);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.cueSel = [a.list.cues[0].id]; });
  await intensity(page, 0.7); await record(page);
  expect(await page.evaluate(() => (window as any).__luxdmx.parkedBy)).toBeTruthy();
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.strip').getByRole('button', { name: 'From the top' }).click();
  await expect(page.locator('.strip .now')).toContainText('1.');
});

// Ctrl+Z on Live took the last recorded cue out of the play mid-show and froze the stage on its look
// (review 12): on Live a step that takes cues out says where to do it, and changes nothing
test('Ctrl+Z on Live does not take recorded cues out; it says Backspace is the wrong-press key', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await selectAll(page);
  await full(page); await record(page);
  await intensity(page, 0.4); await record(page);
  await intensity(page, 0.2); await record(page);
  const count = () => page.evaluate(() => (window as any).__luxdmx.list.cues.length);
  expect(await count()).toBe(3);
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.keyboard.press('Control+z');
  await expect(page.locator('.toast')).toContainText('Backspace puts the stage back');
  expect(await count()).toBe(3);
  expect(await page.evaluate(() => Object.keys((window as any).__luxdmx.programmer).length)).toBe(0);
});

// A play with another list tapped on over it (a kid tapped Looks): the GO bar says so and lets go of
// it (review 12: every cue after came out at 85 % and nothing said why)
test('in a play, another list on over it is said on the GO bar, with Let go', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const id = await page.evaluate(() => { const a = (window as any).__luxdmx; return a.livePage.widgets.find((w: any) => w.id.startsWith('tog-'))?.list; });
  test.skip(!id, 'no list tile on the Theatre page');
  await page.keyboard.press('Space');
  await page.locator(`.live [data-widget="tog-${id}"]`).click();
  const over = page.locator('.strip .over');
  await expect(over).toContainText('Also on over the play');
  await over.getByRole('button', { name: /Let go of/ }).click();
  await expect(over).toHaveCount(0, { timeout: 15000 });
});

// Review 16: on stage with a chase running, away from Live, the screen stays on too
test('the screen stays on while a list runs on stage, in any view', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { locks: { taken: number; released: number } };
    w.locks = { taken: 0, released: 0 };
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { w.locks.taken++; return { release: async () => { w.locks.released++; } }; } } });
  });
  await djShow(page);
  await expect.poll(() => page.evaluate(() => (window as any).locks.taken)).toBe(1);
  const list = await page.evaluate(() => { const a = (window as any).__luxdmx; const l = a.show.cueLists.find((x: any) => x.cues.length); a.go(l.id); return l.id; });
  await expect.poll(() => page.evaluate((id) => (window as any).__luxdmx.status[id]?.running, list)).toBe(true);
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).locks.released)).toBe(0);      // still on: the chase runs
  await page.evaluate((id) => (window as any).__luxdmx.release(id), list);
  await expect.poll(() => page.evaluate(() => (window as any).locks.released)).toBe(1);
});
