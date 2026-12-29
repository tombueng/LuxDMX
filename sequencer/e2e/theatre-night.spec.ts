// Round 51, a theatre night (the play of the Theatre template): Release on Program's deck wants
// holding and the GO after it says what it plays (R51-2), GO in Blackout ends it with the cue's fade
// (R51-3), delay and up/down times on the row, the card and the cue sheet (R51-4), "go to cue 12"
// typed on Live and Ctrl+K cue jumps said (R51-6), the track sheet (R51-7), the script page on Live
// (R51-8). The browser kill (R51-1) is at the end: a real one, the browser process killed.
import { chromium, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { cues, go, openConnected, resetFake, skipClock, startTemplate, startWhereTestsDo, stored, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

async function theatre(page: Page) {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
}
const mode = (page: Page, name: 'Program' | 'Live' | 'Console') => page.locator('.top .modes').getByRole('tab', { name }).click();
const play = (page: Page) => page.evaluate(() => {
  const a = (window as any).__luxdmx, l = a?.show.cueLists.find((x: any) => x.play) ?? a?.show.cueLists[0];
  if (!l) return { id: '', running: false, releasing: false, index: -1 };          // (not open yet)
  const s = a.engine.status(l.id);
  return { id: l.id, running: s.running, releasing: s.releasing, index: s.index };
});
const toast = (page: Page, text: string | RegExp) => page.locator('.toast', { hasText: text });
// (two GOs inside 0.3 s are one double press: the next one as a person presses it, a moment later)
const apart = (page: Page) => page.evaluate(() => { (window as any).__luxdmx.lastGo = { id: '', at: -1e9 }; });
async function space(page: Page) { await apart(page); await page.keyboard.press('Space'); }

test('Release on the deck wants holding for a play; the GO after it says it plays from the top', async ({ page }) => {
  await theatre(page);
  await mode(page, 'Program');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.currentList = (a.show.cueLists.find((x: any) => x.play) ?? a.show.cueLists[0]).id; });
  await go(page);
  await expect.poll(async () => (await play(page)).running).toBe(true);
  await apart(page);
  await go(page);
  await expect.poll(async () => (await play(page)).index).toBe(1);
  const rel = page.locator('.deck').getByRole('button', { name: 'Release', exact: true });
  await rel.click();
  await expect(toast(page, 'hold it a moment')).toBeVisible();
  expect(await play(page)).toMatchObject({ running: true, releasing: false });
  // held: it goes while the button is still down, and says what the next GO plays
  const b = (await rel.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await expect.poll(async () => (await play(page)).releasing).toBe(true);
  await page.mouse.up();
  await expect(toast(page, /let go: its lights fade out\. Once it's out, the next GO plays 1\. .*, from the top/)).toBeVisible();
  await skipClock(page, 30);
  await expect.poll(async () => (await play(page)).running).toBe(false);
  await apart(page);
  await go(page);
  await expect(toast(page, /GO after Release: 1\. .*, from the top/)).toBeVisible();
});

test('GO in Blackout: Live says it ends it, the master comes up from dark over the cue\'s fade', async ({ page }) => {
  await theatre(page);
  await mode(page, 'Live');
  const strip = page.getByRole('region', { name: 'Playback' });
  await page.keyboard.press('Space');
  await expect.poll(async () => (await play(page)).running).toBe(true);
  await page.keyboard.press('b');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(true);
  await expect(strip.getByRole('note')).toContainText('Blackout on: GO ends it');
  await space(page);
  await expect(toast(page, /Blackout ended: 2\. .* comes up over [\d.]+ s/)).toBeVisible();
  const gm = await page.evaluate(() => { const a = (window as any).__luxdmx; return { bo: a.blackout, from: a.gmFade?.from, to: a.gmFade?.to }; });
  expect(gm).toMatchObject({ bo: false, from: 0, to: 1 });
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.grandMaster), { timeout: 20_000 }).toBe(1);
  await expect(strip.getByRole('note')).toHaveCount(0);
});

test('Live: typed digits then Enter go to that cue, quietly, said; a number it has not is said too', async ({ page }) => {
  await theatre(page);
  await mode(page, 'Live');
  await page.keyboard.press('Space');
  await expect.poll(async () => (await play(page)).running).toBe(true);
  const want = await page.evaluate(() => { const a = (window as any).__luxdmx, l = a.show.cueLists.find((x: any) => x.play) ?? a.show.cueLists[0]; return { n: 5, name: l.cues[4].name }; });
  await page.keyboard.type('5');
  const entry = page.getByTestId('cue-entry');
  await expect(entry).toContainText('Go to cue 5');
  await page.keyboard.press('Enter');
  await expect(toast(page, `Jumped to 5. ${want.name}`)).toBeVisible();
  await expect(toast(page, 'GO plays 6.')).toBeVisible();
  await expect(entry).toHaveCount(0);
  expect((await play(page)).index).toBe(4);
  await page.keyboard.type('99');
  await page.keyboard.press('Enter');
  await expect(toast(page, 'has no cue 99')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(entry).toHaveCount(0);
  expect((await play(page)).index).toBe(4);
  // Ctrl+K: the same jump, said the same way
  await page.keyboard.press('Control+k');
  await page.keyboard.type('3. ');
  const name3 = await page.evaluate(() => { const a = (window as any).__luxdmx, l = a.show.cueLists.find((x: any) => x.play) ?? a.show.cueLists[0]; return l.cues[2].name; });
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('option', { name: new RegExp(`^3\\. ${name3.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).first().click();
  await expect(toast(page, `Jumped to 3. ${name3}`)).toBeVisible();
  expect((await play(page)).index).toBe(2);
});

test('a delay and a split time on the row, the card and the cue sheet; the script page on Live', async ({ page }) => {
  await theatre(page);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, l = a.show.cueLists.find((x: any) => x.play) ?? a.show.cueLists[0], c = l.cues[2];
    a.checkpoint(); c.fade = 2; c.fadeOut = 6; c.delay = 1; c.page = 34; a.currentList = l.id; a.markDirty(0);
  });
  await mode(page, 'Program');
  const card = cues(page).nth(2);
  await expect(card).toContainText('1 + 2/6 s');
  await expect(card.locator('[title="Fade up 2 s, down 6 s, after a delay of 1 s"]')).toHaveCount(1);
  await mode(page, 'Live');
  await page.keyboard.press('Space');
  await expect.poll(async () => (await play(page)).running).toBe(true);
  await page.keyboard.type('3');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Playback' }).locator('.now .pg')).toHaveText(' p. 34');
  await expect(page.locator('.live .fd', { hasText: '1 + 2/6 s' })).toHaveCount(1);
  await mode(page, 'Console');
  const down = page.getByLabel('Down time of cue 3', { exact: true });
  await expect(down).toHaveValue('6');
  await expect(page.getByLabel('Down time of cue 2', { exact: true })).toHaveClass(/\bsame\b/);
  await down.fill('4');
  await down.press('Enter');
  await expect.poll(() => page.evaluate(() => { const a = (window as any).__luxdmx; return (a.show.cueLists.find((x: any) => x.play) ?? a.show.cueLists[0]).cues[2].fadeOut; })).toBe(4);
});

test('the track sheet: a row per cue, where a light is set and where it only tracks', async ({ page }) => {
  await theatre(page);
  // a light cue 5 sets and cue 6 doesn't any more: at 6 it tracks through from 5 (cue 7 is a block)
  const f = await page.evaluate(() => {
    const a = (window as any).__luxdmx, l = a.show.cueLists.find((x: any) => x.play) ?? a.show.cueLists[0];
    const f = a.show.fixtures.find((x: any) => l.cues[4].values[x.id]?.intensity > 0.05 && l.cues[5].values[x.id]);
    a.checkpoint(); delete l.cues[5].values[f.id]; a.markDirty(0);
    return { id: f.id, name: f.name };
  });
  await mode(page, 'Program');
  const id = (await play(page)).id;
  await page.locator('.deck .tab').filter({ hasText: await page.evaluate((i) => (window as any).__luxdmx.show.cueLists.find((x: any) => x.id === i).name, id) }).first().click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: /^Track sheet/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Track sheet' });
  await expect(sheet).toBeVisible();
  const n = await page.evaluate((i) => (window as any).__luxdmx.show.cueLists.find((x: any) => x.id === i).cues.length, id);
  await expect(sheet.locator('tbody tr[data-cue]')).toHaveCount(n);
  if (await sheet.locator(`th.lt[title="${f.name}"]`).count() === 0) await sheet.getByLabel('Add a light').selectOption(f.id);
  const col = sheet.locator(`td.v[aria-label^="${f.name}: "]`);
  await expect(col).toHaveCount(n);
  await expect(col.nth(4)).toHaveClass(/\bown\b/);
  await expect(col.nth(5)).toHaveClass(/\btrk\b/);
  await expect(col.nth(5)).toHaveAttribute('aria-label', /, tracks/);
  await expect(sheet.getByRole('list', { name: 'Where the levels come from' }).locator(`li[data-light="${f.name}"]`)).toHaveCount(1);
});

// R51-1 (SAFETY): the browser killed (the process, SIGKILL) a few cues in. localStorage reaches the
// disk late; the durable record has the cue, the next start comes back on it, not on the Preset.
test('a killed browser comes back on the cue it was on', async ({ browserName }, info) => {
  test.skip(browserName !== 'chromium', 'a real browser kill: Chromium only');
  test.setTimeout(120_000);
  const dir = path.join(info.outputDir, 'profile');
  fs.rmSync(dir, { recursive: true, force: true });
  const lo = (info.project.use as { launchOptions?: { executablePath?: string; args?: string[] } }).launchOptions ?? {};
  const open = async () => {
    const ctx = await chromium.launchPersistentContext(dir, { executablePath: lo.executablePath, args: [...(lo.args ?? []), '--mute-audio'], baseURL: info.project.use.baseURL, viewport: { width: 1400, height: 900 } });
    await startWhereTestsDo(ctx);
    ctx.on('page', (p) => p.on('dialog', (d) => d.dismiss()));
    return ctx;
  };
  let ctx = await open();
  let page = ctx.pages()[0] ?? await ctx.newPage();
  page.on('dialog', (d) => d.dismiss());
  await theatre(page);
  await stored(page);
  // the show was made earlier: the browser closed (as one does), opened again for the evening
  // (a show opened only seconds before a kill: see STORAGE.md, which show is open isn't durable)
  await ctx.close();
  ctx = await open();
  page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto('/');
  await expect.poll(async () => (await play(page)).id).not.toBe('');
  await mode(page, 'Live');
  for (let i = 0; i < 4; i++) { await space(page); await expect.poll(async () => (await play(page)).index).toBe(i); }
  // the durable record has cue 4 (settled on the disk) before the kill
  const playId = (await play(page)).id;
  await expect.poll(() => page.evaluate(async (pid) => {
    const a = (window as any).__luxdmx;
    const db: IDBDatabase = await new Promise((ok, bad) => { const r = indexedDB.open('luxdmx-play', 1); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
    const rec: any = await new Promise((ok) => { const r = db.transaction('place').objectStore('place').get(a.showId); r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); });
    db.close();
    return rec?.lists?.find((l: any) => l[0] === pid)?.[1];
  }, playId)).toBe(3);
  // the browser killed: its process, not a close (no pagehide, no last write)
  // (its processes found by the profile they run on, killed by their PIDs)
  const pids = execFileSync('pgrep', ['-f', '--', dir]).toString().trim().split('\n').filter(Boolean).map(Number);
  expect(pids.length).toBeGreaterThan(0);
  for (const pid of pids) { try { process.kill(pid, 'SIGKILL'); } catch { /* gone already */ } }
  await expect.poll(() => { try { return execFileSync('pgrep', ['-f', '--', dir]).toString().trim(); } catch { return ''; } }).toBe('');
  await ctx.close().catch(() => {});
  ctx = await open();
  page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto('/');
  await expect.poll(async () => (await play(page)).running, { timeout: 20_000 }).toBe(true).catch(async (e) => {
    console.log('after the kill:', JSON.stringify(await page.evaluate(async () => {
      const a = (window as any).__luxdmx;
      return { show: a?.showId, name: a?.show.meta?.name, lists: a?.show.cueLists.length, coldPending: a?.coldPending, resuming: a?.resuming, othersPlay: a?.othersPlay, quiet: a?.quiet, ls: Object.keys(localStorage), toasts: [...document.querySelectorAll('.toast, [role=alert]')].map((t) => (t as HTMLElement).innerText) };
    })));
    throw e;
  });
  expect((await play(page)).index).toBe(3);
  await ctx.close();
});
