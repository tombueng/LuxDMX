// Handing over between volunteers (review 38, R38-8): the show's normal version ("Normal Sunday",
// made in Versions), and at the start "N changes since "Normal Sunday" (…, by Anna)" with What
// changed and Back to Normal Sunday; who's on today on the versions; a tab left open all week starts
// a new session after 12 hours of nothing (Playwright's clock, no sleeps).
import type { Page } from '@playwright/test';
import { fresh, test, expect, startTemplate, stored, dialogsLoaded } from './helpers';

const app = <T>(page: Page, f: (a: any) => T | Promise<T>) => page.evaluate((src) => (0, eval)(src)((window as any).__luxdmx), f.toString()) as Promise<T>;
async function openVersions(page: Page) {
  await dialogsLoaded(page);
  const shows = page.getByRole('dialog', { name: 'Shows' });
  if (!(await shows.isVisible())) await page.locator('.top .show').click();
  await shows.getByRole('button', { name: 'Versions of this show…' }).click();
  const d = page.getByRole('dialog', { name: /^Versions of/ });
  await expect(d).toBeVisible();
  return d;
}
// the church's normal Sunday: a version made the normal one in Versions, Anna on today
async function normalSunday(page: Page) {
  await fresh(page);
  await startTemplate(page, 'Church');
  await stored(page);
  const d = await openVersions(page);
  await d.getByRole('button', { name: 'Keep a version now' }).click();
  await d.getByRole('button', { name: /^Make the version of .* the normal one$/ }).first().click();
  const q = page.getByRole('dialog', { name: 'Make it the normal version' });
  await expect(q.getByLabel('Its name')).toHaveValue('Normal Sunday');
  await q.getByRole('button', { name: 'Make it the normal one' }).click();
  await expect(d.locator('.list li').first().locator('.chip', { hasText: 'normal' })).toBeVisible();
  await page.keyboard.press('Escape');
}

test('R38-8 the start says how much changed since Normal Sunday and by whom: What changed, Back to Normal Sunday', async ({ page }) => {
  test.setTimeout(90_000);
  await normalSunday(page);
  // Anna is on: she says so in Versions, and changes two cues
  const d = await openVersions(page);
  await d.getByLabel("Who's on today").fill('Anna');
  await d.getByLabel("Who's on today").press('Enter');
  await page.keyboard.press('Escape');
  await app(page, (a) => { const l = a.show.cueLists.find((x: any) => x.cues.length >= 2); a.checkpoint(); l.cues[0].fade = 7; a.checkpoint(); l.cues[1].name = 'Changed by Anna'; a.checkpoint(); });
  await stored(page);
  // next Sunday, the same browser: the start says it
  await page.reload();
  const bar = page.locator('.handover.bar');
  await expect(bar).toContainText('2 changes since “Normal Sunday”');
  await expect(bar).toContainText('by Anna');
  // What changed: Versions opens with the comparison
  await bar.getByRole('button', { name: 'What changed' }).click();
  const v = page.getByRole('dialog', { name: /^Versions of/ });
  await expect(v.getByRole('region', { name: /What changed since/ })).toContainText('Changed by Anna');
  await expect(v.locator('.list li', { hasText: 'by Anna' }).first()).toBeVisible();
  // Shows says it too
  await page.keyboard.press('Escape');
  await page.locator('.top .show').click();
  await expect(page.getByRole('dialog', { name: 'Shows' }).locator('.handover.shows')).toContainText('2 changes since “Normal Sunday”');
  await page.keyboard.press('Escape');
  // Back to Normal Sunday: asked, one Undo, the show as it was kept as a version
  await bar.getByRole('button', { name: 'Back to Normal Sunday' }).click();
  await page.getByRole('dialog', { name: 'Back to “Normal Sunday”?' }).getByRole('button', { name: 'Back to Normal Sunday' }).click();
  await expect(page.locator('.toast', { hasText: 'The show as it was is kept as a version' })).toBeVisible();
  await expect(bar).toBeHidden();
  expect(await app(page, (a) => a.show.cueLists.some((l: any) => l.cues.some((c: any) => c.name === 'Changed by Anna')))).toBe(false);
  expect(await app(page, async (a) => { await a.versions.settled(); return a.versions.list.some((x: any) => x.why === 'restore'); })).toBe(true);
});

test('R38-8 Got it puts the bar away for the session; no normal version, no bar', async ({ page }) => {
  test.setTimeout(60_000);
  await fresh(page);
  await startTemplate(page, 'Church');
  await app(page, (a) => { const l = a.show.cueLists.find((x: any) => x.cues.length); a.checkpoint(); l.cues[0].fade = 9; a.checkpoint(); });
  await stored(page);
  await page.reload();
  await expect(page.locator('.top .show')).toBeVisible();
  await app(page, (a) => a.versions.settled());
  await expect(page.locator('.handover.bar')).toHaveCount(0);
  await normalSunday(page);
  await app(page, (a) => { const l = a.show.cueLists.find((x: any) => x.cues.length); a.checkpoint(); l.cues[0].fade = 8; a.checkpoint(); });
  const bar = page.locator('.handover.bar');
  await expect(bar).toContainText('1 change since “Normal Sunday”');
  await bar.getByRole('button', { name: 'Got it' }).click();
  await expect(bar).toBeHidden();
});

test("R38-8 a tab left open all week: after 12 hours of nothing a new session starts, who's on is asked again", async ({ page }) => {
  test.setTimeout(90_000);
  await page.clock.install();
  await normalSunday(page);
  await app(page, (a) => a.rota.set('Ben'));
  await app(page, (a) => { const l = a.show.cueLists.find((x: any) => x.cues.length); a.checkpoint(); l.cues[0].fade = 13.5; a.checkpoint(); });
  const sessions = () => app(page, async (a) => { await a.versions.settled(); return a.versions.list.filter((v: any) => v.why === 'session').map((v: any) => v.by ?? ''); });
  const before = (await sessions()).length;
  // (Keep a version now came before Ben said who he was: it's stamped with his name when he did)
  expect(await app(page, (a) => a.versions.list.find((v: any) => v.why === 'hand')?.by)).toBe('Ben');
  // a week later, the tab never closed: a click, a change
  await page.clock.setSystemTime(Date.now() + 7 * 24 * 3_600_000);
  await page.locator('.top .show').hover();
  await page.mouse.down(); await page.mouse.up();
  await page.keyboard.press('Escape');
  await app(page, (a) => { const l = a.show.cueLists.find((x: any) => x.cues.length); a.checkpoint(); l.cues[0].fade = 14.5; a.checkpoint(); });
  expect((await sessions()).length).toBe(before + 1);
  expect(await app(page, (a) => a.rota.name)).toBe('');
  // the name is asked again, once, gently
  await expect(page.locator('.toast', { hasText: "Who's on today?" })).toBeVisible();
  await page.locator('.toast', { hasText: "Who's on today?" }).getByRole('button', { name: 'Say who…' }).click();
  const q = page.getByRole('dialog', { name: "Who's on today?" });
  await q.getByLabel('Your name').fill('Carla');
  await q.getByRole('button', { name: 'OK' }).click();
  await expect.poll(async () => (await sessions())[0]).toBe('Carla');
});
