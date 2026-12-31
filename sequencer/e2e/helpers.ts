// Shared e2e helpers: the fake LuxDMX (test/fake-luxdmx.mjs), the bridge handshake, and short
// ways to drive the UI the way a person would.
import { test as base, expect, type BrowserContext, type Locator, type Page } from '@playwright/test';

// Every test fails on an uncaught error (or a Svelte warning) in the page, even if the
// assertions happen to pass.
// (a first visit opens the stage demo; tests start on the last show, an empty stage after fresh().
// For a page of the test's own, or a browser context it makes itself: a second laptop)
export async function startWhereTestsDo(on: Page | BrowserContext) {
  // (headless Chromium refuses the screen wake lock, which a real Chrome grants: a stand-in that grants it,
  // so the "Screen may sleep" chip (R42-4) doesn't change every desktop layout. On the prototype, so a
  // test can still take it away (tablet.spec noWake) or count it (live.spec))
  await on.addInitScript(() => { try { Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => ({ request: async () => ({ released: false, type: 'screen', release: async () => {}, addEventListener() {}, removeEventListener() {} }) }) }); } catch { /* */ } });
  await on.addInitScript(() => { try { if (!localStorage.getItem('luxdmx.seq.startwith')) localStorage.setItem('luxdmx.seq.startwith', JSON.stringify({ v: 1, data: 'last' })); if (!localStorage.getItem('luxdmx.seq.gl')) localStorage.setItem('luxdmx.seq.gl', JSON.stringify({ v: 1, data: 'fast' })); } catch { /* storage blocked */ } });
}
export const test = base.extend<{ pageErrors: void; ownContexts: void }>({
  // A phone or a second laptop a test opens with browser.newContext and closes at its end: a test
  // that fails before that left it open for the rest of the run (the browser lives as long as the
  // worker), and its phone page went on knocking on the shared fake box with its old code. Closed
  // here whatever happened (R47-F1: round32 R32-13 counted one as a second phone guessing, caught
  // after a red remote.spec in the same run). (After the test's own context, so that one isn't in it.)
  ownContexts: [async ({ browser, context }, use) => {
    void context;
    const made: BrowserContext[] = [], newContext = browser.newContext;
    browser.newContext = async (...a: Parameters<typeof newContext>) => { const c = await newContext.apply(browser, a); made.push(c); return c; };
    try { await use(); } finally {
      browser.newContext = newContext;
      for (const c of made) await c.close().catch(() => { /* closed already */ });
    }
  }, { auto: true }],
  pageErrors: [async ({ page }, use) => {
    // (the tests start where they always did, on the last show: a visit otherwise opens the demo,
    // e2e/intro.spec.ts. A test's own init script can take this away again)
    await startWhereTestsDo(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
    // (the app never asks before leaving; a stray dialog is dismissed)
    page.on('dialog', (d) => (d.type() === 'beforeunload' ? d.accept() : d.dismiss()));
    // Svelte's dev warnings (state misuse, ownership) count too: they're bugs waiting to happen.
    page.on('console', (m) => { if (m.type() === 'warning' && m.text().includes('[svelte]')) errors.push(m.text()); });
    // ...and anything the page's Content-Security-Policy refused (index.html, R34-2): a CSP breaks
    // things quietly (a worker, a song, a fixture library that never loads), every spec watches it
    page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) errors.push(`CSP: ${m.text()}`); });
    await use();
    expect(errors, 'uncaught errors in the page').toEqual([]);
  }, { auto: true }],
});
export { expect };

// (localhost: another site than the app's 127.0.0.1, so with --site-per-process (playwright.config.ts)
// the box's bridge window gets a process of its own, as a real box's does, R35-7)
export const FAKE = `localhost:${process.env.FAKE_PORT ?? 8199}`;

export async function frames(host = FAKE): Promise<Record<string, { ch: number[]; count: number; first: number; last: number; prio?: number }>> {
  return (await fetch(`http://${host}/frames.json`)).json();
}
export async function channels(uni = 0, n = 16, host = FAKE): Promise<number[]> {
  const f = (await frames(host))[uni];
  return f ? f.ch.slice(0, n) : [];
}
export async function history(uni: number, ch: number, host = FAKE): Promise<[number, number][]> {
  return (await fetch(`http://${host}/history.json?uni=${uni}&ch=${ch}`)).json();
}
// Pixel ports on the fake box: [first universe, how many it spans]. Set before connecting: the box's
// bridge page says them when it opens.
export async function pixelPorts(ports: number[][], host = FAKE) { await fetch(`http://${host}/pixels?ports=${ports.map((p) => p.join(':')).join(',')}`, { method: 'POST' }); }
export async function resetFake(host = FAKE) { await fetch(`http://${host}/reset`, { method: 'POST' }); }

// ---- time (e2e/README.md, "Time in tests"): wait for what you're waiting for, not a fixed sleep
// The cue engine's clock moved on by `seconds` (src/app/clock.ts), on the page and in the output
// thread: a fade, a wait or a follow is over at the next frame. The page's own timers don't move.
export async function skipClock(page: Page, seconds: number) {
  await page.evaluate((s) => (window as unknown as { __luxdmxClock: { skip(s: number): number } }).__luxdmxClock.skip(s), seconds);
}
// The open show is in the browser's storage: no change waiting for its checkpoint, no write
// waiting or under way (the top bar's "saved"). Instead of a sleep "for the save" (R37-9).
export async function stored(page: Page, timeout = 10_000) {
  await expect.poll(() => page.evaluate(() => { const a = (window as any).__luxdmx; return a.saved && !a.savePending && !a.saveDue && a.pendingSave === null && a.saveSoon === undefined; }), { timeout }).toBe(true);
}
// The wire says what the page's own frame says, channels `from` to `from + n - 1` of a universe (both
// settled after a clock skip or a jump; mid fade they'd rarely agree, so a list's progress first)
export async function wireLikePage(page: Page, uni: number, from: number, n: number, timeout = 10_000) {
  await expect.poll(async () => {
    const mine = await page.evaluate(([u, f, k]) => [...((window as any).__luxdmx.frames?.get(u) ?? [])].slice(f, f + k), [uni, from, n] as const);
    const wire = (await channels(uni, 512)).slice(from, from + n);
    return JSON.stringify(mine) === JSON.stringify(wire) && wire.length === n ? 'same' : `page ${mine} wire ${wire}`;
  }, { timeout }).toBe('same');
}

// A fresh app: nothing saved (no open show, no shows in the browser).
// (cleared from a plain file of the app's site, not the app: the app saves as it goes away, and a
// running app holds its database open, so a delete from inside it waits and the next start could
// still find the show it was clearing: now and then no welcome)
export async function fresh(page: Page, keepWelcome = false) {
  await page.goto('/manifest.webmanifest');
  await page.evaluate(async () => {
    localStorage.clear();
    await new Promise<void>((r) => { const q = indexedDB.deleteDatabase('luxdmx-sequencer'); q.onsuccess = q.onerror = q.onblocked = () => r(); });
  });
  await page.goto('/');
  // the welcome comes up over an empty show: closed here (welcome() below opens it again)
  if (!keepWelcome) {
    const w = welcomeDialog(page);
    await expect(w).toBeVisible();
    await w.getByRole('button', { name: 'Start with an empty stage' }).click();
    await expect(w).toBeHidden();
  }
}
export const welcomeDialog = (page: Page) => page.getByRole('dialog', { name: "Let's get some light on stage" });
// the welcome again, from the empty stage ("or start from a template" there)
export async function welcome(page: Page) {
  await page.getByRole('button', { name: 'or start from a template' }).click();
  const w = welcomeDialog(page);
  await expect(w).toBeVisible();
  return w;
}
// Another show while this one lights the stage is asked about: here it goes on, on stage
async function goOn(page: Page, w: Locator) {
  const q = page.getByRole('dialog', { name: 'This show is on stage' });
  await expect.poll(async () => (await q.isVisible()) || !(await w.isVisible())).toBe(true);
  if (await q.isVisible()) await q.getByRole('button', { name: 'On stage' }).click();
  await expect(w).toBeHidden();
}
// A dialog that's being fetched (its code loads when it's first opened, src/ui/lazy.svelte.ts) is
// there in a moment: before asking "is it open?", wait for that moment
export async function dialogsLoaded(page: Page) {
  await expect(page.locator('.lazy.modal')).toHaveCount(0, { timeout: 15_000 });
}
// A new show from a template: Shows' New show… (when Shows is open) and the welcome's tile
export async function startTemplate(page: Page, name: string, goingOn = true) {
  const shows = page.getByRole('dialog', { name: 'Shows' }), w = welcomeDialog(page);
  await dialogsLoaded(page);
  if (!(await shows.isVisible()) && !(await w.isVisible())) { await page.locator('.top .show').click(); await expect(shows).toBeVisible(); }
  if (await shows.isVisible()) await shows.getByRole('button', { name: 'New show…' }).click();
  await w.getByRole('button', { name: `Start ${name}`, exact: true }).click();
  if (goingOn) await goOn(page, w);
}
// A new empty show (Shows, New show…, Empty stage): Shows opened when it isn't
export async function newBlankShow(page: Page) {
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await dialogsLoaded(page);
  if (!(await shows.isVisible())) await page.locator('.top .show').click();
  await shows.getByRole('button', { name: 'New show…' }).click();
  const w = welcomeDialog(page);
  await w.getByRole('button', { name: 'Start with an empty stage' }).click();
  await goOn(page, w);
}
// A demo show from the welcome (its tile): on the demo beat unless a song is named (a real one
// would come down from the internet)
export const demoTile = (w: Locator, name = 'Festival stage') => w.getByRole('group', { name });
export async function demo(page: Page, song = 'beat', name = 'Festival stage') {
  const t = demoTile(await welcome(page), name);
  await t.getByLabel(`Music for ${name}`).selectOption(song);
  await t.getByRole('button', { name: /^Play the show/ }).click();
}

// Fresh app, connected to a device through its bridge popup.
export async function openConnected(page: Page, host = FAKE) {
  await fresh(page);
  const opened = await addDevice(page, host);
  return connect(page, opened);
}
// On a phone the boxes sit behind one status button in the top bar.
const boxesButton = (page: Page) => page.locator('.top').getByRole('button', { name: /LuxDMX boxes/ });
// (Add LuxDMX connects at once: the box's window opens from that click; it's handed back)
export async function addDevice(page: Page, host = FAKE): Promise<Page | null> {
  // one of the two is there once the app has drawn (isVisible doesn't wait: a slow first paint took the wrong one)
  const add = page.getByRole('button', { name: 'Add a LuxDMX' });
  await expect(boxesButton(page).or(add).first()).toBeVisible();
  if (await boxesButton(page).isVisible()) { if (!(await page.getByLabel('LuxDMX address').isVisible())) await boxesButton(page).click(); }
  else await add.click();
  await page.getByLabel('LuxDMX address').fill(host);
  const [popup] = await Promise.all([page.waitForEvent('popup', { timeout: 10000 }).catch(() => null), page.getByRole('button', { name: 'Add LuxDMX' }).click()]);
  return popup;
}
// The boxes' pills: on a tablet, or when they'd wrap the top bar, they sit in the boxes button's
// list: opened when it's that way. A box connected: its pill, or the boxes button, says so.
export async function showBoxes(page: Page) {
  await expect(boxesButton(page).or(page.locator('.dev')).first()).toBeVisible();
  if (await boxesButton(page).isVisible() && !(await page.locator('.dev').first().isVisible())) await boxesButton(page).click();
}
export const boxReady = (page: Page) => page.locator('.dev.ready').or(page.locator('.top .boxes.ready')).first();
export async function connect(page: Page, opened?: Page | null) {
  await expect(boxesButton(page).or(page.locator('.dev')).first()).toBeVisible();
  const compact = await boxesButton(page).isVisible();
  if (compact && !(await page.locator('.dev').first().isVisible())) await boxesButton(page).click();
  // (the window Add opened, or Connect's)
  const popup = opened ?? (await Promise.all([page.waitForEvent('popup'), page.locator('.dev').getByRole('button', { name: 'Connect' }).click()]))[0];
  await popup.locator('#allow').click();
  // (the boxes' list closes by itself once a box just added gets through, R42-7; one opened for
  // Connect stays: closed here)
  await expect(boxReady(page)).toBeVisible();
  if (compact) {
    await expect(page.locator('.top .boxes.ready')).toBeVisible();
    if (await page.locator('.pop.list').isVisible()) await page.keyboard.press('Escape');
    await expect(page.locator('.pop.list')).toBeHidden();
  }
  await goLive(page);
  return popup;
}
// What you do goes out to the stage (a new browser starts blind): the top bar's switch, confirmed.
export async function goLive(page: Page) {
  const out = page.locator('.top .out');
  if ((await out.getAttribute('aria-pressed')) === 'true') return;
  await out.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Go on stage' }).click();
  await expect(out).toHaveAttribute('aria-pressed', 'true');
}

// ---- UI shortcuts
export const tab = (page: Page, name: 'Fixtures' | 'Groups' | 'Presets' | 'Effects') => page.locator('.side .tabs').getByRole('tab', { name }).click();
// The fixture list's Add, into the library: a show with no lights yet gets These are my lights
// first (R32-8), whose "One by one from the library instead" opens it
export async function openLibrary(page: Page, tap = false) {
  const add = page.locator('.fl').getByRole('button', { name: 'Add', exact: true }).first();
  await (tap ? add.tap() : add.click());
  const mine = page.getByRole('dialog', { name: 'These are my lights' }), lib = page.getByRole('dialog', { name: 'Add fixtures' });
  await expect(mine.or(lib).first()).toBeVisible();
  if (await mine.isVisible()) { const b = mine.getByRole('button', { name: 'One by one from the library instead' }); await (tap ? b.tap() : b.click()); }
  await expect(lib).toBeVisible();
}
export async function patch(page: Page, typeId: string, count = 4, universe = 0, name?: string) {
  await tab(page, 'Fixtures');
  await openLibrary(page);
  const dlg = page.getByRole('dialog', { name: 'Add fixtures' });
  await dlg.locator(`[data-type="${typeId}"]`).click();
  await dlg.getByLabel('How many').fill(String(count));
  await dlg.getByLabel('Universe', { exact: true }).fill(String(universe));
  if (name) await dlg.getByLabel('Name', { exact: true }).fill(name);
  // (no group of them: the specs make the groups they talk about; first-steps.spec.ts has this one)
  const grouped = dlg.getByLabel('Make them a group');
  if (count > 1 && await grouped.isVisible()) await grouped.uncheck();
  await dlg.getByRole('button', { name: /^Add \d+ × / }).click();
  await expect(dlg).toBeHidden();
}
export const fixturesOnStage = (page: Page) => page.locator('.stage-wrap .fx');
export const selectAll = (page: Page) => page.locator('.stage-wrap').getByRole('button', { name: 'Select all' }).click();
export const selectNone = (page: Page) => page.locator('.stage-wrap').getByRole('button', { name: 'Select none' }).click();
export async function selectFixtures(page: Page, names: string[]) {
  await selectNone(page);
  for (const n of names) await page.locator(`.stage-wrap .fx[data-name="${n}"]`).click({ modifiers: ['Shift'] });
}
export const intensity = (page: Page, v: number) => page.locator('.prog').getByLabel('Intensity', { exact: true }).fill(String(v));
export const full = (page: Page) => page.locator('.prog .quick').getByRole('button', { name: 'Full' }).click();
export const swatch = (page: Page, name: string) => page.locator(`.prog .sw[aria-label="${name}"]`).click();
export const record = (page: Page) => page.locator('.deck').getByRole('button', { name: /^Record/ }).click();
export const go = (page: Page) => page.locator('.deck').getByRole('button', { name: /^GO/ }).click();
export const cues = (page: Page) => page.locator('.deck .card');
export const jumpTo = (page: Page, i: number) => cues(page).nth(i).dblclick();
export const release = (page: Page) => page.locator('.deck').getByRole('button', { name: 'Release', exact: true }).click();
export const newList = (page: Page) => page.locator('.deck').getByRole('button', { name: 'List', exact: true }).click();

// Lock the live page without a PIN: the padlock's tap gives the choice (with a PIN or without).
export async function lockPage(page: Page) {
  await page.locator('.live').getByRole('button', { name: 'Lock page' }).click();
  await page.getByRole('menuitem', { name: /^Lock without a PIN/ }).click();
}

// A setting as the app keeps it (src/store/kept.ts: {"v": n, "data": …}); a value from before
// versions as it was
export const keptValue = (page: Page, key: string, session = false) => page.evaluate(([k, s]) => {
  const r = (s ? sessionStorage : localStorage).getItem(k as string);
  if (r === null) return null;
  try { const j = JSON.parse(r); return j && typeof j === 'object' && 'v' in j && 'data' in j ? j.data : j; } catch { return r; }
}, [key, session] as const);
// "Just the looks (for staff)": with more than four looks it asks which; all of them, as it was
export async function allLooksOnPage(page: Page) {
  const d = page.getByRole('dialog', { name: 'Which looks go on the page' });
  await expect(d.or(page.locator('.toast', { hasText: 'just the looks' })).first()).toBeVisible();
  if (await d.isVisible()) await d.getByRole('button', { name: /^Make the page with/ }).click();
}

// Scan the rig and wait for that scan to have run (R43-F2): the button is "Scan the rig" or, when
// the box or the Link still has a list from an earlier scan, "Scan again" (it can turn into that
// right after the dialog opens). Watching aria-busy from before the click: a scan that's over by the
// next poll still counts, and an old list never passes for a new scan.
export async function scanTheRig(where: Locator) {
  const btn = where.getByRole('button', { name: /^Scan (the rig|again)/ });
  await expect(btn).toBeEnabled({ timeout: 30000 });
  await btn.evaluate((b) => {
    const w = window as unknown as { __scanSeen?: boolean };
    w.__scanSeen = false;
    new MutationObserver((_, o) => { if (b.getAttribute('aria-busy') === 'true') { w.__scanSeen = true; o.disconnect(); } }).observe(b, { attributes: true, attributeFilter: ['aria-busy'] });
  });
  await btn.click();
  await expect.poll(() => btn.page().evaluate(() => (window as unknown as { __scanSeen?: boolean }).__scanSeen), { timeout: 30000 }).toBe(true);
  // (over: the button is back, "Scan again" with lights found, "Scan the rig" with none)
  await expect(btn).toHaveAttribute('aria-busy', 'false', { timeout: 30000 });
  await expect(btn).toBeEnabled({ timeout: 30000 });
}

// The channel wizard's dimmer walk (R44-2): once over the whole channel at its real value; this
// light never flashes, so up to the top and "It never flashes"
export async function dimmerNeverFlashes(page: Page) {
  await page.getByLabel('Test value').fill('255');
  await page.getByRole('button', { name: /^It never flashes/ }).click();
}
