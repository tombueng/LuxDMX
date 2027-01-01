// Render: the 3D stage as a video drawn frame by frame on the show's own clock (up to 8K at any
// computer's speed). A short render is saved as an MP4 and read back (mediabunny, in Node): its
// size, its frame count at the rate asked for, its sound from the song. The live show goes on
// untouched meanwhile: the box keeps getting the look it had, not the render's. Where the browser
// asks where to save (Chrome, Edge), the file is written straight there.
import type { Page } from '@playwright/test';
import { ALL_FORMATS, BufferSource, Input } from 'mediabunny';
import fs from 'node:fs';
import { channels, full, openConnected, patch, resetFake, selectAll, swatch, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });
test.describe.configure({ timeout: 240_000 });

async function open3d(page: Page) {
  await page.locator('.stage-wrap').getByRole('button', { name: '3D' }).click();
  await expect(page.locator('.s3 canvas')).toBeVisible({ timeout: 45_000 });
  await expect.poll(() => page.evaluate(() => !!(window as any).__stage3d?.venue), { timeout: 15000 }).toBe(true);
}
async function panel(page: Page) {
  const s3 = page.locator('.s3'), p = s3.getByRole('group', { name: 'Render a video' });
  if (!(await p.isVisible())) await s3.getByRole('button', { name: 'Render a video' }).click();
  await expect(p).toBeVisible();
  return p;
}
async function readBack(bytes: Uint8Array) {
  const input = new Input({ source: new BufferSource(bytes), formats: ALL_FORMATS });
  const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
  const stats = await v!.computePacketStats();
  return { w: v!.displayWidth, h: v!.displayHeight, frames: stats.packetCount, codec: v!.codec, sound: a ? { codec: a.codec, secs: await a.computeDuration() } : null, secs: await input.computeDuration() };
}

test('the look as it is, rendered: an MP4 at the size and rate asked for, frame for frame; the box keeps the live look meanwhile', async ({ page }) => {
  // (no save dialog in this browser: the file comes as a download)
  await page.addInitScript(() => { delete (window as any).showSaveFilePicker; });
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'PAR');
  await selectAll(page); await full(page); await swatch(page, 'Red');
  await expect.poll(() => channels(0, 4)).toEqual([255, 255, 0, 0]);
  await open3d(page);
  const p = await panel(page);
  await p.getByRole('button', { name: '1080p', exact: true }).click();
  await p.getByLabel('Frames a second').selectOption('25');
  await p.getByLabel('Seconds to render').fill('2');
  await p.getByRole('radio', { name: /The look as it is/ }).check();
  await expect(p).toContainText('0:02 of video');
  // (the render leaves the programmer out: on the box it's still red the whole time)
  let boxChanged = false;
  const watch = setInterval(async () => { try { const c = await channels(0, 4); if (c.join() !== '255,255,0,0') boxChanged = true; } catch { /* between requests */ } }, 150);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 200_000 }), p.getByRole('button', { name: 'Render 1080p' }).click()]);
  clearInterval(watch);
  expect(boxChanged).toBe(false);
  expect(dl.suggestedFilename()).toMatch(/ 3D 1080p \d{4}-\d\d-\d\d \d\d\.\d\d\.mp4$/);
  const file = await readBack(new Uint8Array(fs.readFileSync((await dl.path())!)));
  expect([file.w, file.h]).toEqual([1920, 1080]);
  expect(file.frames).toBe(50);                                   // 2 s at 25 a second
  expect(file.secs).toBeCloseTo(2, 1);
  expect(file.sound).toBeNull();                                  // (the look: no song)
  await expect(page.locator('.toast')).toContainText(/Saved ".* 3D 1080p .*\.mp4" \(1080p, 25 frames a second, 0:02/);
  // and the stage is back on the live show, at its own size
  expect(await page.evaluate(() => (window as any).__stage3d.rendering())).toBeNull();
  await expect.poll(() => page.evaluate(() => { const c = document.querySelector('.s3 canvas') as HTMLCanvasElement; return c.width !== 1920 || c.height !== 1080; })).toBe(true);
  // (and drawing again: the render's clock ran ahead of the real one, the view stayed black until
  // it caught up. Only where a render is faster than real time, a real graphics card; here it's
  // slower, so this only checks the view draws again at all)
  const n0 = await page.evaluate(() => (window as any).__stage3d.stats().drawn);
  await expect.poll(() => page.evaluate(() => (window as any).__stage3d.stats().drawn), { timeout: 3000 }).toBeGreaterThan(n0 + 1);
});

test('the song from the playhead, with its sound, straight into the file the browser asked for; Stop stops a render and saves nothing', async ({ page }) => {
  // a save dialog that hands back a file (the bytes land here, in the page)
  await page.addInitScript(() => {
    (window as any).__saved = null;
    (window as any).showSaveFilePicker = async (o: { suggestedName: string }) => ({
      name: o.suggestedName,
      createWritable: async () => {
        const parts: { at: number; data: Uint8Array }[] = [];
        return new WritableStream({
          write(c: { data: Uint8Array; position: number }) { parts.push({ at: c.position, data: c.data.slice() }); },
          close() {
            const size = Math.max(...parts.map((p) => p.at + p.data.length)), out = new Uint8Array(size);
            for (const p of parts) out.set(p.data, p.at);
            (window as any).__saved = { name: o.suggestedName, bytes: Array.from(out) };
          },
        });
      },
    });
  });
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'PAR');
  await page.evaluate(async () => { const a = (window as any).__luxdmx; a.timeline.useDemo(); await a.timeline.prepare(); a.timeline.seek(a.timeline.end - 5); });
  await open3d(page);
  const p = await panel(page);
  await p.getByRole('button', { name: '1080p', exact: true }).click();
  await p.getByLabel('Frames a second').selectOption('30');
  await p.getByRole('radio', { name: /The song, from the playhead/ }).check();
  await p.getByLabel('Seconds to render').fill('1.2');             // (a short clip with its sound: it went on to the song's end)
  await expect(p.getByRole('radio', { name: /The look as it is, no sound/ })).toBeVisible();
  // (small: the size is the first test's, here the song, its sound and the file, R37-9)
  await page.evaluate(() => (window as any).__stage3d.renderAt(320, 180));
  await p.getByRole('button', { name: 'Render 1080p' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__saved?.name ?? ''), { timeout: 200_000 }).toMatch(/ 3D 1080p .*\.mp4$/);
  const bytes = new Uint8Array(await page.evaluate(() => (window as any).__saved.bytes));
  const file = await readBack(bytes);
  expect([file.w, file.h]).toEqual([320, 180]);
  expect(file.frames).toBe(36);                                   // 1.2 s at 30
  expect(file.sound).not.toBeNull();                              // the demo beat
  expect(file.sound!.secs).toBeCloseTo(1.2, 1);
  // Stop: a long one stopped part way, nothing saved
  await page.evaluate(() => { (window as any).__saved = null; });
  const p2 = await panel(page);
  await p2.getByRole('radio', { name: /The look as it is/ }).check();
  await p2.getByLabel('Seconds to render').fill('600');
  await p2.getByRole('button', { name: 'Render 1080p' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__stage3d.rendering()?.k ?? 0), { timeout: 60_000 }).toBeGreaterThan(3);
  // while it renders: the picture at the video's shape, not stretched to the window's (a 4K render
  // showed twice as wide); the dev server holds its updates (the page says it's busy) and leaving
  // the page would ask first
  const c = page.locator('.s3 canvas').first();
  expect(await c.evaluate((el) => getComputedStyle(el).objectFit)).toBe('contain');
  expect(await page.evaluate(() => (window as any).__ui.recording)).toBe(true);
  // (the Stop button says so, in words: during a render it's the one that matters)
  await expect(page.locator('.s3').getByRole('button', { name: 'Stop rendering' })).toHaveText('Stop');
  await page.locator('.s3').getByRole('button', { name: 'Stop rendering' }).click();
  await expect(page.locator('.toast')).toContainText('Render stopped. Nothing saved.');
  expect(await page.evaluate(() => (window as any).__saved)).toBeNull();
  expect(await page.evaluate(() => (window as any).__stage3d.rendering())).toBeNull();
  expect(await c.evaluate((el) => getComputedStyle(el).objectFit)).not.toBe('contain');      // (back to the window's shape)
});

test('the crowd is in the render\'s sound: chatting before the song as the show has it; switched off, silence there', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__saved = null;
    (window as any).showSaveFilePicker = async (o: { suggestedName: string }) => ({ name: o.suggestedName, createWritable: async () => new WritableStream({ close() { (window as any).__saved = { name: o.suggestedName }; } }) });
  });
  await openConnected(page);
  await patch(page, 'gen-drgb', 1, 0, 'PAR');
  // the song with ten seconds of show before it, the crowd chatting there (as the festival waits for the band)
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx; a.timeline.useDemo(); await a.timeline.prepare();
    const t = a.timeline.ensure(); t.lead = 10; t.crowd = [{ id: 'c1', at: -10, do: { do: 'crowd', mood: 'chatter', level: 0.8 } }];
    a.timeline.setCrowd(0.8, true); a.timeline.seek(-8);
  });
  await open3d(page);
  // (the sound is what's checked: rendered small, 1080p in software took minutes, R37-9)
  await page.evaluate(() => (window as any).__stage3d.renderAt(320, 180));
  const render = async () => {
    await page.evaluate(() => { (window as any).__saved = null; });
    const p = await panel(page);
    await p.getByRole('button', { name: '1080p', exact: true }).click();
    await p.getByLabel('Frames a second').selectOption('25');
    await p.getByRole('radio', { name: /The song, from the playhead/ }).check();
    await p.getByLabel('Seconds to render').fill('1');
    await p.getByRole('button', { name: 'Render 1080p' }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__saved?.name ?? ''), { timeout: 200_000 }).toMatch(/\.mp4$/);
    return page.evaluate(() => (window as any).__stage3d.lastMix());
  };
  const withCrowd = await render();
  expect(withCrowd.secs).toBeCloseTo(1, 1);
  expect(withCrowd.rms).toBeGreaterThan(0.005);                    // (8 s before the song: only the crowd)
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.timeline.setCrowd(0.8, false); a.timeline.seek(-8); });
  const without = await render();
  expect(without.rms).toBeLessThan(0.0005);                        // (switched off: silence before the song)
});

test('8K on a graphics card too small for it says so, and renders nothing', async ({ page }) => {
  await page.addInitScript(() => {
    const real = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (p: number) {
      if (p === this.MAX_RENDERBUFFER_SIZE || p === this.MAX_TEXTURE_SIZE) return 4096;
      if (p === this.MAX_VIEWPORT_DIMS) return new Int32Array([4096, 4096]);
      return real.call(this, p);
    };
  });
  await openConnected(page);
  await open3d(page);
  const p = await panel(page);
  await p.getByRole('button', { name: '8K', exact: true }).click();
  await p.getByRole('button', { name: 'Render 8K' }).click();
  await expect(page.locator('.toast')).toContainText('This graphics card draws at most 4096 pixels across, 8K needs 7680');
  expect(await page.evaluate(() => (window as any).__stage3d.rendering())).toBeNull();
});

// (4K for real: frames at 3840 x 2160 through the same path as any render, slow in the test browser's
// software drawing, about 3 s a frame alone; 8K the same path at twice the size: here only that the
// browser has a codec for it, a whole 8K render in software would take a quarter of an hour.) What this
// proves is the size and that every frame asked for is in the file: a fifth of a second of the look
// (5 frames at 25), no settle before it (dev hook; the settle is the first test's). A second of it with
// the 2 s settle is 75 frames at 4K: 4 minutes alone and over 10 under load, R60-F1
test('4K rendered for real; and there is a codec for 8K', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => { delete (window as any).showSaveFilePicker; });
  await openConnected(page);
  await patch(page, 'gen-mover8', 2, 0, 'Head');
  await selectAll(page); await full(page);
  const k8 = await page.evaluate(async () => {
    const mb = await import('/@id/mediabunny' as string);
    return mb.getFirstEncodableVideoCodec(['avc', 'hevc', 'av1', 'vp9'], { width: 7680, height: 4320, bitrate: 139e6, frameRate: 30 });
  });
  expect(['avc', 'hevc', 'av1', 'vp9']).toContain(k8);
  await open3d(page);
  await page.evaluate(() => (window as any).__stage3d.renderSettle(0));
  const p = await panel(page);
  await p.getByRole('button', { name: '4K', exact: true }).click();
  await p.getByLabel('Frames a second').selectOption('25');
  await p.getByRole('radio', { name: /The look as it is/ }).check();
  await p.getByLabel('Seconds to render').fill('0.2');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 220_000 }), p.getByRole('button', { name: 'Render 4K' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/ 3D 4K .*\.mp4$/);
  const file = await readBack(new Uint8Array(fs.readFileSync((await dl.path())!)));
  expect([file.w, file.h, file.frames]).toEqual([3840, 2160, 5]);
});

// Previs set in the programmer and nothing recorded: the panel opens on 1080p and 10 s, says the
// programmer isn't in it and the video would be dark, and Put it in ticks it
test('render panel: 1080p and 10 s to start; what is only in the programmer is said and put in with one click', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 2, 0, 'W');
  await selectAll(page); await full(page);
  await open3d(page);
  const p = await panel(page);
  await expect(p.getByRole('button', { name: '1080p', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(p.getByLabel('Seconds to render')).toHaveValue('10');
  await expect(p.locator('.warnnote')).toContainText('nothing is recorded, so it would be dark');
  await p.getByRole('button', { name: 'Put it in' }).click();
  await expect(p.getByRole('checkbox', { name: /With what's in the programmer/ })).toBeChecked();
  await expect(p.locator('.warnnote')).toHaveCount(0);
});

// A still picture for the client (a PNG at the panel's size), and a camera view saved with the show
// that the camera goes back to
test('Save a picture: a PNG at the chosen size; a view saved with the show, gone back to', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 2, 0, 'W');
  await selectAll(page); await full(page);
  await open3d(page);
  const p = await panel(page);
  await p.getByRole('button', { name: '1080p', exact: true }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), p.getByRole('button', { name: 'Save a picture' }).click()]);
  expect(dl.suggestedFilename()).toMatch(/3D .*\.png$/);
  const b = fs.readFileSync((await dl.path())!);
  expect(b.subarray(1, 4).toString()).toBe('PNG');
  expect([b.readUInt32BE(16), b.readUInt32BE(20)]).toEqual([1920, 1080]);
  // the camera somewhere, saved by a name; elsewhere; then back to it
  await page.locator('.s3').getByRole('button', { name: 'Top', exact: true }).first().click();
  await page.waitForTimeout(300);
  const at = await page.evaluate(() => (window as any).__stage3d.cam());
  const s3 = page.locator('.s3');
  await s3.getByRole('button', { name: 'Pick a camera move' }).first().click();
  await s3.getByRole('group', { name: 'Your views' }).getByRole('button', { name: 'Save this view…' }).click();
  const ask = page.getByRole('dialog', { name: 'Save this view' });
  await ask.getByLabel('Name').fill('Table 12');
  await ask.getByRole('button', { name: 'Save the view' }).click();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.stage3d.views.map((v: any) => v.name))).toEqual(['Table 12']);
  await s3.getByRole('button', { name: 'Front', exact: true }).first().click();
  await s3.getByRole('button', { name: 'Pick a camera move' }).first().click();
  await s3.getByRole('group', { name: 'Your views' }).getByRole('button', { name: 'Table 12', exact: true }).click();
  await expect.poll(async () => { const c = await page.evaluate(() => (window as any).__stage3d.cam()); return Math.hypot(...c.p.map((v: number, i: number) => v - at.p[i])); }, { timeout: 5000 }).toBeLessThan(0.05);
});

// A saved view as where a render starts (a venue's camera for the client's video): the camera goes
// there first, and stays there
test('render from a saved view: the camera starts there', async ({ page }) => {
  await page.addInitScript(() => { delete (window as any).showSaveFilePicker; });
  await openConnected(page);
  await patch(page, 'gen-rgb', 2, 0, 'W');
  await selectAll(page); await full(page);
  await open3d(page);
  const s3 = page.locator('.s3');
  await s3.getByRole('button', { name: 'Top', exact: true }).first().click();
  await page.waitForTimeout(300);
  const at = await page.evaluate(() => (window as any).__stage3d.cam());
  await s3.getByRole('button', { name: 'Pick a camera move' }).first().click();
  await s3.getByRole('group', { name: 'Your views' }).getByRole('button', { name: 'Save this view…' }).click();
  const ask = page.getByRole('dialog', { name: 'Save this view' });
  await ask.getByLabel('Name').fill('Table 12');
  await ask.getByRole('button', { name: 'Save the view' }).click();
  await s3.getByRole('button', { name: 'Front', exact: true }).first().click();
  await page.waitForTimeout(300);
  const p = await panel(page);
  await p.getByRole('button', { name: '1080p', exact: true }).click();
  await p.getByLabel('Seconds to render').fill('1');
  await p.getByRole('radio', { name: /The look as it is/ }).check();
  await p.getByLabel('Render from').selectOption('Table 12');
  // (the camera is what's checked: rendered small, R37-9)
  await page.evaluate(() => (window as any).__stage3d.renderAt(320, 180));
  await Promise.all([page.waitForEvent('download', { timeout: 200_000 }), p.getByRole('button', { name: 'Render 1080p' }).click()]);
  const c = await page.evaluate(() => (window as any).__stage3d.cam());
  expect(Math.hypot(...c.p.map((v: number, i: number) => v - at.p[i]))).toBeLessThan(0.05);
});
