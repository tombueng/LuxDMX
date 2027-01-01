// These are my lights: how many of what, and there's a show to play. From the empty stage, with an
// address of its own and a model from the library; the looks light the stage on Live.
import type { Page } from '@playwright/test';
import { test, expect, openConnected, selectAll, full, record, startTemplate, fresh, tab, dimmerNeverFlashes, dialogsLoaded, history } from './helpers';

const show = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return {
  lights: a.show.fixtures.map((f: any) => [f.name, f.universe, f.address]), groups: a.show.groups.map((g: any) => g.name),
  looks: a.show.cueLists[0]?.cues.length ?? 0, room: a.show.settings.stage3d?.size?.w, name: a.show.meta.name, view: a.view }; });

test('four PARs, two heads and fog: a show with addresses, groups and looks; a look lights them on Live, and the box gets it', async ({ page }) => {
  test.setTimeout(150_000);
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await expect(d.getByLabel('How many LED PARs')).toHaveValue('4');
  await d.getByRole('button', { name: 'One more: Moving heads' }).click(); await d.getByRole('button', { name: 'One more: Moving heads' }).click();
  await d.getByRole('button', { name: 'One more: Fog or haze' }).click();
  // the heads sit on the PARs' channels: said, and nothing is made
  await d.getByLabel('First address of the Moving heads').fill('10'); await d.getByLabel('First address of the Moving heads').blur();
  await expect(d.getByRole('alert')).toContainText('share channel');
  await expect(d.getByRole('button', { name: 'Make my show' })).toBeDisabled();
  await d.getByLabel('First address of the Moving heads').fill('101'); await d.getByLabel('First address of the Moving heads').blur();
  await expect(d.getByRole('alert')).toHaveCount(0);
  await d.getByRole('radio', { name: /Small/ }).click();
  await d.getByLabel('Name of the show').fill('Friday');
  await d.getByRole('button', { name: 'Make my show' }).click();
  const done = page.getByRole('dialog', { name: 'Your show is ready' });
  await expect(done).toBeVisible();
  await expect(done.getByRole('row', { name: /Head 2/ })).toContainText('109');
  expect(await show(page)).toMatchObject({ lights: [['PAR 1', 0, 1], ['PAR 2', 0, 8], ['PAR 3', 0, 15], ['PAR 4', 0, 22], ['Head 1', 0, 101], ['Head 2', 0, 109], ['Fog', 0, 117]], groups: ['PAR', 'Head'], looks: 10, room: 4, name: 'Friday' });
  await done.getByRole('button', { name: 'Try the looks' }).click();
  expect((await show(page)).view).toBe('live');
  await page.getByRole('button', { name: /Warm wash/ }).first().click();
  const lit = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.fixtures.filter((f: any) => (a.look[f.id]?.intensity ?? 0) > 0.5).map((f: any) => f.name); });
  await expect.poll(lit, { timeout: 10000 }).toEqual(['PAR 1', 'PAR 2', 'PAR 3', 'PAR 4', 'Head 1', 'Head 2']);
});

test('a head by its maker and model: its own channels; then Set up the heads', async ({ page }) => {
  test.setTimeout(150_000);
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  // (the library's one light, from here: nothing from the internet)
  const entry = await page.evaluate(async () => (await (await fetch('/ofl/index.json')).json()).fixtures.find((f: any) => f.c.includes('Moving Head') && f.modes.length > 1));
  await page.route(/githubusercontent|jsdelivr/, (r) => r.fulfill({ json: { name: entry.n, categories: ['Moving Head'], availableChannels: {
    Pan: { capability: { type: 'Pan', angleStart: '0deg', angleEnd: '540deg' } }, Tilt: { capability: { type: 'Tilt', angleStart: '0deg', angleEnd: '270deg' } }, Dimmer: { capability: { type: 'Intensity' } },
    Red: { capability: { type: 'ColorIntensity', color: 'Red' } }, Green: { capability: { type: 'ColorIntensity', color: 'Green' } }, Blue: { capability: { type: 'ColorIntensity', color: 'Blue' } } },
    modes: [{ name: '6-channel', channels: ['Pan', 'Tilt', 'Dimmer', 'Red', 'Green', 'Blue'] }] } }));
  await d.getByLabel('How many Moving heads').fill('2'); await d.getByLabel('How many Moving heads').blur();
  await d.getByRole('group', { name: 'Moving heads' }).getByRole('button', { name: 'Find my model' }).click();
  await d.getByLabel('Find the model of the Moving heads').fill(`${entry.m} ${entry.n}`);
  await d.locator('.hit').first().click();
  await expect(d.getByRole('group', { name: 'Moving heads' })).toContainText('6 channels', { timeout: 15000 });
  await d.getByRole('button', { name: 'Make my show' }).click();
  const done = page.getByRole('dialog', { name: 'Your show is ready' });
  await expect(done.getByRole('row', { name: /Head 2/ })).toContainText('35');
  await done.getByRole('button', { name: 'Set up the heads' }).click();
  await expect(page.getByRole('dialog', { name: /Set up/ })).toBeVisible();
});

test('it fits across on a phone and a laptop, "+" stays put, odd numbers are said, the answers are remembered', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto('/');
  await page.evaluate(async () => { const { ui } = await import('/src/ui/ui.svelte.ts' as string); ui.modal = 'myLights'; });
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByRole('button', { name: 'One more: Moving heads' }).click();
  // (nothing scrolls sideways: a "+" off the screen was found by a click that scrolled to it)
  const wide = () => d.evaluate((el) => [...el.querySelectorAll('*'), el].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== 'visible' && x.tagName !== 'INPUT').length);
  expect(await wide()).toBe(0);
  await page.setViewportSize({ width: 1366, height: 768 });
  expect(await wide()).toBe(0);
  // "+" stays under the mouse while its details open; closed and opened again the answers are there
  const plus = (await d.getByRole('button', { name: 'One more: LED bars' }).boundingBox())!;
  for (let i = 0; i < 2; i++) { await page.mouse.click(plus.x + 10, plus.y + 10); await page.waitForTimeout(150); }
  await expect(d.getByLabel('How many LED bars')).toHaveValue('2');
  await d.getByLabel('First address of the LED PARs').fill('510'); await d.getByLabel('First address of the LED PARs').blur();
  await expect(d.getByRole('alert')).toContainText('the last that works is 485');
  // out of range: cleared, and said why
  await d.getByLabel('First address of the LED PARs').fill('1000'); await d.getByLabel('First address of the LED PARs').blur();
  await expect(d.locator('.badaddr')).toHaveText('Addresses go from 1 to 512.');
  await d.getByLabel('First address of the LED PARs').fill('20'); await d.getByLabel('First address of the LED PARs').blur();
  await expect(d.locator('.badaddr')).toHaveCount(0);
  await d.getByLabel('First address of the LED PARs').fill(''); await d.getByLabel('First address of the LED PARs').blur();
  await d.getByLabel('Stage width in metres').fill('500'); await d.getByLabel('Stage width in metres').blur();
  await expect(d.getByLabel('Stage width in metres')).toHaveValue('40');
  await page.keyboard.press('Escape'); await expect(d).toBeHidden();
  await page.evaluate(async () => { const { ui } = await import('/src/ui/ui.svelte.ts' as string); ui.modal = 'myLights'; });
  await expect(d.getByLabel('How many LED bars')).toHaveValue('2'); await expect(d.getByLabel('Stage width in metres')).toHaveValue('40');
  // the show made: the addresses, and from there the real lights one by one
  await d.getByRole('button', { name: 'Make my show' }).click();
  await page.getByRole('dialog', { name: 'Your show is ready' }).getByRole('button', { name: 'Check them one by one' }).click();
  await dialogsLoaded(page);   // (a part fetched as it opens: still "Loading…" after 8 s under load once, round 58)
  await expect(page.getByRole('dialog', { name: 'Check the patch' }).locator('h3')).toHaveText('PAR 1');
});

// A number typed into one row, then + on the row under it at once: the click counts (it was lost,
// the row grew on leaving the box and the + moved away), and one strobe gets its own button on Live.
test('typed, then + on the next row: both count; one strobe gets its own flash button on Live', async ({ page }) => {
  test.setTimeout(120_000);
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByLabel('How many Moving heads').fill('2');
  await d.getByRole('button', { name: 'One more: Strobes' }).click();
  await expect(d.getByLabel('How many Moving heads')).toHaveValue('2');
  await expect(d.getByLabel('How many Strobes')).toHaveValue('1');
  await d.getByRole('button', { name: 'Make my show' }).click();
  const done = page.getByRole('dialog', { name: 'Your show is ready' });
  await done.getByRole('button', { name: 'Try the looks' }).click();
  await expect(page.locator('.live')).toBeVisible();
  const w = await page.evaluate(() => { const a = (window as any).__luxdmx, p = a.livePage; return p.widgets.filter((x: any) => x.type === 'group').map((x: any) => [a.show.groups.find((g: any) => g.id === x.group)?.name, x.strobe ?? 0]); });
  expect(w).toContainEqual(['Strobe', 0.8]);
});

// A school play: "A play" makes an empty numbered list that GO plays, no rock band on the 3D stage,
// no Blinder or Drop on Live; the first cue recorded goes into it.
test('for a play: an empty numbered list GO plays, no band, no Blinder or Drop; Record fills it', async ({ page }) => {
  test.setTimeout(120_000);
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByRole('radio', { name: /A play/ }).click();
  await d.getByRole('button', { name: 'Make my show' }).click();
  const done = page.getByRole('dialog', { name: 'Your show is ready' });
  await expect(done).toContainText('The play');
  await done.getByRole('button', { name: 'Record the first cue' }).click();
  const s = await page.evaluate(() => { const a = (window as any).__luxdmx; return { lists: a.show.cueLists.map((l: any) => [l.name, !!l.play, l.cues.length]), act: a.show.settings.stage3d?.act, cur: a.list?.name }; });
  expect(s.lists[0]).toEqual(['The play', true, 0]);
  expect(s.act).toBe('none');
  expect(s.cur).toBe('The play');
  await selectAll(page); await full(page); await record(page);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.length)).toBe(1);
  await page.getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live').getByRole('button', { name: /^GO/ }).first()).toContainText('The play');
  await expect(page.locator('.live').getByRole('button', { name: /^(Blinder|Drop)$/ })).toHaveCount(0);
});

// "Not sure how many channels": ticked, the show is made, then the first PAR shows its channels one
// by one (the channel wizard at its address) and what's found goes to all four
test('not sure about the channels: found out on the first PAR, all four follow', async ({ page }) => {
  test.setTimeout(150_000);
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByLabel('Not sure how many channels the LED PARs have').check();
  await d.getByRole('button', { name: 'Make my show' }).click();
  const done = page.getByRole('dialog', { name: 'Your show is ready' });
  await expect(done).toContainText('Not sure about the channels of the led pars?');
  await done.getByRole('button', { name: 'Find out the channels' }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: "That's right" }).click();
  await dimmerNeverFlashes(page);
  await page.getByRole('button', { name: 'Green', exact: true }).click();
  await page.getByRole('button', { name: 'Red', exact: true }).click();
  await page.getByRole('button', { name: "That's right" }).click();
  await page.getByRole('button', { name: 'The rest is right, done' }).click();
  const ed = page.getByRole('dialog', { name: 'Adjust a copy' });
  await expect(ed.getByLabel('Channel 2 function')).toHaveValue('green');
  await ed.getByRole('button', { name: 'Save type' }).click();
  await expect(page.locator('.toast')).toContainText('use the channels you found now');
  const pars = await page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.fixtures.filter((f: any) => f.name.startsWith('PAR')).map((f: any) => a.types.get(f.typeId).modes[0].channels[1].attr); });
  expect(pars).toEqual(['green', 'green', 'green', 'green']);
  await expect(done.getByRole('button', { name: 'Find out the channels' })).toHaveCount(0);
});

// Opened again on a show with cues: it says Make my show is a new show and the cues stay, and offers
// adding the one light to this show (review 12: the teacher's play looked gone)
test('opened on a show with cues: says it makes a new show, and Add it to this show is there', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.evaluate(() => { (window as any).__ui.modal = 'myLights'; });
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await expect(d.locator('.newshow')).toContainText('starts a new show');
  await expect(d.locator('.newshow')).toContainText('stay there');
  await d.getByRole('button', { name: 'Add it to this show' }).click();
  await expect(page.getByRole('dialog', { name: 'Add fixtures' })).toBeVisible();
});

// No box yet: Connect your box in the ready dialog goes to the looks (Live) and opens the box list
// (review 12: it left a first-timer in Program and Try the looks never came back)
test('no box yet: Connect your box lands on the looks (Live)', async ({ page }) => {
  await fresh(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByRole('button', { name: 'Make my show' }).click();
  const done = page.getByRole('dialog', { name: 'Your show is ready' });
  await done.getByRole('button', { name: 'Connect your box' }).click();
  await expect(page.locator('.live')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__luxdmx.view)).toBe('live');
});

// 512 moving heads (the user: "max 16 moving heads? we want 512"): typed in, not cut back to a small
// cap; every one made, addressed over as many universes as it takes
test('512 moving heads: typed in and kept, all of them made, no two on the same channels', async ({ page }) => {
  test.setTimeout(180_000);
  await fresh(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByLabel('How many Moving heads').fill('512'); await d.getByLabel('How many Moving heads').blur();
  await expect(d.getByLabel('How many Moving heads')).toHaveValue('512');
  await d.getByRole('button', { name: 'Make my show' }).click();
  await expect(page.getByRole('dialog', { name: 'Your show is ready' })).toBeVisible({ timeout: 60_000 });
  const heads = await page.evaluate(() => (window as any).__luxdmx.show.fixtures.filter((f: any) => /^Head/.test(f.name)).map((f: any) => [f.universe, f.address]));
  expect(heads).toHaveLength(512);
  expect(new Set(heads.map(([u, a]: number[]) => `${u}:${a}`)).size).toBe(512);
});

// ---- from the round specs (review 9, round 26, round 35), here with the rest of These are my lights (R37-10)
// A laptop drawing 3D in software (1 frame a second, GO a second late): a first show starts in 2D
test('a computer that draws 3D in software: "These are my lights" starts on 2D, a fast one on 3D', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem('luxdmx.seq.gl', JSON.stringify({ v: 1, data: 'slow' })));
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByRole('button', { name: 'Make my show' }).click();
  await expect(page.getByRole('dialog', { name: 'Your show is ready' })).toBeVisible();
  expect(await page.evaluate(async () => (await import('/src/ui/ui.svelte.ts')).ui.stage3d)).toBe(false);
  expect(await page.evaluate(async () => (await import('/src/perf/gpu.ts')).draws3dFast())).toBe(false);
});

// A theatre's dimmer pack: its own row, at 1 to 12 as packs are set, in a group and in the looks
test('These are my lights: dimmer channels first (1 to 12), in a group and in the looks', async ({ page }) => {
  test.setTimeout(90_000);
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByLabel('How many Dimmer channels').fill('12');
  await d.getByLabel('How many Dimmer channels').blur();
  await d.getByRole('button', { name: 'Make my show' }).click();
  await expect(page.getByRole('dialog', { name: 'Your show is ready' })).toBeVisible();
  const s = await page.evaluate(() => { const a = (window as any).__luxdmx, dims = a.show.fixtures.filter((f: any) => f.typeId === 'gen-dimmer');
    return { addr: dims.map((f: any) => f.address), par1: a.show.fixtures.find((f: any) => f.typeId !== 'gen-dimmer')?.address, group: a.show.groups.some((g: any) => dims.every((f: any) => g.fixtures.includes(f.id))),
      inLooks: a.show.cueLists[0].cues.filter((c: any) => dims.some((f: any) => c.values[f.id])).length }; });
  expect(s.addr).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  expect(s.par1).toBe(13);
  expect(s.group).toBe(true);
  expect(s.inLooks).toBeGreaterThan(0);
});

test('These are my lights asks band, DJ or a play; a DJ\'s show: calm, medium and big looks that move, the strobe at 3 a second, the 1 on Live', async ({ page }) => {
  await fresh(page);
  await page.evaluate(async () => { const { ui } = await import('/src/ui/ui.svelte.ts' as string); ui.modal = 'myLights'; });
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  const what = d.getByRole('radiogroup', { name: 'What is it for' });
  await expect(what.getByRole('radio')).toHaveText([/Looks for a band/, /Looks for a DJ/, /A play/]);
  await d.getByRole('button', { name: 'One more: Moving heads' }).click();
  await d.getByRole('button', { name: 'One more: Moving heads' }).click();
  await what.getByRole('radio', { name: /Looks for a DJ/ }).click();
  await d.getByRole('button', { name: 'Make my show' }).click();
  await expect(page.getByRole('dialog', { name: 'Your show is ready' })).toContainText('calm, medium and big ones', { timeout: 20000 });
  const s = await page.evaluate(() => { const a = (window as any).__luxdmx, l = a.show.cueLists.find((x: any) => x.name === 'Looks');
    return { act: a.show.settings.stage3d?.act, strobe: a.show.settings.strobeMax, energy: l.cues.map((c: any) => c.energy), beats: l.cues.map((c: any) => c.fadeBeats), fx: l.cues.map((c: any) => c.effects?.length ?? 0) }; });
  expect(s.act).toBe('dj');
  expect(s.strobe).toBe(0.15);   // (3 flashes a second of 20, the safe DJ default since R41-2)
  expect(s.energy).toEqual(['calm', 'calm', 'calm', 'medium', 'medium', 'medium', 'medium', 'big', 'big', 'big']);
  expect(s.beats.every((b: number) => b >= 0)).toBe(true);
  expect(s.fx.every((n: number) => n > 0), 'every look moves something').toBe(true);
  // next time it remembers the DJ
  await page.keyboard.press('Escape');
  await page.evaluate(async () => { const { ui } = await import('/src/ui/ui.svelte.ts' as string); ui.modal = 'myLights'; });
  await expect(page.getByRole('dialog', { name: 'These are my lights' }).getByRole('radio', { name: /Looks for a DJ/ })).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live [data-widget="one"]')).toContainText('The 1');
  await expect(page.locator('.go-strip, .strip').getByRole('button', { name: 'This is the 1' }).first()).toHaveAttribute('data-one', 'none');
});

test('R35-1 a laser in These are my lights: a row of its own that says it waits for Arm', async ({ page }) => {
  await openConnected(page);
  await tab(page, 'Fixtures');
  await page.locator('.fl').getByRole('button', { name: 'Add', exact: true }).first().click();
  const mine = page.getByRole('dialog', { name: 'These are my lights' });
  await expect(mine).toBeVisible();
  await expect(mine).toContainText('Lasers');
  await expect(mine).toContainText('They only shine while you hold Arm');
});

test('512 heads on a medium stage: the dialog says they need a bigger one, and they go in rows on four trusses (R39-7)', async ({ page }) => {
  test.setTimeout(150_000);
  await fresh(page);
  await page.evaluate(async () => { const { ui } = await import('/src/ui/ui.svelte.ts' as string); ui.modal = 'myLights'; });
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByLabel('How many LED PARs').fill('0');
  await d.getByLabel('How many Moving heads').fill('512');
  await d.getByLabel('How many Moving heads').blur();
  await d.getByRole('radio', { name: /Medium/ }).click();
  await expect(d.getByTestId('rig-grew')).toContainText("512 lights don't fit on 6 × 4 m with 2 trusses: Make my show puts them in rows on 40 ×");
  await d.getByRole('button', { name: 'Make my show' }).click();
  await expect(page.getByRole('dialog', { name: 'Your show is ready' })).toBeVisible({ timeout: 60000 });
  const s = await page.evaluate(() => { const a = (window as any).__luxdmx; return { size: a.show.settings.stage3d?.size, at: a.show.fixtures.map((f: any) => `${f.x}/${f.y}`), rows: new Set(a.show.fixtures.map((f: any) => f.y)).size }; });
  expect(s.size).toMatchObject({ w: 40, trusses: 4 });
  expect(s.at.length).toBe(512);
  expect(new Set(s.at).size).toBe(512);
  expect(s.rows).toBeGreaterThan(2);
});

test('R61-11/R61-7: a hazer picked by its two words is a Hazer with a Haze tile; a Small stage hazes a while and waits, on the wire', async ({ page }) => {
  test.setTimeout(150_000);
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByRole('button', { name: 'One more: Fog or haze' }).click();
  const kind = d.getByRole('radiogroup', { name: 'Fog machine or hazer' });
  await expect(kind.getByRole('radio', { name: 'Fog machine' })).toHaveAttribute('aria-checked', 'true');
  await kind.getByRole('radio', { name: 'Hazer' }).click();
  await expect(kind.getByRole('radio', { name: 'Hazer' })).toHaveAttribute('aria-checked', 'true');
  await expect(d.getByLabel('Channels of the Fog or haze')).toHaveValue('gen-hazer');
  await d.getByRole('radio', { name: /Small/ }).click();
  await d.getByRole('radio', { name: /Looks for a DJ/ }).click();
  await d.getByRole('button', { name: 'Make my show' }).click();
  const done = page.getByRole('dialog', { name: 'Your show is ready' });
  await expect(done).toBeVisible({ timeout: 20000 });
  const got = await page.evaluate(() => { const a = (window as any).__luxdmx, h = a.show.fixtures.find((f: any) => f.typeId === 'gen-hazer'); return { name: h?.name, address: h?.address, room: a.show.settings.haze?.room }; });
  expect(got).toMatchObject({ name: 'Hazer', room: { on: 30, per: 300 } });
  await done.getByRole('button', { name: 'Try the looks' }).click();
  const tile = page.locator('.live .tile', { hasText: 'Haze' }).first();
  await expect(tile).toBeVisible();
  // (a shorter round for the test: 2 s in every 10)
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.settings.haze = { ...a.show.settings.haze, room: { on: 2, per: 10 } }; a.markDirty(0); });
  const t0 = Date.now();
  await tile.click();
  await expect(page.locator('.toast')).toContainText('2 s every 10 s');
  await expect(tile).toContainText(/hazing, \d s/);
  await expect(tile).toContainText(/next in 0:0\d/, { timeout: 5000 });
  await page.waitForTimeout(13_000);
  // on the wire: on about 2 s, off about 8 s, on again
  const h = (await history(0, got.address)).filter(([t]) => t >= t0 - 100);
  const ups = h.filter(([, v], i) => v > 0 && (i === 0 || h[i - 1][1] === 0)).map(([t]) => t);
  const downs = h.filter(([, v], i) => v === 0 && i > 0 && h[i - 1][1] > 0).map(([t]) => t);
  expect(ups.length).toBe(2);
  expect(downs[0] - ups[0]).toBeGreaterThan(1700); expect(downs[0] - ups[0]).toBeLessThan(2500);
  expect(ups[1] - ups[0]).toBeGreaterThan(9500); expect(ups[1] - ups[0]).toBeLessThan(10_500);
  await tile.click();
  await expect(page.locator('.toast')).toContainText('Haze off');
});
