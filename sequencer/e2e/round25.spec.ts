// Round 25 (review 25: a youth club volunteer on a tablet, and an accessibility / robustness pass).
// R25-1 the 2D/3D switch gives the old 3D world back; R25-2 one honest message while the box
// reconnects; R25-3 focus after Make my show; R25-4 reduced motion: no autoplay, no flashing strobe
// mark; R25-5 the channel wizard without a box; R25-6 touch dialogs don't pop the keyboard up;
// R25-8 saved, said quietly, and the storage note where it's seen.
import type { CDPSession, Page } from '@playwright/test';
import { fresh, patch, resetFake, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// how many live objects have this prototype (Runtime.queryObjects collects the garbage first; the
// array it hands back holds them, so it's let go at once: else one caught a moment before it went
// stays for good and looks like a leak)
async function live(cdp: CDPSession, expr: string) {
  const proto = await cdp.send('Runtime.evaluate', { expression: expr, objectGroup: 'r25' });
  const found = await cdp.send('Runtime.queryObjects', { prototypeObjectId: proto.result.objectId!, objectGroup: 'r25' });
  const n = await cdp.send('Runtime.callFunctionOn', { objectId: found.objects.objectId!, functionDeclaration: 'function () { return this.length; }', returnByValue: true });
  await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'r25' });
  return n.result.value as number;
}
// the keydown listeners on the document (OrbitControls puts one there for Ctrl)
async function docKeydowns(cdp: CDPSession) {
  const doc = await cdp.send('Runtime.evaluate', { expression: 'document', objectGroup: 'r25k' });
  const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: doc.result.objectId! });
  await cdp.send('Runtime.releaseObjectGroup', { objectGroup: 'r25k' });
  return listeners.filter((l) => l.type === 'keydown' || l.type === 'keyup').length;
}
async function heapMB(cdp: CDPSession) {
  await cdp.send('HeapProfiler.collectGarbage'); await cdp.send('HeapProfiler.collectGarbage');
  return +((await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6).toFixed(1);
}
const stage = (page: Page) => page.locator('.stage-wrap');
async function to3D(page: Page) {
  await stage(page).getByRole('button', { name: '3D', exact: true }).click();
  await expect(stage(page).locator('.s3 canvas')).toBeVisible({ timeout: 45_000 });
  await expect.poll(() => page.evaluate(() => !!(window as any).__stage3d), { timeout: 15_000 }).toBe(true);
}
async function to2D(page: Page) {
  await stage(page).getByRole('button', { name: '2D', exact: true }).click();
  await expect(stage(page).locator('.s3 canvas')).toHaveCount(0);
}

test('R25-1 switching 2D/3D again and again gives the old 3D worlds back: no scenes, controls or document listeners left over', async ({ page }) => {
  test.setTimeout(240_000);
  await fresh(page);
  await patch(page, 'gen-mover8', 6);
  await page.getByRole('tab', { name: 'Program' }).first().click();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  // the classes, kept once (prototypes only: they hold no world)
  await to3D(page);
  await page.evaluate(() => { const i = (window as any).__stage3d.internals; (window as any).__r25 = { Scene: i.THREE.Scene.prototype, Mesh: i.THREE.Mesh.prototype, Renderer: i.THREE.WebGLRenderer.prototype, Orbit: Object.getPrototypeOf(i.controls) }; });
  await to2D(page);
  const count = async () => ({
    scenes: await live(cdp, '__r25.Scene'), renderers: await live(cdp, '__r25.Renderer'),
    orbits: await live(cdp, '__r25.Orbit'), meshes: await live(cdp, '__r25.Mesh'), keys: await docKeydowns(cdp),
  });
  // (a stage that just went can be held a moment longer by a frame or a timer still due: settled first)
  const settled = async () => { await expect.poll(async () => live(cdp, '__r25.Orbit'), { timeout: 20_000 }).toBe(0); return count(); };
  const before = await settled(), heap0 = await heapMB(cdp);
  for (let i = 0; i < 6; i++) { await to3D(page); await page.waitForTimeout(600); await to2D(page); }
  const after = await settled(), heap6 = await heapMB(cdp);
  console.log(`R25-1 2D after 1 switch: ${JSON.stringify(before)} heap ${heap0} MB; after 6 more: ${JSON.stringify(after)} heap ${heap6} MB`);
  // in 2D nothing of a stage's 3D world is alive, however often it was switched (what's left is
  // the Add dialog's light previews: one small renderer of their own, preview.ts, let go after 30 s
  // idle; before the fix every switch added two scenes, a renderer, the controls and ~300 meshes,
  // and they never went: 4 scenes / 2 renderers after one switch, 16 / 8 after seven)
  expect(after.scenes).toBeLessThanOrEqual(before.scenes);
  expect(after.renderers).toBeLessThanOrEqual(before.renderers);
  expect(after.meshes).toBeLessThanOrEqual(before.meshes);
  expect(after.keys).toBe(before.keys);
  // and the heap is back where it was (a leaked world was about 11 MB a switch)
  expect(heap6 - heap0).toBeLessThan(4);
});
