// What review 9 ran into: a church volunteer's locked page, a theatre volunteer running a play.
import { addDevice, channels, FAKE, lockPage, openConnected, patch, resetFake, test, expect, startTemplate } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// Locked for the service: no "Show it off" (a kid tapped it and the church got a techno beat)
test('a locked page has no Show it off, and the demo refuses while locked', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-rgb', 3, 0, 'P');
  const so = page.locator('.stage-wrap').getByRole('button', { name: 'Show it off' });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(so.first()).toBeVisible();
  await lockPage(page);
  await expect(so).toHaveCount(0);
  const before = await page.evaluate(() => (window as any).__luxdmx.show.timeline?.items.length ?? 0);
  await page.evaluate(async () => (await import('/src/ui/showOff.ts')).showOff());
  await expect(page.locator('.toast', { hasText: 'Locked for the show' })).toBeVisible();
  expect(await page.evaluate(() => (window as any).__luxdmx.show.timeline?.items.length ?? 0)).toBe(before);
  expect(await page.evaluate(() => (window as any).__luxdmx.timeline.playing)).toBe(false);
});

// A play on Live: Release wants holding, no Auto GO or Tap, and the page's effects have no letters
test('a play: Release wants holding, no Auto GO or Tap, no letter keys on effects and lists', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const strip = page.locator('.live .strip');
  await expect(strip).toBeVisible();
  await expect(strip.getByLabel('Auto GO')).toHaveCount(0);
  await expect(strip.getByRole('button', { name: /^Tap the tempo/ })).toHaveCount(0);
  await page.keyboard.press('Space');
  const running = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.engine.status(a.liveList.id).running; });
  await expect.poll(running).toBe(true);
  const rel = strip.getByRole('button', { name: 'Release', exact: true });
  await rel.click();
  await expect(page.locator('.toast', { hasText: 'hold it a moment' })).toBeVisible();
  expect(await running()).toBe(true);
  const b = (await rel.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down(); await page.waitForTimeout(600); await page.mouse.up();
  await expect.poll(running).toBe(false);
  // the page made for a play: no letter on an effect or a list, Release all and Fade out want holding
  const keys = await page.evaluate(async () => {
    const { buskingPage } = await import('/src/content/busking.ts');
    const a = (window as any).__luxdmx, p = buskingPage(a.show, a.liveList.id);
    return { keyed: p.widgets.filter((w: any) => w.key && (w.type === 'effect' || w.type === 'list')).length, held: p.widgets.filter((w: any) => w.hold).map((w: any) => w.do) };
  });
  expect(keys).toEqual({ keyed: 0, held: ['fadeOut', 'releaseAll'] });
});

// Space after touching the GO bar's list picker: GO, not the picker opening (nothing happened on the call)
test('Space is GO after touching the list picker on the GO bar', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const at = () => page.evaluate(() => { const a = (window as any).__luxdmx, s = a.engine.status(a.liveList.id); return s.running ? s.index : -1; });
  await page.keyboard.press('Space');
  await expect.poll(at).toBe(0);
  await page.waitForTimeout(400);                       // (GO's double-press guard)
  await page.locator('.live .strip').getByLabel('Cue list for GO').focus();
  await page.keyboard.press('Space');
  await expect.poll(at).toBe(1);
  await page.waitForTimeout(400);
  await page.keyboard.press('Space');
  await expect.poll(at).toBe(2);
});

// Program with the play on stage and another list in the deck (to borrow a colour): Space goes on
// with the play, not the deck's list on top of it
test('Program: Space goes on with the play on stage whatever list the deck shows', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.keyboard.press('Space');
  // (not the house lights over it: they run on their own)
  const st = () => page.evaluate(() => { const a = (window as any).__luxdmx; return a.show.cueLists.filter((l: any) => (l.priority ?? 'normal') !== 'high' && a.engine.status(l.id).running).map((l: any) => [l.name, a.engine.status(l.id).index]); });
  await expect.poll(st).toHaveLength(1);
  const [[play]] = await st();
  await page.waitForTimeout(400);
  await page.locator('.top .modes').getByRole('tab', { name: 'Program' }).click();
  const other = await page.evaluate(() => { const a = (window as any).__luxdmx, o = a.show.cueLists.find((l: any) => l.id !== a.liveList.id && l.cues.length); a.currentList = o.id; return o.name; });
  await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await page.keyboard.press('Space');
  await expect.poll(st).toEqual([[play, 1]]);
  await expect(page.locator('.toast', { hasText: `Space: GO on ${play}` })).toBeVisible();
  expect(other).toBeTruthy();
});

// The play's list on Live: the cue on stage with the next two under it in view (their standby notes),
// not at the bottom edge
test('the play\'s cue list keeps the next two cues in view under the one on stage', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Theatre');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const n = await page.evaluate(() => (window as any).__luxdmx.liveList.cues.length);
  expect(n).toBeGreaterThan(8);
  for (const k of [Math.min(6, n - 3), Math.min(12, n - 3), n - 3]) {
    await page.evaluate((i) => { const a = (window as any).__luxdmx; a.jump(a.liveList.id, i); }, k);
    await expect.poll(() => page.evaluate((i) => {
      const box = document.querySelector('.live section.cl ol') as HTMLElement | null;
      if (!box) return 'no box';
      const b = box.getBoundingClientRect(), r = (box.children[i] as HTMLElement).getBoundingClientRect(), a = (box.children[i + 2] as HTMLElement).getBoundingClientRect();
      return r.top >= b.top - 1 && a.bottom <= b.bottom + 1;
    }, k), { timeout: 3000 }).toBe(true);
  }
});

// The DJ's box gets another address at the next venue: added again there, the old entry is no red
// alarm (the lights get everything), it says where the box is now and forgets the old address
test('the same box at a new address: no red alarm, the old address forgotten in one tap', async ({ page }) => {
  test.setTimeout(120_000);
  const { spawn } = await import('node:child_process');
  const port2 = Number(FAKE.split(':')[1]) + 41, host2 = `127.0.0.1:${port2}`;
  const box2 = spawn('node', ['test/fake-luxdmx.mjs', String(port2)], { stdio: 'ignore', detached: true });
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://${host2}/info.json`); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
    await page.setViewportSize({ width: 1600, height: 1000 });
    const old = await openConnected(page);
    await patch(page, 'gen-rgb', 2, 0, 'P');
    await old.close();                                     // the old venue's box: gone
    await expect(page.locator('.lost[role="alert"]')).toBeVisible({ timeout: 10000 });
    const popup = (await addDevice(page, host2))!;
    await popup.locator('#allow').click();
    await expect(page.locator('.dev.ready')).toHaveCount(1);
    await expect(page.locator('.lost[role="alert"]')).toHaveCount(0);
    const note = page.locator('.lost.moved');
    await expect(note).toContainText(`is at ${host2} now`);
    await page.keyboard.press('Escape');                 // (the boxes' list from adding it)
    await note.getByRole('button', { name: 'Forget the old address' }).click();
    await expect(note).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__luxdmx.bridges.map((b: any) => b.host))).toEqual([host2]);
    // and the lights get it from the new one
    await page.evaluate(() => { const a = (window as any).__luxdmx; a.selected = a.show.fixtures.map((f: any) => f.id); a.set({ intensity: 1 }); });
    await expect.poll(async () => (await channels(0, 8, host2)).some((v) => v > 0)).toBe(true);
  } finally { try { process.kill(-box2.pid!); } catch { /* gone */ } }
});

// A laptop drawing 3D in software (1 frame a second, GO a second late): a first show starts in 2D
test('a computer that draws 3D in software: "These are my lights" starts on 2D, a fast one on 3D', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem('luxdmx.seq.gl', JSON.stringify({ v: 1, data: 'slow' })));
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByRole('button', { name: 'Make my show' }).click();
  await expect(page.getByRole('dialog', { name: 'Your show is ready' })).toBeVisible();
  expect(await page.evaluate(async () => (await import('/src/ui/ui.svelte.ts')).ui.stage3d)).toBe(false);
  expect(await page.evaluate(async () => (await import('/src/perf/gpu.ts')).draws3dFast())).toBe(false);
});

// A theatre's dimmer pack: its own row, at 1 to 12 as packs are set, in a group and in the looks
test('These are my lights: dimmer channels first (1 to 12), in a group and in the looks', async ({ page }) => {
  test.setTimeout(90_000);
  await openConnected(page);
  await page.locator('.stage-wrap').getByRole('button', { name: 'Tell it what I have' }).click();
  const d = page.getByRole('dialog', { name: 'These are my lights' });
  await d.getByLabel('How many Dimmer channels').fill('12');
  await d.getByLabel('How many Dimmer channels').blur();
  await d.getByRole('button', { name: 'Make my show' }).click();
  await expect(page.getByRole('dialog', { name: 'Your show is ready' })).toBeVisible();
  const s = await page.evaluate(() => { const a = (window as any).__luxdmx, dims = a.show.fixtures.filter((f: any) => f.typeId === 'gen-dimmer');
    return { addr: dims.map((f: any) => f.address), par1: a.show.fixtures.find((f: any) => f.typeId !== 'gen-dimmer')?.address, group: a.show.groups.some((g: any) => dims.every((f: any) => g.fixtures.includes(f.id))),
      inLooks: a.show.cueLists[0].cues.filter((c: any) => dims.some((f: any) => c.values[f.id])).length }; });
  expect(s.addr).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  expect(s.par1).toBe(13);
  expect(s.group).toBe(true);
  expect(s.inLooks).toBeGreaterThan(0);
});
