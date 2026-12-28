// The devices' own pages from the top bar: each box's pill links to its web UI (http://<address>/),
// with two boxes (or Link's nodes, an OpenFireworks fleet master) a list of them all, the same in
// the ⋯ menu (a phone's folded bar) and Ctrl+K. Real links: href, a new tab, no opener, no referrer
// (asserted on the page that opens). A guest phone's remote page has none.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, FAKE, fresh, openConnected, addDevice, resetFake, showBoxes } from './helpers';

const PORT_B = Number(process.env.FAKE_PORT ?? 8199) + 1, B = `localhost:${PORT_B}`;
async function startB(): Promise<ChildProcess> {
  const c = spawn('node', ['test/fake-luxdmx.mjs', String(PORT_B), '2,3'], { stdio: 'ignore' });
  await expect.poll(async () => { try { return (await fetch(`http://${B}/info.json`)).ok; } catch { return false; } }, { timeout: 10000 }).toBe(true);
  return c;
}
async function isLink(a: import('@playwright/test').Locator, href: string) {
  await expect(a).toHaveAttribute('href', href);
  await expect(a).toHaveAttribute('target', '_blank');
  await expect(a).toHaveAttribute('rel', 'noopener noreferrer');
}
// the tab a link opened: the box's own page, without the app as its opener or referrer
async function opened(page: Page, click: () => Promise<unknown>, url: string) {
  const [tab] = await Promise.all([page.context().waitForEvent('page'), click()]);
  await tab.waitForLoadState();
  expect(tab.url()).toBe(url);
  expect(await tab.evaluate(() => [window.opener === null, document.referrer])).toEqual([true, '']);
  await tab.close();
}
const pagesOf = (page: Page) => page.evaluate(() => (window as any).__luxdmx.devicePages.map((d: any) => [d.kind, d.name, d.url]));

test.beforeEach(async () => { await resetFake(); });

test('one box: its pill links to its page (a new tab, no opener, no referrer); no list for one; Ctrl+K opens it too', async ({ page }) => {
  await openConnected(page);
  const url = `http://${FAKE}/`;
  await showBoxes(page);         // (folded into one button where the pills don't fit the bar)
  const a = page.locator(`.dev[data-box="${FAKE}"] a.page`);
  await expect(a).toHaveAccessibleName("Open Fake LuxDMX's page");
  await isLink(a, url);
  await expect(page.locator('.top').getByRole('button', { name: 'Their own pages' })).toHaveCount(0);
  await opened(page, () => a.click(), url);
  if (await page.locator('.pop.list').isVisible()) await page.keyboard.press('Escape');
  // Ctrl+K
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Find anything' }).fill('open fake page');
  const opt = page.getByRole('option', { name: /Open Fake LuxDMX's page/ });
  await expect(opt).toContainText(FAKE);
  await opened(page, () => page.keyboard.press('Enter'), url);
  // the ⋯ menu has it as well
  await page.locator('.top').getByRole('button', { name: 'More', exact: true }).click();
  const m = page.locator('.ctx a[role="menuitem"]');
  await expect(m).toHaveCount(1);
  await isLink(m, url);
  await expect(m).toContainText(`${FAKE} · connected`);
  await page.keyboard.press('Escape');
});

test('two boxes: a pill link each, and the list of both with address and state, real links', async ({ page }) => {
  test.setTimeout(90_000);
  const b = await startB();
  try {
    await openConnected(page);
    const pop = await addDevice(page, B);
    await pop!.locator('#allow').click();
    await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.bridges.filter((x: any) => x.state === 'ready').length), { timeout: 15000 }).toBe(2);
    expect(await pagesOf(page)).toEqual([['box', 'Fake LuxDMX', `http://${FAKE}/`], ['box', 'Fake LuxDMX', `http://${B}/`]]);
    await showBoxes(page);
    await isLink(page.locator(`.dev[data-box="${B}"] a.page`), `http://${B}/`);
    await page.keyboard.press('Escape');
    // (the list: the button on a wide bar, the boxes' list once the bar folded them)
    const btn = page.locator('.top').getByRole('button', { name: 'Their own pages' });
    let links;
    if (await btn.isVisible()) { await btn.click(); links = page.locator('.ctx a[role="menuitem"]'); }
    else { await showBoxes(page); links = page.locator('.pop.list .pages a'); }
    await expect(links).toHaveCount(2);
    await isLink(links.nth(0), `http://${FAKE}/`);
    await isLink(links.nth(1), `http://${B}/`);
    await expect(links.nth(1)).toContainText(`${B} · connected`);
    await opened(page, () => links.nth(1).click(), `http://${B}/`);
  } finally { b.kill('SIGKILL'); }
});

test('phone: the bar fits, the ⋯ menu and the boxes\' list have the page; on the guest phone\'s remote page none', async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await openConnected(page);
  const top = page.locator('.top');
  expect(await top.evaluate((t) => t.scrollWidth - t.clientWidth)).toBeLessThanOrEqual(1);
  await top.getByRole('button', { name: 'More', exact: true }).click();
  const m = page.locator('.ctx a[role="menuitem"]');
  await expect(m).toBeVisible();
  await isLink(m, `http://${FAKE}/`);
  await page.keyboard.press('Escape');
  await showBoxes(page);
  await isLink(page.locator(`.dev[data-box="${FAKE}"] a.page`), `http://${FAKE}/`);
  // the remote page the phones get (the box's own /remote): no device page anywhere on it
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await ctx.newPage();
  await phone.goto(`http://${FAKE}/remote`);
  await phone.waitForLoadState();
  await expect(phone.locator('a[target="_blank"], a[href^="http://"]')).toHaveCount(0);
  await ctx.close();
});

test('play only (the Sunday volunteer): no page links, a box\'s page has its settings (locked: in the unit test)', async ({ page }) => {
  await openConnected(page);
  await showBoxes(page);
  await expect(page.locator(`.dev[data-box="${FAKE}"] a.page`)).toHaveCount(1);
  await page.evaluate(() => (window as any).__luxdmx.guest.startVolunteer('', ''));
  await expect.poll(() => pagesOf(page)).toEqual([]);
  await expect(page.locator('a.page')).toHaveCount(0);
});

// ---- Link's nodes: the real Link on its own ports and the stand-in OpenFireworks fleet (as pyro.spec)
const BIN = 'link/dist/luxdmx-link-linux-amd64';
const LINK_PORT = 47941, LINK_ART = 16540, SINK = 16549;
const OFW = { http: 8295, art: 16541, sacn: 16542, bcast: 16543, mcast: 16544 };
const up = async (url: string) => { try { return (await fetch(url)).ok; } catch { return false; } };
test.describe('Link', () => {
  test.skip(!fs.existsSync(BIN), 'build LuxDMX Link first: node scripts/build-link.mjs --only linux-amd64');
  let link: ChildProcess | undefined, fleet: ChildProcess | undefined;
  test.beforeAll(async () => {
    if (await up(`http://127.0.0.1:${LINK_PORT}/info.json`)) throw new Error(`something already answers on port ${LINK_PORT}`);
    fleet = spawn('node', ['test/fake-openfireworks.mjs', '--http', String(OFW.http), '--art', String(OFW.art), '--sacn', String(OFW.sacn), '--bcast', String(OFW.bcast), '--mcast', String(OFW.mcast), '--nodes', '2'], { stdio: 'ignore' });
    for (let i = 0; i < 50 && !(await up(`http://127.0.0.1:${OFW.http}/state.json`)); i++) await new Promise((r) => setTimeout(r, 100));
    link = spawn(BIN, ['-run', '-port', String(LINK_PORT), '-artnet-port', String(LINK_ART), '-to', `127.0.0.1:${SINK}`, '-sacn-to', `127.0.0.1:${SINK}`,
      '-poll', `127.0.0.1:${OFW.art}`, '-node-port', String(OFW.art), '-sacn-node-port', String(OFW.sacn)], { stdio: 'ignore' });
    for (let i = 0; i < 50 && !(await up(`http://127.0.0.1:${LINK_PORT}/info.json`)); i++) await new Promise((r) => setTimeout(r, 100));
  });
  test.afterAll(() => { link?.kill(); fleet?.kill(); });
  test.use({ viewport: { width: 2000, height: 900 } });

  test('the OpenFireworks fleet master Link found: in the list as such (arm the nodes there), a real link; Ctrl+K by "pyro"', async ({ page }) => {
    await page.addInitScript((port) => { (globalThis as any).__luxdmxLink = `ws://127.0.0.1:${port}/ws`; }, LINK_PORT);
    await fresh(page);
    await page.getByRole('button', { name: 'Add a LuxDMX' }).click();
    await page.getByRole('button', { name: 'Art-Net / sACN from this computer' }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.bridges.find((b: any) => b.host === 'link')?.nodes?.length ?? 0), { timeout: 15000 }).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    expect(await pagesOf(page)).toEqual([['pyro', 'OpenFireworks fleet master', 'http://127.0.0.1/']]);
    // (Link is no page of its own: no link on its pill)
    await expect(page.locator('.dev[data-box="link"] a.page')).toHaveCount(0);
    await page.locator('.top').getByRole('button', { name: 'Their own pages' }).click();
    const a = page.locator('.ctx a[role="menuitem"]');
    await expect(a).toHaveCount(1);
    await isLink(a, 'http://127.0.0.1/');
    await expect(a).toContainText('OpenFireworks fleet master');
    await expect(a).toContainText('127.0.0.1 · arm the pyro nodes there');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Find anything' }).fill('pyro arm');
    await expect(page.getByRole('option', { name: /Open OpenFireworks fleet master's page/ })).toBeVisible();
  });
});
