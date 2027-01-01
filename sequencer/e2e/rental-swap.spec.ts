// Review 57, the rental company swapped the lights. The designer's show (8 spots of one model, 8 PARs
// in 4ch, 60 cues) opened from a file, then the load-in done by hand in the dialogs: the spots
// replaced by the rental's model onto universe 1 (gobos by name, values set by number on the channel
// of the same name, a busk preset by angle, the done screen says what to check, effects by the
// stage), the PARs into 8ch with two not here tonight (Patch the 6 selected with a mode; Replace
// with the absent ones out of the way), the rental's patch sheet as CSV, the maker's corrected PAR
// file, and the designer's show on universes the box doesn't play. The wire is read back from the
// fake box and decoded in room terms (degrees, gobo and wheel slot by label).
import type { Page } from '@playwright/test';
import { test, expect, openConnected, channels, history, skipClock, resetFake, tab, stored } from './helpers';
import { buildShow, PAR, SPOT_A, SPOT_B } from './rentalRig';

test.beforeEach(async () => { await resetFake(); });

const A = (page: Page, fn: string, arg?: unknown) => page.evaluate(([f, a]) => new Function('a', 'arg', f)((window as any).__luxdmx, a), [fn, arg] as const);

async function openRental(page: Page, show: any = buildShow()) {
  await openConnected(page);
  await page.evaluate(async (text) => {
    await (window as any).__luxdmx.importShow(new File([text], 'Rental swap.luxdmx.json', { type: 'application/json' }));
  }, JSON.stringify(show));
  const q = page.getByRole('dialog', { name: 'This show is on stage' });
  if (await q.isVisible().catch(() => false)) await q.getByRole('button', { name: 'On stage' }).click();
  await expect.poll(() => A(page, `return a.show.fixtures.length`)).toBe(16);
}
const ids = (page: Page, prefix: string) => A(page, `return a.show.fixtures.filter(f => f.name.startsWith(arg)).map(f => f.id)`, prefix) as Promise<string[]>;

type Ch = { name: string; attr: string; fine?: boolean; ranges?: { from: number; to: number; label: string; kind?: string }[] };
// one light's bytes in room terms: pan/tilt in degrees from the middle, gobo and wheel by label
function decode(t: any, bytes: number[]) {
  const chs: Ch[] = t.modes[0].channels, at = (a: string, fine = false) => chs.findIndex((c) => c.attr === a && !!c.fine === fine);
  const label = (i: number) => chs[i]?.ranges?.find((r) => bytes[i] >= r.from && bytes[i] <= r.to)?.label ?? `?${bytes[i]}`;
  const deg = (a: 'pan' | 'tilt', range: number) => { const i = at(a), j = at(a, true); const x = j >= 0 ? ((bytes[i] << 8) | bytes[j]) / 65535 : bytes[i] / 255; return +((x - 0.5) * range).toFixed(1); };
  return { pan: deg('pan', t.physical.panDeg), tilt: deg('tilt', t.physical.tiltDeg), gobo: label(at('gobo')), wheel: label(at('colorWheel')), control: bytes[at('control')] };
}
async function spot1(page: Page) {
  const f = await A(page, `const f = a.show.fixtures.find(f => f.name === 'Spot 1'); return { u: f.universe, ad: f.address, t: f.typeId }`);
  const t = f.t === SPOT_A.id ? SPOT_A : SPOT_B, n = t.modes[0].channels.length;
  let last = '';
  for (let k = 0; k < 20; k++) {
    const b = (await channels(f.u, f.ad - 1 + n)).slice(f.ad - 1);
    const now = JSON.stringify(decode(t, b));
    if (now === last) return JSON.parse(now);
    last = now; await page.waitForTimeout(150);
  }
  return JSON.parse(last);
}
async function cueOn(page: Page, n: number) {
  await A(page, `a.jump(a.show.cueLists[0].id, arg)`, n - 1);
  await skipClock(page, 5);
  await page.waitForTimeout(300);
}
const SAMPLE = [2, 3, 4, 8, 10];

test('R57-1/2/3/6/7/9: the 8 spots replaced by the rental model onto universe 1: gobos by name, Control on its channel, the busk preset by angle, the done screen says what to check', async ({ page }) => {
  test.setTimeout(180_000);
  const show: any = buildShow(12);
  show.presets.push({ id: 'pBusk', name: 'Busk far right', kind: 'position', values: { pan: 0.85, tilt: 0.7 } });
  show.pages[0].widgets.push({ id: 'w6', type: 'preset', preset: 'pBusk', group: 'gS' });
  await openRental(page, show);
  const before: Record<number, any> = {};
  for (const n of SAMPLE) { await cueOn(page, n); before[n] = await spot1(page); }
  await A(page, `a.releaseAll(); a.programmer = {}; a.tapPreset('pBusk', 'gS')`);
  await page.waitForTimeout(600);
  const buskBefore = await spot1(page);
  await A(page, `a.tapPreset('pBusk', 'gS'); a.programmer = {}`);

  // the dialog: Replace the 8 selected with..., the rental model, universe 1, in a row from 1
  await tab(page, 'Fixtures');
  const row = (n: string) => page.locator(`.fl [data-fixture="${n}"]`);
  await row('Spot 1').click(); await row('Spot 8').click({ modifiers: ['Shift'] });
  await row('Spot 8').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Replace the 8 selected with…' }).click();
  const rp = page.getByRole('dialog', { name: 'Replace 8 lights' });
  await rp.getByLabel('The new light').selectOption({ label: 'Other Spot 630' });
  await rp.getByLabel('Universe for all of them').fill('1');
  await rp.getByText('In a row from').click();
  await rp.getByLabel('First address').fill('1');
  await rp.getByLabel('First address').press('Tab');
  await expect(rp.locator('tr[data-light="Spot 8"]')).toContainText('1.113 to 128');
  await rp.getByRole('button', { name: 'Replace 8' }).click();
  // R57-7: what to check
  const check = rp.getByRole('status', { name: 'What to check' });
  await expect(check).toContainText(/Gobos: 4 found by name; Triangle isn't on Other Spot 630 \(now \w+\)/);
  await expect(check).toContainText(/Magenta: no slot on Other Spot 630, now UV/);
  await expect(check).toContainText(/Orange: no slot on Other Spot 630, now CTO/);
  await expect(check).toContainText('Effects on Spot 1 to Spot 8 move by a part of their range: 17 % bigger on Other Spot 630');
  // (Control found its channel by name: nothing dropped, R57-3)
  await expect(check).not.toContainText('set by number');
  await check.getByRole('button', { name: 'Move by the stage' }).click();
  await expect(check).toContainText('Effects move by the stage now');
  expect(await A(page, `return a.show.settings.stageMoves`)).toBe(true);
  await rp.getByRole('button', { name: 'Done' }).click();
  expect(await A(page, `return a.show.fixtures.filter(f => f.name.startsWith('Spot')).map(f => f.universe + '.' + f.address + ' ' + f.typeId)`)).toEqual(
    Array.from({ length: 8 }, (_, i) => `1.${1 + i * 16} ${SPOT_B.id}`));

  // on the wire, cue by cue: the same gobo (where the new wheel has it), the same angle, Control 200 in cue 10
  for (const n of SAMPLE) {
    await cueOn(page, n);
    const now = await spot1(page);
    if (before[n].gobo !== 'Triangle') expect(now.gobo, `cue ${n}`).toBe(before[n].gobo);
    expect(Math.abs(now.pan - before[n].pan), `cue ${n} pan`).toBeLessThanOrEqual(1.5);
    expect(Math.abs(now.tilt - before[n].tilt), `cue ${n} tilt`).toBeLessThanOrEqual(1.5);
    expect(now.control, `cue ${n} control`).toBe(before[n].control);
  }
  expect(before[10].control).toBe(200);
  // R57-2: the busk button no cue uses lands where it did
  await A(page, `a.releaseAll(); a.programmer = {}; a.tapPreset('pBusk', 'gS')`);
  await page.waitForTimeout(600);
  const buskAfter = await spot1(page);
  expect(Math.abs(buskAfter.pan - buskBefore.pan)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(buskAfter.tilt - buskBefore.tilt)).toBeLessThanOrEqual(1.5);
  // Undo: the stage setting is its own step, the swap of all 8 one more (the busk taps add steps of their own)
  await A(page, `a.tapPreset('pBusk', 'gS'); a.programmer = {}`);
  const steps = await A(page, `for (let k = 1; k <= 8; k++) { a.undo(); if (a.show.fixtures.find(f => f.name === 'Spot 1').typeId !== arg) return [k, a.show.settings.stageMoves ?? null, a.show.fixtures.filter(f => f.typeId === arg).length]; } return null`, SPOT_B.id);
  expect(steps?.slice(1)).toEqual([null, 0]);
});

// Spot 1's pan swing in degrees over the last 3 s the fake box got (the circle goes round in 2 s at
// 120 BPM; coarse+fine where it has a fine byte, the two read at the same frames)
async function panSwing(uni: number, addr: number, fine: boolean, range: number) {
  // (both lists are the same frames in the same order)
  const hi = await history(uni, addr), lo = fine ? await history(uni, addr + 1) : null;
  const end = hi[hi.length - 1][0];
  const d = hi.map(([t, v], i) => [t, ((lo ? ((v << 8) | lo[i][1]) / 65535 : v / 255) - 0.5) * range]).filter(([t]) => t >= end - 3000).map(([, x]) => x);
  return +(Math.max(...d) - Math.min(...d)).toFixed(1);
}
test('R57-6: the circle on the wider head after Move by the stage is as many degrees as on the designer\'s', async ({ page }) => {
  test.setTimeout(120_000);
  await openRental(page, buildShow(4));
  const spots = await ids(page, 'Spot');
  const circle = async () => { await A(page, `a.releaseAll(); a.programmer = {}; for (const id of arg) a.programmer[id] = { intensity: 1, pan: 0.5, tilt: 0.6 }; a.toggleEffect('eCircle')`, spots); await page.waitForTimeout(4500); };
  await circle();
  const before = await panSwing(0, 33, false, 540);
  await A(page, `a.releaseAll(); a.programmer = {}; const at = {}; arg.forEach((id, i) => at[id] = 129 + i * 16); return a.replaceLights(at, a.types.get('${SPOT_B.id}'), '16ch', { quiet: true }).stage`, spots);
  await A(page, `a.moveByStage()`);
  await resetFake();
  await circle();
  const after = await panSwing(0, 131, true, 630);
  expect(before).toBeGreaterThan(60);
  expect(Math.abs(after - before), `${before} degrees before, ${after} after`).toBeLessThanOrEqual(3);
  await A(page, `a.releaseAll()`);
});

test('R57-4/9: PARs into 8ch with two not here tonight: Replace counts them out of the way, Patch the 6 selected has a mode', async ({ page }) => {
  await openRental(page);
  const spots = await ids(page, 'Spot'), pars = await ids(page, 'PAR');
  await A(page, `a.repatch(arg, { universe: 1, start: 1 })`, spots);
  await A(page, `a.setAbsent(arg, true)`, pars.slice(6));
  await tab(page, 'Fixtures');
  const row = (n: string) => page.locator(`.fl [data-fixture="${n}"]`);
  await row('PAR 1').click(); await row('PAR 6').click({ modifiers: ['Shift'] });
  // R57-4: Replace with 8ch in a row from 1: PAR 7 and 8's addresses are free
  await row('PAR 6').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Replace the 6 selected with…' }).click();
  const rp = page.getByRole('dialog', { name: 'Replace 6 lights' });
  await rp.getByLabel('Mode of the new lights').selectOption({ label: '8ch (8 ch)' });
  await rp.getByText('In a row from').click();
  await rp.getByLabel('First address').fill('1');
  await rp.getByLabel('First address').press('Tab');
  for (const [i, a] of [1, 9, 17, 25, 33, 41].entries()) await expect(rp.locator(`tr[data-light="PAR ${i + 1}"] td`).nth(2)).toHaveText(`${a} to ${a + 7}`);
  await expect(rp.getByRole('button', { name: 'Replace 6' })).toBeEnabled();
  await rp.getByRole('button', { name: 'Cancel' }).click();
  // R57-9: Patch the 6 selected, mode 8ch, from 1
  await row('PAR 6').click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Patch the 6 selected/ }).click();
  const pm = page.getByRole('dialog', { name: 'Patch 6 lights' });
  await pm.getByLabel('Mode for all').selectOption('8ch');
  await expect(pm.getByRole('status').first()).toContainText('Each keeps its own address, in 8ch');
  await pm.getByLabel('Start address').fill('1');
  await expect(pm.getByRole('status').first()).toContainText('6 lights, 48 channels: 1 to 48 on universe 0');
  await pm.getByRole('button', { name: 'Patch them', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Patched 6 lights from 1 on universe 0, mode 8ch');
  expect(await A(page, `return a.show.fixtures.filter(f => arg.includes(f.id)).map(f => f.mode + '@' + f.address)`, pars.slice(0, 6))).toEqual([1, 9, 17, 25, 33, 41].map((x) => `8ch@${x}`));
  expect(await A(page, `return [...a.clashing()].length`)).toBe(0);
  // on the wire, cue 1: PAR 1 (blue at 0.7) in 8ch, dimmer first; PAR 2's white on its white LED
  await cueOn(page, 1);
  await expect.poll(async () => (await channels(0, 16)).join(',')).toBe([179, 0, 0, 255, 0, 0, 0, 0, 179, 0, 0, 0, 255, 0, 0, 0].join(','));
  // one Undo: back in 4ch at their old addresses
  await A(page, `a.undo()`);
  expect(await A(page, `return a.show.fixtures.filter(f => arg.includes(f.id)).map(f => f.mode + '@' + f.address)`, pars.slice(0, 6))).toEqual([1, 5, 9, 13, 17, 21].map((x) => `4ch@${x}`));
});

test('R57-5: the rental\'s patch sheet changes the heads\' type: the positions past the reach are said with it, not on the next swap', async ({ page }) => {
  await openRental(page);
  const spots = await ids(page, 'Spot'), pars = await ids(page, 'PAR');
  // (the show was moved onto the 630 heads first; one cue at pan 0.97, past the 540 head's reach)
  await A(page, `const at = {}; arg.forEach((id, i) => at[id] = 129 + i * 16); a.replaceLights(at, a.types.get('${SPOT_B.id}'), '16ch', { quiet: true }); a.show.cueLists[0].cues[2].values[arg[0]].pan = 0.97; a.checkpoint()`, spots);
  await page.locator('.top').getByRole('button', { name: 'More', exact: true }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: /The patch as a spreadsheet/ }).click();
  const d = page.getByRole('dialog', { name: 'The patch as a spreadsheet' });
  const sheet = ['Name,Maker,Type,Mode,Universe,Address', ...spots.map((_, i) => `Spot ${i + 1},Acme,Spot 575,11ch,1,${1 + i * 11}`)].join('\n');
  await d.getByLabel('Patch CSV file').setInputFiles({ name: 'rental.csv', mimeType: 'text/csv', buffer: Buffer.from(sheet) });
  await expect(d.getByRole('status')).toContainText('8 changed');
  await d.getByRole('button', { name: /^Apply/ }).click();
  const said = page.locator('.toast').filter({ hasText: 'Patch from rental.csv' });
  await expect(said).toContainText('8 changed');
  await expect(said).toContainText('1 position in the looks is past what the new head can reach');
  // the next swap, a PAR into 8ch, says nothing about positions
  expect(await A(page, `return a.setMode(arg, '8ch', [], true)`, pars[0])).not.toMatch(/position/);
});

test('R57-8: the maker\'s corrected PAR file in My fixtures: Use the new one here fixes the show\'s type in place, values kept', async ({ page }) => {
  const show: any = buildShow(4);
  show.cueLists[0].cues[1].values.p1.raw = { 3: 120 };
  await openRental(page, show);
  const fixed = JSON.parse(JSON.stringify(PAR));
  fixed.modes[0].channels = [fixed.modes[0].channels[3], ...fixed.modes[0].channels.slice(0, 3)];
  await page.locator('.top').getByRole('button', { name: 'More', exact: true }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: /My fixtures \(the types kept/ }).click();
  const d = page.getByRole('dialog', { name: 'My fixtures' });
  await d.getByLabel('Fixture types file').setInputFiles({ name: 'Acme Par 18.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'luxdmx-types', types: [fixed] })) });
  const offer = d.getByRole('status').filter({ hasText: 'Acme Par 18 in this show is older' });
  await expect(offer).toBeVisible();
  await offer.getByRole('button', { name: 'Use the new one here' }).click();
  await expect(page.locator('.toast')).toContainText('Acme Par 18: the new one is in this show now, for its 8 lights');
  await expect(offer).toBeHidden();
  expect(await A(page, `return [a.types.get('${PAR.id}').modes[0].channels.map(c => c.name).join(' '), a.show.fixtureTypes.filter(t => t.id.startsWith('${PAR.id}')).length, JSON.stringify(a.show.cueLists[0].cues[1].values.p1.raw)]`)).toEqual(['Dimmer Red Green Blue', 1, '{"0":120}']);
  // cue 1, PAR 1 blue at 0.7: dimmer first on the wire now, as the real light wants it
  await page.keyboard.press('Escape');
  await cueOn(page, 1);
  await expect.poll(async () => (await channels(0, 4)).join(',')).toBe('179,0,0,255');
});

test('R57-8: the same corrected file opened in Add: it offers Use the new one here instead of a "(2)" next to it', async ({ page }) => {
  // (the show's PAR came from an Open Fixture Library file once: the corrected one has its name)
  const show: any = buildShow(4), id = 'ofl:user/acme-par';
  show.fixtureTypes = show.fixtureTypes.map((t: any) => (t.id === PAR.id ? { ...t, id, source: 'ofl', modes: [t.modes[0]] } : t));
  for (const f of show.fixtures) if (f.typeId === PAR.id) f.typeId = id;
  show.cueLists[0].cues[1].values.p1.raw = { 3: 120 };
  await openRental(page, show);
  const ofl = { name: 'Par 18', categories: ['Color Changer'], availableChannels: { Dimmer: { capability: { type: 'Intensity' } }, Red: { capability: { type: 'ColorIntensity', color: 'Red' } }, Green: { capability: { type: 'ColorIntensity', color: 'Green' } }, Blue: { capability: { type: 'ColorIntensity', color: 'Blue' } } }, modes: [{ name: '4ch', channels: ['Dimmer', 'Red', 'Green', 'Blue'] }] };
  await tab(page, 'Fixtures');
  await page.locator('.fl').getByRole('button', { name: 'Add', exact: true }).first().click();
  const mine = page.getByRole('dialog', { name: 'These are my lights' }), add = page.getByRole('dialog', { name: 'Add fixtures' });
  await expect(mine.or(add).first()).toBeVisible();
  if (await mine.isVisible()) await mine.getByRole('button', { name: 'One by one from the library instead' }).click();
  await add.locator('input[type=file]').setInputFiles({ name: 'acme-par.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(ofl)) });
  const q = page.getByRole('dialog', { name: /Par 18 in this show is older/ });
  await expect(q).toBeVisible();
  await q.getByRole('button', { name: 'Use the new one here' }).click();
  await expect(page.locator('.toast')).toContainText('the new one is in this show now, for its 8 lights');
  expect(await A(page, `return [a.types.get(arg).modes[0].channels.map(c => c.name).join(' '), a.show.fixtureTypes.filter(t => t.id.startsWith(arg)).length, JSON.stringify(a.show.cueLists[0].cues[1].values.p1.raw)]`, id)).toEqual(['Dimmer Red Green Blue', 1, '{"0":120}']);
});

test('R57-F1a: Show them on a line of the done screen: the cue list shows only those cues, Show all brings the rest back', async ({ page }) => {
  await openRental(page, buildShow(12));
  // the cues with Triangle on Spot 1 (the designer's wheel: 0.8)
  const triangle = await A(page, `return a.show.cueLists[0].cues.filter(q => q.values.s1.gobo === 0.8).map(q => q.name)`) as string[];
  expect(triangle.length).toBeGreaterThan(0);
  await tab(page, 'Fixtures');
  const row = (n: string) => page.locator(`.fl [data-fixture="${n}"]`);
  await row('Spot 1').click(); await row('Spot 8').click({ modifiers: ['Shift'] });
  await row('Spot 8').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Replace the 8 selected with…' }).click();
  const rp = page.getByRole('dialog', { name: 'Replace 8 lights' });
  await rp.getByLabel('The new light').selectOption({ label: 'Other Spot 630' });
  await rp.getByLabel('Universe for all of them').fill('1');
  await rp.getByText('In a row from').click();
  await rp.getByLabel('First address').fill('1');
  await rp.getByLabel('First address').press('Tab');
  await rp.getByRole('button', { name: 'Replace 8' }).click();
  const check = rp.getByRole('status', { name: 'What to check' });
  const goboLine = check.locator('li').filter({ hasText: 'Triangle isn\'t on' });
  await expect(goboLine).toContainText(`(${triangle.length} cue${triangle.length === 1 ? '' : 's'})`);
  // (a line about no cues has no button: the effects one)
  await expect(check.locator('li').filter({ hasText: 'Effects on' }).getByRole('button')).toHaveCount(0);
  await goboLine.getByRole('button', { name: /^Show them/ }).click();
  await expect(rp).toBeHidden();
  const bar = page.getByRole('status', { name: 'Cue filter' });
  await expect(bar).toContainText(/Only the cues with: Gobos: 4 found by name; Triangle isn't on Other Spot 630/);
  await expect(page.locator('.deck .card')).toHaveCount(triangle.length);
  expect(await page.locator('.deck .card').evaluateAll((els) => els.map((e) => e.getAttribute('data-cue')))).toEqual(triangle);
  // the arrows go over the cards shown
  await page.locator('.deck .card').first().click();
  await page.locator('.deck .cards').press('End');
  await expect(page.locator('.deck .card.sel')).toHaveAttribute('data-cue', triangle[triangle.length - 1]);
  await bar.getByRole('button', { name: 'Show all' }).click();
  await expect(bar).toBeHidden();
  await expect(page.locator('.deck .card')).toHaveCount(12);
});

test('R57-F1b: the maker\'s corrected file as QLC+ (another id, the same maker and model) opened in Add: Use the new one here', async ({ page }) => {
  const show: any = buildShow(4);
  show.cueLists[0].cues[1].values.p1.raw = { 3: 120 };
  await openRental(page, show);
  const qxf = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE FixtureDefinition>
<FixtureDefinition xmlns="http://www.qlcplus.org/FixtureDefinition">
 <Manufacturer>Acme</Manufacturer>
 <Model>Par 18</Model>
 <Type>Color Changer</Type>
 <Channel Name="Dimmer" Preset="IntensityMasterDimmer"/>
 <Channel Name="Red" Preset="IntensityRed"/>
 <Channel Name="Green" Preset="IntensityGreen"/>
 <Channel Name="Blue" Preset="IntensityBlue"/>
 <Mode Name="4ch">
  <Channel Number="0">Dimmer</Channel>
  <Channel Number="1">Red</Channel>
  <Channel Number="2">Green</Channel>
  <Channel Number="3">Blue</Channel>
 </Mode>
</FixtureDefinition>`;
  await tab(page, 'Fixtures');
  await page.locator('.fl').getByRole('button', { name: 'Add', exact: true }).first().click();
  const mine = page.getByRole('dialog', { name: 'These are my lights' }), add = page.getByRole('dialog', { name: 'Add fixtures' });
  await expect(mine.or(add).first()).toBeVisible();
  if (await mine.isVisible()) await mine.getByRole('button', { name: 'One by one from the library instead' }).click();
  await add.locator('input[type=file]').setInputFiles({ name: 'Acme-Par-18.qxf', mimeType: 'application/xml', buffer: Buffer.from(qxf) });
  const q = page.getByRole('dialog', { name: /Acme Par 18 in this show is older/ });
  await expect(q).toBeVisible();
  await q.getByRole('button', { name: 'Use the new one here' }).click();
  await expect(page.locator('.toast')).toContainText('the new one is in this show now, for its 8 lights');
  expect(await A(page, `return [a.types.get(arg).modes[0].channels.map(c => c.name).join(' '), a.show.fixtureTypes.filter(t => /par/i.test(t.model)).length, a.show.fixtures.filter(f => f.typeId === arg).length, JSON.stringify(a.show.cueLists[0].cues[1].values.p1.raw)]`, PAR.id)).toEqual(['Dimmer Red Green Blue', 1, 8, '{"0":120}']);
  // cue 1, PAR 1 blue at 0.7: dimmer first on the wire now
  await page.keyboard.press('Escape');
  await cueOn(page, 1);
  await expect.poll(async () => (await channels(0, 4)).join(',')).toBe('179,0,0,255');
});

test('R57-F1c: Bring in the designer\'s list onto the rental spots: gobos by name, Control on its channel on the wire, Triangle said', async ({ page }) => {
  test.setTimeout(120_000);
  const designer: any = buildShow(12);
  designer.meta.name = 'Designer';
  await openRental(page, designer);
  // what the designer's spot shows on the wire, cue by cue
  const before: Record<number, any> = {};
  for (const n of [2, 3, 10, 11]) { await cueOn(page, n); before[n] = await spot1(page); }
  await A(page, `a.releaseAll()`);
  await stored(page);
  // tonight's show: the same rig, the spots swapped for the rental's, no cues of its own yet
  const tonight: any = buildShow(12);
  tonight.meta.name = 'Rental night';
  tonight.cueLists = [{ id: 'L0', name: 'Walk-in', cues: [] }];
  tonight.timeline.items = [];
  await page.evaluate(async (text) => {
    await (window as any).__luxdmx.importShow(new File([text], 'Rental night.luxdmx.json', { type: 'application/json' }));
  }, JSON.stringify(tonight));
  const q = page.getByRole('dialog', { name: 'This show is on stage' });
  if (await q.isVisible().catch(() => false)) await q.getByRole('button', { name: 'On stage' }).click();
  await expect.poll(() => A(page, `return a.show.meta.name`)).toBe('Rental night');
  await A(page, `const at = {}; a.show.fixtures.filter(f => f.name.startsWith('Spot')).forEach((f, i) => (at[f.id] = 1 + i * 16)); a.replaceLights(at, a.types.get(arg), '16ch', { universe: 1, quiet: true })`, SPOT_B.id);
  await stored(page);
  await page.locator('.top .show').click();
  await page.getByRole('dialog', { name: 'Shows' }).getByRole('button', { name: 'Bring in from another show…' }).click();
  const d = page.getByRole('dialog', { name: 'Bring in from another show' });
  await d.getByLabel('Bring in from').selectOption({ label: 'Designer' });
  await d.getByRole('checkbox', { name: /^Show/ }).check();
  await d.getByRole('button', { name: 'Bring them in' }).click();
  await expect(d).toBeHidden();
  await expect(page.locator('.toast')).toContainText(/On the lights here: Gobos: 4 found by name; Triangle isn't on Other Spot 630/);
  await expect(page.locator('.toast')).not.toContainText('set by number');
  // on the wire, the brought list: the designer's gobo by its name (Triangle isn't there), Control 200 in cue 10
  const list = await A(page, `return a.show.cueLists.find(l => l.name !== 'Walk-in').id`) as string;
  for (const n of [2, 3, 10, 11]) {
    await A(page, `a.jump(arg[0], arg[1])`, [list, n - 1]);
    await skipClock(page, 5);
    await page.waitForTimeout(300);
    const now = await spot1(page);
    if (before[n].gobo !== 'Triangle') expect(now.gobo, `cue ${n}`).toBe(before[n].gobo);
    expect(now.control, `cue ${n} control`).toBe(before[n].control);
  }
  expect(before[10].control).toBe(200);
  expect(new Set(Object.values(before).map((b) => b.gobo)).size).toBeGreaterThan(2);
});

test('R57-10: the designer\'s show on universes 5 and 6: one press moves them onto 0 and 1, addresses kept', async ({ page }) => {
  const show: any = buildShow(4);
  for (const f of show.fixtures) f.universe = f.id.startsWith('p') ? 5 : 6;
  await openRental(page, show);
  const banner = page.getByTestId('pixels-unserved');
  await expect(banner).toContainText('No box plays universe 5, 6');
  await banner.getByRole('button', { name: 'Move them to 0 and 1 (what the box plays)' }).click();
  await expect(page.locator('.toast')).toContainText('16 lights moved: universe 5 to 0, universe 6 to 1, every address kept');
  await expect(banner).toBeHidden();
  expect(await A(page, `return a.show.fixtures.map(f => f.universe + '.' + f.address)`)).toEqual(show.fixtures.map((f: any) => `${f.universe - 5}.${f.address}`));
  await cueOn(page, 1);
  await expect.poll(async () => (await channels(0, 4)).join(',')).toBe('0,0,255,179');
  await A(page, `a.undo()`);
  await expect(banner).toBeVisible();
});

test('R58-1: Spot 1 swapped in its Patch tab: the message has What to check, its Triangle line Show them filters the cue list', async ({ page }) => {
  await openRental(page, buildShow(12));
  const triangle = await A(page, `return a.show.cueLists[0].cues.filter(q => q.values.s1.gobo === 0.8).map(q => q.name)`) as string[];
  expect(triangle.length).toBeGreaterThan(0);
  await tab(page, 'Fixtures');
  await page.locator('.fl [data-fixture="Spot 1"]').dblclick();
  const patch = page.getByRole('dialog', { name: 'Patch: Spot 1' });
  await patch.getByLabel('Fixture type').selectOption(SPOT_B.id);
  const toast = page.locator('.toast');
  await expect(toast).toContainText('Triangle isn\'t on');
  await toast.getByRole('button', { name: 'What to check' }).click();
  const d = page.getByRole('dialog', { name: 'What to check' });
  const goboLine = d.locator('li').filter({ hasText: 'Triangle isn\'t on' });
  await expect(goboLine).toContainText(`(${triangle.length} cue${triangle.length === 1 ? '' : 's'})`);
  await goboLine.getByRole('button', { name: /^Show them/ }).click();
  await expect(d).toBeHidden();
  if (await patch.isVisible()) await page.keyboard.press('Escape');
  await expect(page.getByRole('status', { name: 'Cue filter' })).toContainText('Triangle isn\'t on Other Spot 630');
  expect(await page.locator('.deck .card').evaluateAll((els) => els.map((e) => e.getAttribute('data-cue')))).toEqual(triangle);
});

test('R58-1: the rental\'s patch sheet swaps the spots: the dialog stays on what to check, Show them filters the cue list', async ({ page }) => {
  await openRental(page, buildShow(12));
  const spots = await ids(page, 'Spot');
  await page.locator('.top').getByRole('button', { name: 'More', exact: true }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: /The patch as a spreadsheet/ }).click();
  const d = page.getByRole('dialog', { name: 'The patch as a spreadsheet' });
  const sheet = ['Name,Maker,Type,Mode,Universe,Address', ...spots.map((_, i) => `Spot ${i + 1},Other,Spot 630,16ch,1,${1 + i * 16}`)].join('\n');
  await d.getByLabel('Patch CSV file').setInputFiles({ name: 'rental.csv', mimeType: 'text/csv', buffer: Buffer.from(sheet) });
  await expect(d.getByRole('status').first()).toContainText('8 changed');
  await d.getByRole('button', { name: /^Apply/ }).click();
  const check = d.getByRole('status', { name: 'What to check' });
  const goboLine = check.locator('li').filter({ hasText: 'Triangle isn\'t on' });
  await expect(goboLine).toBeVisible();
  await goboLine.getByRole('button', { name: /^Show them/ }).click();
  await expect(d).toBeHidden();
  await expect(page.getByRole('status', { name: 'Cue filter' })).toContainText('Triangle isn\'t on Other Spot 630');
  await expect(page.locator('.deck .card').first()).toBeVisible();
});

test('R58-1: an Open Fixture Library file as the site saves it (maker_fixture.json) keeps its maker: the corrected PAR is offered in place', async ({ page }) => {
  // (the show's PAR is American DJ's Dotz Par, in the library's index the app ships; the file says
  // only its name, as Open Fixture Library files do)
  const show: any = buildShow(4);
  show.fixtureTypes = show.fixtureTypes.map((t: any) => (t.id === PAR.id ? { ...t, manufacturer: 'American DJ', model: 'Dotz Par', modes: [t.modes[0]] } : t));
  show.cueLists[0].cues[1].values.p1.raw = { 3: 120 };
  await openRental(page, show);
  const ofl = { name: 'Dotz Par', categories: ['Color Changer'], availableChannels: { Dimmer: { capability: { type: 'Intensity' } }, Red: { capability: { type: 'ColorIntensity', color: 'Red' } }, Green: { capability: { type: 'ColorIntensity', color: 'Green' } }, Blue: { capability: { type: 'ColorIntensity', color: 'Blue' } } }, modes: [{ name: '4ch', channels: ['Dimmer', 'Red', 'Green', 'Blue'] }] };
  await tab(page, 'Fixtures');
  await page.locator('.fl').getByRole('button', { name: 'Add', exact: true }).first().click();
  const mine = page.getByRole('dialog', { name: 'These are my lights' }), add = page.getByRole('dialog', { name: 'Add fixtures' });
  await expect(mine.or(add).first()).toBeVisible();
  if (await mine.isVisible()) await mine.getByRole('button', { name: 'One by one from the library instead' }).click();
  await add.locator('input[type=file]').setInputFiles({ name: 'american-dj_dotz-par.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(ofl)) });
  const q = page.getByRole('dialog', { name: /American DJ Dotz Par in this show is older/ });
  await expect(q).toBeVisible();
  await q.getByRole('button', { name: 'Use the new one here' }).click();
  await expect(page.locator('.toast')).toContainText('the new one is in this show now, for its 8 lights');
  expect(await A(page, `return [a.types.get(arg).modes[0].channels.map(c => c.name).join(' '), a.types.get(arg).manufacturer, JSON.stringify(a.show.cueLists[0].cues[1].values.p1.raw)]`, PAR.id)).toEqual(['Dimmer Red Green Blue', 'American DJ', '{"0":120}']);
});
