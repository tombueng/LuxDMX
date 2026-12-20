// What review 9 ran into: a church volunteer's locked page, a theatre volunteer running a play.
import { lockPage, openConnected, patch, resetFake, test, expect, startTemplate } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// Locked for the service: no "Show it off" (a kid tapped it and the church got a techno beat)
test('a locked page has no Show it off, and the demo refuses while locked', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 3, 0, 'P');
  const so = page.locator('.stage-wrap').getByRole('button', { name: 'Show it off' });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(so.first()).toBeVisible();
  await lockPage(page);
  await expect(so).toHaveCount(0);
  const before = await page.evaluate(() => (window as any).__luxdmx.show.timeline?.items.length ?? 0);
  await page.evaluate(async () => (await import('/src/ui/showOff.ts')).showOff());
  await expect(page.locator('.toast', { hasText: 'Locked for the show' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.timeline?.items.length ?? 0)).toBe(before);
  expect(await page.evaluate(() => (window as any).__luxdmx.timeline.playing)).toBe(false);
});

// A play on Live: Release wants holding, no Auto GO or Tap, and the page's effects have no letters
test('a play: Release wants holding, no Auto GO or Tap, no letter keys on effects and lists', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const strip = page.locator('.live .strip');
  await expect(strip).toBeVisible();
  await expect(strip.getByLabel('Auto GO')).toHaveCount(0);
  await expect(strip.getByRole('button', { name: /^Tap the tempo/ })).toHaveCount(0);
  await page.keyboard.press('Space');
  const running = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status(a.liveList.id).running; });
  await expect.poll(running).toBe(true);
  const rel = strip.getByRole('button', { name: 'Release', exact: true });
  await rel.click();
  await expect(page.locator('.toast', { hasText: 'hold it a moment' })).toBeVisible();
  expect(await running()).toBe(true);
  const b = (await rel.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up();
  await expect.poll(running).toBe(false);
  // the page made for a play: no letter on an effect or a list, Release all and Fade out want holding
  const keys = await page.evaluate(async () => {
    const { buskingPage } = await import('/src/content/busking.ts');
    const a = (window as any).__luxdmx, p = buskingPage(a.show, a.liveList.id);
    return { keyed: p.widgets.filter((w: any) => w.key && (w.type === 'effect' || w.type === 'list')).length, held: p.widgets.filter((w: any) => w.hold).map((w: any) => w.do) };
  });
  expect(keys).toEqual({ keyed: 0, held: ['fadeOut', 'releaseAll'] });
});

// Space after touching the GO bar's list picker: GO, not the picker opening (nothing happened on the call)
test('Space is GO after touching the list picker on the GO bar', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const at = () => page.evaluate(() => { const a = (window as any).__luxdmx, s = a.engine.status(a.liveList.id); return s.running ? s.index : -1; });
  await page.keyboard.press('Space');
  await expect.poll(at).toBe(0);
  await page.waitForTimeout(400);                       // (GO's double-press guard)
  await page.locator('.live .strip').getByLabel('Cue list for GO').focus();
  await page.keyboard.press('Space');
  await expect.poll(at).toBe(1);
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await expect.poll(at).toBe(2);
});

// Program with the play on stage and another list in the deck (to borrow a colour): Space goes on
// with the play, not the deck's list on top of it
test('Program: Space goes on with the play on stage whatever list the deck shows', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.keyboard.press('Space');
  // (not the house lights over it: they run on their own)
  const st = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.cueLists.filter((l: any) => (l.priority ?? 'normal') !== 'high' && a.engine.status(l.id).running).map((l: any) => [l.name, a.engine.status(l.id).index]); });
  await expect.poll(st).toHaveLength(1);
  const [[play]] = await st();
  await page.waitForTimeout(400);
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  const other = await page.evaluate(() => { const a = (window as any).__luxdmx, o = a.show.cueLists.find((l: any) => l.id !== a.liveList.id && l.cues.length); a.currentList = o.id; return o.name; });
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await page.keyboard.press('Space');
  await expect.poll(st).toEqual([[play, 1]]);
  await expect(page.locator('.toast', { hasText: `Space: GO on ${play}` })).toBeVisible();
  expect(other).toBeTruthy();
});

// The play's list on Live: the cue on stage with the next two under it in view (their standby notes),
// not at the bottom edge
test('the play\'s cue list keeps the next two cues in view under the one on stage', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const n = await page.evaluate(() => (window as any).__luxdmx.liveList.cues.length);
  expect(n).toBeGreaterThan(8);
  for (const k of [Math.min(6, n - 3), Math.min(12, n - 3), n - 3]) {
    await page.evaluate((i) => { const a = (window as any).__luxdmx; a.jump(a.liveList.id, i); }, k);
    await expect.poll(() => page.evaluate((i) => {
      const box = document.querySelector('.live section.cl ol') as HTMLElement | null;
      if (!box) return 'no box';
      const b = box.getBoundingClientRect(), r = (box.children[i] as HTMLElement).getBoundingClientRect(), a = (box.children[i + 2] as HTMLElement).getBoundingClientRect();
      return r.top >= b.top - 1 && a.bottom <= b.bottom + 1;
    }, k), { timeout: 3000 }).toBe(true);
  }
});
