// What mustn't go wrong while the lights are playing: another show asks first, a finger that slides
// keeps the Blinder, the keyboard works on after Auto GO, Release stays released, and Ctrl+Z never
// takes the box away.
import { test, expect, fresh, openConnected, patch, channels, selectAll, full, swatch, record, startTemplate, boxReady, cues, jumpTo, newList } from './helpers';

const strip = '.live .strip';

test('another show while this one lights the stage: asked; blind, the lights stay as they are; Cancel changes nothing', async ({ page }) => {
  test.setTimeout(120_000);
  await openConnected(page);
  await patch(page, 'gen-rgb', 2, 0, 'P');
  await selectAll(page); await full(page); await swatch(page, 'Red'); await record(page);
  await expect.poll(() => channels(0, 3)).toEqual([255, 0, 0]);
  const name = () => page.evaluate(() => (window as any).__luxdmx.show.meta.name), was = await name();
  const ask = page.getByRole('dialog', { name: 'This show is on stage' });
  await startTemplate(page, 'Bar', false);
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  expect(await name()).toBe(was);
  await page.getByRole('button', { name: 'Start Bar' }).click();
  await ask.getByRole('button', { name: 'Open it blind' }).click();
  await expect.poll(name).toBe('Bar');
  await page.waitForTimeout(600);
  expect(await channels(0, 3)).toEqual([255, 0, 0]);
  expect(await page.evaluate(() => (window as any).__luxdmx.output)).toBe('blind');
});

test('Ctrl+Z after adding the box and playing: the box stays connected and goes on getting the show', async ({ page }) => {
  await openConnected(page);
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
  await expect(boxReady(page)).toBeVisible();
  expect(await page.evaluate(() => (window as any).__luxdmx.bridges.map((b: any) => b.state))).toEqual(['ready']);
});

test.describe('with a finger', () => {
  test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });
  test('the Blinder stays on while the finger slides; it goes off as the finger lifts', async ({ page }) => {
    await openConnected(page);
    await patch(page, 'gen-dimmer', 2, 0, 'D');
    await page.getByRole('tab', { name: 'Live' }).click();
    const tile = page.locator('.live [data-widget="blinder"] .tile, .live .tile[data-widget="blinder"]').first();
    await tile.scrollIntoViewIfNeeded();
    const b = (await tile.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, px?: number, py?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: px === undefined ? [] : [{ x: px, y: py }] } as never);
    await touch('touchStart', x, y);
    await expect.poll(() => channels(0, 2)).toEqual([255, 255]);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', x + i * 2, y - i * 5); await page.waitForTimeout(30); }
    await page.waitForTimeout(400);
    expect(await channels(0, 2)).toEqual([255, 255]);
    await touch('touchEnd');
    await expect.poll(() => channels(0, 2)).toEqual([0, 0]);
  });
});

test('Auto GO picked: the look keys, Space and B go on working; Release stays released and has a way back', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 1, 0, 'P');
  await selectAll(page); await full(page); await swatch(page, 'Red'); await record(page);
  await selectAll(page); await swatch(page, 'Blue'); await record(page);
  await page.evaluate(() => { const a = (window as any).__luxdmx; for (const l of a.show.cueLists) { l.releaseTime = 0.2; for (const c of l.cues) c.fade = 0; } a.show.settings.bpm = 240; });
  await page.getByRole('tab', { name: 'Live' }).click();
  const auto = page.locator(strip).getByLabel('Auto GO', { exact: true });
  await auto.click(); await auto.selectOption('1');
  await expect(auto).not.toBeFocused();
  await page.locator(strip).getByRole('button', { name: 'Release' }).click();
  await expect(auto).toHaveValue('0');
  await page.waitForTimeout(2500);                                           // (two bars and more)
  expect(await channels(0, 3)).toEqual([0, 0, 0]);
  await page.getByRole('button', { name: /^Back to / }).click();
  await expect.poll(async () => (await channels(0, 3)).some((v) => v === 255)).toBe(true);
  await auto.click(); await auto.selectOption('32'); await auto.focus();
  await page.keyboard.press('b');                                            // (even with the list focused)
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 0]);
});

test('Edit off stage: a look changed while another plays; the lights stay until it is saved, and then too', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 1, 0, 'P');
  await selectAll(page); await full(page); await swatch(page, 'Red'); await record(page);
  await selectAll(page); await swatch(page, 'Blue'); await record(page);
  await page.evaluate(() => { for (const l of (window as any).__luxdmx.show.cueLists) for (const c of l.cues) c.fade = 0; });
  await jumpTo(page, 0);
  await expect.poll(() => channels(0, 3)).toEqual([255, 0, 0]);
  await cues(page).nth(1).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Edit off stage' }).click();
  const bar = page.getByRole('region', { name: 'Editing off stage' });
  await expect(bar).toContainText('the lights don\'t: they go on with');
  await selectAll(page); await swatch(page, 'Green');
  const seen = () => page.evaluate(() => { const a = (window as any).__luxdmx, c = a.stageNow[a.show.fixtures[0].id].color; return [c.r, c.g, c.b].map(Math.round); });
  await expect.poll(seen).toEqual([0, 1, 0]);
  await page.waitForTimeout(400);
  expect(await channels(0, 3)).toEqual([255, 0, 0]);
  // a reload in the middle of it: the edit is still there, the stage still plays the other look
  await page.waitForTimeout(600);                                            // (kept every 400 ms)
  await page.reload();
  await expect(bar).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Still changing .* off stage/)).toBeVisible();
  await expect.poll(seen).toEqual([0, 1, 0]);
  expect(await channels(0, 3)).toEqual([255, 0, 0]);
  // left, and back again by the message
  await bar.getByRole('button', { name: 'Leave' }).click();
  await expect(bar).toBeHidden(); await expect.poll(seen).toEqual([1, 0, 0]);
  await page.getByRole('button', { name: 'Go on editing' }).click();
  await expect.poll(seen).toEqual([0, 1, 0]);
  await bar.getByRole('button', { name: 'Save it' }).click();
  await expect(bar).toBeHidden();
  await page.waitForTimeout(400);
  expect(await channels(0, 3)).toEqual([255, 0, 0]);
  await jumpTo(page, 1);
  await expect.poll(() => channels(0, 3)).toEqual([0, 255, 0]);
});

test('a light breaks: another one in its place gets a free address and plays the look, the others stay where they are', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 3, 0, 'P');                                  // (at 1, 4 and 7)
  await selectAll(page); await full(page); await swatch(page, 'Red'); await record(page);
  await expect.poll(() => channels(0, 9)).toEqual([255, 0, 0, 255, 0, 0, 255, 0, 0]);
  await page.locator('.side .row', { hasText: 'P 2' }).or(page.locator('.side [data-id]', { hasText: 'P 2' })).first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'P 2 broken? Another light in its place…' }).click();
  const d = page.getByRole('dialog', { name: /^Another light for/ });
  await expect(d).toContainText('The same address as before');
  await d.getByLabel('The new light', { exact: true }).selectOption('gen-drgb');             // dimmer, red, green, blue
  await expect(d.getByLabel('Address of the new light')).toHaveValue('10');
  await expect(d).toContainText('at 4 it would run into P 3');
  await d.getByRole('button', { name: 'Put it in its place' }).click();
  await expect(d).toContainText('address 10');
  await expect.poll(() => channels(0, 13)).toEqual([255, 0, 0, 0, 0, 0, 255, 0, 0, 255, 255, 0, 0]);
  await d.getByRole('button', { name: 'Does it light up? Full white' }).click();
  await expect.poll(() => channels(0, 13)).toEqual([255, 0, 0, 0, 0, 0, 255, 0, 0, 255, 255, 255, 255]);
  await d.getByRole('button', { name: 'Done' }).click();
  await expect.poll(() => channels(0, 13)).toEqual([255, 0, 0, 0, 0, 0, 255, 0, 0, 255, 255, 0, 0]);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => [f.name, f.address]))).toEqual([['P 1', 1], ['P 2', 10], ['P 3', 7]]);
  // one step to undo
  await page.locator('.side .tabs').getByRole('tab', { name: 'Fixtures' }).click();
  await page.keyboard.press('Control+z');
  await expect.poll(() => channels(0, 9)).toEqual([255, 0, 0, 255, 0, 0, 255, 0, 0]);
});

test('Auto GO goes only through the looks ticked for it; GO by hand plays them all', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 1, 0, 'P');
  for (const c of ['Red', 'Green', 'Blue']) { await selectAll(page); await full(page); await swatch(page, c); await record(page); }
  await page.evaluate(() => { const a = (window as any).__luxdmx; for (const l of a.show.cueLists) for (const c of l.cues) c.fade = 0; a.show.settings.bpm = 240; });
  await jumpTo(page, 0);
  await page.getByRole('tab', { name: 'Live' }).click();
  const s = page.locator(strip);
  await s.getByLabel('Auto GO', { exact: true }).selectOption('32');
  await s.getByRole('button', { name: 'Which looks it plays: 3 of 3' }).click();
  const d = page.getByRole('dialog', { name: 'Looks for Auto GO' });
  await d.getByRole('checkbox').nth(1).uncheck();
  await d.getByRole('button', { name: 'Done' }).click();
  await expect(s.getByRole('button', { name: 'Which looks it plays: 2 of 3' })).toBeVisible();
  // a bar is a second here: what goes out in six of them
  await s.getByLabel('Auto GO', { exact: true }).selectOption('1');
  const seen = new Set<string>();
  for (let i = 0; i < 30; i++) { seen.add((await channels(0, 3)).join()); await page.waitForTimeout(200); }
  expect([...seen].sort()).toEqual(['0,0,255', '255,0,0']);
  await s.getByLabel('Auto GO', { exact: true }).selectOption('0');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.jump(a.liveList.id, 0); });
  await s.getByRole('button', { name: /^GO/ }).click();
  await expect.poll(() => channels(0, 3)).toEqual([0, 255, 0]);
});

test('a wrong press on Live: Backspace brings the stage back as it was, for a look, Release and Blackout', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 1, 0, 'P');
  for (const c of ['Red', 'Green', 'Blue']) { await selectAll(page); await full(page); await swatch(page, c); await record(page); }
  await page.evaluate(() => { const a = (window as any).__luxdmx; for (const l of a.show.cueLists) for (const c of l.cues) c.fade = 0; });
  await jumpTo(page, 0);
  await page.getByRole('tab', { name: 'Live' }).click();
  await expect.poll(() => channels(0, 3)).toEqual([255, 0, 0]);
  const cuesBefore = await page.evaluate(() => JSON.stringify((window as any).__luxdmx.show.cueLists));
  await page.locator('.live .grid').getByRole('button', { name: /3\b.*|Blue/ }).last().click();
  await expect.poll(() => channels(0, 3)).not.toEqual([255, 0, 0]);
  await page.keyboard.press('Backspace');
  await expect.poll(() => channels(0, 3)).toEqual([255, 0, 0]);
  const s = page.locator(strip);
  await s.getByRole('button', { name: 'Release', exact: true }).click();
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 0]);
  await s.getByRole('button', { name: 'As it was before' }).click();
  await expect.poll(() => channels(0, 3)).toEqual([255, 0, 0]);
  await page.keyboard.press('b');
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 0]);
  await page.keyboard.press('Backspace');
  await expect.poll(() => channels(0, 3)).toEqual([255, 0, 0]);
  expect(await page.evaluate(() => JSON.stringify((window as any).__luxdmx.show.cueLists))).toBe(cuesBefore);
});

test('handing over: the sheet says what plays, what is next, the keys and the box; it prints, and locks the page', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 1, 0, 'P');
  for (const c of ['Red', 'Green']) { await selectAll(page); await full(page); await swatch(page, c); await record(page); }
  await page.evaluate(() => { const l = (window as any).__luxdmx.show.cueLists[0]; l.cues[0].name = 'Dinner'; l.cues[1].name = 'First dance'; });
  await jumpTo(page, 0);
  await expect.poll(() => channels(0, 3), { timeout: 10_000 }).toEqual([255, 0, 0]);   // (faded in)
  await page.getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live .lockbtn').click();
  await page.getByRole('menuitem', { name: /Hand over/ }).click();
  const d = page.getByRole('dialog', { name: 'Hand over to somebody else' });
  await expect(d.getByLabel('What plays')).toContainText(/On now\s*1\. Dinner/);
  await expect(d.getByLabel('What plays')).toContainText(/Next\s*2\. First dance/);
  await expect(d).toContainText('connected');
  const [sheet] = await Promise.all([page.waitForEvent('popup'), d.getByRole('button', { name: 'Print this sheet' }).click()]);
  await expect(sheet.locator('body')).toContainText('First dance');
  await expect(sheet.locator('body')).toContainText('Backspace');
  await sheet.close();
  await d.getByRole('button', { name: 'Lock the page' }).click();
  await page.getByRole('dialog', { name: 'Lock with a PIN' }).getByRole('button', { name: 'Lock', exact: true }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.locked)).toBe(true);
  expect(await channels(0, 3)).toEqual([255, 0, 0]);
  // the first key on the sheet works at once
  await expect(page.locator('.live .lockbtn')).not.toBeFocused();
  await page.keyboard.press('Space');
  await expect.poll(() => channels(0, 3), { timeout: 10_000 }).toEqual([0, 255, 0]);
});

test('a head with a shutter and no dimmer goes dark: nothing playing, Blackout, and Blackout while blind', async ({ page }) => {
  await openConnected(page);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, id = a.addType({ id: 'short-head', manufacturer: 'X', model: 'Short head', source: 'custom', modes: [{ name: '3 ch', channels: [{ name: 'Pan', attr: 'pan' }, { name: 'Tilt', attr: 'tilt' },
      { name: 'Shutter', attr: 'shutter', ranges: [{ from: 0, to: 9, label: 'Closed', kind: 'closed' }, { from: 10, to: 19, label: 'Open', kind: 'open' }] }] }] });
    a.show.fixtures.push({ id: 'h', name: 'H', typeId: typeof id === 'string' ? id : 'short-head', mode: '3 ch', universe: 0, address: 1, x: 0.5, y: 0.5 }); a.markDirty(0);
  });
  const shutter = async () => (await channels(0, 3))[2];
  await selectAll(page); await full(page);
  await expect.poll(shutter).toBe(15);
  await page.evaluate(() => (window as any).__luxdmx.clearProgrammer()); await expect.poll(shutter).toBe(5);   // (nothing plays)
  await selectAll(page); await full(page); await expect.poll(shutter).toBe(15);
  const bo = page.locator('.top').getByRole('button', { name: 'Blackout' });
  await bo.click(); await expect.poll(shutter).toBe(5);
  await page.waitForTimeout(350);   // (a second Blackout this soon is a double tap)
  await bo.click(); await expect.poll(shutter).toBe(15);
  await page.evaluate(() => (window as any).__luxdmx.goBlind());
  await page.waitForTimeout(350);   // (a second Blackout this soon is a double tap)
  await bo.click(); await expect.poll(shutter).toBe(5);
});

test('on stage with a look and no box at all: the red bar says so and opens the form for one', async ({ page }) => {
  await fresh(page);
  await patch(page, 'gen-rgb', 1, 0, 'P');
  await selectAll(page); await full(page); await record(page);
  const bar = page.getByRole('alert').filter({ hasText: 'no LuxDMX box is connected' });
  await expect(bar).toHaveCount(0);                                           // (blind: nothing to warn about)
  await page.evaluate(() => (window as any).__luxdmx.setOutput('live'));
  await expect(bar).toBeVisible();
  await bar.getByRole('button', { name: 'Connect your box' }).click();
  await expect(page.locator('.top input').last()).toBeVisible();
});

// Show night at the school: the mood list made for the room is first, the play beside it runs as a
// play. Space plays the play, not the moods over its cue 2; the handover sheet names what GO plays
// and every other list that's on.
test('a list run as a play is what GO and Space play; the handover names every list that plays', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 1, 0, 'P');
  for (const c of ['Red', 'Blue']) { await selectAll(page); await full(page); await swatch(page, c); await record(page); }
  await page.evaluate(() => { const l = (window as any).__luxdmx.show.cueLists[0]; l.name = 'Looks'; for (const c of l.cues) c.fade = 0; });
  await newList(page);
  for (const c of ['Green', 'White', 'Yellow']) { await selectAll(page); await full(page); await swatch(page, c); await record(page); }
  await page.locator('.deck').getByRole('button', { name: 'List settings' }).click();
  // (it says it tracks, the word a console person looks for)
  await expect(page.locator('label.ck', { has: page.getByLabel('Run as a play') })).toContainText('(tracking)');
  await page.getByLabel('Run as a play').check();
  await expect(page.getByText(/GO and Space play "List 2" now/)).toBeVisible();
  await page.evaluate(() => { const a = (window as any).__luxdmx, l = a.show.cueLists[1]; l.name = 'Play'; for (const c of l.cues) c.fade = 0; });
  await jumpTo(page, 1);
  await expect.poll(() => channels(0, 3)).toEqual([255, 255, 255]);
  // and a mood from the first list still on underneath: the handover says so
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.engine.jumpTo(a.show.cueLists[0].id, 0); });
  await page.getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live').getByRole('button', { name: /^GO/ }).first()).toContainText('Play');
  await page.locator('.live .lockbtn').click();
  await page.getByRole('menuitem', { name: /Hand over/ }).click();
  const d = page.getByRole('dialog', { name: 'Hand over to somebody else' });
  await expect(d).toContainText('Space and GO play Play');
  await expect(d.getByLabel('What plays')).toContainText(/On now\s*2\. /);
  await expect(d).toContainText('Also playing: Looks: 1.');
  await d.getByRole('button', { name: 'Done' }).click();
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status(a.show.cueLists[1].id).at; })).toBe(2);
});

// Trying lights out at home: Living room (Ctrl+K) puts every light at half at most, a badge at the
// top says so, and a click on it lifts it.
test('living room: lights at half at most with a badge that lifts it', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await selectAll(page); await full(page);
  await expect.poll(() => channels(0, 1)).toEqual([255]);
  await page.locator('body').press('Control+k');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('combobox').fill('living room');
  await page.keyboard.press('Enter');
  const badge = page.getByRole('button', { name: /Living room: half/ });
  await expect(badge).toBeVisible();
  await expect.poll(() => channels(0, 1)).toEqual([128]);
  await badge.click();
  await expect(badge).toHaveCount(0);
  await expect.poll(() => channels(0, 1)).toEqual([255]);
});

// Once a month in the church hall: the show opens on Live where it was left, a bar says the lights
// get nothing (Blind, no box) with the one button that fixes it, and a look pressed meanwhile says so.
test('Live says when the lights get nothing, a look pressed then says so, the next visit opens on Live', async ({ page, context }) => {
  test.setTimeout(120_000);
  await fresh(page);
  await startTemplate(page, 'Bar');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const bar = page.locator('.live .ready');
  await expect(bar).toContainText('Blind, and no box connected');
  await expect(bar.getByRole('button', { name: 'Connect and go on stage' })).toBeVisible();
  await page.locator('.live .tile').first().click();
  await expect(page.locator('.toast').filter({ hasText: 'Only on this screen' })).toBeVisible();
  // a month later: a new visit (a new tab), not a reload
  await page.waitForTimeout(600);
  const p2 = await context.newPage();
  await p2.goto('/');
  await expect.poll(() => p2.evaluate(() => (window as any).__luxdmx?.view)).toBe('live');
  await p2.close();
});
test('Blind on Live: Go on stage in the bar sends it out and the bar goes', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await page.locator('.top .out').click();
  await expect(page.locator('.top .out')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const bar = page.locator('.live .ready');
  await expect(bar).toContainText('Blind');
  await bar.getByRole('button', { name: 'Go on stage' }).click();
  await expect(page.locator('.top .out')).toHaveAttribute('aria-pressed', 'true');
  await expect(bar).toHaveCount(0);
});

// A PAR replaced by a flame projector is called a flame, so the arm message names the machine
// (review 12: "Armed: PAR 4 can fire now")
test('a light replaced by another kind gets its name: P 2 become a flame projector is Flame 1', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 3, 0, 'P');
  await page.locator('.side .row', { hasText: 'P 2' }).or(page.locator('.side [data-id]', { hasText: 'P 2' })).first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'P 2 broken? Another light in its place…' }).click();
  const d = page.getByRole('dialog', { name: /^Another light for/ });
  await d.getByLabel('The new light', { exact: true }).selectOption('gen-flame');
  await d.getByRole('button', { name: 'Put it in its place' }).click();
  await d.getByRole('button', { name: 'Done' }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => f.name))).toEqual(['P 1', 'Flame 1', 'P 3']);
});
