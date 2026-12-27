// Hold this part (R40-7): a touring band vamps, the lighting tech holds the part from Live (the
// Hold part tile, its key `=`, a learned MIDI pad, the phone remote). On the song's own clock the part
// goes round on the bar until it's let go, then on into the next part on the next bar line; following
// a DAW's MIDI clock the lights hold their look while the DAW plays on, and go back to the song on
// the bar. The song's cues put channel 1 at their own value, so the wire (the fake box's frame
// history) says which part the stage is in. (Pyro in a held part: pyro.spec.ts, on the fake fleet.)
import type { Browser, Page } from '@playwright/test';
import { FAKE, openConnected, resetFake, channels, history, test, expect } from './helpers';

const A = (page: Page) => page.evaluate.bind(page);
const P = (page: Page) => A(page)(() => { const t = (window as any).__luxdmx.timeline; return { clock: t.clock as number, playing: t.playing as boolean, hold: t.hold, wraps: t.holdWraps as number, pending: t.pending, relocking: t.relocking as boolean }; });
const bytes = (page: Page, b: number[]) => A(page)((b) => (window as any).__midiIn.onmidimessage({ data: new Uint8Array(b), timeStamp: performance.now() }), b);
const ch1 = async () => (await channels(0, 1))[0];

test.beforeEach(async ({ page }) => {
  await resetFake();
  await page.addInitScript(() => {
    const input: any = { name: 'Fake pedal', onmidimessage: null };
    (window as any).__midiIn = input;
    (navigator as any).requestMIDIAccess = async () => ((window as any).__midiAccess ??= { inputs: new Map([['in1', input]]), outputs: new Map(), onstatechange: null });
  });
});

// 40 s at 240 BPM (a bar is a second): Intro 0, Verse 4, Chorus 8, Outro 12. Cues: 0 s ch1 10,
// 4 s 20, 6 s 21 (mid-verse), 8 s 30 (the chorus), 12 s 40.
async function band(page: Page) {
  await openConnected(page);
  await A(page)(async () => {
    const a = (window as any).__luxdmx;
    const { Builder } = await import(/* @vite-ignore */ `${location.origin}/src/content/templates.ts`);
    const b = new Builder('Vamp');
    const ids = b.add('gen-dimmer', 1, 'D', 0.5);
    const l = b.list('Song');
    const at = [[0, 10], [4, 20], [6, 21], [8, 30], [12, 40]];
    for (const [, v] of at) b.cue(l, `V${v}`, [[ids, { intensity: v / 255 }]], { fade: 0 });
    const s = b.done();
    s.timeline = { name: 'Vamp', duration: 40, bpm: 240, offset: 0,
      sections: [{ name: 'Intro', at: 0 }, { name: 'Verse', at: 4 }, { name: 'Chorus', at: 8 }, { name: 'Outro', at: 12 }],
      items: at.map(([t], j) => ({ id: `g${j}`, at: t, lane: `list:${l.id}`, do: { do: 'goto', list: l.id, cue: l.cues[j].id } })) };
    await a.startShow(s);
    (window as any).__ui.stage3d = false;
  });
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await expect(page.locator('.live [data-widget="song-hold"]')).toBeVisible();
}

test('the Hold part tile in the verse: it goes round on the bar and the chorus never comes; the key = lets go and the chorus comes on the next bar line', async ({ page }) => {
  await band(page);
  const hold = page.locator('.live [data-widget="song-hold"]');
  await expect(hold).toContainText('Hold part');
  await page.locator('.live [data-widget="song-play"]').click();
  await expect.poll(ch1, { timeout: 10000 }).toBe(20);              // the verse
  await hold.click();
  await expect(page.locator('.live .chip.held')).toContainText('Holding Verse');
  await expect(hold).toContainText('Holding');
  const heldAt = Date.now();
  // round twice: back to the verse's start each time (21 then 20 again on the wire), never the chorus
  await expect.poll(() => P(page).then((p) => p.wraps), { timeout: 15000 }).toBeGreaterThanOrEqual(2);
  const h = (await history(0, 1)).filter(([t]) => t >= heldAt);
  expect(h.some(([, v]) => v === 30)).toBe(false);
  const seq = h.map(([, v]) => v).filter((v, i, a) => i === 0 || v !== a[i - 1]);
  expect(seq.join(',')).toMatch(/21,20,21,20|20,21,20,21/);
  // let go with its key mid-verse: the jump waits for the next bar line (a second at most)
  await expect.poll(() => P(page).then((p) => p.clock > 4.2 && p.clock < 6.5), { timeout: 10000 }).toBe(true);
  await page.locator('.live').focus().catch(() => {});
  await page.keyboard.press('=');
  const r = await P(page);
  expect(r.hold).toBeNull();
  expect(r.pending?.to?.name).toBe('Chorus');
  const letGo = Date.now();
  await expect.poll(ch1, { timeout: 5000 }).toBe(30);
  const came = (await history(0, 1)).find(([t, v]) => t >= letGo && v === 30)![0];
  expect(came - letGo).toBeLessThan(1400);                         // on the bar, not at the part's end (up to 2.5 s off)
  await expect(page.locator('.live .chip.held')).toHaveCount(0);
  await A(page)(() => (window as any).__luxdmx.timeline.pause());
});

test('a learned MIDI pad holds and lets go; following the DAW\'s clock it\'s the lights only: the look stays while the DAW plays on, back to the song on the bar', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('luxdmx.seq.midiClock', JSON.stringify({ v: 1, data: true })));
  await band(page);
  // the pad: note 60 learned on the Hold part button (what Learn writes)
  await A(page)(() => {
    const a = (window as any).__luxdmx;
    a.ownPages();
    const w = a.show.pages[0].widgets.find((x: any) => x.type === 'song' && x.do === 'hold');
    w.midi = { kind: 'note', ch: 1, num: 60, dev: 'Fake pedal' };
    a.markDirty(0);
  });
  await page.locator('.live').getByRole('button', { name: /^MIDI/ }).click();
  await page.keyboard.press('Escape');
  // the DAW's clock at the song's tempo, Start and ticks with exact times
  await A(page)(() => {
    const inp = (window as any).__midiIn, g = 60000 / 240 / 24, t0 = performance.now();
    let i = 0;
    inp.onmidimessage({ data: new Uint8Array([0xfa]), timeStamp: t0 });
    (window as any).__ticker = setInterval(() => { while (t0 + (i + 1) * g <= performance.now()) inp.onmidimessage({ data: new Uint8Array([0xf8]), timeStamp: t0 + ++i * g }); }, 5);
  });
  await expect.poll(ch1, { timeout: 10000 }).toBe(20);
  await bytes(page, [0x90, 60, 100]); await bytes(page, [0x80, 60, 0]);
  await expect.poll(() => P(page).then((p) => p.hold?.light)).toBe(true);
  await expect(page.locator('.live .chip.held')).toContainText('lights');
  const heldAt = Date.now();
  // the DAW plays on past the mid-verse cue and into the chorus: the wire keeps the verse's look
  await expect.poll(() => P(page).then((p) => p.clock), { timeout: 10000 }).toBeGreaterThan(9.5);
  expect((await history(0, 1)).filter(([t]) => t >= heldAt).every(([, v]) => v === 20)).toBe(true);
  // the pad again: on the next bar line the stage is where the song is (the chorus, 30)
  await bytes(page, [0x90, 60, 100]); await bytes(page, [0x80, 60, 0]);
  const let0 = Date.now();
  expect((await P(page)).hold).toBeNull();
  await expect.poll(ch1, { timeout: 3000 }).toBe(30);
  const came = (await history(0, 1)).find(([t, v]) => t >= let0 && v === 30)![0];
  expect(came - let0).toBeLessThan(1400);                         // (on the bar line: a bar is a second)
  await A(page)(() => { clearInterval((window as any).__ticker); (window as any).__midiIn.onmidimessage({ data: new Uint8Array([0xfc]), timeStamp: performance.now() }); });
});

async function phoneFor(browser: Browser, code: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const phone = await ctx.newPage();
  await phone.goto(`http://${FAKE}/remote#k=${code}`);
  return phone;
}

test('the phone remote has Hold part: a tap holds the part, another lets go', async ({ page, browser }) => {
  await band(page);
  await page.locator('.live').getByRole('button', { name: 'Phone as a remote' }).click();
  const dlg = page.getByRole('dialog', { name: 'Phone as a remote' });
  await dlg.getByRole('button', { name: 'Switch the phone remote on' }).click();
  const code = (await dlg.locator('.code').textContent())!.trim();
  await page.keyboard.press('Escape');
  const phone = await phoneFor(browser, code);
  const t = phone.locator('#grid .tile', { hasText: 'Hold part' }).first();
  await expect(t).toBeVisible({ timeout: 10000 });
  await page.locator('.live [data-widget="song-play"]').click();
  await expect.poll(ch1, { timeout: 10000 }).toBe(20);
  await t.click();
  await expect.poll(() => P(page).then((p) => p.hold?.name)).toBe('Verse');
  await t.click();
  await expect.poll(() => P(page).then((p) => p.hold)).toBeNull();
  await A(page)(() => (window as any).__luxdmx.timeline.pause());
  await phone.context().close();
});
