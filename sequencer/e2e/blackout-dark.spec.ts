// R44-3 (SAFETY), on the wire: Blackout and the grand master at 0 make every light dark, whatever
// it is. The jam session's lights: the Lixada (OFL Stage Right Stage Wash, 9 channel, a combined
// "dimmer / strobe" channel), an RGBW PAR without a dimmer, a 6-in-1 battery uplight in its 10
// channel mode (a light really in 6CH reads R G B W A UV from the same address) and the Stairville
// SonicPulse bar (39 channel, 8 segments), all at full, white, amber, UV and strobing first. Before,
// only the dimmers went to 0: white, the strobes and the Lixada at 8 (its dimmer's bottom) stayed.
import fs from 'node:fs';
import type { Page } from '@playwright/test';
import { test, expect, openConnected, resetFake, channels } from './helpers';

const ofl = (f: string) => JSON.parse(fs.readFileSync(`test/fixtures/ofl/${f}.json`, 'utf8'));
async function rig(page: Page) {
  await resetFake();
  await openConnected(page);
  await page.evaluate(async ([lx, br]) => {
    const { fromOfl } = await import('/src/import/ofl.ts' as string);
    const a = (window as any).__luxdmx;
    const c = (name: string, attr: string, more: object = {}) => ({ name, attr, ...more });
    const types = [
      fromOfl('stage-right/stage-wash-7x10w-led-moving-head', lx, 'Stage Right'),
      fromOfl('stairville/sonicpulse-led-bar-10', br, 'Stairville'),
      { id: 'user:rgbws', manufacturer: 'No name', model: 'RGBW PAR, no dimmer', source: 'user', modes: [{ name: '5 ch', channels: [
        c('Red', 'red'), c('Green', 'green'), c('Blue', 'blue'), c('White', 'white'), c('Strobe', 'strobe', { ranges: [{ from: 0, to: 9, label: 'No strobe', kind: 'open' }, { from: 10, to: 255, label: 'Strobe', kind: 'strobe' }] })] }] },
      { id: 'user:uplight', manufacturer: 'Shehds', model: 'PAR Light Battery 6x18W RGBAW+UV', source: 'user', modes: [{ name: '10 Channel', channels: [
        c('Dimming', 'intensity'), c('Red', 'red'), c('Green', 'green'), c('Blue', 'blue'), c('White', 'white'), c('Amber', 'amber'), c('UV', 'uv'),
        c('Strobe', 'shutter', { ranges: [{ from: 0, to: 9, label: 'No function', kind: 'open' }, { from: 10, to: 255, label: 'Strobe', kind: 'strobe' }] }), c('Macro', 'raw'), c('Speed', 'speed')] }] },
    ];
    a.show.fixtureTypes.push(...types);
    a.show.fixtures.push(
      { id: 'lx', name: 'Lixada', typeId: types[0].id, mode: '9-channel', universe: 0, address: 1, x: 0.2, y: 0.2 },
      { id: 'pr', name: 'PAR', typeId: 'user:rgbws', mode: '5 ch', universe: 0, address: 11, x: 0.4, y: 0.2 },
      { id: 'up', name: 'Uplight', typeId: 'user:uplight', mode: '10 Channel', universe: 0, address: 41, x: 0.6, y: 0.2 },
      { id: 'br', name: 'Bar', typeId: types[1].id, mode: '39-channel', universe: 0, address: 61, x: 0.8, y: 0.2 });
    a.checkpoint();
    const lit = { intensity: 1, color: { r: 1, g: 1, b: 1 }, white: 1, amber: 1, uv: 1, strobe: 0.6 };
    a.programmer = { lx: { ...lit }, pr: { ...lit }, up: { ...lit }, br: { ...lit } };
  }, [ofl('stage-right__stage-wash-7x10w-led-moving-head'), ofl('stairville__sonicpulse-led-bar-10')]);
}
const at = (d: number[], from: number, n: number) => d.slice(from - 1, from - 1 + n);
// every light dark: the Lixada's dimmer/strobe at its Closed (0-7: 4), its R G B W 0; the PAR all 0
// (its strobe at its default, in "No strobe"); the uplight dimmer and every
// emitter 0, its shutter open without strobe; the bar's dimmer 0, shutter open, its 32 segment
// channels 0
async function dark() {
  const d = await channels(0, 100);
  return { lixada: at(d, 3, 5), par: at(d, 11, 4), parStrobe: d[14], uplight: at(d, 41, 7), uplight6ch: at(d, 41, 6), barDim: d[60], barLit: at(d, 68, 32).filter((x) => x > 0).length };
}

test('Blackout on the wire: the Lixada at its Closed, white, amber, UV and the strobes off, a light in the wrong mode dark too', async ({ page }) => {
  await rig(page);
  await expect.poll(async () => { const d = await channels(0, 100); return [d[6], d[13], at(d, 45, 3)]; }).toEqual([255, 255, [255, 255, 255]]);
  expect((await channels(0, 100))[14]).toBeGreaterThan(9);                   // (the PAR strobing)
  await page.locator('.top').getByRole('button', { name: /^Blackout/ }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.blackout)).toBe(true);
  await expect.poll(dark).toEqual({ lixada: [4, 0, 0, 0, 0], par: [0, 0, 0, 0], parStrobe: 0, uplight: [0, 0, 0, 0, 0, 0, 0], uplight6ch: [0, 0, 0, 0, 0, 0], barDim: 0, barLit: 0 });
  // and back
  await page.evaluate(() => { (window as any).__luxdmx.blackout = false; });   // (the button again this soon would be a double tap)
  await expect.poll(async () => (await channels(0, 100))[6]).toBe(255);
});

test('the grand master at 0: just as dark', async ({ page }) => {
  await rig(page);
  await expect.poll(async () => (await channels(0, 100))[6]).toBe(255);
  await page.evaluate(() => { (window as any).__luxdmx.grandMaster = 0; });
  await expect.poll(dark).toEqual({ lixada: [4, 0, 0, 0, 0], par: [0, 0, 0, 0], parStrobe: 0, uplight: [0, 0, 0, 0, 0, 0, 0], uplight6ch: [0, 0, 0, 0, 0, 0], barDim: 0, barLit: 0 });
});
