// Round 29, batch B: accessibility (review 29, a school musical run by kids, and the teacher who
// can't tell deep blue from purple). High Contrast (forced colours) keeps every state visible;
// colours are said in words (swatches, the wheel, the programmer, Lights in this cue, the cue
// sheet, the card's picture); cue cards read as a sentence; the cue list tabs say which is open and
// which play; rows of like buttons are one Tab stop and F6 hops between the parts; the console's
// empty encoder tablist, the phone layout's Blackout, the "What is this?" names, the printed
// sheets' language and the no-box chip's contrast; a play's scenes on the phone remote.
// (The app talks to the box over its web socket: Art-Net and sACN are the box's side and the same
// for all of this. Nothing here changes what goes out; the wire is the fake box's.)
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { cues, FAKE, openConnected, resetFake, selectFixtures, startTemplate, test, expect } from './helpers';

const AXE = fs.readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
async function axe(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || (a.effect?.getComputedTiming().iterations ?? 1) === Infinity), undefined, { timeout: 3000 }).catch(() => {});
  await page.evaluate(AXE);   // (through DevTools: the page's CSP allows no inline script tag, R34-2)
  return page.evaluate(async () => {
    const res = await (window as any).axe.run(document, { resultTypes: ['violations'] });
    return res.violations.map((v: any) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n: any) => n.target.join(' ')).join(' | ')}`);
  }) as Promise<string[]>;
}

test.beforeEach(async () => { await resetFake(); });

async function theatre(page: Page) {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
}
const liveTab = (page: Page) => page.locator('.top .modes').getByRole('tab', { name: 'Live' });
const at = (page: Page, i = 0) => page.evaluate((i) => { const a = (window as any).__luxdmx; const s = a.engine.status(a.show.cueLists[i].id); return s.running ? s.at : -1; }, i);
const style = (page: Page, sel: string, prop: string, pseudo?: string) => page.locator(sel).first().evaluate((e, [p, ps]) => getComputedStyle(e, ps || null).getPropertyValue(p as string), [prop, pseudo ?? ''] as const);
// which part of the Program view the focus is in
const part = (page: Page) => page.evaluate(() => {
  const e = document.activeElement;
  return !e || e === document.body ? 'none' : e.closest('[aria-label="Cue settings"]') ? 'settings' : e.closest('.top') ? 'top' : e.closest('.side') ? 'lists' : e.closest('.stage-wrap') ? 'stage'
    : e.closest('.dmx') ? 'output' : e.closest('aside.right') ? 'programmer' : e.closest('.deck') ? 'cues' : 'other';
});

test('R29-2: High Contrast: picked tabs, options, toggles, the live cue, the hold fill, the running dot and Blackout keep a mark; swatches keep their colours', async ({ page }) => {
  await theatre(page);
  await page.emulateMedia({ forcedColors: 'active' });
  // the view tab that's on, against one that isn't: a frame and an underline
  expect(await style(page, '.top .modes [role="tab"][aria-selected="true"]', 'outline-style')).toBe('solid');
  expect(await style(page, '.top .modes [role="tab"][aria-selected="false"]', 'outline-style')).toBe('none');
  expect(await style(page, '.top .modes [role="tab"][aria-selected="true"]', 'text-decoration-line')).toBe('underline');
  // picked lights in the fixture list, 2D pressed, the open cue list
  await selectFixtures(page, ['Cyc 1', 'Cyc 2']);
  expect(await style(page, '[role="listbox"][aria-label="Fixtures"] [role="option"][aria-selected="true"]', 'outline-width')).toBe('3px');
  expect(await style(page, '[role="listbox"][aria-label="Fixtures"] [role="option"][aria-selected="false"]', 'outline-style')).toBe('none');
  expect(await style(page, '.stage-wrap .dims button[aria-pressed="true"]', 'outline-style')).toBe('solid');
  expect(await style(page, '.deck .tab[aria-selected="true"]', 'outline-style')).toBe('solid');
  // the swatches keep their colours (14 different ones), the one picked a thick frame
  await page.locator('.prog .sw[aria-label="Amber"]').click();
  const bgs = await page.locator('#pg-col .swatches .sw').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
  expect(new Set(bgs).size).toBe(bgs.length);
  expect(await style(page, '.prog .sw[aria-label="Amber"]', 'outline-width')).toBe('4px');
  // a running list's dot: its colour and a ring
  await page.locator('.deck').getByRole('button', { name: /^GO/ }).click();
  expect(await style(page, '.deck .tab .dot.on', 'forced-color-adjust')).toBe('none');
  expect(await style(page, '.deck .tab .dot.on', 'border-top-width')).toBe('2px');
  expect(await style(page, '.deck .card.cur', 'outline-width')).toMatch(/^(4|6)px$/);   // (picked too: a double ring)
  // Blackout on: the system's mark colour and a thick frame, and a frame round the whole screen
  const off = await style(page, '.top .bo', 'background-color');
  await page.locator('.top').getByRole('button', { name: /^Blackout/ }).click();
  await expect(page.locator('.top .bo')).toHaveAttribute('aria-pressed', 'true');
  expect(await style(page, '.top .bo', 'background-color')).not.toBe(off);
  expect(await style(page, '.top .bo', 'border-top-width')).toBe('3px');
  expect(await style(page, '.bo-frame', 'border-top-width')).toBe('8px');
  await page.waitForTimeout(400);                                      // (two presses in a blink count as one)
  await page.locator('.top').getByRole('button', { name: /^Blackout/ }).click();
  await expect(page.locator('.top .bo')).toHaveAttribute('aria-pressed', 'false');
  // Live: the cue on stage framed with a ▶, next dashed, holding a row fills a bar along its bottom
  await liveTab(page).click();
  const panel = page.getByRole('region', { name: /Cue list Show/ });
  await expect.poll(() => at(page)).toBe(0);
  expect(await style(page, '.cl li.live', 'outline-width')).toBe('4px');
  expect(await style(page, '.cl li.live .n', 'content', '::before')).toBe('"▶ "');
  expect(await style(page, '.cl li.next', 'outline-style')).toBe('dashed');
  // Live's Blackout too
  await page.locator('.strip').getByRole('button', { name: /^Blackout/ }).click();
  await expect(page.locator('.strip .bo')).toHaveAttribute('aria-pressed', 'true');
  expect(await style(page, '.strip .bo', 'border-top-width')).toBe('3px');
  await page.waitForTimeout(400);
  await page.locator('.strip').getByRole('button', { name: /^Blackout/ }).click();
  await expect(page.locator('.strip .bo')).toHaveAttribute('aria-pressed', 'false');
  await panel.locator('li').nth(5).locator('.row').focus();
  await page.keyboard.down('Enter');
  await expect(panel.locator('li').nth(5)).toHaveClass(/holding/);
  expect(await style(page, '.cl li.holding', 'height', '::after')).toBe('8px');
  await page.keyboard.up('Enter');
});

test('R29-3: colours in words: the swatch pressed, the wheel, the programmer, Lights in this cue, the card picture and the cue sheet', async ({ page }) => {
  await theatre(page);
  await selectFixtures(page, ['Cyc 1', 'Cyc 2']);
  await page.locator('.prog .sw[aria-label="Amber"]').click();
  await expect(page.locator('.prog .sw[aria-label="Amber"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.prog .sw[aria-label="Blue"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#pg-col .cname')).toHaveText('amber');
  await expect(page.getByRole('slider', { name: 'Colour wheel' })).toHaveAttribute('aria-valuetext', /^Amber \(red 100 %, green \d+ %, blue \d+ %\)$/);
  // the wheel turned by keys: still a name first
  await page.getByRole('slider', { name: 'Colour wheel' }).focus();
  for (let k = 0; k < 8; k++) await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('slider', { name: 'Colour wheel' })).toHaveAttribute('aria-valuetext', /^[A-Z][a-z ]+ \(red/);
  // two colours in the selection
  await page.evaluate(() => { const a = (window as any).__luxdmx; const c2 = a.show.fixtures.find((f: any) => f.name === 'Cyc 2').id; a.programmer[c2] = { ...(a.programmer[c2] ?? {}), color: { r: 0, g: 0, b: 1 } }; });
  await expect(page.locator('#pg-col .cname')).toHaveText(/ and blue$/);
  // a cue's lights: level and colour each; the card's picture says the look's colours
  await cues(page).nth(4).click();
  const lights = page.getByRole('listbox', { name: /Lights in this cue/ });
  await expect(lights.getByRole('option').first()).toHaveAccessibleName(/^[\w ]+ \d+, (full|out|\d+ %)/);
  const words = await lights.getByRole('option').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')).join(' | '));
  expect(words).toMatch(/, (deep blue|blue|pale blue|purple|cool white|white|warm white)\b/);
  await expect(cues(page).nth(4).locator('img.look')).toHaveAttribute('alt', /^The look: /);
  // the printed cue sheet: the colour beside the level
  const [sheet] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => (window as any).__luxdmx.printCueSheet())]);
  await expect(sheet.locator('html')).toHaveAttribute('lang', 'en');
  expect(await sheet.locator('body').innerText()).toMatch(/@ (full|\d+ %), (deep blue|blue|amber|warm white|pale [a-z]+)/);
  await sheet.close();
});

test('R29-4: a cue card reads as a sentence: number, name, fade, what follows, lights and colours, effects, the note, on stage', async ({ page }) => {
  await theatre(page);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.cueLists[0].cues[3].note = 'Actors in the wings'; a.checkpoint(); });
  const card = page.getByRole('listbox', { name: 'Cues' }).getByRole('option').nth(3);
  await expect(card).toHaveAccessibleName(/^4 Forest, fade 6 s, waits for GO, sets \d+ lights, colour [a-z ,]+, runs Washes wander.*, note: Actors in the wings$/);
  await cues(page).nth(3).dblclick();
  await expect.poll(() => at(page)).toBe(3);
  await expect(card).toHaveAccessibleName(/, note: Actors in the wings, on stage$/);
  await expect(page.getByRole('listbox', { name: 'Cues' }).getByRole('option').nth(4)).toHaveAccessibleName(/, next$/);
});

test('R29-5: the cue list tabs say which list is open, how many cues, and playing in words; arrows go along', async ({ page }) => {
  await theatre(page);
  const tabs = page.locator('.deck').getByRole('tablist', { name: 'Cue lists' });
  const n = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.length);
  await expect(tabs.getByRole('tab').first()).toHaveAccessibleName(`Show, ${n} cues`);
  await expect(tabs.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.getByRole('tab', { selected: true })).toHaveCount(1);
  // a list started: "playing" said, not only the dot
  const name1 = await page.evaluate(() => { const a = (window as any).__luxdmx; a.go(a.show.cueLists[1].id); return a.show.cueLists[1].name as string; });
  await expect(tabs.getByRole('tab').nth(1)).toHaveAccessibleName(new RegExp(`^${name1}, \\d+ cues?, playing$`));
  // one Tab stop, the arrows open the next list
  await tabs.getByRole('tab').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(tabs.getByRole('tab').nth(1)).toBeFocused();
  await expect(tabs.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
  expect(await page.evaluate(() => { const a = (window as any).__luxdmx; return a.currentList === a.show.cueLists[1].id; })).toBe(true);
  expect(await tabs.getByRole('tab').evaluateAll((ts) => ts.filter((t) => (t as HTMLElement).tabIndex === 0).length)).toBe(1);
});

test('R29-6: rows of like buttons are one Tab stop, Lights in this cue is one list, F6 hops between the parts', async ({ page }) => {
  await theatre(page);
  await cues(page).nth(3).click();
  // round the Program view from the cue list back to it (164 Tabs before)
  await page.locator('.deck .cards').focus();
  let n = 0;
  for (; n < 300; n++) { await page.keyboard.press('Tab'); if (await page.evaluate(() => document.activeElement?.classList.contains('cards'))) break; }
  expect(n + 1).toBeLessThanOrEqual(55);                               // (52 now)
  // arrows inside a row: the group chips
  const grps = page.locator('.stage-wrap .grps');
  await grps.getByRole('button').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(grps.getByRole('button').nth(1)).toBeFocused();
  expect(await grps.getByRole('button').evaluateAll((bs) => bs.filter((b) => (b as HTMLElement).tabIndex === 0).length)).toBe(1);
  // Lights in this cue: the arrows pick, Delete takes one out, Undo puts it back
  const lights = page.getByRole('listbox', { name: /Lights in this cue/ });
  const count = await lights.getByRole('option').count();
  await lights.focus();
  await page.keyboard.press('ArrowRight');
  const second = await lights.getByRole('option').nth(1).getAttribute('id');
  await expect(lights).toHaveAttribute('aria-activedescendant', second!);
  const who = (await lights.getByRole('option').nth(1).getAttribute('aria-label'))!.split(',')[0];
  await page.keyboard.press('Delete');
  await expect(lights.getByRole('option')).toHaveCount(count - 1);
  await expect(page.locator('.toast')).toContainText(`Took ${who} out of this cue`);
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect(lights.getByRole('option')).toHaveCount(count);
  // F6: the parts in turn, round the end; Shift+F6 back; each lands where it was left
  await page.locator('.deck .cards').focus();
  const seen: string[] = [];
  for (let k = 0; k < 7; k++) { await page.keyboard.press('F6'); seen.push(await part(page)); }
  expect(seen).toEqual(['settings', 'top', 'lists', 'stage', 'output', 'programmer', 'cues']);
  await expect(page.locator('.deck .cards')).toBeFocused();
  await page.keyboard.press('Shift+F6');
  expect(await part(page)).toBe('programmer');
  await page.keyboard.press('Shift+F6'); await page.keyboard.press('Shift+F6');
  await expect(grps.getByRole('button').nth(1)).toBeFocused();          // (the stage: the group chip it was on)
  // in the ? sheet
  await page.keyboard.press('Escape');
  await page.locator('body').press('?');
  await expect(page.getByRole('dialog', { name: 'Keyboard and mouse' })).toContainText('F6 / Shift+F6');
});

test('R29-6: F6 on Live goes from the page bar to the GO strip, the stage and the play list', async ({ page }) => {
  await theatre(page);
  await liveTab(page).click();
  const seen: string[] = [];
  for (let k = 0; k < 5; k++) {
    await page.keyboard.press('F6');
    seen.push(await page.evaluate(() => { const e = document.activeElement!; return e.closest('.top') ? 'top' : e.closest('.live > .bar') ? 'bar' : e.closest('.strip') ? 'strip' : e.closest('.stage-wrap') ? 'stage' : e.closest('.cl') ? 'play' : e.closest('.grid') ? 'buttons' : 'other'; }));
  }
  expect(seen).toEqual(['bar', 'strip', 'stage', 'play', 'top']);
});

test('R29-12: the console with nothing picked, the phone layout\'s Blackout, help buttons by name, the no-box chip; axe clean', async ({ page }) => {
  await theatre(page);
  await cues(page).nth(3).click();
  // the no-box chip (universe 15) and the rest of the Program view
  expect(await axe(page)).toEqual([]);
  // each "?" named after what it explains, no two alike
  const names = await page.getByRole('button', { name: /^What is this/ }).evaluateAll((bs) => bs.filter((b) => (b as HTMLElement).offsetParent).map((b) => b.getAttribute('aria-label')));
  expect(names.length).toBeGreaterThanOrEqual(4);
  expect(new Set(names).size).toBe(names.length);
  await expect(page.locator('.deck').getByRole('button', { name: 'What is this: cues' })).toBeVisible();
  // the console, nothing selected: no empty tablist
  await page.evaluate(() => (window as any).__luxdmx.selectNone());
  await page.locator('.top .modes').getByRole('tab', { name: 'Console' }).click();
  await expect(page.getByRole('tablist', { name: 'Encoder page' })).toHaveCount(0);
  expect(await axe(page)).toEqual([]);
  // picked: its tabs with the arrows
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.select(a.show.fixtures.find((f: any) => f.name === 'Cyc 1').id, false); });
  const enc = page.getByRole('tablist', { name: 'Encoder page' });
  await enc.getByRole('tab').first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(enc.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
  // the phone layout (200 % zoom): Blackout says pressed
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  await page.setViewportSize({ width: 700, height: 450 });
  const bo = page.locator('.actionbar').getByRole('button', { name: 'Blackout' });
  await expect(bo).toHaveAttribute('aria-pressed', 'false');
  await bo.click();
  await expect(bo).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(400);
  await bo.click();
  await expect(bo).toHaveAttribute('aria-pressed', 'false');
  // the printed patch sheet says its language too
  const [sheet] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => (window as any).__luxdmx.printPatch())]);
  await expect(sheet.locator('html')).toHaveAttribute('lang', 'en');
  await sheet.close();
});

test('scenes on the phone remote: the cue on stage says its scene, the next one the scene it starts', async ({ page, browser }) => {
  await theatre(page);
  await page.evaluate(() => { const a = (window as any).__luxdmx, l = a.show.cueLists[0]; l.cues[0].scene = 'Act 1'; l.cues[2].scene = 'Scene 2'; a.checkpoint(); });
  await liveTab(page).click();
  await page.locator('.live').getByRole('button', { name: 'Phone as a remote' }).click();
  const dlg = page.getByRole('dialog', { name: 'Phone as a remote' });
  await dlg.getByRole('button', { name: 'Switch the phone remote on' }).click();
  const code = (await dlg.locator('.code').textContent())!.trim();
  await page.keyboard.press('Escape');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await ctx.newPage();
  await phone.goto(`http://${FAKE}/remote#k=${code}`);
  const names = await page.evaluate(() => (window as any).__luxdmx.show.cueLists[0].cues.map((c: any) => c.name) as string[]);
  await page.keyboard.press('Space');
  await expect.poll(() => at(page)).toBe(0);
  await page.waitForTimeout(500);
  await page.keyboard.press('Space');
  await expect.poll(() => at(page)).toBe(1);
  await expect(phone.locator('#now')).toHaveText(`Act 1 · 2. ${names[1]}`);
  await expect(phone.locator('#next')).toContainText(`Scene 2 · 3. ${names[2]}`);
  await ctx.close();
});
