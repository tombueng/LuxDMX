// Round 30, batch B (review 30: tech week, long sessions, notes from the house). Undo that goes far
// back on a big play and survives a reload, exactly; versions of the show kept by themselves, what
// changed since one (or a file), going back to one; the designer's notes list. (The app talks to
// the box over its web socket: Art-Net and sACN are the box's side, the same for all of this; the
// wire is checked on the fake box.)
import type { Page } from '@playwright/test';
import { channels, openConnected, patch, resetFake, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// A play of three dimmers: cue 1 lights D1, cue 2 D2, cue 3 D3 (they track on)
async function play(page: Page) {
  await openConnected(page);
  await patch(page, 'gen-dimmer', 3, 0, 'D');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, ids = a.show.fixtures.map((f: any) => f.id);
    a.show.cueLists.push({ id: 'PL', name: 'Play', end: 'stop', play: true, record: 'changes', cues: [
      { id: 'k1', name: 'Lights up', values: { [ids[0]]: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'k2', name: 'Door', values: { [ids[1]]: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
      { id: 'k3', name: 'Window', values: { [ids[2]]: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
    ] });
    a.currentList = 'PL'; a.checkpoint();
  });
}
const showText = (page: Page) => page.evaluate(() => JSON.stringify((window as any).__luxdmx.show));
const openVersions = async (page: Page) => {
  await page.locator('.top').getByRole('button', { name: /Your shows/ }).or(page.locator('.top button.show')).first().click();
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await shows.getByRole('button', { name: 'Versions of this show…' }).click();
  const d = page.getByRole('dialog', { name: /^Versions of/ });
  await expect(d).toBeVisible();
  return d;
};

test('R30-10: 150 edits on a big play are all undoable, the last ones survive a reload, and each step is exact', async ({ page }) => {
  await play(page);
  // a 60 light, 120 cue play
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    for (let i = 0; i < 60; i++) a.show.fixtures.push({ id: 'f' + i, name: 'L' + i, num: 10 + i, typeId: 'gen-dimmer', mode: '', universe: 1, address: i + 1, x: (i % 10) / 10, y: Math.floor(i / 10) / 10 });
    const cues: any[] = [];
    for (let c = 0; c < 120; c++) { const values: any = {}; for (let i = 0; i < 60; i++) if ((i + c) % 2 === 0) values['f' + i] = { intensity: ((c * 7 + i) % 100) / 100 }; cues.push({ id: 'c' + c, name: 'Cue ' + c, values, fade: 3, advance: { mode: 'manual' } }); }
    a.show.cueLists.push({ id: 'BIG', name: 'Big', end: 'stop', play: true, cues });
    a.checkpoint();
  });
  const texts: string[] = [];
  for (let i = 0; i < 150; i++) {
    const t = await page.evaluate((k) => {
      const a = (window as any).__luxdmx, q = a.show.cueLists.find((l: any) => l.id === 'BIG');
      a.checkpoint(); q.cues[(k * 37) % 120].fade = k; q.cues[(k * 53) % 120].values.f7 = { intensity: (k % 10) / 10 }; a.checkpoint();
      return k >= 140 ? JSON.stringify(a.show) : '';
    }, i);
    if (t) texts.push(t);
  }
  const depth = await page.evaluate(() => (window as any).__luxdmx.history.undoDepth);
  expect(depth).toBeGreaterThanOrEqual(150);
  // a reload of the tab: the steps come back (written when the tab goes away)
  await page.reload();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx?.history?.undoDepth ?? 0)).toBeGreaterThanOrEqual(150);
  const meta = (t: string) => t.replace(/"modified":"[^"]*"/, '');
  expect(meta(await showText(page))).toBe(meta(texts.at(-1)!));
  // Ctrl+Z, step by step, each exactly the show as it was (the reload's newer "modified" aside)
  await page.locator('main.view').first().click({ position: { x: 5, y: 5 } }).catch(() => {});
  for (let k = texts.length - 2; k >= texts.length - 6; k--) {
    await page.keyboard.press('Control+z');
    await expect.poll(async () => meta(await showText(page))).toBe(meta(texts[k]));
  }
});

test('R30-3/4: versions kept by themselves and by hand, what changed since one, and going back is one Undo; they survive a reload', async ({ page }) => {
  await play(page);
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.jump('PL', 1); });
  await expect.poll(() => channels(0, 3)).toEqual([255, 255, 0]);
  let d = await openVersions(page);
  // (the first change of this session kept the show as it opened)
  await expect(d.getByRole('list', { name: 'Versions' })).toContainText('As it opened that session');
  await d.getByRole('button', { name: 'Keep a version now' }).click();
  await expect(d.getByRole('list', { name: 'Versions' }).getByText('Kept by hand')).toBeVisible();
  await d.getByRole('button', { name: 'Close' }).first().click();
  // the designer's notes from the dress: Door at 40 %, slower; Window gone
  const before = await page.evaluate(() => {
    const a = (window as any).__luxdmx, q = a.show.cueLists.find((l: any) => l.id === 'PL'), id = a.show.fixtures[1].id;
    a.checkpoint(); q.cues[1].values[id] = { intensity: 0.4 }; q.cues[1].fade = 4; q.cues.splice(2, 1); a.checkpoint(); a.engine.refresh();
    return JSON.stringify(a.show);
  });
  // (the cue on stage changed: the stage follows, as with any edit)
  await expect.poll(() => channels(0, 3)).toEqual([255, 102, 0]);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!(window as any).__luxdmx?.show)).toBe(true);
  d = await openVersions(page);
  const hand = d.getByRole('list', { name: 'Versions' }).locator('li').filter({ hasText: 'Kept by hand' });
  await hand.getByRole('button', { name: /^What changed since/ }).click();
  const cmp = d.getByRole('region', { name: /^What changed since the version of/ });
  await expect(cmp).toContainText('2 cues changed');
  await expect(cmp).toContainText('D 2: 100 % → 40 %');
  await expect(cmp).toContainText('fade 0 s → 4 s');
  await expect(cmp).toContainText('Cue 3 “Window”');
  // the changed cue is a button: it's picked in the cue list (nothing goes on stage)
  await cmp.getByRole('button', { name: 'Cue 2 “Door”' }).click();
  await expect(d).toBeHidden();
  await expect(page.locator('#cueopt-k2')).toHaveAttribute('aria-selected', 'true');
  // go back to it: the show as it was, the stage with it, and one Undo is exactly the show before
  d = await openVersions(page);
  await d.getByRole('list', { name: 'Versions' }).locator('li').filter({ hasText: 'Kept by hand' }).getByRole('button', { name: /^Go back to the version of/ }).click();
  await page.getByRole('button', { name: 'Go back to it' }).click();
  await expect(page.getByText(/^Back to the version of today/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.cueLists.find((l: any) => l.id === 'PL').cues.map((c: any) => c.name))).toEqual(['Lights up', 'Door', 'Window']);
  await expect.poll(() => channels(0, 3)).toEqual([255, 255, 0]);
  await expect(d.getByRole('list', { name: 'Versions' })).toContainText(/Before going back to today/);
  await d.getByRole('button', { name: 'Close' }).first().click();
  await page.keyboard.press('Control+z');
  const meta = (t: string) => t.replace(/"modified":"[^"]*"/, '');
  await expect.poll(async () => meta(await showText(page))).toBe(meta(before));
});

test('R30-4: compare with a file says what the file has that is different', async ({ page }) => {
  await play(page);
  const file = await page.evaluate(() => {
    const a = (window as any).__luxdmx, s = JSON.parse(a.fileText(undefined, false));
    s.cueLists.find((l: any) => l.id === 'PL').cues[0].name = 'Lights up slowly';
    s.presets = s.presets.filter((p: any) => p.name !== 'Red');
    return JSON.stringify(s);
  });
  const d = await openVersions(page);
  await d.getByLabel('Show file to compare with').setInputFiles({ name: 'last night.luxdmx.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  const cmp = d.getByRole('region', { name: 'What changed since the file “last night.luxdmx.json”' });
  await expect(cmp).toContainText('name “Lights up slowly” → “Lights up”');
  await expect(cmp).toContainText('Preset “Red”');
  await expect(cmp).toContainText('new');
});

test('R30-5: a note during a run from the top bar and Alt+N, at the cue on stage, the wire untouched; the list ticks off, filters, prints and saves; never on Live', async ({ page, context }) => {
  await play(page);
  await page.evaluate(() => (window as any).__luxdmx.jump('PL', 1));
  await expect.poll(() => channels(0, 3)).toEqual([255, 255, 0]);
  // the run's name, in Notes
  await page.evaluate(() => { (window as any).__ui.modal = 'notes'; });
  await page.getByRole('dialog', { name: 'Notes' }).getByLabel('This run').fill('Dress 2');
  await page.getByRole('dialog', { name: 'Notes' }).getByLabel('This run').press('Tab');
  await page.getByRole('dialog', { name: 'Notes' }).getByRole('button', { name: 'Close' }).click();
  // one tap: the box opens docked with the cue on stage filled in
  await page.locator('.top').getByRole('button', { name: 'Take a note (Alt+N)' }).click();
  const box = page.getByRole('dialog', { name: 'Note' });
  await expect(box).toContainText('at 2 Door');
  await expect(box).toContainText('Dress 2');
  await box.getByLabel('Note').fill('door slower, 3 s');
  await box.getByLabel('Note').press('Enter');
  await expect(box).toBeHidden();
  await expect(page.getByText('Note taken at 2 Door (Dress 2)')).toBeVisible();
  // GO to cue 3 and Alt+N on Live: that cue
  await page.evaluate(() => (window as any).__luxdmx.go('PL'));
  await expect.poll(() => channels(0, 3)).toEqual([255, 255, 255]);
  await page.locator('.top').getByRole('tab', { name: 'Live' }).click();
  await page.keyboard.press('Alt+n');
  await expect(box).toContainText('at 3 Window');
  await box.getByLabel('Note').fill('window: too cold');
  await box.getByRole('button', { name: 'Add note' }).click();
  await expect(box).toBeHidden();
  // nothing on stage moved, and Live never shows the designer's notes
  expect(await channels(0, 3)).toEqual([255, 255, 255]);
  await expect(page.locator('main')).not.toContainText('window: too cold');
  // the list: both, with their cues; tick one off, open ones only
  await page.evaluate(() => { (window as any).__ui.modal = 'notes'; });
  const notes = page.getByRole('dialog', { name: 'Notes' });
  const rows = notes.getByRole('list', { name: "Designer's notes" }).locator('li');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('2 Door');
  await expect(rows.nth(0)).toContainText('Dress 2');
  await expect(notes).toContainText('2 open of 2');
  await notes.getByRole('checkbox', { name: 'Done: door slower, 3 s' }).check();
  await expect(notes).toContainText('1 open of 2');
  await notes.getByRole('checkbox', { name: 'Open ones only' }).check();
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0)).toContainText('window: too cold');
  // saved as text, and a page to print
  const dl = page.waitForEvent('download');
  await notes.getByRole('button', { name: 'Save as text' }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toMatch(/-notes\.txt$/);
  const popup = context.waitForEvent('page');
  await notes.getByRole('button', { name: 'Print' }).click();
  const printed = await popup;
  await printed.evaluate(() => { (window as any).print = () => {}; });
  await expect(printed.locator('h1')).toHaveText(/^Notes: /);
  await expect(printed.locator('body')).toContainText('window: too cold');
  await printed.close();
  // a note's cue: picked in the cue list, nothing goes on stage
  await rows.nth(0).getByRole('button', { name: '3 Window' }).click();
  await expect(notes).toBeHidden();
  await expect(page.locator('#cueopt-k3')).toHaveAttribute('aria-selected', 'true');
  expect(await channels(0, 3)).toEqual([255, 255, 255]);
  // kept in the show: a reload has them
  await page.reload();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx?.show?.notes?.map((n: any) => [n.text, n.label, n.run, !!n.done]))).toEqual([['door slower, 3 s', '2 Door', 'Dress 2', true], ['window: too cold', '3 Window', 'Dress 2', false]]);
});
