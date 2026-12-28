// R44-A: newer firmware says which box it is (boxId in /info.json and the bridge page's ready, the
// factory MAC) and whether nothing reaches the box (stalled, since in its stats). Two fake boxes
// (FAKE_PORT and the one after it), switched to the newer firmware with POST /fw?new=1 (the bridge
// page of the firmware branch, test/fixtures/bridge-boxid.html, until it's merged). Older firmware
// is every other spec (two-stages.spec has round 43's rules for boxes that don't say an id).
import { spawn, type ChildProcess } from 'node:child_process';
import type { Page } from '@playwright/test';
import { test, expect, FAKE, openConnected, addDevice, resetFake, showBoxes } from './helpers';

const PORT_B = Number(process.env.FAKE_PORT ?? 8199) + 1, B = `localhost:${PORT_B}`;
async function startB(unis: string, boxId: string): Promise<ChildProcess> {
  const c = spawn('node', ['test/fake-luxdmx.mjs', String(PORT_B), unis], { stdio: 'ignore', env: { ...process.env, FAKE_FW: 'new' } });
  await expect.poll(async () => { try { return (await fetch(`http://${B}/info.json`)).ok; } catch { return false; } }, { timeout: 10000 }).toBe(true);
  await fetch(`http://${B}/fw?new=1&boxId=${boxId}`, { method: 'POST' });
  return c;
}
const fw = (host: string, boxId: string) => fetch(`http://${host}/fw?new=1&boxId=${boxId}`, { method: 'POST' });
const box = (page: Page, host: string) => page.evaluate((h) => { const a = (window as any).__luxdmx, b = a.bridges.find((x: any) => x.host === h); return b ? { state: b.state, boxId: b.boxId, moved: a.movedTo(b)?.host ?? null, alarmed: a.alarmed(b) } : null; }, host);

// Box B (the bar's) on B's address with id X goes away; the same id answers on A's address: moved,
// although it plays other universes now (round 43 alone would have said "another box")
test('the same boxId at a new address is that box moved, whatever it plays now', async ({ page }) => {
  test.setTimeout(90_000);
  await resetFake();
  const b = await startB('2,3', 'a0b1c2d3e4f5');
  try {
    await openConnected(page, B);
    await expect.poll(async () => (await box(page, B))?.boxId).toBe('a0b1c2d3e4f5');
    b.kill('SIGKILL');
    await expect.poll(async () => (await box(page, B))?.state, { timeout: 15000 }).not.toBe('ready');
    await fw(FAKE, 'a0b1c2d3e4f5');
    const pop = await addDevice(page, FAKE);
    await pop!.locator('#allow').click();
    await expect.poll(async () => (await box(page, FAKE))?.state, { timeout: 15000 }).toBe('ready');
    expect(await box(page, B)).toMatchObject({ moved: FAKE, alarmed: false });
    await expect(page.locator('.lost.moved')).toContainText(`is at ${FAKE} now`);
    await expect(page.locator('.lost[role="alert"]')).toHaveCount(0);
  } finally { b.kill('SIGKILL'); await resetFake(); }
});

// Two boxes as they come out of the box (same name, same universes), but two ids: stage B going
// dark is never "moved" to A, even though A was added after it went quiet
test('another boxId is never a move, however alike the two boxes are', async ({ page }) => {
  test.setTimeout(90_000);
  await resetFake();
  const b = await startB('0,1', '0123456789ab');
  try {
    await openConnected(page, B);
    await expect.poll(async () => (await box(page, B))?.boxId).toBe('0123456789ab');
    b.kill('SIGKILL');
    await expect.poll(async () => (await box(page, B))?.state, { timeout: 15000 }).not.toBe('ready');
    await fw(FAKE, 'a0b1c2d3e4f5');
    const pop = await addDevice(page, FAKE);
    await pop!.locator('#allow').click();
    await expect.poll(async () => (await box(page, FAKE))?.state, { timeout: 15000 }).toBe('ready');
    expect(await box(page, B)).toMatchObject({ moved: null, alarmed: true });
    await expect(page.locator('.lost.moved')).toHaveCount(0);
    await expect(page.locator('.lost[role="alert"]')).toContainText(B);
  } finally { b.kill('SIGKILL'); await resetFake(); }
});

// The page says the stall itself: the bar says since when (the page's own time), stays one bar while
// the page opens a new socket every few seconds, and goes when the box answers again
test('the box page says nothing reaches the box, and since when', async ({ page }) => {
  test.setTimeout(90_000);
  await resetFake();
  await fw(FAKE, 'a0b1c2d3e4f5');
  try {
    await openConnected(page);
    await expect.poll(async () => (await box(page, FAKE))?.boxId).toBe('a0b1c2d3e4f5');
    await page.evaluate(() => {
      const a = (window as any).__luxdmx;
      a.show.fixtures.push({ id: 'd1', name: 'Dim 1', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.3, y: 0.3 });
      a.checkpoint(); a.selected = ['d1']; a.set({ intensity: 1 });
    });
    await fetch(`http://${FAKE}/ws/test`, { method: 'POST', body: JSON.stringify({ noAck: true }) });
    await page.evaluate(() => { const a = (window as any).__luxdmx; a.set({ intensity: 0.5 }); });
    const bar = page.getByTestId('box-stalled');
    await expect(bar).toContainText('Nothing reaches Fake LuxDMX right now (since', { timeout: 10000 });
    const since = await page.evaluate((h) => (window as any).__luxdmx.bridges.find((x: any) => x.host === h).stalledAt, FAKE);
    expect(since).toBeGreaterThan(0);
    // (two of the page's new sockets later: the same stall, the same since, no red bar on top)
    const b = () => page.evaluate((h) => { const x = (window as any).__luxdmx.bridges.find((y: any) => y.host === h); return { r: x.reconnects, at: x.stalledAt, says: x.saysStall }; }, FAKE);
    const r0 = (await b()).r;
    await expect.poll(async () => (await b()).r, { timeout: 20000 }).toBeGreaterThanOrEqual(r0 + 2);
    expect(await b()).toMatchObject({ at: since, says: true });
    await expect(bar).toBeVisible();
    await expect(page.locator('.lost[role="alert"]').filter({ hasNotText: 'Nothing reaches' })).toHaveCount(0);
    await fetch(`http://${FAKE}/ws/test`, { method: 'POST', body: JSON.stringify({ noAck: false }) });
    await expect(bar).toHaveCount(0, { timeout: 15000 });
    await showBoxes(page);
  } finally { await fetch(`http://${FAKE}/ws/test`, { method: 'POST', body: JSON.stringify({ noAck: false }) }); await resetFake(); }
});
