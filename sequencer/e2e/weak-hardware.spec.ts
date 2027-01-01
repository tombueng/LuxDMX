// Weak hardware (review 52: an old laptop, a Raspberry Pi, a cheap Android tablet).
//
// - R52-1: the demo opens in 2D where the app knows 3D is slow here (software graphics, a weak chip
//   by its name), like a template or My lights; 3D switched on by the person stays theirs.
// - R52-2: late DMX frames while the 3D stage is drawn and the page is slow: "Switch to 2D" is
//   offered once (a toast with the button, and the chip's advice), never switched by itself.
// - R52-9: two GOs pressed a second apart during a freeze stay two GOs (the guard goes by the press's
//   own time); a double press stays one.
//
// How the weak computer is made here: CDP `Emulation.setCPUThrottlingRate` slows the page's main
// thread (6x). It doesn't slow a Worker (review 52 measured it: 71 -> 72 ms in a worker), so the
// output thread never runs late under it; its late frames are said by a stand-in for its stats
// message (`window.__lateFrames`, put into the thread's `stats` on their way to the page). The
// graphics' name is changed where WebGL says it (a weak chip, or a fast one, instead of this headless
// Chromium's SwiftShader).
import type { Page } from '@playwright/test';
import { addDevice, connect, demo, fresh, patch, resetFake, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// what the app reads as the graphics' name and whether it was said outright ('' = not said: it looks)
async function graphics(page: Page, gl: '' | 'fast' | 'slow', name?: string) {
  await page.addInitScript(([g, n]) => {
    try { localStorage.setItem('luxdmx.seq.gl', JSON.stringify({ v: 1, data: g })); } catch { /* */ }
    if (!n) return;
    for (const C of [WebGLRenderingContext, WebGL2RenderingContext]) {
      const get = C.prototype.getParameter;
      C.prototype.getParameter = function (p: number) { return p === 0x9246 || p === 0x1F01 ? n : get.call(this, p); };
    }
  }, [gl, name ?? ''] as const);
}
const stageButton = (page: Page, name: '2D' | '3D') => page.locator('.stage-wrap').getByRole('button', { name, exact: true }).first();

test.describe('R52-1 where the demo opens', () => {
  test('3D drawn in software here: the demo opens in 2D and says where the 3D is', async ({ page }) => {
    await graphics(page, 'slow');
    await fresh(page);
    await demo(page);
    await expect(page.locator('.tlv')).toBeVisible();
    await expect(stageButton(page, '2D')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('status').filter({ hasText: 'the stage is in 2D here (3D is slow on this computer)' })).toBeVisible();
  });
  test('a weak chip by its name (Mali-G52, said by nobody): 2D', async ({ page }) => {
    await graphics(page, '', 'Mali-G52 MC2');
    await fresh(page);
    await demo(page);
    await expect(stageButton(page, '2D')).toHaveAttribute('aria-pressed', 'true');
    // (the app's own judgement, from the name it read)
    expect(await page.evaluate(async () => (await import('/src/perf/gpu.ts' as string)).draws3dFast())).toBe(false);
  });
  // (R63-9: the usual school Chromebooks, a Celeron N4020's and a MediaTek's)
  for (const chip of ['ANGLE (Intel, Mesa Intel(R) UHD Graphics 600 (GLK 2), OpenGL ES 3.2)', 'Mali-G72 MP3'])
    test(`a school Chromebook's chip (${chip}): 2D`, async ({ page }) => {
      await graphics(page, '', chip);
      await fresh(page);
      await demo(page);
      await expect(stageButton(page, '2D')).toHaveAttribute('aria-pressed', 'true');
      expect(await page.evaluate(async () => (await import('/src/perf/gpu.ts' as string)).draws3dFast())).toBe(false);
    });
  test('a fast chip by its name: the demo opens in 3D, as before', async ({ page }) => {
    await graphics(page, '', 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)');
    await fresh(page);
    await demo(page);
    await expect(stageButton(page, '3D')).toHaveAttribute('aria-pressed', 'true');
  });
  test('3D switched on by the person stays theirs: the next demo opens in 3D even where 3D is slow', async ({ page }) => {
    test.setTimeout(120_000);
    await graphics(page, 'slow');
    await fresh(page);
    // (the house party: a small demo, so the software-drawn 3D leaves the test browser some time)
    const again = () => page.evaluate(async () => { const m = await import('/src/ui/startDemo.ts' as string); await m.startDemo(null, undefined, undefined, undefined, 'party', false); });
    await again();
    await expect(stageButton(page, '2D')).toHaveAttribute('aria-pressed', 'true');
    await stageButton(page, '3D').click();
    await expect(stageButton(page, '3D')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => localStorage.getItem('luxdmx.seq.stage3dmine'))).toBe(JSON.stringify({ v: 1, data: true }));
    await page.evaluate(() => (window as any).__luxdmx.timeline.pause());
    // (another demo: the person's 3D is kept)
    await again();
    await expect(stageButton(page, '3D')).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => (window as any).__luxdmx.timeline.pause());
    await stageButton(page, '2D').click();
    expect(await page.evaluate(() => localStorage.getItem('luxdmx.seq.stage3dmine'))).toBe(JSON.stringify({ v: 1, data: false }));
    await again();
    await expect(stageButton(page, '2D')).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('R52-2 late frames with the 3D stage on, on a slow page', () => {
  // the output thread's stats as the page gets them, with `late` said by the test while it's set
  async function lateShim(page: Page) {
    await page.addInitScript(() => {
      const W = window.Worker;
      window.Worker = class extends W {
        set onmessage(f: ((e: MessageEvent) => void) | null) {
          super.onmessage = !f ? null : (e: MessageEvent) => {
            const late = (window as unknown as { __lateFrames?: number }).__lateFrames;
            f(late && e.data?.t === 'stats' ? new MessageEvent('message', { data: { ...e.data, late } }) : e);
          };
        }
        get onmessage() { return super.onmessage; }
      } as typeof Worker;
    });
  }
  async function busyIn3d(page: Page) {
    await lateShim(page);
    await fresh(page);
    await connect(page, await addDevice(page));
    await patch(page, 'gen-mover8', 4, 0, 'Head');
    await patch(page, 'gen-drgb', 8, 0, 'PAR');
    await stageButton(page, '3D').click();
    await expect(page.locator('.stage-wrap canvas').first()).toBeVisible();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await page.evaluate(() => { (window as unknown as { __lateFrames: number }).__lateFrames = 9; });
    return cdp;
  }
  test('offered once as a toast with "Switch to 2D"; nothing is switched until it\'s pressed', async ({ page }) => {
    test.setTimeout(120_000);
    const cdp = await busyIn3d(page);
    try {
      const toast = page.getByRole('status').filter({ hasText: 'DMX frames go out late while the 3D stage is drawn' });
      await expect(toast).toBeVisible({ timeout: 45_000 });
      await expect(page.getByRole('button', { name: 'Load and drawing quality' })).toContainText('Late frames');
      // never by itself: still 3D while it's offered
      expect(await page.evaluate(() => localStorage.getItem('luxdmx.seq.stage3d'))).toBe(JSON.stringify({ v: 1, data: true }));
      await expect(stageButton(page, '3D')).toHaveAttribute('aria-pressed', 'true');
      await toast.getByRole('button', { name: 'Switch to 2D' }).click();
      await expect(stageButton(page, '2D')).toHaveAttribute('aria-pressed', 'true');
      // (once a page: back to 3D, still late, no second toast)
      await stageButton(page, '3D').click();
      const chip = page.getByRole('button', { name: 'Load and drawing quality' });
      await expect(chip).toContainText('Late frames');
      // (the moment it would come again: late, 3D on, the page busy or drawn simpler; then a frame)
      await expect.poll(() => page.evaluate(() => { const l = (window as any).__luxload; return l.lowered || l.cpu >= 80 || l.blocked >= 25; })).toBe(true);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await expect(toast).toHaveCount(0);
    } finally { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {}); }
  });
  test('the chip says it too, with the button (also without presses to measure)', async ({ page }) => {
    test.setTimeout(120_000);
    const cdp = await busyIn3d(page);
    try {
      const chip = page.getByRole('button', { name: 'Load and drawing quality' });
      await expect(chip).toContainText('Late frames', { timeout: 45_000 });
      await chip.click();
      const pop = page.getByRole('dialog', { name: 'Load and quality' });
      await expect(pop.getByTestId('late-3d')).toContainText('The 2D stage is much lighter');
      await pop.getByRole('button', { name: 'Switch to 2D' }).click();
      await expect(stageButton(page, '2D')).toHaveAttribute('aria-pressed', 'true');
    } finally { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {}); }
  });
});

test.describe('R52-9 GO pressed twice during a freeze', () => {
  // two Space presses on Program with their own times `gap` ms apart, handled back to back (as a
  // page stuck for a moment handles what was pressed meanwhile): CDP's timestamp is the press's time
  async function twoGos(page: Page, gap: number) {
    await fresh(page);
    await patch(page, 'gen-dimmer', 1, 0, 'Dim');
    const a = await page.evaluate(() => {
      const app = (window as any).__luxdmx, fid = app.show.fixtures[0].id;
      const l = app.newList('Play');
      l.cues.push(...[1, 2, 3, 4].map((n) => ({ id: `q${n}`, name: `Q${n}`, values: { [fid]: { intensity: n / 4 } }, fade: 0, advance: { mode: 'manual' } })));
      app.currentList = l.id; app.checkpoint(); app.markDirty(0);
      return l.id as string;
    });
    await page.locator('.deck').click({ position: { x: 5, y: 5 } });
    const cdp = await page.context().newCDPSession(page);
    const t = Date.now() / 1000;
    const key = (type: 'keyDown' | 'keyUp', ts: number) => cdp.send('Input.dispatchKeyEvent', { type, key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: type === 'keyDown' ? ' ' : undefined, timestamp: ts });
    await Promise.all([key('keyDown', t), key('keyUp', t + 0.01), key('keyDown', t + gap / 1000), key('keyUp', t + gap / 1000 + 0.01)]);
    return a;
  }
  const cueOn = (page: Page, id: string) => page.evaluate((i) => (window as any).__luxdmx.engine.status(i).cue as string, id);
  test('a second apart: two GOs', async ({ page }) => {
    const id = await twoGos(page, 1000);
    await expect.poll(() => cueOn(page, id)).toBe('q2');
  });
  test('150 ms apart: one GO (the double-press guard)', async ({ page }) => {
    const id = await twoGos(page, 150);
    await expect.poll(() => cueOn(page, id)).toBe('q1');
    // (and stays one: a moment later nothing more happened)
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(await cueOn(page, id)).toBe('q1');
  });
});
