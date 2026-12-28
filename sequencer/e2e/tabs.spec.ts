// One laptop, two stages, two tabs (R43-2): tab A plays "Stage A" on one box, tab B "Stage B" on
// another, in the same browser. A reload of tab A (F5, or Chrome restoring a crashed tab) opens the
// show tab A had, not the one opened last in either tab, takes its own box back, and never closes
// tab B's box window or takes its box.
import { spawn, type ChildProcess } from 'node:child_process';
import type { Page } from '@playwright/test';
import { test, expect, FAKE, openConnected, addDevice, goLive, newBlankShow, startWhereTestsDo, channels, frames, stored, boxReady, showBoxes } from './helpers';

const PORT_B = Number(process.env.FAKE_PORT ?? 8199) + 1, B = `localhost:${PORT_B}`;
async function startB(): Promise<ChildProcess> {
  const c = spawn('node', ['test/fake-luxdmx.mjs', String(PORT_B), '0,1'], { stdio: 'ignore' });
  await expect.poll(async () => { try { return (await fetch(`http://${B}/info.json`)).ok; } catch { return false; } }, { timeout: 10000 }).toBe(true);
  return c;
}
// the open show named, a dimmer on universe 0 at `level`
async function stage(page: Page, name: string, level: number) {
  await page.evaluate(([n, v]) => {
    const a = (window as any).__luxdmx;
    a.show.meta.name = n;
    a.show.fixtures.push({ id: 'd1', name: 'Dim', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.3, y: 0.3 });
    a.checkpoint();
    a.selected = ['d1']; a.set({ intensity: v });
    a.record();
  }, [name, level] as const);
  await stored(page);
}
const who = (p: Page) => p.evaluate(() => { const a = (window as any).__luxdmx; return { show: a.show.meta.name, boxes: a.bridges.map((b: any) => b.host) }; });

test('R43-2 two tabs, two stages: F5 in tab A opens Stage A on its own box; tab B keeps Stage B and its box window', async ({ page, context }) => {
  test.setTimeout(120_000);
  const fb = await startB();
  try {
    await fetch(`http://${B}/reset`, { method: 'POST' });
    await openConnected(page);
    await stage(page, 'Stage A', 0.6);
    await expect.poll(() => channels(0, 1)).toEqual([153]);

    const pb = await context.newPage();
    await startWhereTestsDo(pb);
    await pb.goto('/');
    await expect(pb.locator('.top .show')).toBeVisible();
    await newBlankShow(pb);
    // (its new show kept the box of the show this tab opened on, Stage A's: listed, not connected)
    await (await addDevice(pb, B))!.locator('#allow').click();
    await expect.poll(() => pb.evaluate(() => (window as any).__luxdmx.bridges.map((b: any) => b.state).join())).toBe('closed,ready');
    if (await pb.locator('.pop.list').isVisible()) await pb.keyboard.press('Escape');
    await goLive(pb);
    await stage(pb, 'Stage B', 0.2);
    await expect.poll(() => channels(0, 1, B)).toEqual([51]);
    // (the show opened last, in any tab, is the default for a new tab: Stage B now)
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem('luxdmx.seq.current')))!).data).not.toBe('');
    expect(await who(page)).toEqual({ show: 'Stage A', boxes: [FAKE] });

    await page.reload();
    await expect(page.locator('.top .show')).toContainText('Stage A');
    expect(await who(page)).toEqual({ show: 'Stage A', boxes: [FAKE] });
    await showBoxes(page);
    await expect(boxReady(page)).toBeVisible({ timeout: 15000 });
    // box A keeps getting stage A (frames after the reload, the same look), box B stage B
    const t = Date.now();
    await expect.poll(async () => (await frames())[0].last > t + 1000, { timeout: 10000 }).toBe(true);
    expect(await channels(0, 1)).toEqual([153]);
    // (past the 4 s an unclaimed box window is closed after: tab B's is still there and still sends)
    const tb = Date.now();
    await expect.poll(async () => (await frames(B))[0].last > tb + 4500, { timeout: 15000 }).toBe(true);
    expect(await channels(0, 1, B)).toEqual([51]);
    expect(context.pages().some((p) => p.url().includes(`${B}/bridge`))).toBe(true);
    // (tab B lists stage A's box too, closed: it didn't take the window tab A let go of for a moment)
    expect(await who(pb)).toEqual({ show: 'Stage B', boxes: [FAKE, B] });
    expect(await pb.evaluate(() => (window as any).__luxdmx.bridges.map((b: any) => b.state))).toEqual(['closed', 'ready']);

    // F5 in tab B as well: Stage B again, on its box
    await pb.reload();
    await expect(pb.locator('.top .show')).toContainText('Stage B');
    expect(await who(pb)).toEqual({ show: 'Stage B', boxes: [FAKE, B] });
    expect(await who(page)).toEqual({ show: 'Stage A', boxes: [FAKE] });
  } finally { fb.kill('SIGKILL'); }
});
