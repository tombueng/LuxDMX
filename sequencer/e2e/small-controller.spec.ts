// R45-5: an 8 pad, 8 knob controller learned in a minute. A pad nobody learned says where Learn is;
// Learn asks what goes on the pads (GO, Blackout, Autopilot, Drop and the looks by default), adds
// what the page lacks, and a knob brushed isn't learned, a knob is never taken for a pad.
import type { Page } from '@playwright/test';
import { openConnected, startTemplate, channels, test, expect } from './helpers';

const send = (page: Page, bytes: number[]) => page.evaluate((b) => (window as any).__midiIn.onmidimessage?.({ data: new Uint8Array(b) }), bytes);

test('Learn a small controller: the pads and knobs on the busker\'s moves, a brushed knob not taken', async ({ page }) => {
  await page.addInitScript(() => {
    const pad: any = { name: 'Fake pad', onmidimessage: null };
    (window as any).__midiIn = pad;
    (navigator as any).requestMIDIAccess = async () => ((window as any).__midiAccess ??= { inputs: new Map([['in1', pad]]), outputs: new Map(), onstatechange: null });
  });
  await openConnected(page);
  await page.locator('.top .show').click();
  await startTemplate(page, 'DJ / Party');
  await page.locator('.top .modes').getByRole('tab', { name: 'Live' }).click();
  await page.locator('.live').getByRole('button', { name: /^MIDI/ }).click();
  await page.keyboard.press('Escape');
  // a pad nobody learned: it says where Learn is, with a button for it
  await send(page, [0x90, 60, 100]); await send(page, [0x80, 60, 0]);
  const hint = page.locator('.toast', { hasText: "isn't on a button of this page yet" });
  await expect(hint).toContainText('Learn puts your pads and knobs');
  await hint.getByRole('button', { name: 'Learn…' }).click();
  const ask = page.getByRole('dialog', { name: 'A small controller: 8 pads, 8 knobs' });
  await expect(ask).toContainText('GO, Blackout, Autopilot, Drop and your first four looks');
  await ask.getByRole('button', { name: 'Learn it like that' }).click();
  const walk = page.getByRole('region', { name: 'Learn the page' });
  await expect(walk).toContainText('Pad 1: touch it for');
  await expect(walk).toContainText('GO');
  // pads 1 to 8 on notes 36 to 43
  for (let i = 0; i < 8; i++) {
    await expect(walk).toContainText(`Pad ${i + 1}: touch it for`);
    await send(page, [0x90, 36 + i, 100]); await send(page, [0x80, 36 + i, 0]);
  }
  // knob 1: brushed (one value), not learned; a CC knob is no pad either; turned for real, it is
  await expect(walk).toContainText('Knob 1: turn it for');
  await send(page, [0xb0, 1, 64]);
  await expect(walk).toContainText('Turn it a good bit');
  await expect(walk).toContainText('Knob 1');
  for (const v of [70, 80, 90]) await send(page, [0xb0, 1, v]);
  await expect(walk).toContainText('Knob 2: turn it for');
  await walk.getByRole('button', { name: 'Done' }).click();
  const got = await page.evaluate(() => {
    const a = (window as any).__luxdmx, ws = a.show.pages.flatMap((p: any) => p.widgets).filter((w: any) => w.midi);
    return ws.map((w: any) => [w.type === 'special' ? w.do : w.type === 'list' ? `list:${w.action}` : w.type === 'fader' ? `fader:${w.target}` : w.type, w.midi.kind, w.midi.num]);
  });
  const by = (k: string) => got.find((g: any[]) => g[0] === k);
  expect(by('list:go')).toEqual(['list:go', 'note', 36]);
  expect(by('blackout')).toEqual(['blackout', 'note', 37]);
  expect(by('autopilot')).toEqual(['autopilot', 'note', 38]);
  expect(by('drop')).toEqual(['drop', 'note', 39]);
  expect(by('fader:grand')).toEqual(['fader:grand', 'cc', 1]);
  expect(got.filter((g: any[]) => g[0] === 'cue').map((g: any[]) => g[2])).toEqual([40, 41, 42, 43]);
  // pad 2 is Blackout, on the wire
  await send(page, [0x90, 37, 100]); await send(page, [0x80, 37, 0]);
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(true);
  await expect.poll(() => channels(0, 8)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
});
