// Busking a show with nothing prepared (review 17): a look tapped on Live is the one Update goes
// into, Ctrl+Z takes back a programmer tweak before the look recorded, C / U / H in Program, the
// generated page's Blinder and Drop on the keyboard, an effect switched on from Live stays out of
// the next look recorded.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, skipClock, test, expect, startTemplate, selectFixtures } from './helpers';

async function djShow(page: Page) {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
}
const to = (page: Page, name: string) => page.locator('.top .modes').getByRole('tab', { name }).click();
const app = (page: Page) => page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.length);

test.beforeEach(async () => { await resetFake(); });

test('a look tapped on Live is the one U updates in Program', async ({ page }) => {
  await djShow(page);
  const main = await page.evaluate(() => { const a = (window as any).__luxdmx; return { id: a.show.cueLists[0].id, c1: a.show.cueLists[0].cues[0].id, c2: a.show.cueLists[0].cues[1].id }; });
  await to(page, 'Program');
  await page.locator('.cue-card, .deck .card').first().click().catch(() => {});        // a card picked earlier
  await to(page, 'Live');
  await page.keyboard.press('2');                                                     // the second look, by its key
  await expect.poll(() => page.evaluate((id) => (window as any).__luxdmx.status[id]?.cue, main.id)).toBe(main.c2);
  await to(page, 'Program');
  const name = await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].name);
  await selectFixtures(page, [name]);
  await page.keyboard.press('9');
  await page.keyboard.press('u');
  await expect(page.locator('.toast')).toContainText('updated with your changes');
  const v = await page.evaluate(({ c2 }) => { const a = (window as any).__luxdmx; const f = a.show.fixtures[0].id; return a.show.cueLists[0].cues.find((c: any) => c.id === c2).values[f]?.intensity; }, main);
  expect(v).toBeCloseTo(0.9);
});

test('Ctrl+Z takes back the programmer tweak first, then the look recorded', async ({ page }) => {
  await djShow(page);
  await to(page, 'Program');
  const names = await page.evaluate(() => (window as any).__luxdmx.show.fixtures.slice(0, 2).map((f: any) => f.name));
  await selectFixtures(page, [names[0]]);
  await page.keyboard.press('6');
  await page.keyboard.press('r');
  const n = await app(page);
  await selectFixtures(page, [names[1]]);
  await page.keyboard.press('1');                                                     // a wrong level
  await expect.poll(() => page.evaluate(() => Object.keys((window as any).__luxdmx.programmer).length)).toBe(1);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.toast')).toContainText('programmer is back');
  expect(await app(page)).toBe(n);                                                    // the look stays
  expect(await page.evaluate(() => Object.keys((window as any).__luxdmx.programmer).length)).toBe(0);
  await page.keyboard.press('Control+z');
  await expect.poll(() => app(page)).toBe(n - 1);
});

test('C clears and H highlights in Program', async ({ page }) => {
  await djShow(page);
  await to(page, 'Program');
  const name = await page.evaluate(() => (window as any).__luxdmx.show.fixtures[0].name);
  await selectFixtures(page, [name]);
  await page.keyboard.press('h');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.highlight)).toBe(true);
  await page.keyboard.press('h');
  await page.keyboard.press('5');
  await expect.poll(() => page.evaluate(() => Object.keys((window as any).__luxdmx.programmer).length)).toBe(1);
  await page.keyboard.press('c');
  await expect.poll(() => page.evaluate(() => Object.keys((window as any).__luxdmx.programmer).length)).toBe(0);
});

test('Blinder is ; on the generated page, and an effect switched on from Live stays out of the next look', async ({ page }) => {
  await djShow(page);
  await to(page, 'Live');
  await page.keyboard.down(';');
  await expect.poll(() => channels(0, 3)).toEqual([255, 255, 255]);                   // the first PAR full white
  await page.keyboard.up(';');
  const fx = await page.evaluate(() => (window as any).__luxdmx.show.effects[0].id);
  await page.locator(`.live [data-widget="fx-${fx}"]`).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.engine.liveEffects())).toContain(fx);
  await to(page, 'Program');
  const name = await page.evaluate(() => (window as any).__luxdmx.show.fixtures[1].name);
  await selectFixtures(page, [name]);
  await page.keyboard.press('4');
  await page.keyboard.press('r');
  const cue = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.at(-1));
  expect(cue.effects ?? []).not.toContain(fx);
  expect(await page.evaluate(() => (window as any).__luxdmx.engine.liveEffects())).toContain(fx);
});

test('Odd and Even on the stage toolbar thin the selection', async ({ page }) => {
  await djShow(page);
  await to(page, 'Program');
  await page.locator('.tset').getByRole('button', { name: 'Select all' }).click();
  const n = await page.evaluate(() => (window as any).__luxdmx.selected.length);
  expect(n).toBeGreaterThan(3);
  await page.locator('.tset').getByRole('button', { name: 'Odd', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.selected.length)).toBe(Math.ceil(n / 2));
});

test('a Drop without its fog burst: the strobe hit, no smoke', async ({ page }) => {
  await djShow(page);
  await to(page, 'Live');
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.live [data-widget="drop"]').click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  await ed.getByLabel('With a fog burst').uncheck();
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  await page.keyboard.down("'");
  await page.waitForTimeout(800);
  expect((await channels(0, 91))[90]).toBe(0);                                         // the fog machine (91) stays off
  await page.keyboard.up("'");
});

test('FX speed and FX size faders on the generated page ride every effect', async ({ page }) => {
  await djShow(page);
  await to(page, 'Live');
  const sp = page.locator('.live [data-widget="fx-speed"]'), sz = page.locator('.live [data-widget="fx-size"]');
  await expect(sp).toContainText('x1');                                               // the middle: as made
  await sp.focus(); await page.keyboard.press('End');
  await expect(sp).toContainText('x4');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.engine.fxSpeed)).toBeCloseTo(4);
  await sp.press('Home');
  await expect(sp).toContainText('quarter');
  await sz.focus(); await page.keyboard.press('End');
  await expect(sz).toContainText('200%');
  const speed = await page.evaluate(() => (window as any).__luxdmx.show.effects.map((e: any) => e.params.speed));
  await page.reload();
  await to(page, 'Live');
  await expect(page.locator('.live [data-widget="fx-size"]')).toContainText('200%');   // a reload keeps them
  expect(await page.evaluate(() => (window as any).__luxdmx.show.effects.map((e: any) => e.params.speed))).toEqual(speed);   // the effects as made
});

// R45-3, R45-4, R45-9, R45-12: the busker's keys on Live
test('Shift+1 plays the 11th look; K keeps the stage; P the Autopilot; Backspace goes between the last two; B held is dark while held', async ({ page }) => {
  await djShow(page);
  const L = await page.evaluate(() => {
    const a = (window as any).__luxdmx, l = a.show.cueLists[0];
    while (l.cues.length < 11) l.cues.push({ ...JSON.parse(JSON.stringify(l.cues[l.cues.length % 3])), id: `x${l.cues.length}`, name: `Extra ${l.cues.length + 1}` });
    a.markDirty(0); a.checkpoint();
    return { id: l.id, n: l.cues.length, c1: l.cues[0].id, c2: l.cues[1].id, c11: l.cues[10].id };
  });
  await to(page, 'Live');
  const cue = () => page.evaluate((id) => (window as any).__luxdmx.status[id]?.cue, L.id);
  await expect(page.locator(`.live [data-widget="cue-${L.c11}"] .key`)).toHaveText('⇧1');
  await page.keyboard.press('Shift+Digit1');
  await expect.poll(cue).toBe(L.c11);
  // Backspace: back to nothing? never the dark start; 1 then 2, Backspace, Backspace: 1, 2
  await page.keyboard.press('1'); await expect.poll(cue).toBe(L.c1);
  await page.keyboard.press('2'); await expect.poll(cue).toBe(L.c2);
  await page.keyboard.press('Backspace'); await expect.poll(cue).toBe(L.c1);
  await page.keyboard.press('Backspace'); await expect.poll(cue).toBe(L.c2);
  // K: what's on stage as a new look at the end, the stage as it is
  // (the DJ's looks have chases running: the stage is checked by what plays, not frame by frame)
  const fx = () => page.evaluate(() => JSON.stringify([...(window as any).__luxdmx.engine.liveEffects()].sort()));
  const fxBefore = await fx();
  await page.keyboard.press('k');
  await expect(page.locator('.toast')).toContainText('Kept as "');
  expect(await app(page)).toBe(L.n + 1);
  expect(await cue()).toBe(L.c2);
  expect(await fx()).toBe(fxBefore);
  // P: the Autopilot on and off
  await page.keyboard.press('p');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.autoGo)).toBeGreaterThan(0);
  await page.keyboard.press('p');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.autoGo)).toBe(0);
  // B held: dark while held, back on let go; a quick tap still switches
  await page.keyboard.down('b');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(true);
  await expect.poll(() => channels(0, 1), { timeout: 5000 }).toEqual([0]);
  await skipClock(page, 0.5);                                              // (held half a second, by the clock hook)
  await page.keyboard.up('b');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(false);
  await skipClock(page, 0.1);
  await page.keyboard.press('b');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(true);
  await skipClock(page, 0.08);                                             // (off and on again 80 ms later: both count, R45-12)
  await page.keyboard.press('b');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(false);
});

// R45-8: a look on the next bar line, by the beat clock (stepped, no waiting on the wall clock)
test('Looks: on the bar: a look pressed waits for the bar line, its tile says so', async ({ page }) => {
  await djShow(page);
  await to(page, 'Live');
  const l = await page.evaluate(() => { const a = (window as any).__luxdmx; a.setLiveTempo(120); return { id: a.show.cueLists[0].id, c3: a.show.cueLists[0].cues[2].id }; });
  const strip = page.locator('.live .strip');
  await strip.getByRole('button', { name: 'Looks: now' }).click();
  await expect(strip.getByRole('button', { name: 'Looks: on the bar' })).toHaveAttribute('aria-pressed', 'true');
  // (the key and the look's wait read in one task: a press a hair before the bar line is played on
  // the first frame past it, and a read a frame later found nothing waiting, R53-F1. The key goes to
  // the page's own handler as a typed one does)
  const armed = await page.evaluate(() => {
    const a = (window as any).__luxdmx; a.armed = null;
    const at = document.activeElement ?? document.body, k = { key: '3', code: 'Digit3', bubbles: true, cancelable: true };
    at.dispatchEvent(new KeyboardEvent('keydown', k));
    const w = a.armed ? { at: a.armed.at, now: a.engine.beatCount } : null;
    at.dispatchEvent(new KeyboardEvent('keyup', k));
    return w;
  });
  expect(armed).not.toBeNull();
  expect(armed!.at % 4).toBe(0);
  if (armed!.at - armed!.now > 0.25) await expect(page.locator(`.live [data-widget="cue-${l.c3}"]`)).toContainText('NEXT BAR');
  await skipClock(page, 2.2);                                              // (a bar at 120 is 2 s)
  await expect.poll(() => page.evaluate((id) => (window as any).__luxdmx.status[id]?.cue, l.id)).toBe(l.c3);
  const went = await page.evaluate(() => (window as any).__luxdmx.engine.beatCount);
  expect(went).toBeGreaterThanOrEqual(armed!.at);
  await strip.getByRole('button', { name: 'Looks: on the bar' }).click();
  await strip.getByRole('button', { name: 'Looks: on the beat' }).click();
  await expect(strip.getByRole('button', { name: 'Looks: now' })).toBeVisible();
});

// R45-7: Show it off on Live: no song, no sound, the Autopilot through the looks, the keys still work
test('Show it off on Live keeps the room: no song, the Autopilot on, P stops it', async ({ page }) => {
  await djShow(page);
  await to(page, 'Live');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.timeline = undefined; });
  await page.locator('body').press('Control+k');
  await page.keyboard.type('show it off');
  await expect(page.getByRole('dialog').getByText('Show it off: a little show on my lights now')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('.toast')).toContainText('No song, no sound: your keys still play');
  const s = await page.evaluate(() => { const a = (window as any).__luxdmx; return { auto: a.autoGo, playing: a.timeline.playing, songs: a.show.timeline?.items?.length ?? 0, view: a.view }; });
  expect(s.auto).toBeGreaterThan(0);
  expect(s.playing).toBe(false);
  expect(s.view).toBe('live');
  await page.keyboard.press('p');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.autoGo)).toBe(0);
});

// R45-11: a long warning on Live isn't squeezed into the GO bar's gap and over the top bar
test('a long warning on Live stays clear of the top bar', async ({ page }) => {
  await djShow(page);
  await to(page, 'Live');
  await page.evaluate(() => (window as any).__ui.warn('The lights don\'t get "Something long" yet: its 3 boxes aren\'t connected, so nothing goes out, and that is a long line to read', 15000));
  const t = page.locator('.toast', { hasText: 'Something long' });
  await expect(t).toBeVisible();
  const top = (await page.locator('.top').first().boundingBox())!, box = (await t.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(top.y + top.height - 1);
  expect(box.width).toBeGreaterThan(250);
});
