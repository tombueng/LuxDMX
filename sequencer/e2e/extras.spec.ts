// Small things that make it nicer: the demo, Highlight, group names on fixture rows.
import { openConnected, resetFake, patch, channels, selectFixtures, tab, test, expect, full, selectAll, selectNone, go, intensity, demo, startTemplate, newBlankShow, swatch, record, cues, history, openLibrary } from './helpers';

test.beforeEach(async () => { await resetFake(); });

test('"Play the show" on the festival plays the big demo: 3D stage, the timeline running, light on the wire', async ({ page }) => {
  await openConnected(page);
  await demo(page);
  await expect(page.locator('.top .show .name')).toHaveText('We Are Not The Band: live');
  await expect(page.locator('.tlv')).toBeVisible();
  // (the biggest scene there is: in a headless browser its 3D stage is built and drawn on the CPU,
  // and on a busy machine the page doesn't answer for half a minute while it builds (measured: 30 s,
  // then it plays in real time; on a graphics card it's a third of a second): time enough for that)
  test.setTimeout(180_000);
  await expect(page.locator('.s3 canvas')).toBeVisible({ timeout: 90000 });
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.timeline.playing), { timeout: 60000 }).toBe(true);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures.length)).toBeGreaterThanOrEqual(200);
  await expect.poll(async () => (await channels(0, 304)).some((v) => v > 0), { timeout: 20000 }).toBe(true);
  // (it starts with the show's intro, before the song's 0: the clock runs on from wherever it is)
  const p0: number = await page.evaluate(() => (window as any).__luxdmx.timeline.position);
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.timeline.position), { timeout: 30000 }).toBeGreaterThan(p0 + 1);
});

test('Highlight puts the selected lights at full white, not into cues', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 2, 0, 'P');
  await selectFixtures(page, ['P 2']);
  await page.locator('.prog').getByRole('button', { name: 'Highlight' }).click();
  // (a dark PAR keeps its colour channels up: the dimmer channel is what's at zero)
  await expect.poll(() => channels(0, 8)).toEqual([0, 255, 255, 255, 255, 255, 255, 255]);
  await selectFixtures(page, ['P 1']);                                  // it follows the selection
  await expect.poll(() => channels(0, 8)).toEqual([255, 255, 255, 255, 0, 255, 255, 255]);
  await page.locator('.prog').getByRole('button', { name: 'Highlight' }).click();
  await expect.poll(() => channels(0, 8)).toEqual([0, 255, 255, 255, 0, 255, 255, 255]);
  await expect(page.locator('.deck').getByRole('button', { name: /^Record/ })).toBeVisible();
});

test('fixture rows say which groups a light is in', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Band');
  await tab(page, 'Fixtures');
  await expect(page.locator('.fl li[data-fixture="Front 1"]')).toContainText('Front');
  await expect(page.locator('.fl li[data-fixture="Mover 2"]')).toContainText('Movers');
});

test('a cue sheet to print, and as CSV', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top').getByRole('button', { name: 'More' }).click();
  const [sheet] = await Promise.all([page.waitForEvent('popup'), page.locator('.ctx').getByRole('menuitem', { name: 'Print a cue sheet' }).click()]);
  await expect(sheet.locator('h1')).toHaveText('Opening night');
  await expect(sheet.locator('table').first()).toContainText('Audience coming in');
  await expect(sheet.locator('table').first()).toContainText('play "House out" on House lights');
  // (the play's own count, the other lists in brackets; a winch says its height) (review 11)
  await expect(sheet.locator('.sub')).toContainText(/\d+ cues in Show \(\d+ in all lists\)/);
  await expect(sheet.locator('table').first()).not.toContainText(/Fly \d(–\d)?(, House curtain)? ·/);
  // (for the stage manager: a blank column to pencil changes in)
  await expect(sheet.locator('table').first().locator('th', { hasText: 'Changes' })).toHaveCount(1);
  await page.locator('.top').getByRole('button', { name: 'More' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.ctx').getByRole('menuitem', { name: 'Cue sheet as CSV (spreadsheet)' }).click()]);
  const csv = await (await import('node:fs')).promises.readFile((await dl.path())!, 'utf8');
  expect(csv.charCodeAt(0)).toBe(0xfeff);                                         // (UTF-8 for a spreadsheet: umlauts)
  expect(csv.slice(1).split('\r\n')[0]).toBe('List,Cue,Name,Fade (s),Delay (s),Fade out (s),Then,Lights,Effects,Also,Note,Scene,Block');   // (the Theatre's scenes start with a block)
  expect(csv).toContain('Show,1,Preset,3,,,GO');
});

test('arrange the selection on the stage; a picture of the room underneath', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 4, 0, 'P');
  const ys = () => page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => +f.y.toFixed(3)));
  // scatter them, then line them up again
  await page.evaluate(() => (window as any).__luxdmx.show.fixtures.forEach((f: any, i: number) => { f.y = 0.2 + i * 0.15; }));
  await page.locator('.stage-wrap').getByRole('button', { name: 'Select all' }).click();
  await page.locator('.stage-wrap .fx[data-name="P 1"]').click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: 'Line up the selected lights in a row' }).click();
  expect(new Set(await ys()).size).toBe(1);
  // background picture from the stage menu
  const svg = (await page.locator('.stage-wrap svg[aria-label="Stage"]').boundingBox())!;
  await page.mouse.click(svg.x + 12, svg.y + 12, { button: 'right' });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.ctx').getByRole('menuitem', { name: /Background picture/ }).click()]);
  await chooser.setFiles('test/fixtures/stage.png');
  await expect(page.locator('.stage-wrap svg image')).toHaveCount(1);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.stage.image.slice(0, 15))).toBe('data:image/jpeg');
});

test('fan the heads; spread a rainbow or a gradient across the selection', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover8', 3, 0, 'Head');
  await page.locator('.stage-wrap').getByRole('button', { name: 'Select all' }).click();
  await page.locator('.prog').getByLabel('Fan').fill('0.6');
  // mover8: pan at 1, 9, 17; centred heads spread to 0.2 / 0.5 / 0.8
  await expect.poll(async () => { const c = await channels(0, 24); return [c[0], c[8], c[16]]; }).toEqual([51, 128, 204]);
  await page.locator('.prog').getByRole('button', { name: 'Rainbow' }).click();
  await page.locator('.prog .quick').getByRole('button', { name: 'Full' }).click();
  // R G B at 4-6, 12-14, 20-22: three different colours, the first one red
  await expect.poll(async () => { const c = await channels(0, 24); return [c.slice(3, 6).join(), c.slice(11, 14).join(), c.slice(19, 22).join()]; })
    .toEqual(['255,0,0', expect.any(String), expect.any(String)]);
  const c = await channels(0, 24);
  expect(new Set([c.slice(3, 6).join(), c.slice(11, 14).join(), c.slice(19, 22).join()]).size).toBe(3);
  await page.locator('.prog').getByRole('button', { name: 'Gradient' }).click();      // red to blue
  await expect.poll(async () => { const d = await channels(0, 24); return [d.slice(3, 6).join(), d.slice(19, 22).join()]; }).toEqual(['255,0,0', '0,0,255']);
});

test('a fixture type made in one show is there in the next one (My fixtures)', async ({ page }) => {
  await openConnected(page);
  await tab(page, 'Fixtures');
  await openLibrary(page);
  const add = page.getByRole('dialog', { name: 'Add fixtures' });
  await add.getByRole('button', { name: 'Make my own…' }).click();
  await page.getByLabel('Model').fill('Garage PAR');
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: '+ Channel' }).click();
  await page.getByLabel('Channel 1 function').selectOption('intensity');
  await page.getByLabel('Channel 2 function').selectOption('red');
  await page.getByRole('button', { name: 'Save type' }).click();
  await add.getByRole('button', { name: /^Add \d+ × / }).click();
  // a new, empty show: the type is offered under My fixtures
  await newBlankShow(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Add lights' }).click();
  await expect(add.locator('.mine .tcard', { hasText: 'Garage PAR' })).toHaveCount(1);
  await add.locator('.mine .tcard', { hasText: 'Garage PAR' }).click();
  await add.getByLabel('How many').fill('1');
  await add.getByRole('button', { name: /^Add 1 × / }).click();
  await page.locator('.stage-wrap').getByRole('button', { name: 'Select all' }).click();
  await page.locator('.prog .quick').getByRole('button', { name: 'Full' }).click();
  await expect.poll(() => channels(0, 2)).toEqual([255, 255]);
  // this show has it now: listed with the rest, not twice
  await openLibrary(page);
  await expect(add.locator('h3', { hasText: 'My fixtures' })).toHaveCount(0);           // already in this show
  await expect(add.locator('[data-type]', { hasText: 'Garage PAR' })).toHaveCount(1);
});

test('a big rig gets a filter on the fixture list', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await tab(page, 'Fixtures');
  const all = await page.evaluate(() => (window as any).__luxdmx.show.fixtures.length as number);
  const filter = page.getByLabel('Filter fixtures');
  await filter.fill('mover');
  await expect(page.locator('.fl li.oitem')).toHaveCount(2);
  await filter.fill('25');                                              // an address: the bar that starts at 25
  await expect(page.locator('.fl li.oitem .nm')).toHaveText(['Bar 1']);
  // Ctrl+A while filtered takes only what's shown; deleting a light keeps the field (and the filter) visible
  await filter.fill('pars');                                            // the group: the 8 PARs (not the spark machines)
  await page.locator('.fl li.oitem').first().click();
  await page.locator('.fl .olist').press('Control+a');
  await expect(page.locator('.fl li.oitem.sel')).toHaveCount(8);
  await expect(page.locator('.fl .selbar')).toContainText('8 selected');
  await page.locator('.fl .olist').press('Delete');
  await expect(filter).toBeVisible();                                     // the rest left, but a filter is on
  await expect(page.locator('.fl li.oitem')).toHaveCount(0);
  await filter.fill('');
  await expect(page.locator('.fl li.oitem')).toHaveCount(all - 8);
});

test('the DMX output monitor: what goes out on each channel, and whose it is', async ({ page }) => {
  // count the monitor's redraws: a still look must not be painted 40-100 times a second
  await page.addInitScript(() => {
    const w = window as unknown as { draws: number }; w.draws = 0;
    const orig = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...a: [number, number, number, number]) { if (this.canvas.closest('.surface')) w.draws++; return orig.apply(this, a); };
  });
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');                 // channels 1 and 2
  await patch(page, 'gen-rgb', 1, 0, 'Wash');                 // 3, 4, 5
  await selectAll(page); await full(page);
  await selectNone(page);
  await page.locator('.top').getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: /DMX output/ }).click();
  const mon = page.getByRole('dialog', { name: 'DMX output' });
  await expect(mon).toContainText('5 of 512 channels patched');
  const d0 = await page.evaluate(() => (window as any).draws);
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as any).draws) - d0).toBeLessThan(5);
  const grid = mon.getByRole('button', { name: /DMX values of universe 0/ });
  await grid.focus();
  await grid.press('ArrowRight');                         // the first press lands on channel 1
  await expect(mon.locator('.info')).toContainText('Channel 1: 255 (100%), D 1');
  for (let i = 0; i < 3; i++) await grid.press('ArrowRight');   // channel 4: the wash's green
  await expect(mon.locator('.info')).toContainText(/Channel 4: \d+ .*Wash · Green/);
  await grid.press('Enter');                              // selects that fixture
  await mon.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.fl li.oitem.sel .nm')).toHaveText(['Wash']);
  // the strip under the stage opens it too, on that universe, and says the universe is sending
  await expect(page.locator('.dmx .u.live[data-u="0"]')).toHaveText('Sending');   // (in words, review 25)
  await page.locator('.dmx .u[data-u="0"]').click();
  await expect(page.getByRole('dialog', { name: 'DMX output' })).toContainText('Universe 0');
  await page.keyboard.press('Escape');
  // the first dimmer is at full on the wire, and the monitor said so too
  expect((await channels(0, 2))[0]).toBe(255);
});

test('nothing selected: the programmer offers the groups and shows what is playing', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await selectNone(page);
  const prog = page.locator('.prog');
  await prog.locator('.quick').getByRole('button', { name: 'Movers' }).click();
  await expect(prog.locator('.names')).toContainText('Mover 1, Mover 2');
  await selectNone(page);
  await go(page);
  const now = prog.getByRole('region', { name: 'Playing now' });
  await expect(now).toContainText('Moods');
  await now.getByRole('button', { name: 'Release' }).click();
  await expect(now).toHaveCount(0);
});

test('the patch on paper, and the DIP switches for an address', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await page.locator('.top').getByRole('button', { name: 'More' }).click();
  const [sheet] = await Promise.all([page.waitForEvent('popup'), page.locator('.ctx').getByRole('menuitem', { name: /Print the patch/ }).click()]);
  await expect(sheet.locator('h2')).toHaveText(['Universe 0']);
  const bar1 = sheet.locator('tr', { hasText: 'Bar 1' });
  await expect(bar1.locator('.a')).toHaveText('25–48');               // 24 channels from 25
  await expect(bar1.locator('.dip rect[y="4.5"]')).toHaveCount(3);     // knobs up: 1 + 8 + 16
  await sheet.close();
  // in the fixture's own row too
  await tab(page, 'Fixtures');
  await page.locator('.fl li.oitem', { hasText: 'Bar 1' }).dblclick();
  const dlg = page.getByRole('dialog', { name: 'Patch: Bar 1' });
  await expect(dlg.locator('.dip .row')).toHaveAttribute('aria-label', /switches 1, 4, 5 on/);
  // flip switch 2 the way it's done on the fixture: the address follows (25 + 2 = 27)
  await dlg.locator('.dip').getByRole('button', { name: 'Switch 2 (2)' }).click();
  await expect(dlg.getByLabel('Fixture address')).toHaveValue('27');
});

test('check the patch: the right one ticked off, another one swaps the two addresses, nothing says where to look', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 3, 0, 'D');
  await patch(page, 'gen-fog', 1, 0, 'Fog');
  await page.locator('.fl').getByRole('button', { name: 'Check the patch' }).click();
  const dlg = page.getByRole('dialog', { name: 'Check the patch' }), addr = () => page.evaluate(() => Object.fromEntries((window as any).__luxdmx.show.fixtures.map((f: any) => [f.name, f.address])));
  await dlg.getByRole('button', { name: 'This one' }).click();
  await expect(dlg.locator('h3')).toHaveText('D 2');
  await expect(dlg.getByRole('status')).toContainText('1 of 3 came on.');
  // D 3 came on instead: they change addresses, the wire lights what's called D 2 now
  await expect.poll(() => channels(0, 3)).toEqual([0, 255, 0]);
  await dlg.getByRole('button', { name: 'Another one' }).click();
  await dlg.getByRole('button', { name: 'D 3', exact: true }).click();
  expect(await addr()).toMatchObject({ 'D 1': 1, 'D 2': 3, 'D 3': 2 });
  await expect(dlg.locator('h3')).toHaveText('D 2');
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 255]);
  // nothing: what to look at, and it's on the list of those still dark
  await dlg.getByRole('button', { name: 'Nothing', exact: true }).click();
  await expect(dlg.getByRole('list', { name: 'What to look at' })).toContainText('Its address is 3');
  await expect(dlg.getByRole('status')).toContainText('2 of 3 came on. Nothing yet: D 2');
  // closed and opened again: gone on with; then it does come on
  await page.keyboard.press('Escape');
  await page.locator('.fl').getByRole('button', { name: 'Check the patch' }).click();
  await dlg.getByRole('status').getByRole('button', { name: 'D 2' }).click();
  await dlg.getByRole('button', { name: 'This one' }).click();
  await expect(dlg.getByRole('status')).toContainText('All 3 came on as they should.');
  // one undo: the addresses as they were
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  expect(await addr()).toMatchObject({ 'D 2': 2, 'D 3': 3 });
});

test('check the patch: one light at a time at full, then everything as it was', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 3, 0, 'D');
  await selectFixtures(page, ['D 2']);
  await page.locator('.fl').getByRole('button', { name: 'Check the patch' }).click();
  const dlg = page.getByRole('dialog', { name: 'Check the patch' });
  await expect(dlg.locator('h3')).toHaveText('D 1');
  await expect(dlg.getByRole('button', { name: 'Next light' })).toBeFocused();       // not the address field
  await expect.poll(() => channels(0, 3)).toEqual([255, 0, 0]);
  await dlg.getByRole('button', { name: 'Next light' }).click();
  await expect(dlg.locator('h3')).toHaveText('D 2');
  await expect.poll(() => channels(0, 3)).toEqual([0, 255, 0]);
  await page.keyboard.press('ArrowRight');
  await expect(dlg.getByLabel('Address of D 3')).toHaveValue('3');
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 255]);
  // the dialog sits in a corner: a light clicked on the stage becomes the one checked
  await page.locator('.stage-wrap .fx[data-name="D 1"]').click();
  await expect(dlg.locator('h3')).toHaveText('D 1');
  await expect.poll(() => channels(0, 3)).toEqual([255, 0, 0]);
  await page.keyboard.press('ArrowRight');
  await expect(dlg.locator('h3')).toHaveText('D 2');
  await page.keyboard.press('ArrowRight');
  await expect(dlg.locator('h3')).toHaveText('D 3');
  // the first and the last light at once (and it says a click on the stage or in the list picks one:
  // on a phone the dialog covers the stage's tab, the list is above it)
  await expect(dlg).toContainText('Click a light on the stage or in the list to check that one.');
  await page.locator('.fl li.oitem').filter({ hasText: 'D 2' }).click();
  await expect(dlg.locator('h3')).toHaveText('D 2');
  await page.keyboard.press('Home');
  await expect(dlg.locator('h3')).toHaveText('D 1');
  await page.keyboard.press('End');
  await expect(dlg.locator('h3')).toHaveText('D 3');
  // a cue playing doesn't hide which light it is: the others stay dark
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = Object.fromEntries(a.show.fixtures.map((f: any) => [f.id, { intensity: 1 }])); });
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 255]);
  await page.evaluate(() => { (window as any).__luxdmx.programmer = {}; });
  // an arrow in the address field steps to another light; it never changes an address
  await dlg.getByLabel('Address of D 3').focus();
  await page.keyboard.press('ArrowUp');
  await expect(dlg.locator('h3')).toHaveText('D 2');
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures.find((f: any) => f.name === 'D 3').address)).toBe(3);
  await page.keyboard.press('ArrowDown');
  await expect(dlg.locator('h3')).toHaveText('D 3');
  // fix an address right here: D 3 to 2 says it shares channels with D 2
  await dlg.getByLabel('Address of D 3').fill('2');
  await dlg.getByLabel('Address of D 3').press('Tab');
  await expect(dlg.locator('.err')).toContainText('Shares channels with D 2');
  await page.locator('body').press('Control+z');
  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 0]);
  await expect(page.locator('.fl li.oitem.sel .nm')).toHaveText(['D 2']);       // the selection is back
});

test('a cue card\'s picture follows its cue: updated, it shows the new look; the other card\'s picture stays as it was', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 2, 0, 'PAR');
  await selectAll(page); await full(page); await swatch(page, 'Red'); await record(page);
  await swatch(page, 'Blue'); await record(page);
  const pic = (i: number) => cues(page).nth(i).locator('img.look').getAttribute('src');
  await expect.poll(() => pic(1)).not.toBe(await pic(0));
  const [a0, b0] = [await pic(0), await pic(1)];
  // the second cue updated to green: its picture changes, the first card's doesn't
  await cues(page).nth(1).dblclick();
  await swatch(page, 'Green');
  await page.locator('.deck').getByRole('button', { name: 'Update' }).click();
  await expect.poll(() => pic(1), { timeout: 5000 }).not.toBe(b0);
  expect(await pic(0)).toBe(a0);
  // (the picture is a blob: URL since R51-5: its SVG read back from it)
  const svg = await page.evaluate(async (u) => (u!.startsWith('data:') ? decodeURIComponent(u!) : await (await fetch(u!)).text()), await pic(1));
  expect(svg).toMatch(/fill="rgb\(0, ?255, ?0\)|#00ff00|hsl\(1[12]\d/i);
});

test('removing machines takes their shot lists with them (and the cue actions that started them); the toast says so', async ({ page }) => {
  await openConnected(page);
  await startTemplate(page, 'Wedding');
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists.map((l: any) => l.name))).toContain('Confetti');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = a.show.fixtures.filter((f: any) => /^(Confetti|Bubbles)$/.test(f.name)).map((f: any) => f.id); });
  await page.locator('.fl').getByRole('button', { name: 'Remove fixtures' }).click();
  await expect(page.locator('.toast')).toContainText(/the lists only for them went too \((Confetti, Bubbles|Bubbles, Confetti)\)/);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists.map((l: any) => l.name))).not.toContain('Confetti');
  const toss = await page.evaluate(() => (window as any).__luxdmx.show.cueLists.find((l: any) => l.name === 'Wedding').cues.find((c: any) => c.name === 'Bouquet toss').actions ?? []);
  expect(toss).toEqual([]);
});

// A light typed onto a universe no box sends: marked in the list and said first in Check the patch
// (it was just dark, and "nothing came on" sent people up a ladder); an address out of range is said
test('a universe no box sends: marked in the list and said in Check the patch; a bad address is said', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await patch(page, 'gen-dimmer', 1, 5, 'Far');
  await expect(page.locator('.fl .usage .chip.nobox')).toHaveText(/U5: 1\/512 · no box/);
  await expect(page.locator('.fl .usage .chip.nobox')).toHaveCount(1);
  await page.locator('.fl').getByRole('button', { name: 'Check the patch' }).click();
  const dlg = page.getByRole('dialog', { name: 'Check the patch' });
  await expect(dlg.locator('h3')).toHaveText('D');
  // (D itself is played: no note about it; the summary of the lights no box plays is there since R39-7)
  await expect(dlg.locator('.nobox', { hasText: 'No connected box sends' })).toHaveCount(0);
  await expect(dlg.getByTestId('patch-unplayed')).toContainText('Far');
  await dlg.getByRole('button', { name: 'This one' }).click();
  await expect(dlg.locator('h3')).toHaveText('Far');
  await expect(dlg.locator('.nobox', { hasText: 'No connected box sends' })).toContainText('No connected box sends universe 5');
  const a = dlg.getByLabel('Address of Far');
  await a.fill('600'); await a.press('Enter');
  await expect(dlg.locator('.err')).toContainText('Addresses go from 1 to 512: kept 1.');
  await expect(a).toHaveValue('1');
});

// Limits that hold whatever asks: a group "never brighter than" 60 % (blinders in a small pub),
// set from its menu, on the wire with the look at full; and the show's strobe limit from Ctrl+K
test('a group never brighter than its limit, on the wire; the strobe limit from Ctrl+K', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = [a.show.fixtures[0].id]; });
  await page.evaluate(() => (window as any).__luxdmx.groupFromSelection('Blinders'));
  await tab(page, 'Groups');
  await page.locator('li[data-group="Blinders"]').getByRole('button', { name: 'More for Blinders' }).click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Never brighter than…' }).click();
  const ask = page.getByRole('dialog', { name: /Blinders: never brighter than/ });
  await ask.getByLabel('At most (%)').fill('60');
  await ask.getByRole('button', { name: 'Set the limit' }).click();
  await expect(page.locator('li[data-group="Blinders"]')).toContainText('max 60 %');
  await selectAll(page); await full(page);
  await expect.poll(() => channels(0, 2)).toEqual([153, 255]);
  // Undo: first the programmer's Full (it came after, review 17), then the limit
  await page.keyboard.press('Control+z');
  await expect(page.locator('li[data-group="Blinders"]')).toContainText('max 60 %');
  await page.keyboard.press('Control+z');
  await expect(page.locator('li[data-group="Blinders"]')).not.toContainText('max 60 %');
  // the strobe limit: found by "strobe", asked, kept in the show
  await page.keyboard.press('Control+k');
  await page.keyboard.type('strobe limit');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('option', { name: /^Strobe limit/ }).click();
  const s = page.getByRole('dialog', { name: 'Strobe at most' });
  await s.getByLabel('Flashes a second (0 to 20)').fill('3');
  await s.getByRole('button', { name: 'Set the limit' }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.strobeMax)).toBe(0.15);
});

// The strobe limit holds for a strobe channel set by number in All channels too (review 13: 255 went out)
test('the strobe limit holds for a strobe channel set in All channels', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-strobe', 1, 0, 'S');
  await page.evaluate(() => { (window as any).__luxdmx.show.settings.strobeMax = 0.2; });
  await selectAll(page); await full(page);
  await page.evaluate(() => (window as any).__luxdmx.setRaw(1, 255));          // the rate channel, by number
  await page.waitForTimeout(400);
  const [lvl, rate] = await channels(0, 2);
  expect(lvl).toBe(255);
  expect(rate).toBeLessThanOrEqual(51);
});

// ...and for the Strobe effect, which flashes the level (review 14: at limit 0 it still went 8 times a second)
test('the strobe limit at 0 stops the Strobe effect flashing', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.show.settings.bpm = 120;
    a.show.settings.strobeMax = 1;          // (no limit to start from, said: every show has 3 a second otherwise, R45-2)
    a.show.effects.push({ id: 'st', name: 'Strobe', kind: 'strobe', fixtures: [a.show.fixtures[0].id], params: { speed: 0.125, tempo: true, level: 1, high: 1, low: 0, width: 0.2 } });
    a.toggleEffect('st');
  });
  // flashes (dark to lit) in the last second the box got
  const flashes = async () => { const since = Date.now() - 1000; const h = (await history(0, 1)).filter(([t]) => t >= since).map(([, v]) => v > 40); let n = 0; for (let k = 1; k < h.length; k++) if (h[k] && !h[k - 1]) n++; return n; };
  await expect.poll(flashes, { timeout: 4000 }).toBeGreaterThan(3);      // flashing fast
  await page.keyboard.press('Control+k');
  await page.keyboard.type('strobe limit');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('option', { name: /^Strobe limit/ }).click();
  const s = page.getByRole('dialog', { name: 'Strobe at most' });
  await s.getByLabel('Flashes a second (0 to 20)').fill('0');
  await s.getByRole('button', { name: 'Set the limit' }).click();
  await page.waitForTimeout(1500);
  expect(await flashes()).toBe(0);                                      // held back
});

// The tempo is found by "tempo" (and "tap") in Ctrl+K and typed in; the ? sheet names the Tap key
test('tempo from Ctrl+K, typed in; the ? sheet names N for tap', async ({ page }) => {
  await openConnected(page);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('tap');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('option', { name: /^Tempo: \d+ BPM/ }).click();
  const ask = page.getByRole('dialog', { name: 'Tempo' });
  await ask.getByLabel('BPM').fill('128');
  await ask.getByRole('button', { name: 'Set the tempo' }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.bpm)).toBe(128);
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog', { name: /Keyboard/ })).toContainText('Tap the tempo');
});

// The design's generic profiles swapped for the venue's real model at once: one pick, addresses
// worked out (each keeps its own where it fits), names kept, one Undo
test('replace the 4 selected with another model: addresses worked out, one Undo', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 4, 0, 'P');
  await selectAll(page);
  await page.locator('.fl li[data-fixture="P 1"]').click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: 'Replace the 4 selected with…' }).click();
  const dlg = page.getByRole('dialog', { name: 'Replace 4 lights' });
  await dlg.getByLabel('The new light').selectOption('gen-drgbws');
  await expect(dlg.locator('tr[data-light="P 2"]')).toContainText('7 to 12');
  await expect(dlg.getByRole('status')).toContainText('3 of them get a new address');
  await dlg.getByRole('button', { name: 'Replace 4' }).click();
  const now = () => page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => [f.name, f.typeId, f.address]));
  expect(await now()).toEqual([['P 1', 'gen-drgbws', 1], ['P 2', 'gen-drgbws', 7], ['P 3', 'gen-drgbws', 13], ['P 4', 'gen-drgbws', 19]]);
  await dlg.getByRole('button', { name: 'Done' }).click();
  await page.keyboard.press('Control+z');
  await expect.poll(now).toEqual([['P 1', 'gen-rgb', 1], ['P 2', 'gen-rgb', 4], ['P 3', 'gen-rgb', 7], ['P 4', 'gen-rgb', 10]]);
});

// Not here tonight (the DJ's own PARs at a venue with house PARs on their addresses): kept in
// every look, nothing goes out to them, their addresses free; Here again brings them back
test('not here tonight: no clash, nothing sent, kept in the looks; here again', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'House');
  await patch(page, 'gen-dimmer', 2, 0, 'Own');
  // the venue's patch: the house PARs on the own PARs' addresses
  await page.evaluate(() => { const a = (window as any).__luxdmx, fx = a.show.fixtures; fx.find((f: any) => f.name === 'House 1').address = fx.find((f: any) => f.name === 'Own 1').address; fx.find((f: any) => f.name === 'House 2').address = fx.find((f: any) => f.name === 'Own 2').address; a.engine.refresh(); });
  const at = await page.evaluate(() => (window as any).__luxdmx.show.fixtures.find((f: any) => f.name === 'Own 1').address);
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.clashing().size)).toBe(4);
  await selectFixtures(page, ['House 1', 'House 2']);
  await intensity(page, 0.3);
  await selectFixtures(page, ['Own 1', 'Own 2']);
  await full(page);
  await expect.poll(async () => (await channels(0, at + 1)).slice(at - 1)).toEqual([255, 255]);   // the own PARs win the channels
  await page.locator('.fl li[data-fixture="Own 1"]').click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: 'The 2 selected: not here tonight' }).click();
  await expect(page.locator('.toast')).toContainText('not here tonight');
  await expect(page.locator('.fl li[data-fixture="Own 1"] .chip.away')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__luxdmx.clashing().size)).toBe(0);
  await expect.poll(async () => (await channels(0, at + 1)).slice(at - 1)).toEqual([77, 77]);     // the house PARs' 30 %, the own get nothing
  expect(await page.evaluate(() => (window as any).__luxdmx.show.fixtures.filter((f: any) => f.name.startsWith('Own')).length)).toBe(2);
  // back
  await page.locator('.fl li[data-fixture="Own 1"]').click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: 'The 2 selected are here again' }).click();
  await expect(page.locator('.fl li[data-fixture="Own 1"] .chip.away')).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__luxdmx.clashing().size)).toBe(4);
  await expect.poll(async () => (await channels(0, at + 1)).slice(at - 1)).toEqual([255, 255]);
});

// Venues: the same show on another rig, saved from the patch, one pick per night
test('venues: save Club Rex and the town hall, pick one and the lights go on its addresses', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'Own');
  const addr = () => page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => [f.address, !!f.absent]));
  const start = await addr();
  const save = async (name: string, again = false) => {
    await page.locator('.fl .venue').click();
    await page.locator('.ctx').getByRole('menuitem', { name: again ? 'Save the patch as another venue…' : 'Save the patch as a venue…' }).click();
    const d = page.getByRole('dialog', { name: 'Save the patch as a venue' });
    await d.getByRole('textbox').fill(name);
    await d.getByRole('button', { name: 'Save the venue' }).click();
    await expect(page.locator('.fl .venue')).toHaveText(name);
  };
  await save('Club Rex');
  // the town hall: Own 1 on 100, Own 2 stays in the van
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.fixtures[0].address = 100; a.engine.refresh(); });
  await page.locator('.fl li[data-fixture="Own 2"]').click();
  await page.locator('.fl li[data-fixture="Own 2"]').click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: 'Not here tonight', exact: true }).click();
  await save('Town hall', true);
  const hall = await addr();
  expect(hall).toEqual([[100, false], [start[1][0], true]]);
  await page.locator('.fl .venue').click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Club Rex' }).click();
  await expect(page.locator('.toast')).toContainText('Club Rex: every light on its address there');
  expect(await addr()).toEqual(start);
  await expect(page.locator('.fl .venue')).toHaveText('Club Rex');
  await expect(page.locator('.fl li[data-fixture="Own 2"] .chip.away')).toHaveCount(0);
  await page.locator('.fl .venue').click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Town hall' }).click();
  expect(await addr()).toEqual(hall);
  await page.keyboard.press('Control+z');
  expect(await addr()).toEqual(start);
  // a name that's taken is said
  await page.locator('.fl .venue').click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Save the patch as another venue…' }).click();
  const d = page.getByRole('dialog', { name: 'Save the patch as a venue' });
  await d.getByRole('textbox').fill('club rex');
  await expect(d).toContainText('There is a venue with that name');
  await page.keyboard.press('Escape');
  // changed since saved: the button says so, leaving asks
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.fixtures[0].address = 200; a.engine.refresh(); });
  await expect(page.locator('.fl .venue')).toHaveText('Club Rex (changed)');
  await page.locator('.fl .venue').click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Town hall' }).click();
  await page.getByRole('dialog', { name: 'Save the changes to Club Rex first?' }).getByRole('button', { name: 'Save Club Rex' }).click();
  await expect(page.locator('.fl .venue')).toHaveText('Town hall');
  await page.locator('.fl .venue').click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Club Rex' }).click();
  expect((await addr())[0]).toEqual([200, false]);
  // a light added at Club Rex isn't at the town hall, and the Add dialog doesn't count lights not here
  await patch(page, 'gen-dimmer', 1, 0, 'House');
  await page.locator('.fl .venue').click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Town hall' }).click();
  await page.getByRole('dialog', { name: /Save the changes to Club Rex/ }).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.toast')).toContainText("wasn't there: not here tonight");
  expect((await addr())[2][1]).toBe(true);
});

// A file where one light has an address that can't be right (600): the light is kept with its part in
// every look, not here tonight, and the toast says how to fix it
test('a file with a bad address: the light is kept, not here tonight, its looks with it', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 2, 0, 'P');
  await selectAll(page);
  await full(page); await record(page);
  const text = await page.evaluate(() => { const a = (window as any).__luxdmx, s = JSON.parse(JSON.stringify(a.show)); s.fixtures[1].address = 600; s.meta.name = 'From the office'; delete s.meta.id; return JSON.stringify(s); });   // (another show: not this one, R27-2)
  const file = test.info().outputPath('bad-address.json');
  (await import('node:fs')).writeFileSync(file, text);
  await page.locator('.top .show').click();
  await page.getByRole('dialog', { name: 'Shows' }).locator('input[type=file]:not([aria-label="Backup file"])').setInputFiles(file);
  await page.getByRole('dialog', { name: 'This show is on stage' }).getByRole('button', { name: /blind/i }).click();   // (the programmer has a look up)
  await expect(page.locator('.toast')).toContainText("It's kept, not here tonight");
  const fx = await page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.fixtures.map((f: any) => [f.name, !!f.absent, a.show.cueLists.some((l: any) => l.cues.some((c: any) => c.values[f.id]))]); });
  expect(fx).toEqual([['P 1', false, true], ['P 2', true, true]]);
});

// A damaged file is said first, before the question about the stage
test('a damaged show file: said right away, no question about the stage first', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'P');
  await selectAll(page); await full(page);
  const file = test.info().outputPath('damaged.json');
  (await import('node:fs')).writeFileSync(file, '{"format": "luxdmx-show", "fixtures": [');
  await page.locator('.top .show').click();
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await shows.locator('input[type=file]:not([aria-label="Backup file"])').setInputFiles(file);
  await expect(shows).toContainText("damaged or not a show file");
  await expect(page.getByRole('dialog', { name: 'This show is on stage' })).toHaveCount(0);
});

// A venue keeps each light's model: the hall's 16-bit heads, the band's own 8-channel ones back at
// the club (review 12: the club got the hall's layout and it said "every light on its address")
test('venues keep the model: back at Club A the heads are 8-channel again', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover8', 2, 0, 'Head');
  const where = () => page.evaluate(() => (window as any).__luxdmx.show.fixtures.map((f: any) => [f.typeId, f.address]));
  const start = await where();
  expect(start.map((x: any) => x[0])).toEqual(['gen-mover8', 'gen-mover8']);
  const save = async (name: string, again = false) => {
    await page.locator('.fl .venue').click();
    await page.locator('.ctx').getByRole('menuitem', { name: again ? 'Save the patch as another venue…' : 'Save the patch as a venue…' }).click();
    const d = page.getByRole('dialog', { name: 'Save the patch as a venue' });
    await d.getByRole('textbox').fill(name);
    await d.getByRole('button', { name: 'Save the venue' }).click();
    await expect(page.locator('.fl .venue')).toHaveText(name);
  };
  await save('Club A');
  await page.evaluate(() => { const a = (window as any).__luxdmx; const [h1, h2] = a.show.fixtures; a.changeType(h1.id, 'gen-mover16'); a.changeType(h2.id, 'gen-mover16'); h2.address = h1.address + 11; a.engine.refresh(); });
  await expect(page.locator('.fl .venue')).toContainText('changed');
  await save('Hall B', true);
  await page.locator('.fl .venue').click();
  await page.locator('.ctx').getByRole('menuitem', { name: 'Club A' }).click();
  await expect(page.locator('.toast')).toContainText('Club A: every light on its address there');
  await expect(page.locator('.toast')).not.toContainText('overlap');
  expect(await where()).toEqual(start);
});

// The programmer fade (review 17: Clear and a palette landed in one frame, a hard cut mid-song)
test('a programmer fade: Full glides over the time set, on the wire', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 1, 0, 'D');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('programmer fade');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('option', { name: /^Programmer fade/ }).click();
  const ask = page.getByRole('dialog', { name: 'Programmer fade' });
  await ask.getByLabel('Seconds (0 to 10)').fill('2');
  await ask.getByRole('button', { name: 'Set the fade' }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.progFade)).toBe(2);
  await selectAll(page);
  const t0 = Date.now();
  await full(page);
  await expect.poll(() => channels(0, 1), { timeout: 5000 }).toEqual([255]);
  // on the wire it went up through the middle, not in one step
  const mids = (await history(0, 1)).filter(([t, v]) => t >= t0 && v > 40 && v < 215);
  expect(mids.length).toBeGreaterThan(5);
});
