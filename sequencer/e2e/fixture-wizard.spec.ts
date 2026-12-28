import type { Page } from '@playwright/test';
import { channels, expect, openConnected, patch, resetFake, selectAll, tab, test, openLibrary, dimmerNeverFlashes } from './helpers';

test.beforeEach(async ({ page }) => {
  await resetFake();
  // (these read the raw values on the wire: full brightness; the gentle start has its own test)
  await page.addInitScript(() => localStorage.setItem('luxdmx.seq.gentletry', JSON.stringify({ v: 1, data: false })));
});
const addDialog = (page: Page) => page.getByRole('dialog', { name: 'Add fixtures' });
async function openAdd(page: Page) {
  await tab(page, 'Fixtures');
  await openLibrary(page);
}

// Making a type from a usual layout and checking it on the light; then the patched light matched to
// the picture (which way it turns, its beam, how bright) and a whole group placed and turned at once.
const fixtures = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as any).__luxdmx.show.fixtures)));
const modeOf = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx, f = a.show.fixtures[0]; return JSON.parse(JSON.stringify(a.modeOf(f.id).channels)); });
async function patched(page: Page, type: string, n: number) {
  await openConnected(page);
  await patch(page, type, n, 0, 'Head');
}
async function mounting(page: Page, what: RegExp) {
  await tab(page, 'Fixtures');
  await selectAll(page);
  await page.locator('.fl li[data-fixture]').first().click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: what }).click();
  return page.getByRole('dialog', { name: /^Patch/ });
}

// A light nobody knows, in a living room: tried gently at first (what makes light at 40 %, the strobe
// slow), Full brightness puts the slider's value out as it is, and that's kept for next time
test('trying an unknown light starts gently: 40 % and a slow strobe, until Full brightness', async ({ page }) => {
  await page.addInitScript(() => localStorage.removeItem('luxdmx.seq.gentletry'));        // (as on a fresh browser)
  await openConnected(page);
  await openAdd(page);
  await addDialog(page).getByRole('button', { name: 'Make my own…' }).click();
  const ed = page.getByRole('dialog', { name: 'New fixture type' });
  await ed.getByLabel('Start from a usual layout').selectOption('gen-drgbws');
  await ed.getByRole('button', { name: 'Check them on the fixture…' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect.poll(() => channels(0, 6)).toEqual([102, 102, 102, 102, 102, 0]);
  await page.getByRole('button', { name: "That's right" }).click();
  // the dimmer's walk (R44-2): that channel at its real value, so its top (a strobe on cheap lights)
  // is seen; the colours stay gentle. "It never flashes" only once it's been at the top
  const never = page.getByRole('button', { name: 'It never flashes: next channel' });
  await expect(never).toBeDisabled();
  await page.getByLabel('Test value').fill('255');
  await expect.poll(() => channels(0, 6)).toEqual([255, 102, 102, 102, 102, 0]);
  await never.click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: "That's right" }).click();
  await expect(page.getByText(/flashes, faster/)).toBeVisible();                   // (the strobe's turn)
  await page.getByLabel('Test value').fill('255');
  await expect.poll(() => channels(0, 6)).toEqual([102, 102, 102, 102, 102, 50]);
  await page.getByLabel('Full brightness').check();
  await expect.poll(() => channels(0, 6)).toEqual([255, 255, 255, 255, 255, 255]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('luxdmx.seq.gentletry')!).data)).toBe(false);
});

test('a type from a usual layout, checked on the light: right, something else, the gobos found one by one', async ({ page }) => {
  await openConnected(page);
  await openAdd(page);
  await addDialog(page).getByRole('button', { name: 'Make my own…' }).click();
  const ed = page.getByRole('dialog', { name: 'New fixture type' });
  await ed.getByLabel('Model').fill('Club spot');
  await ed.getByLabel('Start from a usual layout').selectOption('gen-drgbws');
  await expect(ed.getByLabel('Mode name')).toHaveValue('6 ch');
  await ed.getByRole('button', { name: 'Check them on the fixture…' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  // the dimmer tried: the light is white meanwhile, so there's something to see
  await expect.poll(() => channels(0, 6)).toEqual([255, 255, 255, 255, 255, 0]);
  await page.getByRole('button', { name: "That's right" }).click();
  await dimmerNeverFlashes(page);
  await expect.poll(() => channels(0, 6)).toEqual([255, 255, 0, 0, 0, 0]);             // red: alone
  await page.getByRole('button', { name: 'Green', exact: true }).click();             // (it's green on this one)
  await page.getByRole('button', { name: 'Red', exact: true }).click();
  await page.getByRole('button', { name: "That's right" }).click();
  // the white one is a gobo wheel: its values, with the light white
  await page.getByRole('button', { name: 'Gobo wheel', exact: true }).click();
  const walk = page.getByLabel('Its values');
  await walk.getByRole('button', { name: 'A new one starts at 0' }).click();
  await page.getByLabel('Test value').fill('20');
  await expect.poll(() => channels(0, 6)).toEqual([255, 255, 255, 255, 20, 0]);
  await walk.getByRole('button', { name: 'A new one starts at 20' }).click();
  await walk.getByLabel('Pattern from 20').selectOption('Star');
  await page.getByRole('button', { name: 'Next channel' }).click();
  await page.getByRole('button', { name: 'The rest is right, done' }).click();
  await expect.poll(() => channels(0, 6)).toEqual([0, 0, 0, 0, 0, 0]);
  await expect(ed.getByLabel('Channel 2 function')).toHaveValue('green');
  await ed.getByLabel('Beam, narrowest').fill('12');
  await ed.getByLabel('Beam, narrowest').press('Tab');
  await ed.getByRole('button', { name: 'Save type' }).click();
  await addDialog(page).getByLabel('How many').fill('1');
  await addDialog(page).getByRole('button', { name: /^Add \d+ × / }).click();
  await expect(addDialog(page)).toBeHidden();
  const chs = await modeOf(page);
  expect(chs.map((c: any) => c.attr)).toEqual(['intensity', 'green', 'red', 'blue', 'gobo', 'strobe']);
  expect(chs[4].ranges.map((r: any) => [r.from, r.to, r.label, r.kind])).toEqual([[0, 19, 'Open', 'slot'], [20, 255, 'Star', 'slot']]);
  expect(await page.evaluate(() => { const a = (window as any).__luxdmx; return a.types.get(a.show.fixtures[0].typeId).physical.beamDeg; })).toEqual([12, 12]);
});

test('the wizard never drives a flame, a fog or a winch channel of the layout it checks', async ({ page }) => {
  await openConnected(page);
  await openAdd(page);
  await addDialog(page).getByRole('button', { name: 'Make my own…' }).click();
  const ed = page.getByRole('dialog', { name: 'New fixture type' });
  for (const [i, a] of ['flame', 'hoist', 'red'].entries()) { await ed.getByRole('button', { name: '+ Channel' }).click(); await ed.getByLabel(`Channel ${i + 1} function`).selectOption(a); }
  await ed.getByRole('button', { name: 'Check them on the fixture…' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  for (let i = 0; i < 2; i++) {
    await expect(page.getByLabel('Test value')).toBeDisabled();
    await page.waitForTimeout(250);
    expect((await channels(0, 3)).slice(0, 2)).toEqual([0, 0]);
    await page.getByRole('button', { name: "That's right" }).click();
  }
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 255]);
});

test('which way a head turns: asked, with the real one swinging; a table with pan and tilt mixed up is put right', async ({ page }) => {
  await patched(page, 'gen-mover8', 2);
  const dlg = await mounting(page, /^Mounting of the 2 selected/);
  await expect(dlg.getByLabel('Set up', { exact: true })).toHaveValue('sel');          // (opened for both: set up for both)
  await dlg.getByRole('button', { name: 'Check which way it turns…' }).click();
  const ask = dlg.getByRole('group', { name: 'Which way it turns' });
  await expect.poll(async () => (await channels(0, 1))[0], { timeout: 6000 }).toBeGreaterThan(140);   // it swings, for real
  await expect.poll(async () => (await channels(0, 1))[0], { timeout: 6000 }).toBe(128);
  await ask.getByRole('button', { name: 'goes the other way' }).click();
  await expect.poll(async () => (await fixtures(page)).map((f: any) => !!f.panReversed)).toEqual([true, true]);
  await ask.getByRole('button', { name: 'does the same' }).click();
  await ask.getByRole('button', { name: 'pans instead' }).click();
  expect((await modeOf(page)).slice(0, 2).map((c: any) => c.attr)).toEqual(['tilt', 'pan']);
  await ask.getByRole('button', { name: 'does the same' }).click();
  await ask.getByRole('button', { name: 'does the same' }).click();
  await expect(dlg.getByText('the picture turns like the real one')).toBeVisible();
});

test('the beam measured (a zoom that runs the other way too) and the brightness matched by eye: pictures only', async ({ page }) => {
  await patched(page, 'gen-wash', 2);
  const dlg = await mounting(page, /^Mounting of the 2 selected/);
  await dlg.getByRole('button', { name: 'Measure it…' }).click();
  const m = dlg.getByRole('group', { name: 'Measure the beam' });
  await dlg.getByLabel('On the real light', { exact: true }).check();
  await expect.poll(async () => (await channels(0, 12))[11]).toBe(0);
  await m.getByRole('button', { name: 'Zoom to 100 %' }).click();
  await expect.poll(async () => (await channels(0, 12))[11]).toBe(255);
  await m.getByLabel('Distance to the wall in metres').fill('4');
  await m.getByLabel('Circle at zoom 0 % in metres').fill('3');                        // wide at 0 %
  await m.getByLabel('Circle at zoom 100 % in metres').fill('0.5');
  await m.getByRole('button', { name: 'Use it for all 2' }).click();
  await expect.poll(async () => (await fixtures(page)).map((f: any) => f.beamDeg)).toEqual([[41.1, 7.2], [41.1, 7.2]]);
  await expect(dlg.getByText('its zoom closes the beam as it goes up')).toBeVisible();
  // (it stays so in the file)
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].beamDeg)).toEqual([41.1, 7.2]);
  await dlg.getByLabel('Set up', { exact: true }).selectOption('one');
  await dlg.getByRole('button', { name: 'Match how bright it is…' }).click();
  const b = dlg.getByRole('group', { name: 'Match how bright it is' });
  await b.getByLabel('Compare with').selectOption({ index: 1 });
  const names = (await fixtures(page)).map((f: any) => f.name);
  await b.getByLabel(`${names[0]} level`).fill('0.4');
  await expect.poll(async () => { const c = await channels(0, 20); return [c[5], c[19]]; }).toEqual([102, 255]);
  await b.getByRole('button', { name: 'They look the same' }).click();
  await expect.poll(async () => (await fixtures(page)).map((f: any) => f.bright?.full)).toEqual([2.5, undefined]);
  expect((await channels(0, 20))[5]).toBe(102);                                        // the wire is what it was
  await dlg.getByRole('button', { name: 'Done' }).click();
  await expect.poll(async () => { const c = await channels(0, 20); return [c[5], c[19]]; }).toEqual([0, 0]);
});

test('a whole group in one go: from the group\'s menu, on a truss in a row, in a circle, fanned out, at a mark, in mirrored pairs', async ({ page }) => {
  await patched(page, 'gen-mover8', 4);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = a.show.fixtures.map((f: any) => f.id); a.groupFromSelection('Movers'); a.selectNone(); });
  await tab(page, 'Groups');
  await page.getByRole('button', { name: 'More for Movers' }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Place and turn the group…' }).click();
  const all = page.getByRole('region', { name: 'The whole group' });
  await all.getByLabel('Width of the group').fill('6');
  await all.getByLabel('Width of the group').press('Tab');
  const at = async (k: 'p3' | 'rot') => (await fixtures(page)).map((f: any) => f[k]);
  await expect.poll(async () => { const p = await at('p3'); return p.map((q: any) => Math.round((q.x - p[0].x) * 10) / 10); }).toEqual([0, 2, 4, 6]);
  const opts = await all.getByLabel('On', { exact: true }).locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  await all.getByLabel('On', { exact: true }).selectOption(opts[0]);
  await expect.poll(async () => new Set((await at('p3')).map((q: any) => `${q.y}/${q.z}`)).size).toBe(1);
  await all.getByLabel('Fan out by degrees').fill('30');
  await all.getByLabel('Fan out by degrees').press('Tab');
  await expect.poll(async () => { const r = (await at('rot')).map((x: any) => x.yaw); return [Math.abs(r[3] - r[0]), Math.abs(r[2] - r[1])]; }).toEqual([60, 20]);
  // another number is from where they were, not on top
  await all.getByLabel('Fan out by degrees').fill('15');
  await all.getByLabel('Fan out by degrees').press('Tab');
  await expect.poll(async () => { const r = (await at('rot')).map((x: any) => x.yaw); return Math.abs(r[3] - r[0]); }).toBe(30);
  await all.getByRole('button', { name: 'All parallel' }).click();
  await expect.poll(async () => new Set((await at('rot')).map((x: any) => x.yaw)).size).toBe(1);
  await all.getByRole('button', { name: 'Centre of the stage' }).click();
  await expect.poll(async () => { const r = (await at('rot')).map((x: any) => x.yaw); return Math.abs(r[0] + r[3]) % 360; }).toBeLessThan(0.3);
  await all.getByLabel(/Mirrored pairs/).check();
  await expect.poll(async () => (await fixtures(page)).map((f: any) => !!f.invertPan)).toEqual([false, false, true, true]);
  await all.getByRole('button', { name: 'In a circle' }).click();
  await expect.poll(async () => { const p = await at('p3'), cx = p.reduce((s: number, q: any) => s + q.x, 0) / 4, cz = p.reduce((s: number, q: any) => s + q.z, 0) / 4; return new Set(p.map((q: any) => Math.round(Math.hypot(q.x - cx, q.z - cz) * 10))).size; }).toBe(1);
  // one step back at a time
  await page.evaluate(() => (window as any).__luxdmx.undo());
  expect(new Set((await at('p3')).map((q: any) => q.z)).size).toBe(1);
});

test('matrices placed as a group stand on the stage on their lower edge, not half in it', async ({ page }) => {
  await patched(page, 'gen-matrix8x8', 2);
  const dlg = await mounting(page, /^Mounting of the 2 selected/), all = dlg.getByRole('region', { name: 'The whole group' });
  await all.getByLabel('On', { exact: true }).selectOption('y');
  await all.getByLabel('Height of the group').fill('4');
  await all.getByLabel('Height of the group').press('Tab');
  await expect.poll(async () => (await fixtures(page)).map((f: any) => f.p3.y)).toEqual([4, 4]);
  await all.getByLabel('On', { exact: true }).selectOption('ground');
  await expect.poll(async () => (await fixtures(page)).every((f: any) => f.p3.y > 1.22 && f.p3.y < 2)).toBe(true);
});

// A home-made LED bar: four channels found, then Escape by habit. The four are kept in the table, and
// the editor asks before Escape throws the half-made type away (review 11)
test('Escape in the wizard keeps what was found; Escape in the editor asks first', async ({ page }) => {
  await openConnected(page);
  await openAdd(page);
  await addDialog(page).getByRole('button', { name: 'Make my own…' }).click();
  const ed = page.getByRole('dialog', { name: 'New fixture type' });
  await ed.getByLabel('Model').fill('Strip Bar 10');
  await ed.getByRole('button', { name: 'Find the channels on the fixture…' }).first().click();
  const wz = page.getByRole('dialog', { name: 'Find the channels' });
  await wz.getByRole('button', { name: 'Start', exact: true }).click();
  for (const a of ['Dimmer', 'Red', 'Green']) { await wz.getByRole('button', { name: a, exact: true }).click(); if (a === 'Dimmer') await dimmerNeverFlashes(page); }
  await expect(wz.getByRole('button', { name: 'Keep these 3, done' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(wz).toBeHidden();
  await expect(page.locator('.toast')).toContainText('Kept the 3 channels found so far');
  await expect(ed.getByLabel('Channel 3 function')).toHaveValue('green');
  await page.keyboard.press('Escape');
  const q = page.getByRole('dialog', { name: 'Throw away the changes to Strip Bar 10?' });
  await expect(q).toBeVisible();
  await q.getByRole('button', { name: 'Cancel' }).click();
  await expect(ed).toBeVisible();
  await expect(ed.getByLabel('Channel 3 function')).toHaveValue('green');
});

// A show from another laptop with a type made there: after opening it and Keep in My fixtures, the
// type is in My fixtures for the next show too (review 11; asked since R34-8)
test('a show opened from a file brings its own types into My fixtures when asked', async ({ page }) => {
  await openConnected(page);
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx;
    const t = { id: 'user:strip10', source: 'user', manufacturer: 'Me', model: 'Strip Bar 10', modes: [{ name: '3 ch', channels: [{ attr: 'red' }, { attr: 'green' }, { attr: 'blue' }] }] };
    const s = JSON.parse(JSON.stringify(a.show));
    s.meta.name = 'From the other laptop'; delete s.meta.id; s.fixtureTypes = [t];
    s.fixtures = [{ id: 'x', name: 'Bar', typeId: t.id, mode: '3 ch', universe: 0, address: 1, x: 0.5, y: 0.5 }];
    await a.importShow(new File([JSON.stringify(s)], 'other.luxdmx.json', { type: 'application/json' }));
  });
  await page.locator('.toast').getByRole('button', { name: 'Keep in My fixtures' }).click();
  await expect(page.locator('.toast')).toContainText('"Strip Bar 10" is in My fixtures now');
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx;
    await a.newShow();
  });
  await openAdd(page);
  await expect(addDialog(page).locator('.types.mine')).toContainText('Strip Bar 10');
});
