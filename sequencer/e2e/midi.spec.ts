// MIDI controllers on the live page, with a fake Web MIDI input (the browser's own MIDI layer can't
// be driven from a test): learn a pad for a scene and a knob for the grand master, then play.
import type { Page } from '@playwright/test';
import { openConnected, resetFake, channels, test, expect, startTemplate } from './helpers';

const send = (page: Page, bytes: number[]) => page.evaluate((b) => (window as any).__midiIn.onmidimessage({ data: new Uint8Array(b) }), bytes);

test.beforeEach(async ({ page }) => {
  await resetFake();
  await page.addInitScript(() => {
    const input: any = { name: 'Fake pad', onmidimessage: null };
    (window as any).__midiIn = input;
    // one access object, kept so a test can unplug the pad
    (navigator as any).requestMIDIAccess = async () => ((window as any).__midiAccess ??= { inputs: new Map([['in1', input]]), onstatechange: null });
  });
});

test('learn a pad and a knob, then play with them', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Cinema');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });

  // pad 36 -> the "Walk-in" scene
  await page.locator('.live [data-widget="cue-l1c1"]').click();
  await ed.getByRole('button', { name: 'Learn' }).click();
  await expect(ed).toContainText('move a knob or hit a pad');
  await send(page, [0x90, 36, 100]);
  await expect(ed).toContainText('Note 36 · ch 1');
  // knob CC 7 on channel 2 -> grand master
  await page.locator('.live .tile.fader', { hasText: 'Grand master' }).click();
  await ed.getByRole('button', { name: 'Learn' }).click();
  await send(page, [0xb1, 7, 127]);
  await expect(ed).toContainText('CC 7 · ch 2');
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('button', { name: 'MIDI · Fake pad' })).toBeVisible();

  // play: the pad starts the scene (house lights full at 1-4), the knob halves everything
  await send(page, [0x90, 36, 100]);
  await send(page, [0x80, 36, 0]);
  await expect(page.locator('.live [data-widget="cue-l1c1"]')).toHaveClass(/\bon\b/);
  await expect.poll(() => channels(0, 4), { timeout: 5000 }).toEqual([255, 255, 255, 255]);
  await send(page, [0xb1, 7, 64]);
  await expect.poll(() => channels(0, 1)).toEqual([129]);
  await expect(page.locator('.live .tile.fader', { hasText: 'Grand master' }).locator('b')).toHaveText('50%');
});

test('a pad held while its button is removed still lets go', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.live [data-widget^="flash-"]').first().click();                 // flash the PARs
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  await ed.getByRole('button', { name: 'Learn' }).click();
  await send(page, [0x90, 40, 100]);
  await expect(ed).toContainText('Note 40');
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  await send(page, [0x90, 40, 100]);                                                      // hold the pad
  await expect.poll(() => channels(0, 3)).toEqual([255, 255, 255]);
  // remove the button while the pad is still down
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('.live [data-widget^="flash-"]').first().click();
  await ed.getByRole('button', { name: 'Remove' }).click();
  await send(page, [0x80, 40, 0]);                                                        // let go
  await expect.poll(() => channels(0, 3)).toEqual([0, 0, 0]);
});

test('unplugging the controller while a pad is held lets go of it', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  await page.locator('.live .tile.group').first().click();                      // the PARs flash
  await ed.getByRole('button', { name: 'Learn' }).click();
  await send(page, [0x90, 40, 100]);
  await expect(ed).toContainText('Note 40');
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  await send(page, [0x90, 40, 100]);                                              // held
  await expect.poll(async () => Math.max(...(await channels(0, 24)))).toBeGreaterThan(0);
  await page.evaluate(() => { const a = (window as any).__midiAccess; a.inputs.delete('in1'); a.onstatechange?.(); });
  await expect.poll(async () => Math.max(...(await channels(0, 24))), { timeout: 3000 }).toBe(0);
});

test('the console faders learn MIDI controls, and they work in every view', async ({ page }) => {
  await openConnected(page);
  const { patch } = await import('./helpers');
  await patch(page, 'gen-drgb', 2, 0, 'PAR');                           // 1 at 1, 2 at 5
  await page.getByRole('tab', { name: 'Console' }).click();
  const con = page.locator('.console');
  await con.getByRole('button', { name: 'MIDI', exact: true }).click();
  // CC 8 on channel 1 -> PAR 1's level
  await con.getByRole('button', { name: 'MIDI for PAR 1' }).click();
  await expect(con.getByRole('button', { name: 'MIDI for PAR 1' })).toHaveText('…');
  await send(page, [0xb0, 8, 0]);
  await expect(con.getByRole('button', { name: 'MIDI for PAR 1' })).toHaveText('CC8');
  await send(page, [0xb0, 8, 127]);
  await expect.poll(async () => (await channels(0, 8))[0]).toBe(255);
  // CC 7 -> the grand master, then from Program (another view) both still move
  await con.getByRole('button', { name: 'MIDI for the grand master' }).click();
  await send(page, [0xb0, 7, 127]);
  await expect(con.getByRole('button', { name: 'MIDI for the grand master' })).toHaveText('CC7');
  await page.getByRole('tab', { name: 'Program' }).click();
  await send(page, [0xb0, 7, 64]);
  await expect.poll(async () => (await channels(0, 8))[0]).toBe(129);                  // (64 of 127: just over half)
  await send(page, [0xb0, 8, 0]);
  await expect.poll(async () => (await channels(0, 8))[0]).toBe(0);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.consoleMidi.map((b: any) => [b.to.split(':')[0], b.midi.num]))).toEqual([['light', 8], ['grand', 7]]);
  // the controller unplugged and back (or its bank changed): a fader far from the grand master
  // doesn't jump it; once it passes where the master is, it moves it again
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.midiIn.releaseAll(); a.grandMaster = 0.5; });
  await send(page, [0xb0, 7, 127]);
  await send(page, [0xb0, 7, 90]);
  expect(await page.evaluate(() => (window as any).__luxdmx.grandMaster)).toBe(0.5);
  await send(page, [0xb0, 7, 50]);                                      // (crossed it)
  expect(await page.evaluate(() => (window as any).__luxdmx.grandMaster)).toBeCloseTo(50 / 127, 3);
  await send(page, [0xb0, 7, 127]);
  // a pad on PAR 2's level is a flash: full while held, back when let go
  await page.getByRole('tab', { name: 'Console' }).click();
  await con.getByRole('button', { name: 'MIDI for PAR 2' }).click();
  await send(page, [0x90, 40, 100]);
  await expect(con.getByRole('button', { name: 'MIDI for PAR 2' })).toHaveText('N40');
  await send(page, [0x80, 40, 0]);
  await expect.poll(async () => (await channels(0, 8))[4]).toBe(0);
  await send(page, [0x90, 40, 100]);
  await expect.poll(async () => (await channels(0, 8))[4]).toBe(255);
  await send(page, [0x80, 40, 0]);
  await expect.poll(async () => (await channels(0, 8))[4]).toBe(0);
  // a control a live page's button had: learning it for the console says so
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.pages.push({ id: 'pg-m', name: 'Mine', widgets: [{ id: 'w-m', type: 'special', do: 'blackout', label: 'Kill it', midi: { kind: 'cc', ch: 1, num: 9 } }] }); });
  await page.getByRole('tab', { name: 'Console' }).click();
  await con.getByRole('button', { name: 'MIDI for PAR 2' }).click();            // (it had the pad: let go of it first)
  await expect(con.getByRole('button', { name: 'MIDI for PAR 2' })).toHaveText('Learn');
  await con.getByRole('button', { name: 'MIDI for PAR 2' }).click();
  await send(page, [0xb0, 9, 64]);
  await expect(page.locator('.toast')).toContainText("It was on Kill it on a live page: that one doesn't answer it any more");
  // and it really doesn't: the control pushed all the way, let go, no Blackout
  await send(page, [0xb0, 9, 127]); await send(page, [0xb0, 9, 0]);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(false);
  // its button again lets go of the control
  await page.getByRole('tab', { name: 'Console' }).click();
  await con.getByRole('button', { name: 'MIDI for PAR 1' }).click();
  await expect(con.getByRole('button', { name: 'MIDI for PAR 1' })).toHaveText('Learn');
});

test('the page learned in one go: pad after pad, a knob turned on and on only counts once; the pads light up', async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).__midiSent = [];
    const out = (name: string) => ({ name, state: 'connected', send: (b: number[]) => (window as any).__midiSent.push([name, ...b]) });
    const req = (navigator as any).requestMIDIAccess;
    (navigator as any).requestMIDIAccess = async () => Object.assign(await req(), { outputs: new Map([['o1', out('Fake pad')], ['o2', out('Some synth')]]) });
  });
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Cinema');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: /^MIDI/ }).click();
  await page.getByRole('menuitem', { name: /Learn this page/ }).click();
  const walk = page.getByRole('region', { name: 'Learn the page' });
  await expect(walk).toContainText('1 of ');
  const ws = await page.evaluate(() => { const a = (window as any).__luxdmx; return a.pages[0].widgets.filter((w: any) => w.type !== 'label' && w.type !== 'cuelist').map((w: any) => [w.id, w.type]); });
  await walk.getByRole('checkbox', { name: 'Light the pads' }).check();
  for (const [i, [id, type]] of ws.entries()) {
    await expect(walk).toContainText(`${i + 1} of ${ws.length}`);
    await expect(page.locator(`.live .grid [data-widget="${id}"]`)).toHaveClass(/selected/);
    if (type === 'fader') {
      await send(page, [0x90, 99, 100]);                     // a pad: not for a fader
      await expect(walk).toContainText('wants a fader or a knob');
      // (turned for real: a knob brushed isn't learned, R45-5; it goes on sending after, that counts once)
      await send(page, [0xb0, 20 + i, 10]);
      await expect(walk).toContainText('Turn it a good bit');
      for (const v of [30, 50, 52, 54]) await send(page, [0xb0, 20 + i, v]);
    } else { await send(page, [0x90, 20 + i, 100]); await send(page, [0x80, 20 + i, 0]); await send(page, [0x90, 20 + i, 100]); }
  }
  await expect(walk).toHaveCount(0);
  await expect(page.locator('.toast')).toContainText(`${ws.length} of ${ws.length} on Fake pad now`);
  const nums = await page.evaluate(() => (window as any).__luxdmx.show.pages[0].widgets.filter((w: any) => w.midi).map((w: any) => w.midi.num));
  expect(nums).toEqual(ws.map((_: unknown, i: number) => 20 + i));
  // a scene played: its pad lights up, only on the controller
  const cue = ws.findIndex(([id]: string[]) => id === 'cue-l1c1');
  await page.evaluate(() => { (window as any).__midiSent.length = 0; });
  await send(page, [0x90, 20 + cue, 100]); await send(page, [0x80, 20 + cue, 0]);
  await expect.poll(() => page.evaluate(() => (window as any).__midiSent)).toContainEqual(['Fake pad', 0x90, 20 + cue, 127]);
  expect(await page.evaluate(() => (window as any).__midiSent.filter((b: any) => b[0] !== 'Fake pad').length)).toBe(0);
  // one Undo takes all of it back
  await page.evaluate(() => (window as any).__luxdmx.undo());
  expect(await page.evaluate(() => (window as any).__luxdmx.pages[0].widgets.filter((w: any) => w.midi).length)).toBe(0);
});

// A keyboard player with a pad and the stage piano on one computer: a pad learned from the pad
// doesn't answer the piano's same note; a ghost note (velocity 1) is no press; a foot switch's
// program change learns and presses
test('the pad is the pad: the stage piano\'s same note, a ghost note and a foot switch', async ({ page }) => {
  await page.addInitScript(() => {
    const pad: any = { name: 'Fake pad', onmidimessage: null }, piano: any = { name: 'Stage piano', onmidimessage: null };
    (window as any).__midiIn = pad; (window as any).__piano = piano;
    (navigator as any).requestMIDIAccess = async () => ((window as any).__midiAccess2 ??= { inputs: new Map([['in1', pad], ['in2', piano]]), onstatechange: null });
  });
  const piano = (b: number[]) => page.evaluate((b) => (window as any).__piano.onmidimessage({ data: new Uint8Array(b) }), b);
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Cinema');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  await page.locator('.live [data-widget="cue-l1c1"]').click();
  await ed.getByRole('button', { name: 'Learn' }).click();
  await send(page, [0x90, 36, 100]);
  await expect(ed).toContainText('Note 36 · ch 1 · Fake pad');
  // a foot switch on the second scene: program change 3
  await page.locator('.live [data-widget="cue-l1c2"]').click();
  await ed.getByRole('button', { name: 'Learn' }).click();
  await send(page, [0xc0, 3]);
  await expect(ed).toContainText('Program 3 · ch 1');
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  const tile = page.locator('.live [data-widget="cue-l1c1"]');
  await piano([0x90, 36, 100]); await piano([0x80, 36, 0]);
  await send(page, [0x90, 36, 1]); await send(page, [0x80, 36, 0]);
  await page.waitForTimeout(400);
  await expect(tile).not.toHaveClass(/\bon\b/);
  await send(page, [0x90, 36, 100]); await send(page, [0x80, 36, 0]);
  await expect(tile).toHaveClass(/\bon\b/);
  await send(page, [0xc0, 3]);
  await expect(page.locator('.live [data-widget="cue-l1c2"]')).toHaveClass(/\bon\b/);
});

// A pad learned on the main page still plays it while another page is on screen (a desk's fixed
// buttons): a pedal for a look doesn't go dead on a Ballads page
test('a pad learned on one page plays while another page is on screen', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Cinema');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  await page.locator('.live [data-widget="cue-l1c1"]').click();
  await ed.getByRole('button', { name: 'Learn' }).click();
  await send(page, [0x90, 36, 100]);
  await expect(ed).toContainText('Note 36');
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.show.pages.push({ id: 'pg-ballads', name: 'Ballads', widgets: [] }); });
  await page.locator('.live .pages').getByRole('tab', { name: 'Ballads' }).click();
  await send(page, [0x90, 36, 100]); await send(page, [0x80, 36, 0]);
  await expect.poll(() => channels(0, 4), { timeout: 5000 }).toEqual([255, 255, 255, 255]);
  await expect(page.locator('.toast', { hasText: "isn't on a button" })).toHaveCount(0);
});

// The DAW or the drum machine sends MIDI clock (24 a beat): followed, its tempo is the show's while
// it runs (Clock next to GO), and when it goes quiet the show's own comes back
test('follow the MIDI clock: the tempo from the DAW while it runs, the show\'s own when it stops', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Bar');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  const own = await page.evaluate(() => (window as any).__luxdmx.show.settings.bpm);
  await page.locator('.live').getByRole('button', { name: /^MIDI/ }).click();
  await page.getByRole('menuitem', { name: /Follow the MIDI clock/ }).click();
  await expect(page.locator('.toast', { hasText: 'Following the MIDI clock' })).toBeVisible();
  // a clock at 100 BPM, with exact times (as a device stamps them), Start first
  await page.evaluate(() => {
    const inp = (window as any).__midiIn, g = 60000 / 100 / 24, t0 = performance.now(); let i = 0;
    inp.onmidimessage({ data: new Uint8Array([0xfa]), timeStamp: t0 });
    (window as any).__ticker = setInterval(() => { while (t0 + i * g <= performance.now()) inp.onmidimessage({ data: new Uint8Array([0xf8]), timeStamp: t0 + i++ * g }); }, 5);
  });
  const tap = page.locator('.live').getByRole('button', { name: /^Tap \d+ BPM/ });
  await expect(tap).toContainText('100 BPM · clock');
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.bpm)).toBe(100);
  // a tap while the clock runs changes nothing, and says why
  await tap.click();
  await expect(page.locator('.toast', { hasText: 'comes from the MIDI clock' })).toBeVisible();
  // (the show's own tempo isn't touched: nothing to undo, nothing saved)
  expect(await page.evaluate(() => (window as any).__luxdmx.show.settings.bpm)).toBe(own);
  await page.evaluate(() => clearInterval((window as any).__ticker));
  await expect(tap).toContainText(`${own} BPM`, { timeout: 4000 });
  await expect(tap).not.toContainText('clock');
});

// A live page's fader on a controller without motors picks up like the console's (review 12: the
// master at 100 % on screen, the hardware fader at the bottom, the first touch put the stage at 2 %)
test('a live page fader picks up: it waits until the hardware reaches it, and says where it is', async ({ page }) => {
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'Cinema');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: 'Edit', exact: true }).click();
  const ed = page.getByRole('complementary', { name: 'Control settings' });
  const gm = page.locator('.live .tile.fader', { hasText: 'Grand master' });
  await gm.click();
  await ed.getByRole('button', { name: 'Learn' }).click();
  await send(page, [0xb1, 7, 51]);                               // (learned with the fader at 40 %)
  await expect(ed).toContainText('CC 7 · ch 2');
  await page.locator('.live').getByRole('button', { name: 'Done', exact: true }).click();
  const master = () => page.evaluate(() => (window as any).__luxdmx.grandMaster);
  expect(await master()).toBe(1);
  await send(page, [0xb1, 7, 3]);                                // the fader at the bottom: nothing yet
  await page.waitForTimeout(200);
  expect(await master()).toBe(1);
  await expect(gm).toContainText('MIDI at 2%');
  await send(page, [0xb1, 7, 126]);                              // up to where it is: it takes over
  await expect.poll(master).toBeCloseTo(126 / 127, 2);
  await expect(gm).not.toContainText('MIDI at');
  await send(page, [0xb1, 7, 64]);
  await expect.poll(master).toBeCloseTo(64 / 127, 2);
});
