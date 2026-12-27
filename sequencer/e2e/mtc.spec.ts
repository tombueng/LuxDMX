// MIDI timecode (R40-4): the playback rig sends MTC through a fake Web MIDI input (quarter frames
// F1 nn at 25 fps, a full frame as SysEx), the set starts at 01:00:00:00 (typed in Live's MIDI menu),
// and the wire on the fake box says which song and cue the stage is on. Each song's cues put channel
// 1 at their own value: song k at 0 s 10k, at 4 s 10k+1, at 8 s 10k+2.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, test, expect } from './helpers';

const A = (page: Page) => page.evaluate.bind(page);
const P = (page: Page) => A(page)(() => { const a = (window as any).__luxdmx; return { song: a.show.timeline?.name, clock: a.timeline.clock as number, playing: a.timeline.playing as boolean, tc: a.tc.state as string }; });
const ch1 = async () => (await channels(0, 1))[0];

test.beforeEach(async ({ page }) => {
  await resetFake();
  await page.addInitScript(() => {
    const input: any = { name: 'Fake rig', onmidimessage: null };
    (window as any).__midiIn = input;
    (navigator as any).requestMIDIAccess = async () => ((window as any).__midiAccess ??= { inputs: new Map([['in1', input]]), outputs: new Map(), onstatechange: null });
  });
});

// three 60 s songs in a set
async function band(page: Page) {
  await openConnected(page);
  await A(page)(async () => {
    const a = (window as any).__luxdmx;
    const { Builder } = await import(/* @vite-ignore */ `${location.origin}/src/content/templates.ts`);
    const b = new Builder('Tour');
    const ids = b.add('gen-dimmer', 1, 'D', 0.5);
    const l = b.list('Songs');
    for (const k of [1, 2, 3]) for (const j of [0, 1, 2]) b.cue(l, `S${k}.${j}`, [[ids, { intensity: (10 * k + j) / 255 }]], { fade: 0 });
    const s = b.done();
    const song = (k: number) => ({ name: ['One', 'Two', 'Three'][k - 1], duration: 60, bpm: 120, offset: 0,
      items: [0, 1, 2].map((j) => ({ id: `s${k}${j}`, at: 4 * j, lane: `list:${l.id}`, do: { do: 'goto', list: l.id, cue: l.cues[(k - 1) * 3 + j].id } })) });
    s.timeline = song(1);
    s.setlist = { before: [], after: [song(2), song(3)] };
    await a.startShow(s);
    (window as any).__ui.stage3d = false;
  });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  // MIDI on, Follow MIDI timecode, the set's start typed
  const midi = page.locator('.live').getByRole('button', { name: /^MIDI/ });
  await midi.click();
  await page.getByRole('menuitem', { name: /Follow MIDI timecode/ }).click();
  await expect.poll(() => A(page)(() => JSON.parse(localStorage.getItem('luxdmx.seq.midiTc') ?? 'null')?.data)).toBe(true);
  await midi.click();
  await page.getByRole('menuitem', { name: /Timecode start of the set/ }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox').fill('01:00:00:00');
  await dlg.getByRole('button', { name: 'Set' }).click();
  await expect.poll(() => A(page)(() => (window as any).__luxdmx.show.setlist.tc)).toBe('01:00:00:00');
}
// quarter frames at 25 fps from `sec` seconds of timecode on (a quarter frame every 10 ms, sent with
// exact times, caught up every 5 ms), until stopTc
async function tc(page: Page, sec: number) {
  await A(page)((sec) => {
    const inp = (window as any).__midiIn, t0 = performance.now();
    let i = 0, frame = Math.round(sec * 25); frame -= frame % 2;
    const piece = (k: number) => {
      const t = frame / 25, h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = Math.floor(t) % 60, f = frame % 25;
      const n = [f & 15, f >> 4, s & 15, s >> 4, m & 15, m >> 4, h & 15, (h >> 4) | (1 << 1)];
      return (k << 4) | n[k];
    };
    clearInterval((window as any).__tc);
    (window as any).__tc = setInterval(() => {
      while (t0 + (i + 1) * 10 <= performance.now()) {
        const k = i % 8;
        inp.onmidimessage({ data: new Uint8Array([0xf1, piece(k)]), timeStamp: t0 + ++i * 10 });
        if (k === 7) frame += 2;
      }
    }, 5);
  }, sec);
}
const stopTc = (page: Page) => A(page)(() => clearInterval((window as any).__tc));

test('running timecode plays the song from where it says: 01:00:03 is One 3 s in, its cue at 4 s on the wire on time; the chip shows the timecode', async ({ page }) => {
  await band(page);
  await tc(page, 3600 + 3);
  await expect.poll(() => P(page).then((p) => p.playing), { timeout: 5000 }).toBe(true);
  await expect.poll(ch1, { timeout: 5000 }).toBe(11);
  const p = await P(page);
  expect(p.clock).toBeGreaterThan(3.9);
  expect(p.clock).toBeLessThan(5.5);
  await expect(page.locator('.live .chip.tcf')).toContainText(/TC 01:00:0\d:\d\d/);
  await expect(page.locator('.live .chip.clockf:not(.tcf)')).toHaveCount(0);
  // the rig jumps on to 01:01:05 (song Two, 5 s in): that song is up and plays from there, its 4 s cue on the wire
  await tc(page, 3600 + 65);
  await expect.poll(() => P(page).then((p) => p.song), { timeout: 5000 }).toBe('Two');
  await expect.poll(ch1, { timeout: 5000 }).toBe(21);
  await stopTc(page);
});

test('a gap: freewheel, then stopped where it was, said on the chip; a full frame while it stands puts the stage there; the timecode back plays on', async ({ page }) => {
  await band(page);
  await tc(page, 3600 + 6);
  await expect.poll(ch1, { timeout: 5000 }).toBe(12);
  await stopTc(page);
  await expect(page.locator('.live .chip.tcf')).toContainText('stopped', { timeout: 5000 });
  const p = await P(page);
  expect(p.playing).toBe(false);
  expect(p.clock).toBeGreaterThan(8);                               // (it ran on by itself for a second first)
  // a full frame (the rig located while it stands): song Three 5 s in, standing
  await A(page)(() => (window as any).__midiIn.onmidimessage({ data: new Uint8Array([0xf0, 0x7f, 0x7f, 0x01, 0x01, 0x01 | (1 << 5), 2, 5, 0, 0xf7]), timeStamp: performance.now() }));
  await expect.poll(() => P(page).then((p) => p.song)).toBe('Three');
  await expect.poll(ch1).toBe(31);
  expect((await P(page)).playing).toBe(false);
  // the rig plays from there
  await tc(page, 3600 + 125);
  await expect.poll(() => P(page).then((p) => p.playing), { timeout: 5000 }).toBe(true);
  await expect(page.locator('.live .chip.tcf')).not.toContainText('stopped');
  await stopTc(page);
});
