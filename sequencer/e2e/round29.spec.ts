// Round 29, batch A (review 29: a school musical, 13-year-olds on the desk, daily rehearsal reorders,
// three performances). Enter on a Live row wants a hold like a finger does, and a tap leaves no row
// armed; a mode tab clicked hands the focus to the view; dialog text scrolls from the keyboard; a
// moved cue's number can be fitted or the list renumbered; scenes in a play (cue settings, the deck,
// Live, the cue sheet, goto scene, Ctrl+K, notes searched); Ready for the next performance, From the
// top naming the other lists, and a reload on the last cue asking.
// (The app talks to the box over its web socket: Art-Net and sACN are the box's side, the same for
// all of this; the wire is checked on the fake box.)
import type { Page } from '@playwright/test';
import { channels, cues, lockPage, openConnected, resetFake, startTemplate, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

async function theatre(page: Page) {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
}
const liveTab = (page: Page) => page.locator('.top .modes').getByRole('tab', { name: 'Live' });
const at = (page: Page, i = 0) => page.evaluate((i) => { const a = (window as any).__luxdmx; const s = a.engine.status(a.show.cueLists[i].id); return s.running ? s.at : -1; }, i);
const panel = (page: Page) => page.getByRole('region', { name: /Cue list Show/ });

for (const locked of [false, true]) {
  test(`R29-1: a tap on a Live row leaves nothing armed, a short Enter on a row doesn't jump, a held one does (locked: ${locked})`, async ({ page }) => {
    await theatre(page);
    await liveTab(page).click();
    if (locked) await lockPage(page);
    await page.keyboard.press('Space');
    await expect.poll(() => at(page)).toBe(0);
    // a short tap on row 9 while reading ahead: no jump, and the row doesn't keep the focus
    await panel(page).locator('li').nth(8).locator('.row').click();
    await page.waitForTimeout(300);
    expect(await at(page)).toBe(0);
    expect(await page.evaluate(() => !!document.activeElement?.closest('.cl'))).toBe(false);
    await page.keyboard.press('Space');
    await expect.poll(() => at(page)).toBe(1);
    await page.waitForTimeout(500);                                   // (two GOs in a blink count as one)
    await page.keyboard.press('Space');
    await expect.poll(() => at(page)).toBe(2);
    await page.keyboard.press('Enter');                               // (a kid's "go" on the laptop: not a jump to Storm)
    await page.waitForTimeout(400);
    expect(await at(page)).toBe(2);
    // from the keyboard on a row: a short Enter says how, a held Enter jumps
    const row = panel(page).locator('li').nth(5).locator('.row');
    await row.focus();
    await expect(row).toHaveAttribute('aria-label', /Hold, or hold Enter, to jump to it( \(a screen reader: press it twice\))?$/);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
    expect(await at(page)).toBe(2);
    await expect(page.locator('.toast')).toContainText('Hold Enter a moment to jump to 6.');
    await page.keyboard.down('Enter');
    await expect(panel(page).locator('li').nth(5)).toHaveClass(/holding/);
    await page.waitForTimeout(800);
    await page.keyboard.up('Enter');
    await expect.poll(() => at(page)).toBe(5);
    // Space is still GO, with the focus on a row
    await page.waitForTimeout(500);
    await page.keyboard.press('Space');
    await expect.poll(() => at(page)).toBe(6);
  });
}

test('R29-11: a mode tab clicked hands the focus to the view (arrows go to the show); from the keyboard it stays on the tabs', async ({ page }) => {
  await theatre(page);
  await liveTab(page).click();
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('main');
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowRight');
  expect(await page.evaluate(() => (window as any).__luxdmx.view)).toBe('live');
  await page.keyboard.press('Space');
  await expect.poll(() => at(page)).toBe(0);
  // keyboard: the roving tablist as ever
  await liveTab(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.view)).toBe('program');
  await expect(page.locator('.top .modes').getByRole('tab', { name: 'Program' })).toBeFocused();
});

test('R29-7: a dialog whose text runs on scrolls from the keyboard; Space scrolls, it doesn\'t close', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 450 });
  await openConnected(page);
  await page.locator('body').press('?');
  const dlg = page.getByRole('dialog', { name: 'Keyboard and mouse' });
  await expect(dlg).toBeVisible();
  const body = dlg.getByRole('group', { name: 'Keyboard and mouse' });
  await expect(body).toBeFocused();
  const top = () => body.evaluate((b) => b.scrollTop);
  await page.keyboard.press('PageDown');
  await expect.poll(top).toBeGreaterThan(100);
  const was = await top();
  await page.keyboard.press('Space');
  await expect.poll(top).toBeGreaterThan(was);
  await expect(dlg).toBeVisible();
  await page.waitForTimeout(600);                                     // (the browser's own Space scroll glides)
  // on Close, a scroll key scrolls too (Space there doesn't close it)
  await dlg.getByRole('button', { name: 'Close' }).focus();
  await page.keyboard.press('Home');
  await expect.poll(top).toBe(0);
  await page.keyboard.press('Space');
  await expect.poll(top).toBeGreaterThan(0);
  await expect(dlg).toBeVisible();
  await page.keyboard.press('End');
  await expect.poll(() => body.evaluate((b) => Math.abs(b.scrollHeight - b.clientHeight - b.scrollTop) < 2)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dlg).toHaveCount(0);
});

test('R29-8: a cue moved keeps its number, the bar over the cards fits it (one Undo) or renumbers the list; the toast says names', async ({ page }) => {
  await theatre(page);
  const nums = () => page.locator('.deck .card .num').allTextContents();
  await expect(page.locator('.orderbar')).toHaveCount(0);
  await cues(page).nth(2).click();
  await page.keyboard.press('Alt+ArrowLeft');
  expect((await nums()).slice(0, 4)).toEqual(['1', '3', '2', '4']);
  // (a play: the cues it changes are said by name, never "Cues 3 to 2")
  await expect(page.locator('.toast')).toContainText('Moved 1 cue');
  await expect(page.locator('.toast')).not.toContainText('Cues 3 to 2');
  const bar = page.locator('.orderbar');
  await expect(bar).toContainText('Cue numbers out of order: 1, 3, 2, 4');
  await bar.getByRole('button', { name: 'Number to fit' }).click();
  expect((await nums()).slice(0, 4)).toEqual(['1', '1.5', '2', '4']);
  await expect(page.locator('.toast')).toContainText('Cue 3 is cue 1.5 now, the others kept theirs');
  await expect(bar).toHaveCount(0);
  await page.keyboard.press('Control+z');
  expect((await nums()).slice(0, 4)).toEqual(['1', '3', '2', '4']);
  await bar.getByRole('button', { name: 'Renumber this list' }).click();
  expect((await nums()).slice(0, 4)).toEqual(['1', '2', '3', '4']);
  await expect(bar).toHaveCount(0);
  // a list of looks (no tracking toast): the move's own toast offers it
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.cueLists[0].play = false; a.checkpoint(); });
  await cues(page).nth(3).click();
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(page.locator('.toast')).toContainText('It keeps its number 4, so the list reads');
  await page.locator('.toast').getByRole('button', { name: 'Number it to fit' }).click();
  expect((await nums()).slice(0, 4)).toEqual(['1', '2', '2.5', '3']);
});

test('R29-9: a scene starts at a cue: heading on the card, on Live and on the cue sheet; goto scene and Ctrl+K go there quietly; notes are found', async ({ page }) => {
  await theatre(page);
  // (the Theatre names its own scenes now: taken off, this is about naming one)
  await page.evaluate(() => { const a = (window as any).__luxdmx; for (const c of a.show.cueLists[0].cues) { delete c.scene; delete c.block; } a.markDirty(0); });
  await cues(page).nth(3).click();
  const field = page.getByLabel('Starts a scene');
  await field.fill('Scene 2: The forest');
  await field.press('Enter');
  await expect(cues(page).nth(3).locator('.scene')).toHaveText('Scene 2: The forest');
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues[3].scene)).toBe('Scene 2: The forest');
  // the cue sheet
  const [sheet] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => (window as any).__luxdmx.printCueSheet())]);
  await expect(sheet.locator('tr.scene').first()).toHaveText('Scene 2: The forest');
  await sheet.close();
  // the console's command line: goto scene 2
  await page.locator('.top .modes').getByRole('tab', { name: 'Console' }).click();
  await page.locator('.console').getByLabel('Command', { exact: true }).fill('goto scene 2');
  await page.locator('.console').getByLabel('Command', { exact: true }).press('Enter');
  await expect(page.locator('.console .said')).toContainText('Scene 2: The forest: cue 4');
  await expect.poll(() => at(page)).toBe(3);
  // Live: a heading over its first cue
  await liveTab(page).click();
  await expect(panel(page).locator('li').nth(3).getByRole('heading', { name: 'Scene 2: The forest' })).toBeVisible();
  // Ctrl+K: the scene by a word of its name, and a cue by its standby note
  await page.keyboard.press('Space');
  await expect.poll(() => at(page)).toBe(4);
  await page.locator('body').press('Control+k');
  const pal = page.getByRole('dialog', { name: 'Find anything' });
  await pal.getByRole('combobox').fill('scene 2');
  await expect(pal.getByRole('option').first()).toContainText('Scene 2: The forest');
  await page.keyboard.press('Enter');
  await expect.poll(() => at(page)).toBe(3);
  const note = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues[0].note as string);
  await page.locator('body').press('Control+k');
  await pal.getByRole('combobox').fill(note.split(' ').slice(0, 2).join(' '));
  await expect(pal.getByRole('option').first()).toContainText('1. ');
  await page.keyboard.press('Escape');
});

test('R29-10: From the top names the other lists; Ready for the next performance stops everything, the play waits before cue 1; a reload on the last cue asks', async ({ page }) => {
  await theatre(page);
  const names = await page.evaluate(() => (window as any).__luxdmx.show.cueLists.map((l: any) => l.name) as string[]);
  const other = await page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.cueLists.findIndex((l: any, i: number) => i > 0 && l.cues.length); });
  expect(other).toBeGreaterThan(0);
  await liveTab(page).click();
  // last night: the play at its end, another list on
  await page.evaluate((o) => { const a = (window as any).__luxdmx, l = a.show.cueLists[0]; a.engine.jumpTo(a.show.cueLists[o].id, 0, 0); a.engine.jumpTo(l.id, l.cues.length - 1, 0); }, other);
  await expect.poll(() => at(page, other)).toBe(0);
  const strip = page.locator('.strip');
  await strip.getByRole('button', { name: 'From the top' }).click();
  await expect(page.locator('.toast')).toContainText(`Still on: ${names[other]}`);
  await expect.poll(() => at(page)).toBe(0);
  await page.locator('.toast').getByRole('button', { name: /^Stop (it|them)$/ }).click();
  await expect.poll(() => page.evaluate((o) => { const a = (window as any).__luxdmx; return a.engine.isOn(a.show.cueLists[o].id); }, other)).toBe(false);
  expect(await at(page)).toBe(0);                                     // (the play stays on its cue 1)
  // at the end again: Next performance on the GO bar (asked first)
  await page.evaluate((o) => { const a = (window as any).__luxdmx, l = a.show.cueLists[0]; a.engine.jumpTo(a.show.cueLists[o].id, 0, 0); a.engine.jumpTo(l.id, l.cues.length - 1, 0); a.grandMaster = 0.4; a.blackout = true; }, other);
  await strip.getByRole('button', { name: 'Next performance…' }).click();
  const ask = page.getByRole('dialog', { name: 'Ready for the next performance?' });
  await expect(ask).toContainText(`${names[other]} stops too`);
  await ask.getByRole('button', { name: 'Get ready' }).click();
  await expect(page.locator('.toast')).toContainText('Ready for the next performance: everything off and dark');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.cueLists.filter((l: any) => (window as any).__luxdmx.engine.isOn(l.id)).length)).toBe(0);
  expect(await page.evaluate(() => { const a = (window as any).__luxdmx; return [a.grandMaster, a.blackout]; })).toEqual([1, false]);
  await expect(strip.locator('.nxt')).toContainText('1.');
  await expect.poll(() => page.evaluate(() => Object.values((window as any).__luxdmx.stage).every((v: any) => !(v?.intensity > 0)))).toBe(true);
  // on the wire: the dimmers dark
  const dims = await page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.fixtures.filter((f: any) => a.kinds[f.id] === 'dimmer' && f.universe === 0).map((f: any) => f.address - 1) as number[]; });
  await expect.poll(async () => { const ch = await channels(0, 512); return dims.every((d) => ch[d] === 0); }).toBe(true);
  await page.keyboard.press('Space');
  await expect.poll(() => at(page)).toBe(0);
  // (Ctrl+K has it too)
  await page.locator('body').press('Control+k');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('combobox').fill('next performance');
  await expect(page.getByRole('dialog', { name: 'Find anything' }).getByRole('option').first()).toContainText('Ready for the next performance');
  await page.keyboard.press('Escape');
  // the bows again, then a reload: it asks instead of carrying on lit
  await page.evaluate((o) => { const a = (window as any).__luxdmx, l = a.show.cueLists[0]; a.engine.jumpTo(a.show.cueLists[o].id, 0, 0); a.engine.jumpTo(l.id, l.cues.length - 1, 0); }, other);
  await page.waitForTimeout(1500);                                     // (its playback saved)
  await page.reload();
  const q = page.getByRole('dialog', { name: 'The show ended here' });
  await expect(q).toBeVisible();
  await expect(q).toContainText(`${names[other]} is still on too`);
  await q.getByRole('button', { name: 'Ready for the next performance' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.cueLists.filter((l: any) => (window as any).__luxdmx.engine.isOn(l.id)).length)).toBe(0);
});
