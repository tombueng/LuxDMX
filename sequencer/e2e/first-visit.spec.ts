// The first visit on a slow line (R37-1, R37-2): the demo and its intro are there at once, the
// demo's song (7 MB) comes down meanwhile and joins the show where it is. What the person does in
// the meantime (a show of their own, a box, on stage) is never replaced or changed by the song
// coming late. The other demos' songs (about 90 MB) only come down when asked for, never on a
// data-saving line.
import type { Page, Route } from '@playwright/test';
import { test, expect, addDevice, connect } from './helpers';

// (the other specs open on the last show: here the app opens as a visitor's does)
const asVisitor = (page: Page) => page.addInitScript(() => { if (!sessionStorage.getItem('visit.e2e')) { sessionStorage.setItem('visit.e2e', '1'); localStorage.removeItem('luxdmx.seq.startwith'); } });
const intro = (page: Page) => page.getByRole('status', { name: 'Intro' });
const state = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return {
  id: a.showId as string, name: a.show.meta.name as string, lights: a.show.fixtures.length as number, playing: a.timeline.playing as boolean,
  song: a.show.timeline?.audio?.catalog as string | undefined, demo: !!a.show.timeline?.demo, coming: !!a.timeline.coming, output: a.output as string }; });

// The songs from this server's copy, the demo's own held back until the test lets it go (a slow
// venue Wi-Fi); every song asked for is written down with its whole address. Nothing from the
// internet. A song that gives no answer for 20 s is asked for again at its public copy
// (timeline/download.ts STALL_MS): on a busy machine the steps before `go()` can take that long,
// so the public copy is held as well and answered from this server's copy, and only this
// server's asks are counted (R42-F1: the public one was counted as a second ask).
const isLocal = (u: URL) => u.hostname === '127.0.0.1' || u.hostname === 'localhost';
async function slowSong(page: Page) {
  const asked: string[] = [];
  let held: Route[] = [], open = false, fail = false;
  const songPath = /\/songs\/[^/]+\.mp3$/;
  const answer = async (r: Route) => {
    const u = new URL(r.request().url());
    if (fail) return r.abort();
    // this server's copy, for the public address too (no internet in tests). A checkout without the
    // catalog songs (public/songs/ is gitignored) answers with its index page: then a small MP3 of
    // the app's own stands in, a song is a song here (before, the public copy came from the internet)
    const local = new URL(u.pathname.replace(/^.*\/songs\//, '/songs/'), page.url()).href;
    let res = await r.fetch({ url: local });
    if (!/audio|mpeg/.test(res.headers()['content-type'] ?? '')) res = await r.fetch({ url: new URL('/sounds/crowd/cheer-1.mp3', page.url()).href });
    // (as the public host answers: a page on another origin may read it)
    return r.fulfill({ response: res, headers: { ...res.headers(), 'access-control-allow-origin': '*' } });
  };
  await page.route((u) => !isLocal(u) && !songPath.test(u.pathname), (r) => r.abort());
  await page.route((u) => songPath.test(u.pathname), async (r) => {
    const u = new URL(r.request().url()), name = u.pathname.split('/').pop()!;
    asked.push(u.href);
    if (name !== 'ready-to-go.mp3' || open) { await answer(r); return; }
    held.push(r);
  });
  const go = async (ok = true) => {
    open = true; fail = !ok;
    for (const r of held) await answer(r).catch(() => { /* the page that asked has gone (a reload) */ });
    held = [];
  };
  // names asked for at this server (the public copy after a stall isn't a second ask)
  const names = () => asked.filter((h) => isLocal(new URL(h))).map((h) => new URL(h).pathname.split('/').pop()!);
  return { asked, names, go, waiting: () => held.length };
}

test('the intro is there while the song is still coming; a show of my own made meanwhile stays when it lands', async ({ page }) => {
  test.setTimeout(150_000);
  await asVisitor(page);
  const net = await slowSong(page);
  const t0 = Date.now();
  await page.goto('/');
  await expect(intro(page)).toBeVisible({ timeout: 60000 });
  test.info().annotations.push({ type: 'intro', description: `${Date.now() - t0} ms with the song held back` });
  await expect.poll(() => net.waiting(), { timeout: 20000 }).toBe(1);
  const demo = await state(page);
  expect(demo).toMatchObject({ playing: true, coming: true, demo: false });
  expect(demo.lights).toBeGreaterThan(200);
  await expect(page.getByRole('status').filter({ hasText: '"Ready To Go" coming down' })).toBeVisible();
  // my own show, from the intro's button, before the song is down
  await intro(page).getByRole('button', { name: 'Start my own show' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByRole('button', { name: 'Make my show' }).click();
  await expect(page.getByRole('dialog', { name: 'Your show is ready' })).toBeVisible();
  const mine = await state(page);
  expect(mine.lights).toBe(4);
  // nothing of the demo follows into it (R42-8): no "No sound yet ... Sound on" about the demo's
  // song, and the GO bar's screen-reader line doesn't read the demo's cue
  expect(mine.playing).toBe(false);
  expect(await page.evaluate(() => (window as any).__ui.said)).not.toContain('No sound yet');
  await expect(page.getByTestId('go-said').filter({ hasText: /Searchlights|House lights/ })).toHaveCount(0);
  // the song lands: nothing changes (R37-1: it took this show away for the 233-light demo before)
  await net.go();
  await expect.poll(async () => (await state(page)).coming, { timeout: 30000 }).toBe(false);
  expect(await state(page)).toMatchObject({ id: mine.id, name: mine.name, lights: 4 });
  await expect(page.getByRole('dialog', { name: 'Your show is ready' })).toBeVisible();
  expect(net.names()).toEqual(['ready-to-go.mp3']);
});

test('the song joins the demo as it came, where it is, also after a reload; the other demos\' songs only when asked, with their size', async ({ page }) => {
  test.setTimeout(240_000);
  await asVisitor(page);
  const net = await slowSong(page);
  await page.goto('/');
  await expect(intro(page)).toBeVisible({ timeout: 60000 });
  await expect.poll(() => net.waiting(), { timeout: 20000 }).toBe(1);
  // a reload while it comes: asked for again, not lost (the demo would stay silent)
  const id = (await state(page)).id;
  await page.reload();
  await expect.poll(async () => (await state(page)).id, { timeout: 30000 }).toBe(id);
  await expect.poll(async () => (await state(page)).coming, { timeout: 20000 }).toBe(true);
  await net.go();
  await expect.poll(async () => (await state(page)).song, { timeout: 60000 }).toBe('ready-to-go');
  expect(await state(page)).toMatchObject({ id, playing: true, coming: false, demo: false });
  expect(await page.evaluate(() => (window as any).__luxdmx.canUndo)).toBe(false);
  await expect(page.locator('.name', { hasText: '♪' }).first()).toBeVisible();
  // offered once, with what it costs; nothing came down by itself
  await expect(page.locator('.toast')).toContainText(/the other demos' songs \(\d+, \d+ MB\) can be kept/, { timeout: 30000 });
  await expect(page.locator('.toast').getByRole('button', { name: /^Keep them \(\d+ MB\)$/ })).toBeVisible();
  expect(net.names().filter((n) => n !== 'ready-to-go.mp3')).toEqual([]);
  await page.keyboard.press('Space');
  await page.locator('.top .show').click();
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await expect(shows.getByRole('group', { name: 'Demo songs for offline' })).toContainText(/For a venue without internet: the demos' songs that aren't here yet \(\d+, \d+ MB\)/, { timeout: 30000 });
  await expect(shows.getByRole('button', { name: /^Keep the demo songs \(\d+ MB\)$/ })).toBeVisible();
  expect(net.names().filter((n) => n !== 'ready-to-go.mp3')).toEqual([]);
});

test('on stage while the song comes: the song not coming never swaps the show on the stage', async ({ page }) => {
  test.setTimeout(180_000);
  await asVisitor(page);
  const net = await slowSong(page);
  await page.goto('/');
  await expect(intro(page)).toBeVisible({ timeout: 60000 });
  await expect.poll(() => net.waiting(), { timeout: 20000 }).toBe(1);
  await intro(page).getByRole('button', { name: 'End the intro' }).click();
  await connect(page, await addDevice(page));
  const before = await state(page);
  expect(before.output).toBe('live');
  await net.go(false);
  await expect.poll(async () => (await state(page)).coming, { timeout: 60000 }).toBe(false);
  expect(await state(page)).toMatchObject({ id: before.id, lights: before.lights, output: 'live', demo: false });
});

test('data saver on: the demo plays on the demo beat at once, no song comes down; Shows says so beside the songs', async ({ page }) => {
  test.setTimeout(120_000);
  await asVisitor(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '4g' }, configurable: true }));
  const net = await slowSong(page);
  await page.goto('/');
  await expect(intro(page)).toBeVisible({ timeout: 60000 });
  expect(await state(page)).toMatchObject({ playing: true, demo: true, coming: false });
  await intro(page).getByRole('button', { name: 'End the intro' }).click();
  await page.locator('.top .show').click();
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await expect(shows.getByRole('group', { name: 'Demo songs for offline' })).toContainText('mobile or data-saving connection', { timeout: 30000 });
  expect(net.asked).toEqual([]);
});

test('R63-8 a school filter blocks the demo\'s song: the demo swaps to the demo beat, the intro stays with its button, and the chip is there after it', async ({ page }) => {
  test.setTimeout(150_000);
  await asVisitor(page);
  const net = await slowSong(page);
  await page.goto('/');
  await expect(intro(page)).toBeVisible({ timeout: 60000 });
  await expect.poll(() => net.waiting(), { timeout: 20000 }).toBe(1);
  const first = (await state(page)).id;
  await net.go(false);                                     // (blocked: the song never comes)
  await expect.poll(async () => (await state(page)).demo, { timeout: 60000 }).toBe(true);
  expect((await state(page)).id).not.toBe(first);
  // the intro goes on over the copy on the demo beat (it was gone in under a second; it waits up to
  // 4 s for a 3D stage to sit over, as at the start)
  await expect(intro(page)).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(3000);
  await expect(intro(page)).toBeVisible();
  // ended: the way to one's own show is in the top bar, and it works
  await intro(page).getByRole('button', { name: 'End the intro' }).click();
  const chip = page.locator('.top').getByRole('button', { name: /Start my own show|My show/ });
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(page.getByRole('dialog', { name: 'These are my lights' })).toBeVisible();
});
