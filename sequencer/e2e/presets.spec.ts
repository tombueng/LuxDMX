// Presets by reference: a cue remembers the preset, so changing the preset changes the cue.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, patch, channels, selectAll, record, jumpTo, swatch, full, tab, skipClock, test, expect } from './helpers';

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

// ---- review 55: a gala's late palette edits, on the wire
// Two 16-bit spots (U0 at 1 and 12: pan 1/2, tilt 3/4, dimmer 6) and two PARs (D R G B at 30 and 34).
// Cue 1 Right / Gala blue, cue 2 Front / Gala red with a 20 s fade, cue 3 Front / Gala red again.
async function gala(page: Page) {
  await openConnected(page);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.addFixtures('gen-mover16', '', 2, 0, 'Spot'); a.addFixtures('gen-drgb', '', 2, 0, 'Par');
    const f = a.show.fixtures as any[], ids = f.map((x) => x.id);
    f[2].address = 30; f[3].address = 34;
    a.show.presets.push(
      { id: 'right', name: 'Spot right', kind: 'position', values: { pan: 0.2, tilt: 0.62 } },
      { id: 'front', name: 'Spot front', kind: 'position', values: { pan: 0.6, tilt: 0.74 } },
      { id: 'gblue', name: 'Gala blue', kind: 'color', values: { color: { r: 0, g: 0, b: 1 } } },
      { id: 'gred', name: 'Gala red', kind: 'color', values: { color: { r: 1, g: 0, b: 0 } } },
      { id: 'gcyan', name: 'Gala cyan', kind: 'color', values: { color: { r: 0, g: 0.8, b: 1 } } },
    );
    const at = (p: string) => ({ pan: { preset: p }, tilt: { preset: p } });
    const look = (pos: string, col: string) => ({ [ids[0]]: { intensity: 1, ...at(pos) }, [ids[1]]: { intensity: 1, ...at(pos) }, [ids[2]]: { intensity: 1, color: { preset: col } }, [ids[3]]: { intensity: 1, color: { preset: col } } });
    const l = a.newList('Gala'); l.play = true;
    l.cues.push(
      { id: 'g1', name: 'Walk-in', values: look('right', 'gblue'), fade: 0, advance: { mode: 'manual' } },
      { id: 'g2', name: 'Opener', values: look('front', 'gred'), fade: 20, advance: { mode: 'manual' } },
      { id: 'g3', name: 'Speech', values: look('front', 'gred'), fade: 0, advance: { mode: 'manual' } },
    );
    a.currentList = l.id; a.checkpoint();
  });
}
const spot1 = async () => { const c = await channels(0, 40); return { tilt: c[2] * 256 + c[3], par: c.slice(30, 33) }; };
const jumpGala = async (page: Page, i: number) => { await page.evaluate((i) => { const a = (window as any).__luxdmx; a.jump(a.show.cueLists.find((l: any) => l.name === 'Gala').id, i); }, i); await skipClock(page, 30); };

test('R55-1: Update a preset 10 s into a 20 s move keeps where the cue goes, in every cue that uses it (position and colour)', async ({ page }) => {
  await gala(page);
  await jumpGala(page, 2);
  await expect.poll(async () => (await spot1()).tilt).toBeGreaterThan(48000);
  const target = await spot1();                                  // cue 3: Spot front, Gala red
  await jumpGala(page, 0);
  await expect.poll(async () => (await spot1()).par).toEqual([0, 0, 255]);
  await page.locator('.deck').getByRole('button', { name: /^GO/ }).click();
  await skipClock(page, 10);
  const start = (await spot1()).tilt;                            // (taken before the GO went over? the poll waits for half way)
  await expect.poll(async () => { const t = (await spot1()).tilt; return t > Math.max(start, 40632) + 1500 && t < target.tilt - 1500; }).toBe(true);   // half way, on the wire
  const mid = await spot1();
  expect(mid.par[0]).toBeGreaterThan(60); expect(mid.par[2]).toBeGreaterThan(60);      // (purple, half way)
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = [a.show.fixtures[0].id]; });
  await tab(page, 'Presets');
  await tile(page, 'Spot front').click({ button: 'right' });
  await menuItem(page, 'Update from the selected lights').click();
  await expect(page.locator('.toast')).toContainText('Spot 1 was still fading: took where the cue goes');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = [a.show.fixtures[2].id]; });
  await tile(page, 'Gala red').click({ button: 'right' });
  await menuItem(page, 'Update from the selected lights').click();
  await expect(page.locator('.toast')).toContainText('Par 1 was still fading');
  expect(await page.evaluate(() => { const a = (window as any).__luxdmx, f = a.show.fixtures; const own = (id: string, fid: string) => { const p = a.show.presets.find((x: any) => x.id === id); return { ...p.values, ...(p.perFixture?.[fid] ?? {}) }; }; return [own('front', f[0].id), own('gred', f[2].id).color]; }))
    .toEqual([{ pan: 0.6, tilt: 0.74 }, { r: 1, g: 0, b: 0 }]);
  await page.locator('.prog').getByRole('button', { name: 'Clear' }).click();
  await jumpGala(page, 2);
  await expect.poll(spot1).toEqual(target);                      // cue 3 plays the target, not the half way point
});

test('R55-2, R55-3, R55-9: Change colour says what it touches, a drag and a rename are one Ctrl+Z, a hex colour goes on the wire', async ({ page }) => {
  await gala(page);
  // Par 1 has its own deeper blue
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.presets.find((p: any) => p.id === 'gblue').perFixture = { [a.show.fixtures[2].id]: { color: { r: 0, g: 0, b: 0.6 } } }; a.checkpoint(); });
  await jumpGala(page, 0);
  await expect.poll(async () => (await channels(0, 40)).slice(30, 37)).toEqual([0, 0, 153, 255, 0, 0, 255]);
  const before = await page.evaluate(() => JSON.stringify((window as any).__luxdmx.show.presets.find((p: any) => p.id === 'gblue')));
  await tab(page, 'Presets');
  await tile(page, 'Gala blue').click({ button: 'right' });
  await menuItem(page, 'Change colour…').click();
  const dlg = page.getByRole('dialog', { name: 'Change the colour of Gala blue' });
  await expect(dlg.locator('[data-said="cues"]')).toHaveText('Used in 1 cue: it changes with it.');
  await expect(dlg.locator('[data-said="own"]')).toContainText('1 light has its own version of Gala blue. It moves by the same hue');
  await expect(dlg.locator('[data-said="stage"]')).toHaveText('On stage now in cue 1 "Walk-in": the stage changes as you pick.');
  // a 2 s drag round the wheel (the save timer runs meanwhile)
  const box = (await dlg.getByRole('slider', { name: 'Colour wheel' }).boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2, r = box.width * 0.4;
  await page.mouse.move(cx, cy - r); await page.mouse.down();
  for (let k = 0; k <= 20; k++) { const a = Math.PI * k / 20; await page.mouse.move(cx + Math.sin(a) * r, cy - Math.cos(a) * r); await page.waitForTimeout(100); }
  await page.mouse.up();
  // the brand sheet's teal, typed
  await dlg.getByLabel('Hex colour').fill('#00a39b');
  await expect(dlg.getByLabel('Hue in degrees')).toHaveValue('177');
  await expect.poll(async () => (await channels(0, 40)).slice(34, 37)).toEqual([0, 163, 155]);   // Par 2 (the shared colour), live
  await dlg.getByLabel('Name').fill('Gala teal');
  await dlg.getByRole('button', { name: 'Done' }).click();
  await expect(dlg).toBeHidden();
  const after = await page.evaluate(() => (window as any).__luxdmx.show.presets.find((p: any) => p.id === 'gblue'));
  expect(after.name).toBe('Gala teal');
  expect(after.values.color).toEqual({ r: 0, g: 0.6392, b: 0.6078 });
  expect(Object.keys(after.perFixture)).toHaveLength(1);                                       // its own version kept
  const own = (await channels(0, 40)).slice(30, 33);
  expect(own[1]).toBeGreaterThan(own[0]); expect(own[1]).toBeLessThan(163);                   // a deeper teal
  // one Ctrl+Z: name, colour, own version and the wire back
  await page.locator('body').press('Control+z');
  await expect.poll(() => page.evaluate(() => JSON.stringify((window as any).__luxdmx.show.presets.find((p: any) => p.id === 'gblue')))).toBe(before);
  await expect(tile(page, 'Gala blue')).toBeVisible();
  await expect.poll(async () => (await channels(0, 40)).slice(30, 37)).toEqual([0, 0, 153, 255, 0, 0, 255]);
});

test('R55-3: "Change the stage only at Done" keeps the stage as it is while you pick; Cancel puts it back', async ({ page }) => {
  await gala(page);
  await jumpGala(page, 0);
  await expect.poll(async () => (await channels(0, 40)).slice(34, 37)).toEqual([0, 0, 255]);
  await tab(page, 'Presets');
  await tile(page, 'Gala blue').click({ button: 'right' });
  await menuItem(page, 'Change colour…').click();
  const dlg = page.getByRole('dialog', { name: 'Change the colour of Gala blue' });
  await dlg.getByLabel('Change the stage only at Done').check();
  await expect(dlg.locator('[data-said="stage"]')).toContainText('the stage changes when you press Done');
  await dlg.getByLabel('Hex colour').fill('#ff0000');
  await page.waitForTimeout(400);
  expect((await channels(0, 40)).slice(34, 37)).toEqual([0, 0, 255]);
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await expect(dlg).toBeHidden();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.presets.find((p: any) => p.id === 'gblue').values.color)).toEqual({ r: 0, g: 0, b: 1 });
  // and with Done, it lands
  await tile(page, 'Gala blue').click({ button: 'right' });
  await menuItem(page, 'Change colour…').click();
  await dlg.getByLabel('Change the stage only at Done').check();
  await dlg.getByLabel('Hex colour').fill('#ff0000');
  await dlg.getByRole('button', { name: 'Done' }).click();
  await expect.poll(async () => (await channels(0, 40)).slice(34, 37)).toEqual([255, 0, 0]);
});

test('R55-4: swap Gala red for Gala cyan in cues 2 to 3 only, wheel colours into presets, the wire as said, one Ctrl+Z', async ({ page }) => {
  await gala(page);
  // a fourth cue with Gala red, and a wheel blue typed into cues 1 and 4 for Par 2
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, l = a.show.cueLists.find((x: any) => x.name === 'Gala'), p2 = a.show.fixtures[3].id;
    l.cues.push({ ...JSON.parse(JSON.stringify(l.cues[2])), id: 'g4', name: 'Awards' });
    l.cues[0].values[p2].color = { r: 0.1, g: 0.2, b: 0.9 }; l.cues[3].values[p2].color = { r: 0.1, g: 0.2, b: 0.9 };
    a.checkpoint();
  });
  await jumpGala(page, 0);
  await expect.poll(async () => (await channels(0, 40)).slice(30, 37)).toEqual([0, 0, 255, 255, 25, 51, 230]);
  const wireBefore = (await channels(0, 40)).slice(30, 37);
  await tab(page, 'Presets');
  await page.locator('.pp').getByRole('button', { name: 'Make colours into presets' }).click();
  await expect(page.locator('.toast')).toContainText('2 colours in 2 cues now go by presets (1 new');
  await page.waitForTimeout(300);
  expect((await channels(0, 40)).slice(30, 37)).toEqual(wireBefore);                // the stage is the same
  await tile(page, 'Gala red').click({ button: 'right' });
  await menuItem(page, 'Swap for another in the cues…').click();
  const dlg = page.getByRole('dialog', { name: 'Swap Gala red for another preset' });
  await dlg.getByLabel('Swap it for').selectOption({ label: 'Gala cyan' });
  await dlg.getByLabel('From cue').fill('2'); await dlg.getByLabel('From cue').press('Tab');
  await dlg.getByLabel('To cue').fill('3'); await dlg.getByLabel('To cue').press('Tab');
  await expect(dlg.locator('[data-said="swap"]')).toHaveText('2 cues change: 2 lights. The others keep Gala red.');
  await dlg.getByRole('button', { name: 'Swap' }).click();
  await expect(page.locator('.toast')).toContainText('"Gala red" swapped for "Gala cyan" in 2 cues: 2 lights');
  await jumpGala(page, 2);
  await expect.poll(async () => (await channels(0, 40)).slice(30, 33)).toEqual([0, 204, 255]);
  await jumpGala(page, 3);
  await expect.poll(async () => (await channels(0, 40)).slice(30, 33)).toEqual([255, 0, 0]);   // cue 4 keeps Gala red
  await page.locator('body').press('Control+z');
  await jumpGala(page, 2);
  await expect.poll(async () => (await channels(0, 40)).slice(30, 33)).toEqual([255, 0, 0]);
});

// R55-4's "like it" from the screen: the wheel blue typed into Par 2 in cues 1 and 4 isn't Gala blue
// (a plain colour), but it's a blue like it: the box offers it with the count, the line above Swap
// says what changes with and without it, and swapped they go cyan on the wire with Gala blue's own
// use; a position preset has no such box
test('R55-4 Swap with "And the plain colours like it": the count, what changes, cyan on the wire, one Ctrl+Z', async ({ page }) => {
  await gala(page);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, l = a.show.cueLists.find((x: any) => x.name === 'Gala'), p2 = a.show.fixtures[3].id;
    l.cues.push({ ...JSON.parse(JSON.stringify(l.cues[2])), id: 'g4', name: 'Awards' });
    l.cues[0].values[p2].color = { r: 0.1, g: 0.2, b: 0.9 }; l.cues[3].values[p2].color = { r: 0.1, g: 0.2, b: 0.9 };
    a.checkpoint();
  });
  await tab(page, 'Presets');
  // (a position preset: nothing to be like)
  await tile(page, 'Spot front').click({ button: 'right' });
  await menuItem(page, 'Swap for another in the cues…').click();
  const pos = page.getByRole('dialog', { name: 'Swap Spot front for another preset' });
  await expect(pos.getByRole('checkbox')).toHaveCount(0);
  await pos.getByRole('button', { name: 'Cancel' }).click();
  await tile(page, 'Gala blue').click({ button: 'right' });
  await menuItem(page, 'Swap for another in the cues…').click();
  const dlg = page.getByRole('dialog', { name: 'Swap Gala blue for another preset' });
  await dlg.getByLabel('Swap it for').selectOption({ label: 'Gala cyan' });
  const like = dlg.getByRole('checkbox', { name: /And the plain colours like it/ });
  await expect(like).not.toBeChecked();
  await expect(dlg.locator('label.ck')).toHaveText('And the plain colours like it (2: a wheel colour within 20° of its hue)');
  await expect(dlg.locator('[data-said="swap"]')).toHaveText('1 cue change: 1 light. The others keep Gala blue.');
  await like.check();
  await expect(dlg.locator('[data-said="swap"]')).toHaveText('2 cues change: 2 lights, 2 of them plain colours. The others keep Gala blue.');
  // (only cue 4: its one plain blue)
  await dlg.getByLabel('From cue').fill('4'); await dlg.getByLabel('From cue').press('Tab');
  await dlg.getByLabel('To cue').fill('4'); await dlg.getByLabel('To cue').press('Tab');
  await expect(dlg.locator('label.ck')).toContainText('(1: a wheel colour');
  await expect(dlg.locator('[data-said="swap"]')).toHaveText('1 cue change: 1 light, 1 of them plain colours. The others keep Gala blue.');
  // every cue again, and swapped
  await dlg.getByRole('radio', { name: 'Every cue' }).check();
  await dlg.getByRole('button', { name: 'Swap' }).click();
  await expect(page.locator('.toast')).toContainText('"Gala blue" swapped for "Gala cyan"');
  const pars = async () => (await channels(0, 40)).slice(30, 37);
  await jumpGala(page, 0);
  await expect.poll(pars).toEqual([0, 204, 255, 255, 0, 204, 255]);       // both Pars cyan in cue 1
  await jumpGala(page, 3);
  // cue 4's plain blue cyan too, its Gala red stays (both at once: Par 2 alone is cyan in cue 1 as well)
  await expect.poll(pars).toEqual([255, 0, 0, 255, 0, 204, 255]);
  await page.locator('body').press('Control+z');
  await jumpGala(page, 0);
  await expect.poll(pars).toEqual([0, 0, 255, 255, 25, 51, 230]);
  await jumpGala(page, 3);
  await expect.poll(pars).toEqual([255, 0, 0, 255, 25, 51, 230]);
});

