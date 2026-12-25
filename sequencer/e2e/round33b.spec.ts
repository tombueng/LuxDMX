// Round 33, batch B: a dance school recital (cues exactly on the music, fades in counts) and a
// tablet or phone as the only computer. The lights later than a late speaker, found by tapping
// along, only the sound moved (R33-5); a followed MIDI clock's Start, Stop, Song Position and
// Continue drive the song (R33-5); a cue put exactly on a hit: the waveform at the zoom's
// resolution, a typed time, nudges by key and by finger (R33-6); a tempo per part, Snap kept per
// song, a song without a beat by time (R33-7); fades in counts on a song cue (R33-8); the Timeline
// by finger on a phone (R33-11); the plan's lights big enough for a finger, and a phone held
// sideways shows the whole plan (R33-13). (The app talks to the box over its web socket: Art-Net
// and sACN are the box's side, the same for all of this; the wire is checked on the fake box.)
import type { CDPSession, Page } from '@playwright/test';
import { channels, openConnected, resetFake, startTemplate, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

const RATE = 8000;
// a small WAV: a click every `beat` seconds (0: noise, no beat at all)
function wav(seconds: number, beat = 0.5) {
  const n = seconds * RATE, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  let r = 3;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, inClick = beat > 0 && t % beat < 0.02;
    r = (r * 1664525 + 1013904223) >>> 0;
    b.writeInt16LE(beat > 0 ? Math.round(Math.sin(i / 3) * (inClick ? 22000 : 300)) : Math.round((r / 4294967296 - 0.5) * 18000), 44 + i * 2);
  }
  return b;
}
const timelineTab = (page: Page) => page.locator('.top .modes').getByRole('tab', { name: 'Timeline' });
const songFile = (page: Page) => page.locator('.tlv .song input[type=file]');
const tl = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as any).__luxdmx.show.timeline)));
const P = (page: Page) => page.evaluate(() => { const p = (window as any).__luxdmx.timeline; return { playing: p.playing as boolean, pos: p.position as number, lag: p.lag as number }; });

// The Bar template on the Timeline with a song of `secs` seconds (and what was found in it)
async function barWithSong(page: Page, name: string, secs: number, beat = 0.5) {
  await openConnected(page);
  await startTemplate(page, 'Bar');
  await timelineTab(page).click();
  await expect(page.locator('.tlv')).toBeVisible();
  await songFile(page).setInputFiles({ name, mimeType: 'audio/wav', buffer: wav(secs, beat) });
  await expect.poll(() => page.evaluate(() => Math.round((window as any).__luxdmx.timeline.song?.duration ?? 0)), { timeout: 20000 }).toBe(secs);
  // (the analysis done: its message is up)
  await expect(page.locator('.toast')).toContainText(/BPM|beat/, { timeout: 30000 });
}
// one cue of the first list at `at`, a 120 BPM song from 0 (fixed, whatever the analysis said)
async function cueAt(page: Page, at: number, extra: Record<string, unknown> = {}) {
  return page.evaluate(([at, extra]) => {
    const a = (window as any).__luxdmx, l = a.show.cueLists.find((x: any) => x.cues.length >= 2 && !/fog|machine/i.test(x.name));
    a.checkpoint();
    a.show.timeline.bpm = 120; a.show.timeline.offset = 0;
    a.show.timeline.items = [...a.show.timeline.items, { id: 'r33b' + Math.round(at * 1000), at, lane: 'list:' + l.id, do: { do: 'goto', list: l.id, cue: l.cues[1].id, ...extra } }];
    a.markDirty(0);
    return l.id as string;
  }, [at, extra] as const);
}

test('R33-5 lights later: set by steps and typed, found by tapping on the clicks; the lights keep to the song\'s clock, only the sound moves', async ({ page }) => {
  test.setTimeout(120_000);
  await barWithSong(page, 'Waltz.wav', 8);
  const sync = page.locator('.tlv .transport').getByRole('button', { name: /^Lights and sound in step/ });
  await expect(sync).toHaveText('Sync 0 ms');
  await sync.click();
  const box = page.getByRole('dialog', { name: 'Lights and sound in step' });
  await box.getByRole('button', { name: 'Lights 10 ms later' }).click();
  await box.getByRole('button', { name: 'Lights 10 ms later' }).click();
  await expect.poll(() => P(page).then((p) => p.lag)).toBe(20);
  await box.getByLabel('Lights later (ms)').fill('250');
  await box.getByLabel('Lights later (ms)').press('Enter');
  await expect.poll(() => P(page).then((p) => p.lag)).toBe(250);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('luxdmx.seq.lightsLag')!).data)).toBe(250);
  await expect(sync).toHaveText('Sync +250 ms');
  // Find it by ear: the clicks' moments known (made here, a click each 0.8 s), taps 180 ms after
  await page.evaluate(() => {
    const p = (window as any).__luxdmx.timeline, t0 = performance.now() + 300;
    (window as any).__r33clicks = t0;
    p.clickTrack = async () => ({ at: Array.from({ length: 24 }, (_, k) => t0 + k * 800), stop() {} });
  });
  await box.getByRole('button', { name: 'Start the clicks' }).click();
  const tapBtn = box.getByRole('button', { name: 'Tap on the click' });
  await expect(tapBtn).toBeVisible();
  await page.evaluate(async () => {
    const t0 = (window as any).__r33clicks, btn = document.querySelector('[aria-label="Tap on the click"]')!;
    for (let k = 0; k < 8; k++) {
      await new Promise((r) => setTimeout(r, Math.max(0, t0 + k * 800 + 180 - performance.now())));
      btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    }
  });
  await box.getByRole('button', { name: 'Done' }).click();
  await expect(box.getByRole('status')).toContainText(/Your taps came 1[89]\d ms after the clicks/);
  await box.getByRole('button', { name: /^Use 1[89]\d ms/ }).click();
  await expect.poll(() => P(page).then((p) => p.lag)).toBeGreaterThan(170);
  await page.keyboard.press('Escape');
  // the lights still follow the song's clock: a cue at 2.0 s comes when the song is at 2.0 s
  const list = await cueAt(page, 2);
  await page.evaluate(() => (window as any).__luxdmx.timeline.seek(1.5));
  await page.evaluate(() => (window as any).__luxdmx.timeline.play(false));
  await expect.poll(() => page.evaluate((id) => (window as any).__luxdmx.engine.status(id).index, list), { timeout: 10000 }).toBe(1);
  expect((await P(page)).pos).toBeGreaterThanOrEqual(2);
  await page.evaluate(() => (window as any).__luxdmx.timeline.pause());
});

test('R33-5 a followed MIDI clock drives the song: Start from the first downbeat, Stop, Song Position to a beat, Continue', async ({ page }) => {
  await barWithSong(page, 'Tango.wav', 12);
  const list = await cueAt(page, 4);
  await page.evaluate(() => {
    localStorage.setItem('luxdmx.seq.midiClock', JSON.stringify({ v: 1, data: true }));
    const a = (window as any).__luxdmx; a.show.timeline.offset = 0.5; a.show.timeline.sections = [{ name: 'A', at: 0 }, { name: 'B', at: 4.5, bpm: 60 }];
  });
  const midi = (b: number, pos?: number) => page.evaluate(([b, pos]) => (window as any).__luxdmx.clockIn(b, performance.now(), pos ?? undefined), [b, pos ?? null] as const);
  await midi(0xfa);
  await expect.poll(() => P(page).then((p) => p.playing)).toBe(true);
  // the lights go with the song: the cue at 4 s comes, and the wire with it
  const before = await channels(0, 64);
  await expect.poll(() => page.evaluate((id) => (window as any).__luxdmx.engine.status(id).index, list), { timeout: 15000 }).toBe(1);
  await expect.poll(async () => JSON.stringify(await channels(0, 64)) !== JSON.stringify(before), { timeout: 10000 }).toBe(true);
  await midi(0xfc);
  await expect.poll(() => P(page).then((p) => p.playing)).toBe(false);
  // bar 4 beat 3 (14 beats = 56 sixteenths): 8 beats at 120 from 0.5 s to 4.5 s, then 6 at 60 = 10.5 s
  await midi(0xf2, 56);
  await expect.poll(() => P(page).then((p) => Math.round(p.pos * 100) / 100)).toBe(10.5);
  await midi(0xfb);
  await expect.poll(() => P(page).then((p) => p.playing)).toBe(true);
  await midi(0xfc);
});

test('R33-6 exactly on the hit: the waveform at the zoom\'s resolution, a typed time, nudges by key and in the menu', async ({ page }) => {
  await barWithSong(page, 'Polka.wav', 8);
  await cueAt(page, 1);
  // zoomed right in (2000 px a second at most): the finest waveform, only the stretch in view
  const zin = page.locator('.tlv .transport').getByRole('button', { name: 'Zoom in' });
  for (let k = 0; k < 40; k++) await zin.click();
  await expect(page.locator('.tlv .wave.fine')).toHaveAttribute('data-level', '1024');
  const w = await page.locator('.tlv .wave.fine').evaluate((e) => (e as SVGElement).getBoundingClientRect().width);
  const inner = await page.locator('.tlv .inner').evaluate((e) => e.getBoundingClientRect().width);
  expect(inner).toBeGreaterThan(8 * 1900);
  expect(w).toBeLessThan(inner / 2);
  await page.locator('.tlv .transport').getByRole('button', { name: 'Fit' }).click();
  // typed: At …
  const item = page.locator('.tlv button.it').last();
  await item.click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: /^At 0:01\.00/ }).click();
  const ask = page.getByRole('dialog', { name: 'Put it at' });
  await ask.getByLabel('When').fill('0:01.23');
  await ask.getByRole('button', { name: 'Put it there' }).click();
  const at = async () => (await tl(page)).items.at(-1).at;
  await expect.poll(at).toBe(1.23);
  // bar.beat: bar 2 beat 3 at 120 BPM is 3 s
  await item.click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: /^At / }).click();
  await ask.getByLabel('When').fill('2.3');
  await ask.getByRole('button', { name: 'Put it there' }).click();
  await expect.poll(at).toBe(3);
  // nudges in the menu (it stays open)
  await item.click({ button: 'right' });
  const menu = page.locator('.ctx');
  await menu.getByRole('menuitem', { name: 'Nudge 10 ms: bigger' }).click();
  await menu.getByRole('menuitem', { name: 'Nudge 10 ms: bigger' }).click();
  await expect.poll(at).toBe(3.02);
  await menu.getByRole('menuitem', { name: 'Nudge a frame: smaller' }).click();
  await expect.poll(at).toBe(2.995);
  await menu.getByRole('menuitem', { name: 'Nudge a beat: bigger' }).click();
  await expect.poll(at).toBe(3.5);
  await page.keyboard.press('Escape');
  // the keys: . and , 10 ms, with Shift a frame
  await item.focus();
  await page.keyboard.press('Period');
  await expect.poll(at).toBe(3.51);
  await page.keyboard.press('Shift+Comma');
  await expect.poll(at).toBe(3.485);
});

test('R33-7 a song without a beat goes by time and says so; Snap is kept per song; a part with its own tempo', async ({ page }) => {
  await barWithSong(page, 'Adagio.wav', 20, 0);
  const tr = page.locator('.tlv .transport');
  await expect(tr.getByRole('status').filter({ hasText: 'No beat: by time' })).toBeVisible();
  await expect(tr.getByLabel('Snap')).toHaveValue('sec');
  await expect(tr.getByLabel('Timeline BPM')).toHaveValue('');
  await expect(page.locator('.tlv .ruler .tick', { hasText: '0:05' })).toHaveCount(1);
  // a tap puts a cue on the tenth, not on a 120 BPM grid
  await page.evaluate(() => (window as any).__luxdmx.timeline.seek(3.37));
  await page.locator('.tlv .chip[draggable=true]').first().click();
  await expect.poll(async () => (await tl(page)).items.at(-1)?.at).toBe(3.4);
  // Snap off for this song, a second song gets its own, the first keeps off
  await tr.getByLabel('Snap').selectOption('off');
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.checkpoint(); a.show.setlist = { before: [], after: [{ name: 'Second', duration: 30, bpm: 100, items: [] }] }; a.markDirty(0); });
  await page.locator('.tlv .setlist .pick').nth(1).click();
  await expect(tr.getByLabel('Snap')).toHaveValue('beat');
  await expect(tr.getByRole('status').filter({ hasText: 'No beat' })).toHaveCount(0);
  await page.locator('.tlv .setlist .pick').first().click();
  await expect(tr.getByLabel('Snap')).toHaveValue('off');
  // a tempo per part, on the second song: right-click a part, Tempo from here…
  await page.locator('.tlv .setlist .pick').nth(1).click();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.timeline.offset = 0; a.show.timeline.sections = [{ name: 'Intro', at: 0 }, { name: 'Slow', at: 9.6 }]; a.checkpoint(); a.markDirty(0); });
  await page.locator('.tlv .sec', { hasText: 'Slow' }).click({ button: 'right' });
  await page.locator('.ctx').getByRole('menuitem', { name: /^Tempo from here/ }).click();
  const ask = page.getByRole('dialog', { name: 'Tempo from "Slow" on' });
  await ask.getByLabel('BPM').fill('50');
  await ask.getByRole('button', { name: 'Set' }).click();
  await expect(page.locator('.tlv .sec', { hasText: 'Slow' })).toContainText('50 BPM');
  expect((await tl(page)).sections[1]).toEqual({ name: 'Slow', at: 9.6, bpm: 50 });
  // the grid: bar 5 starts at the part (16 beats at 100 BPM), bar 6 a 50 BPM bar later
  const bars = await page.evaluate(() => [...document.querySelectorAll('.tlv .ruler .tick.bar')].map((e) => [e.textContent, parseFloat((e as HTMLElement).style.left)]));
  const x5 = bars.find((b) => b[0] === '5')?.[1] as number, x6 = bars.find((b) => b[0] === '6')?.[1] as number, x4 = bars.find((b) => b[0] === '4')?.[1] as number;
  if (x4 !== undefined && x5 !== undefined && x6 !== undefined) expect((x6 - x5) / (x5 - x4)).toBeCloseTo(2, 1);
  // playing in that part: the tempo everything runs at is 50
  await page.evaluate(() => (window as any).__luxdmx.timeline.seek(12));
  await page.evaluate(() => (window as any).__luxdmx.timeline.play(false));
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.bpm)).toBe(50);
  await page.evaluate(() => (window as any).__luxdmx.timeline.pause());
});

test('R33-8 a song cue fades in counts: stepped in its menu, said with the seconds it means, and the engine fades that long', async ({ page }) => {
  await barWithSong(page, 'Jive.wav', 8);
  const list = await cueAt(page, 2, { fadeBeats: 1, fade: 0.5 });
  const item = page.locator('.tlv button.it').last();
  await item.click({ button: 'right' });
  const menu = page.locator('.ctx');
  await expect(menu.getByRole('menuitem', { name: /^Fades in counts: 1 count \(0\.5 s\) here/ })).toBeVisible();
  for (let k = 0; k < 3; k++) await menu.getByRole('menuitem', { name: 'Fades in counts: bigger' }).click();
  await expect(menu.getByRole('menuitem', { name: /^Fades in counts: 8 counts \(4 s\) here/ })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /^Fades in: 8 counts \(4 s\) here/ })).toBeVisible();
  await page.keyboard.press('Escape');
  expect((await tl(page)).items.at(-1).do).toMatchObject({ fadeBeats: 8, fade: 4 });
  // at 60 BPM the same 8 counts are 8 s: the engine fades that long when the song gets there
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.timeline.bpm = 60; });
  await page.evaluate(() => (window as any).__luxdmx.timeline.seek(1.6));
  await page.evaluate(() => (window as any).__luxdmx.timeline.play(false));
  await expect.poll(() => page.evaluate((id) => (window as any).__luxdmx.engine.players.get(id)?.fadeOver, list), { timeout: 10000 }).toBe(8);
  await page.evaluate(() => (window as any).__luxdmx.timeline.pause());
});

// two fingers on the page (CDP touch): from `a` to `b` apart round x, y
async function pinch(c: CDPSession, x: number, y: number, a: number, b: number, dx = 0) {
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x - a / 2, y, id: 1 }, { x: x + a / 2, y, id: 2 }] });
  for (let k = 1; k <= 8; k++) {
    const d = a + ((b - a) * k) / 8, m = x + (dx * k) / 8;
    await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: m - d / 2, y, id: 1 }, { x: m + d / 2, y, id: 2 }] });
  }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test.describe('a phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
  test('R33-11 the Timeline by finger: Fit you can hit, pinch to zoom, two fingers pan, parts 44 px high, nudge in the held menu', async ({ page }) => {
    test.setTimeout(120_000);
    await barWithSong(page, 'Recital piece.wav', 120);
    const inner = () => page.locator('.tlv .inner').evaluate((e) => e.getBoundingClientRect().width);
    // Fit: at least 6 px a second (scrolls), not a pixel a second
    expect(await inner()).toBeGreaterThanOrEqual(120 * 6);
    const sec = page.locator('.tlv .sec').first();
    if (await sec.count()) expect((await sec.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const c = await page.context().newCDPSession(page);
    const lane = (await page.locator('.tlv .lane').first().boundingBox())!, tr = (await page.locator('.tlv .tracks').boundingBox())!;
    const tb = { x: tr.x, width: tr.width, y: lane.y, height: lane.height };
    const w0 = await inner();
    await pinch(c, tb.x + tb.width / 2, tb.y + tb.height / 2, 40, 160);
    await expect.poll(inner).toBeGreaterThan(w0 * 2.5);
    // two fingers moved along: the song pans
    const s0 = await page.locator('.tlv .tracks').evaluate((e) => e.scrollLeft);
    await pinch(c, tb.x + tb.width / 2, tb.y + tb.height / 2, 100, 100, -120);
    await expect.poll(() => page.locator('.tlv .tracks').evaluate((e) => e.scrollLeft)).toBeGreaterThan(s0 + 60);
    // a cue placed, held for its menu: the nudges are there for a finger
    await cueAt(page, 1);
    await page.locator('.tlv .transport').getByRole('button', { name: 'Fit' }).click();
    await page.locator('.tlv .tracks').evaluate((e) => { e.scrollLeft = 0; });
    await page.locator('.tlv button.it').last().scrollIntoViewIfNeeded();
    const ib = (await page.locator('.tlv button.it').last().boundingBox())!;
    // (a long press is the gesture itself: held, then let go)
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ib.x + 6, y: ib.y + ib.height / 2 }] });
    await page.waitForTimeout(800);
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('.ctx')).toBeVisible();
    const plus = page.locator('.ctx').getByRole('menuitem', { name: 'Nudge 10 ms: bigger' });
    expect((await plus.boundingBox())!.height).toBeGreaterThanOrEqual(32);
    await plus.tap();
    await expect.poll(async () => (await tl(page)).items.at(-1).at).toBe(1.01);
  });
});

test.describe('the plan by finger', () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true });
  test('R33-13 a small machine is hit 20 px beside its symbol (a 44 px area), the drawing unchanged', async ({ page }) => {
    await openConnected(page);
    await startTemplate(page, 'Bar');
    const fx = page.locator('.stage-wrap .fx[data-name="Bubbles"]').first();
    await expect(fx).toBeVisible();
    const b = (await fx.boundingBox())!;
    expect(b.width).toBeLessThan(44);                          // (the symbol as it was drawn)
    const hit = page.locator('.stage-wrap rect.hit[data-hit="Bubbles"]').first();
    const h = (await hit.boundingBox())!;
    expect(h.width).toBeGreaterThanOrEqual(43); expect(h.height).toBeGreaterThanOrEqual(43);
    // a tap beside the symbol, inside the area: Bubbles is picked
    const x = b.x + b.width / 2, y = b.y + b.height / 2 - Math.min(19, h.height / 2 - 2);
    const under = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e?.getAttribute('data-hit') ?? e?.closest('.fx')?.getAttribute('data-name') ?? null; }, [x, y]);
    expect(under).toBe('Bubbles');
    await page.touchscreen.tap(x, y);
    await expect.poll(() => page.evaluate(() => { const a = (window as any).__luxdmx; return a.selected.map((id: string) => a.show.fixtures.find((f: any) => f.id === id)?.name); })).toEqual(['Bubbles']);
  });
});

test.describe('a phone held sideways', () => {
  test.use({ viewport: { width: 812, height: 375 }, hasTouch: true, isMobile: true });
  test('R33-13 Program shows the whole plan: every light inside the window', async ({ page }) => {
    await openConnected(page);
    await startTemplate(page, 'Bar');
    await expect(page.locator('.stage-wrap .fx').first()).toBeVisible();
    const out = await page.evaluate(() => [...document.querySelectorAll('.stage-wrap .fx')].map((e) => { const r = e.getBoundingClientRect(); return { n: e.getAttribute('data-name'), r: [r.left, r.top, r.right, r.bottom] }; })
      .filter((x) => x.r[0] < -1 || x.r[2] > innerWidth + 1 || x.r[1] < -1 || x.r[3] > innerHeight + 1).map((x) => x.n));
    expect(out).toEqual([]);
    const svg = (await page.locator('.stage-wrap svg[aria-label="Stage"]').first().boundingBox())!;
    expect(svg.height).toBeGreaterThan(150);
  });
});

// A regression from the tempo per part: Shift stepped back to the bar line first (beat 1 went to 4, not 5)
test('R33-7 the arrows on a show timeline without a song: a beat, Shift a bar from where it is, half a second outside the song', async ({ page }) => {
  await openConnected(page);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.show.timeline = { duration: 240, bpm: 120, tail: 10, items: [] };   // (the show's own timeline: no song file)
    a.checkpoint();
  });
  await page.locator('.top .modes').getByRole('tab', { name: 'Timeline' }).click();
  await page.locator('.tlv .chips button').first().click();
  const clip = page.locator('.tlv .it').first();
  await expect(clip).toBeVisible();
  const at = () => page.evaluate(() => (window as any).__luxdmx.show.timeline.items[0].at);
  await page.evaluate(() => { (window as any).__luxdmx.show.timeline.items[0].at = 0; });
  await clip.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(at).toBeCloseTo(0.5, 3);                 // a beat at 120 BPM
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(at).toBeCloseTo(2.5, 3);                 // beat 1 to beat 5: a bar from where it is
  await page.keyboard.press('Shift+ArrowLeft');
  await expect.poll(at).toBeCloseTo(0.5, 3);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(at).toBeCloseTo(0, 3);
  // after the song's end there's no beat: half a second, Shift too
  await page.evaluate(() => { (window as any).__luxdmx.show.timeline.items[0].at = 241; });
  await clip.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(at).toBeCloseTo(241.5, 3);
  await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(at).toBeCloseTo(242, 3);
});
