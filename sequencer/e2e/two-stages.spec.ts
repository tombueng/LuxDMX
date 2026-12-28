// A small festival: two stages, a box each, both as they come out of the box (the same name and the
// same universes), on two fake boxes (FAKE_PORT and the one after it). Stage B's box going dark is
// said in red and never taken for "moved to" stage A's (R43-1); one box handed over, blind or blacked
// out while the other stage goes on (R43-4); a network that swallows frames without closing is
// "Nothing reaches the box", and when it's back the box gets the look it had, then the newest, not a
// burst of the looks from the last seconds (R43-3).
import { spawn, type ChildProcess } from 'node:child_process';
import type { Page } from '@playwright/test';
import { test, expect, FAKE, openConnected, addDevice, showBoxes, boxReady, channels, frames, history, resetFake } from './helpers';

const PORT_B = Number(process.env.FAKE_PORT ?? 8199) + 1, B = `localhost:${PORT_B}`;
async function startB(unis = '0,1'): Promise<ChildProcess> {
  const c = spawn('node', ['test/fake-luxdmx.mjs', String(PORT_B), unis], { stdio: 'ignore' });
  await expect.poll(async () => { try { return (await fetch(`http://${B}/info.json`)).ok; } catch { return false; } }, { timeout: 10000 }).toBe(true);
  return c;
}
// both boxes in the show and connected, a dimmer at full on universe 0 (and one on universe 2, for a
// box B set to other universes as the warning asks)
async function twoStages(page: Page, ub = 0) {
  await resetFake();
  await openConnected(page);
  const pop = await addDevice(page, B);
  await pop!.locator('#allow').click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.bridges.filter((b: any) => b.state === 'ready').length), { timeout: 15000 }).toBe(2);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.show.fixtures.push({ id: 'd1', name: 'Dim 1', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.3, y: 0.3 },
      { id: 'd2', name: 'Dim 2', typeId: 'gen-dimmer', mode: '', universe: 2, address: 1, x: 0.6, y: 0.3 });
    a.checkpoint();
    a.selected = ['d1', 'd2']; a.set({ intensity: 1 });
  });
  await expect.poll(() => channels(0, 1)).toEqual([255]);
  await expect.poll(() => channels(ub, 1, B)).toEqual([255]);
}
const level = (page: Page, v: number) => page.evaluate((x) => { const a = (window as any).__luxdmx; a.selected = ['d1', 'd2']; a.set({ intensity: x }); }, v);
const topBar = (page: Page) => page.locator('.top .out .txt');
async function boxMenu(page: Page, item: string) {
  await showBoxes(page);
  await page.locator(`.dev[data-box="${B}"]`).getByRole('button', { name: /only$/ }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

test('R43-1 two boxes called the same: said; stage B\'s box dies: its red bar, never "moved to" stage A, the top bar says Box lost', async ({ page }) => {
  test.setTimeout(120_000);
  const b = await startB();
  try {
    await twoStages(page);
    await expect(page.locator('.toast').filter({ hasText: 'Two boxes here are called Fake LuxDMX' })).toBeVisible();
    await expect(page.locator('.toast').filter({ hasText: 'both play universes 0, 1' })).toBeVisible();
    await showBoxes(page);
    await expect(page.getByTestId('box-clash').or(page.locator('.pop.list .clash').first())).toBeVisible();
    await page.keyboard.press('Escape');
    b.kill('SIGKILL');                                    // (stage B's power cut)
    const bar = page.locator('.lost[role="alert"]');
    await expect(bar).toContainText(`Fake LuxDMX (${B})`, { timeout: 15000 });
    await expect(page.locator('.lost.moved')).toHaveCount(0);
    await expect(topBar(page)).toHaveText('Box lost');
    expect(await page.evaluate((h) => { const a = (window as any).__luxdmx, x = a.bridges.find((y: any) => y.host === h); return [a.alarmed(x), a.movedTo(x)?.host ?? null]; }, B)).toEqual([true, null]);
    // stage A goes on
    await level(page, 0.5);
    await expect.poll(() => channels(0, 1)).toEqual([128]);
  } finally { b.kill('SIGKILL'); }
});

test('R43-4 one box only: hand over stage B (A goes on), take it back fading in; blackout and blind for one box', async ({ page }) => {
  test.setTimeout(150_000);
  const b = await startB('2,3');          // (stage B set to its own universes)
  try {
    await twoStages(page, 2);
    // Hand over asks which with two boxes
    await showBoxes(page);
    await page.getByRole('button', { name: /^Hand (over|the box over)$/ }).click();
    await expect(page.getByRole('menuitem', { name: 'Every box' })).toBeVisible();
    await page.getByRole('menuitem', { name: `Only Fake LuxDMX (${B})` }).click();
    await showBoxes(page);
    await expect(page.locator(`.dev[data-box="${B}"] .st`)).toHaveText('handed over');
    await expect(topBar(page)).toHaveText('Partly on stage');
    const lastB = (await frames(B))[2].last;
    await level(page, 0.2);
    await expect.poll(() => channels(0, 1)).toEqual([51]);
    // (stage B: nothing at all, not even the heartbeat, while A got the new look)
    await expect.poll(async () => (await frames(B))[2].last === lastB && (await channels(0, 1)).join() === '51').toBe(true);
    expect(await channels(2, 1, B)).toEqual([255]);
    // take it back: asked, then faded in from dark to the look of now
    await boxMenu(page, 'Take this box back…');
    await page.getByRole('dialog').getByRole('button', { name: 'Take it back' }).click();
    await expect.poll(() => channels(2, 1, B), { timeout: 10000 }).toEqual([51]);
    const h = await history(2, 1, B);
    expect(h.some(([, v]) => v < 51)).toBe(true);         // (up from dark, not a snap)
    await expect(topBar(page)).toHaveText('On stage');
    // blackout on stage B only
    await level(page, 1);
    await expect.poll(() => channels(2, 1, B)).toEqual([255]);
    await boxMenu(page, 'Blackout this box');
    await expect.poll(() => channels(2, 1, B)).toEqual([0]);
    expect(await channels(0, 1)).toEqual([255]);
    expect(await page.evaluate(() => (window as any).__luxdmx.grandMaster)).toBe(1);
    await boxMenu(page, 'Blackout off for this box');
    await expect.poll(() => channels(2, 1, B)).toEqual([255]);
    // blind for stage B: it keeps the look it had, A follows
    await boxMenu(page, 'Blind for this box');
    await level(page, 0.4);
    await expect.poll(() => channels(0, 1)).toEqual([102]);
    expect(await channels(2, 1, B)).toEqual([255]);
    await boxMenu(page, 'On stage again');
    await expect.poll(() => channels(2, 1, B), { timeout: 10000 }).toEqual([102]);
  } finally { b.kill('SIGKILL'); }
});

test('R43-3 frames swallowed for 10 s: "Nothing reaches", the box keeps its look; back, the newest look without a burst of old ones', async ({ page }) => {
  test.setTimeout(120_000);
  await resetFake();
  await openConnected(page);
  // a list stepping every half second: ten levels
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.show.fixtures.push({ id: 'd1', name: 'Dim 1', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.3, y: 0.3 });
    a.show.cueLists.push({ id: 'Ls', name: 'Steps', end: 'loop', cues: Array.from({ length: 10 }, (_, i) => ({ id: 's' + i, name: 'Step ' + (i + 1), values: { d1: { intensity: (i + 1) / 10 } }, fade: 0, advance: { mode: 'follow', time: 0.5 } })) });
    a.checkpoint(); a.go('Ls');
  });
  await expect.poll(async () => new Set((await history(0, 1)).map(([, v]) => v)).size).toBeGreaterThan(3);
  const t0 = Date.now();
  await fetch(`http://${FAKE}/ws/test`, { method: 'POST', body: JSON.stringify({ stall: 10000 }) });
  await expect(page.getByTestId('box-stalled')).toContainText('Nothing reaches Fake LuxDMX right now', { timeout: 9000 });
  await expect(page.locator('.lost.slow')).not.toContainText('answers slowly');
  await expect(topBar(page)).toHaveText('Box lost');
  // back: the bar goes, the box follows the list again
  await expect(page.getByTestId('box-stalled')).toHaveCount(0, { timeout: 20000 });
  await expect(boxReady(page)).toBeVisible();
  const resume = t0 + 10000;
  await expect.poll(async () => (await history(0, 1)).filter(([t]) => t > resume + 3000).length, { timeout: 15000 }).toBeGreaterThan(2);
  // what came in at once when the network was back (the first 300 ms): the look it was held on and
  // at most the frame or two sent before the app saw the stall, never ten looks from the past
  const burst = (await history(0, 1)).filter(([t]) => t >= resume - 100 && t < resume + 300).map(([, v]) => v);
  test.info().annotations.push({ type: 'burst', description: JSON.stringify(burst) });
  expect(new Set(burst).size).toBeLessThanOrEqual(3);
});
