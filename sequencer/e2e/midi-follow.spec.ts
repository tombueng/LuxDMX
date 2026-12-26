// A touring band's backing tracks from Ableton driving the set (review 40), with a fake Web MIDI
// input and the wire on the fake box: with the clock followed the song goes where the DAW's ticks
// say, at the DAW's tempo, not on its own clock (R40-1); a Song Position past the song's end plus
// Continue is the next song of the set, never song 1 from the top (R40-2); Song Select (raw bytes
// F3 nn) and Program Change (switched on in Live's MIDI menu) pick the song, and Start plays that
// one (R40-3). Each song's cues put channel 1 at their own value, so the wire says which song and
// which cue it is. (The app talks to the box over its web socket: Art-Net and sACN are the box's
// side and the same for all of this.)
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, test, expect } from './helpers';

const bytes = (page: Page, b: number[]) => page.evaluate((b) => (window as any).__midiIn.onmidimessage({ data: new Uint8Array(b), timeStamp: performance.now() }), b);
const P = (page: Page) => page.evaluate(() => { const a = (window as any).__luxdmx; return { song: a.show.timeline?.name, pos: a.timeline.position, clock: a.timeline.clock, playing: a.timeline.playing, follow: a.timeline.follow }; });

test.beforeEach(async ({ page }) => {
  await resetFake();
  await page.addInitScript(() => {
    const input: any = { name: 'Fake DAW', onmidimessage: null };
    (window as any).__midiIn = input;
    (navigator as any).requestMIDIAccess = async () => ((window as any).__midiAccess ??= { inputs: new Map([['in1', input]]), outputs: new Map(), onstatechange: null });
    localStorage.setItem('luxdmx.seq.midiClock', JSON.stringify({ v: 1, data: true }));
  });
});

// Three 60 s songs at 120 BPM (30 bars each). Song k's cues: at 0 s channel 1 = 10k, at 2 s 10k+1,
// at 4 s 10k+2 (k = 1, 2, 3).
async function band(page: Page) {
  await openConnected(page);
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx;
    const { Builder } = await import(/* @vite-ignore */ `${location.origin}/src/content/templates.ts`);
    const b = new Builder('Tour');
    const ids = b.add('gen-dimmer', 1, 'D', 0.5);
    const l = b.list('Songs');
    for (const k of [1, 2, 3]) for (const j of [0, 1, 2]) b.cue(l, `S${k}.${j}`, [[ids, { intensity: (10 * k + j) / 255 }]], { fade: 0 });
    const s = b.done();
    const song = (k: number) => ({ name: ['One', 'Two', 'Three'][k - 1], duration: 60, bpm: 120, offset: 0,
      items: [0, 1, 2].map((j) => ({ id: `s${k}${j}`, at: 2 * j, lane: `list:${l.id}`, do: { do: 'goto', list: l.id, cue: l.cues[(k - 1) * 3 + j].id } })) });
    s.timeline = song(1);
    s.setlist = { before: [], after: [song(2), song(3)] };
    await a.startShow(s);
    (window as any).__ui.stage3d = false;
  });
  // MIDI on (the Live page's MIDI button asks the browser)
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: /^MIDI/ }).click();
  await expect(page.getByRole('menuitem', { name: /follow the MIDI clock/i })).toBeVisible();
  await page.keyboard.press('Escape');
}
// a clock at `bpm` from now: Start (or not), then ticks with exact times, caught up every 5 ms
async function clock(page: Page, bpm: number, start = true) {
  await page.evaluate(([bpm, start]) => {
    const inp = (window as any).__midiIn, g = 60000 / (bpm as number) / 24, t0 = performance.now();
    let i = 0;
    if (start) inp.onmidimessage({ data: new Uint8Array([0xfa]), timeStamp: t0 });
    (window as any).__ticks = () => i;
    clearInterval((window as any).__ticker);
    (window as any).__ticker = setInterval(() => { while (t0 + (i + 1) * g <= performance.now()) inp.onmidimessage({ data: new Uint8Array([0xf8]), timeStamp: t0 + ++i * g }); }, 5);
  }, [bpm, start] as const);
}
const stopClock = (page: Page) => page.evaluate(() => clearInterval((window as any).__ticker));

test('R40-1 the DAW at twice the song\'s tempo: the song goes where its ticks say, the cues with it; Live says it follows the clock', async ({ page }) => {
  await band(page);
  await clock(page, 240);
  await expect.poll(() => P(page).then((p) => p.playing)).toBe(true);
  // the cue at 4 s of the song is beat 8: at 240 BPM that's 2 s of the DAW (on its own clock it was 4 s)
  await expect.poll(async () => (await channels(0, 1))[0], { timeout: 10000 }).toBe(12);
  // where the song is against where the DAW is: the same beat, within a couple of ticks
  const { ticks, clock: c } = await page.evaluate(() => ({ ticks: (window as any).__ticks(), clock: (window as any).__luxdmx.timeline.now() }));
  expect(Math.abs(c * 2 - ticks / 24)).toBeLessThan(0.25);
  await expect(page.locator('.live .chip.clockf')).toContainText('Following the clock');
  // the DAW stops: the song pauses, the chip goes
  await stopClock(page);
  await bytes(page, [0xfc]);
  await expect.poll(() => P(page).then((p) => p.playing)).toBe(false);
  await expect(page.locator('.live .chip.clockf')).toHaveCount(0);
});

test('R40-2 one arrangement with the whole set: Song Position at bar 33 + Continue plays song Two from bar 3, never One from the top', async ({ page }) => {
  await band(page);
  // bar 33 = 128 beats = 512 sixteenths: One is 120 beats long, so Two's beat 8 (4 s in)
  await bytes(page, [0xf2, 512 & 0x7f, 512 >> 7]);
  await expect.poll(() => P(page).then((p) => p.song)).toBe('Two');
  await expect(page.locator('.live .chip.set')).toContainText('2/3');
  await clock(page, 120, false);
  await bytes(page, [0xfb]);
  await expect.poll(() => P(page).then((p) => p.playing)).toBe(true);
  // Two's cue at 4 s (22) on the wire, not One's first (10)
  await expect.poll(async () => (await channels(0, 1))[0], { timeout: 8000 }).toBe(22);
  const p = await P(page);
  expect(p.song).toBe('Two');
  expect(p.pos).toBeGreaterThan(3.9);
  await stopClock(page);
  await bytes(page, [0xfc]);
});

test('R40-3 Song Select picks the song (said, the set chip shows it) and Start plays its lights; Program Change only when switched on', async ({ page }) => {
  await band(page);
  // Song Select 2: the third song
  await bytes(page, [0xf3, 2]);
  await expect(page.locator('.toast', { hasText: 'Song Select 3: Three is up' })).toBeVisible();
  await expect(page.locator('.live .chip.set')).toContainText('3/3');
  await expect.poll(async () => (await channels(0, 1))[0], { timeout: 5000 }).toBe(30);      // its first look
  await clock(page, 120);
  await expect.poll(() => P(page).then((p) => p.playing && p.song === 'Three')).toBe(true);
  await expect.poll(async () => (await channels(0, 1))[0], { timeout: 8000 }).toBe(31);      // its cue at 2 s
  await stopClock(page);
  await bytes(page, [0xfc]);
  // a Program Change does nothing to the song until it's switched on
  await bytes(page, [0xc0, 0]);
  await expect.poll(() => P(page).then((p) => p.song)).toBe('Three');
  await page.locator('.live').getByRole('button', { name: /^MIDI/ }).click();
  await page.getByRole('menuitem', { name: /Program Change picks the song/ }).click();
  await expect(page.locator('.toast', { hasText: 'Program Change picks the song now' })).toBeVisible();
  await bytes(page, [0xc0, 0]);
  await expect.poll(() => P(page).then((p) => p.song)).toBe('One');
  await expect(page.locator('.live .chip.set')).toContainText('1/3');
});
