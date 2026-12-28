// Presets by reference: a cue remembers the preset, so changing the preset changes the cue.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, patch, channels, selectAll, record, jumpTo, swatch, full, tab, test, expect } from './helpers';

const tile = (page: Page, name: string) => page.locator(`.pp .tile[data-preset="${name}"]`);
const menuItem = (page: Page, name: string | RegExp) => page.locator('.ctx').getByRole('menuitem', { name });

test.beforeEach(async () => { await resetFake(); });

test('a cue follows its colour preset when the preset changes; deleting the preset keeps the look', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 2, 0, 'PAR');
  await selectAll(page); await full(page); await swatch(page, 'Warm white');
  await record(page);
  await expect.poll(() => channels(0, 4)).toEqual([255, 255, 191, 115]);

  // retune "Warm white" from the stage: set the PARs to a new colour, right-click the preset, Update
  await tab(page, 'Presets');
  await expect(tile(page, 'Warm white')).toContainText('1');                    // used in one cue
  await selectAll(page); await swatch(page, 'Orange');
  await tile(page, 'Warm white').click({ button: 'right' });
  await menuItem(page, 'Update from the selected lights').click();
  await page.locator('.prog').getByRole('button', { name: 'Clear' }).click();
  await jumpTo(page, 0);
  await expect.poll(() => channels(0, 4)).toEqual([255, 255, 115, 0]);          // the cue plays the new warm white

  // delete the preset: the cue keeps its (new) colour as plain values
  await tile(page, 'Warm white').click({ button: 'right' });
  await menuItem(page, /^Delete/).click();
  await expect(tile(page, 'Warm white')).toHaveCount(0);
  await jumpTo(page, 0);
  await expect.poll(() => channels(0, 4)).toEqual([255, 255, 115, 0]);
});

test('position presets: each head keeps its own pan in a fan, and the stage draws the beams', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover8', 3, 0, 'Head');
  await selectAll(page); await full(page);
  await tab(page, 'Presets');
  // the standard set has no fan yet (no heads when the show was made): add the missing ones
  await page.locator('.pp').getByRole('button', { name: 'Add missing standard presets' }).click();
  await tile(page, 'Fan out').click();
  // mover8: pan at 1, 9, 17
  await expect.poll(async () => { const c = await channels(0, 24); return [c[0], c[8], c[16]]; }).toEqual([77, 128, 179]);
  await expect(page.locator('.stage-wrap .beam[data-for="Head 1"]')).toHaveCount(1);
  await expect(tile(page, 'Fan out')).toHaveClass(/active/);
});

test('save the selection as a new preset, and the standard set comes back when it was removed', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 2, 0, 'P');
  await selectAll(page); await full(page);
  await page.locator('.prog .wheel').click({ position: { x: 150, y: 90 } });   // something blue-ish from the wheel
  await tab(page, 'Presets');
  await page.locator('.pp').getByRole('button', { name: 'New Colours preset' }).click();
  const ask = page.getByRole('dialog', { name: 'New colour preset' });
  // an empty name: OK waits for one (it used to close, make nothing and throw)
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await ask.getByLabel('Name').fill('');
  await expect(ask.getByRole('button', { name: 'Save preset' })).toBeDisabled();
  await ask.getByLabel('Name').press('Enter');
  await expect(ask).toBeVisible();
  expect(errors).toEqual([]);
  await ask.getByLabel('Name').fill('Stage blue');
  await ask.getByRole('button', { name: 'Save preset' }).click();
  await expect(tile(page, 'Stage blue')).toHaveCount(1);
  const before = await channels(0, 3);
  await page.locator('.prog').getByRole('button', { name: 'Clear' }).click();
  await selectAll(page); await full(page); await swatch(page, 'Red');
  await tile(page, 'Stage blue').click();
  await expect.poll(() => channels(0, 3)).toEqual(before);
});

test('colours from a picture: presets, and a colour fade in them on the selected lights', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 4, 0, 'PAR');
  await selectAll(page);
  // a poster: mostly red, some blue, a bit of grey
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 60; c.height = 40;
    const x = c.getContext('2d')!;
    x.fillStyle = '#e00000'; x.fillRect(0, 0, 36, 40);
    x.fillStyle = '#0010c0'; x.fillRect(36, 0, 18, 40);
    x.fillStyle = '#808080'; x.fillRect(54, 0, 6, 40);
    return c.toDataURL('image/png').split(',')[1];
  });
  await tab(page, 'Presets');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.pp').getByRole('button', { name: 'Colours from a picture' }).click()]);
  await chooser.setFiles({ name: 'poster.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(page.locator('.toast')).toContainText('colours from "poster.png" are colour presets now');
  await expect(tile(page, 'poster 1')).toBeVisible();
  // nothing starts by itself; the message offers the fade on the selected lights
  await page.locator('.toast').getByRole('button', { name: 'Fade through them on the selection' }).click();
  await tab(page, 'Effects');
  const fx = page.locator('.ep li.oitem', { hasText: 'poster colours' });
  await expect(fx).toHaveClass(/running/);
  await fx.locator('[data-play="stop"]').click();
  // the most used colour comes first, at full: the red
  await tab(page, 'Presets');
  await full(page);
  await tile(page, 'poster 1').click();
  await expect.poll(() => channels(0, 3), { timeout: 4000 }).toEqual([255, 0, 0]);
  await tile(page, 'poster 2').click();
  await expect.poll(async () => { const [r, g, b] = await channels(0, 3); return r < 30 && g < 40 && b === 255; }, { timeout: 4000 }).toBe(true);
});

test('the Beam presets are tiles like the others: their names inside them, nothing on top of them', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover8', 1, 0, 'Head');
  await tab(page, 'Presets');
  const tiles = page.locator('.pp .tile.beam');
  expect(await tiles.count()).toBeGreaterThan(0);
  const colour = (await page.locator('.pp .tile.color').first().boundingBox())!;
  for (const t of await tiles.all()) {
    const b = (await t.boundingBox())!;
    expect(Math.abs(b.height - colour.height)).toBeLessThan(2);                     // (it was 30 px, its name spilling out)
    expect(await t.locator('.name').evaluate((n) => { const r = n.getBoundingClientRect(), p = n.parentElement!.getBoundingClientRect(); return r.bottom <= p.bottom + 1; })).toBe(true);
  }
});

test('Clear lets go of what was set by hand, and its toast brings it back (Program, like the console and Live)', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await selectAll(page); await full(page);
  await expect.poll(() => channels(0, 2)).toEqual([255, 255]);
  await page.locator('.prog').getByRole('button', { name: 'Clear', exact: true }).first().click();
  await expect.poll(() => channels(0, 2)).toEqual([0, 0]);
  const toast = page.locator('.toast', { hasText: 'Cleared' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => channels(0, 2)).toEqual([255, 255]);
});

// R46-10: a preset says where it's used: its lights picked from its menu, its cues listed and one
// click away
test('where a preset is used: select its lights, and its cues one click away', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 4, 0, 'PAR');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, f = a.show.fixtures.map((x: any) => x.id);
    const red = a.show.presets.find((p: any) => p.name === 'Red').id, blue = a.show.presets.find((p: any) => p.name === 'Blue').id;
    const l = a.newList('Songs');
    // Red on PAR 1 and 2 in cue 1, on PAR 2 in cue 3; cue 2 is Blue
    l.cues.push({ id: 'q1', name: 'Verse', values: { [f[0]]: { intensity: 1, color: { preset: red } }, [f[1]]: { intensity: 1, color: { preset: red } } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'q2', name: 'Chorus', values: { [f[2]]: { intensity: 1, color: { preset: blue } } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'q3', name: 'Outro', values: { [f[1]]: { intensity: 1, color: { preset: red } } }, fade: 0, advance: { mode: 'manual' } });
    a.checkpoint();
    a.selected = [];
  });
  await tab(page, 'Presets');
  await tile(page, 'Red').click({ button: 'right' });
  await menuItem(page, 'Select the 2 lights that use it').click();
  await expect(page.locator('.toast', { hasText: '2 lights selected: the ones that use "Red"' })).toBeVisible();
  expect(await page.evaluate(() => { const a = (window as any).__luxdmx; return a.selected.map((id: string) => a.show.fixtures.find((f: any) => f.id === id).name); })).toEqual(['PAR 1', 'PAR 2']);
  // nobody uses Pink yet: said, nothing to pick
  await tile(page, 'Pink').click({ button: 'right' });
  await expect(menuItem(page, 'No light uses it yet')).toBeDisabled();
  await page.keyboard.press('Escape');
  // where it's used: two cues, the Outro a click away
  await tile(page, 'Red').click({ button: 'right' });
  await menuItem(page, 'Where it\'s used…').click();
  const dlg = page.getByRole('dialog', { name: 'Where Red is used' });
  await expect(dlg.getByRole('status')).toHaveText('In 2 cues, on 2 lights.');
  const rows = dlg.getByRole('list', { name: 'Cues that use it' }).getByRole('button');
  await expect(rows).toHaveText([/Songs 1 Verse · 2 lights/, /Songs 3 Outro · 1 light/]);
  await rows.nth(1).click();
  await expect(dlg).toBeHidden();
  await expect.poll(() => page.evaluate(() => { const a = (window as any).__luxdmx; return [a.list.name, a.cueSel]; })).toEqual(['Songs', ['q3']]);
  await expect(page.locator('.cards [data-id="q3"]')).toHaveAttribute('aria-selected', 'true');
});
