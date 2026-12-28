// @vitest-environment happy-dom
// R44-3 (SAFETY): Blackout and the grand master at 0 make every light dark, whatever mode the light
// is really in. Before, only the dimmers went to 0: white, amber and the strobe stayed on the wire,
// a combined "dimmer / strobe" channel sat at the bottom of its span (8) instead of its Closed, and
// an uplight in 6CH while the show had its 10CH mode stayed lit (its channel 5 is amber). The lights
// of the jam session: the Lixada (OFL Stage Right Stage Wash, 9 ch), an RGBW PAR without a dimmer,
// a 6-in-1 battery uplight, the Stairville SonicPulse bar (39 ch, 8 segments).
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { freshApp, type Sent } from './app.harness';
import { fromOfl } from './import/ofl';
import type { FixtureType } from './model/types';

const ofl = (key: string, man: string) => fromOfl(key, JSON.parse(fs.readFileSync(`test/fixtures/ofl/${key.replace('/', '__')}.json`, 'utf8')), man);
const lixada = ofl('stage-right/stage-wash-7x10w-led-moving-head', 'Stage Right');
const bar = ofl('stairville/sonicpulse-led-bar-10', 'Stairville');
const c = (name: string, attr: string, more: object = {}) => ({ name, attr, ...more });
// (an RGBW PAR with no dimmer, a strobe channel; the QLC+ SHEHDS battery PAR's 10 channel mode)
const rgbwS: FixtureType = { id: 'user:rgbws', manufacturer: 'No name', model: 'RGBW PAR, no dimmer', source: 'user', modes: [{ name: '5 ch', channels: [
  c('Red', 'red'), c('Green', 'green'), c('Blue', 'blue'), c('White', 'white'), c('Strobe', 'strobe', { ranges: [{ from: 0, to: 9, label: 'No strobe', kind: 'open' }, { from: 10, to: 255, label: 'Strobe slow..fast', kind: 'strobe' }] })] }] } as FixtureType;
const uplight: FixtureType = { id: 'user:uplight', manufacturer: 'Shehds', model: 'PAR Light Battery 6x18W RGBAW+UV', source: 'user', modes: [{ name: '10 Channel', channels: [
  c('Dimming', 'intensity'), c('Red', 'red'), c('Green', 'green'), c('Blue', 'blue'), c('White', 'white'), c('Amber', 'amber'), c('UV', 'uv'),
  c('Strobe', 'shutter', { ranges: [{ from: 0, to: 9, label: 'No function', kind: 'open' }, { from: 10, to: 255, label: 'Shutter / Strobe', kind: 'strobe' }] }),
  c('Macro', 'effectMacro', { ranges: [{ from: 0, to: 9, label: 'No function', kind: 'other' }, { from: 10, to: 255, label: 'Auto', kind: 'other' }] }), c('Speed', 'speed')] }] } as FixtureType;

async function rig() {
  const h = await freshApp();
  const s = h.app.show;
  s.fixtureTypes.push(lixada, bar, rgbwS, uplight);
  s.fixtures.push(
    { id: 'lx', name: 'Lixada', typeId: lixada.id, mode: '9-channel', universe: 0, address: 1, x: 0.2, y: 0.2 },
    { id: 'pr', name: 'PAR', typeId: rgbwS.id, mode: '5 ch', universe: 0, address: 11, x: 0.4, y: 0.2 },
    { id: 'up', name: 'Uplight', typeId: uplight.id, mode: '10 Channel', universe: 0, address: 41, x: 0.6, y: 0.2 },
    { id: 'br', name: 'Bar', typeId: bar.id, mode: '39-channel', universe: 0, address: 61, x: 0.8, y: 0.2 },
    { id: 'fg', name: 'Fog', typeId: 'gen-fog', mode: '', universe: 0, address: 120, x: 0.9, y: 0.9 },
  );
  h.app.checkpoint();
  // (the whole universe, not the harness's first 16 channels)
  h.app.bridges[0].send = (uni: number, data: Uint8Array) => h.sent.push({ uni, data: [...data] });
  // everything up: white with a strobe, the colours and white at full, amber and UV too, fog on
  const lit = { intensity: 1, color: { r: 1, g: 1, b: 1 }, white: 1, amber: 1, uv: 1, strobe: 0.6 };
  h.app.programmer = { lx: { ...lit }, pr: { ...lit }, up: { ...lit }, br: { ...lit }, fg: { fog: 0.5 } };
  return h;
}
const wire = (sent: Sent[]) => sent.filter((x) => x.uni === 0).at(-1)!.data;
const at = (d: number[], from: number, n: number) => d.slice(from - 1, from - 1 + n);

// what every light sends while dark
function expectDark(d: number[]) {
  // Lixada 9 ch: pan, tilt, dimmer/strobe at its Closed (0-7: 4, not 8), R G B W 0
  expect(at(d, 3, 5)).toEqual([4, 0, 0, 0, 0]);
  // the PAR without a dimmer: R G B W 0, its strobe at no strobe
  expect(at(d, 11, 5)).toEqual([0, 0, 0, 0, 0]);
  // the uplight: dimmer, R G B W A UV 0, shutter open without a strobe (5: the middle of 0-9), macro off
  expect(at(d, 41, 9)).toEqual([0, 0, 0, 0, 0, 0, 0, 5, 0]);
  // the bar: dimmer 0, shutter open (5), its 8 segments R G B W all 0
  expect(at(d, 61, 2)).toEqual([0, 5]);
  expect(at(d, 68, 32).every((x) => x === 0)).toBe(true);
}

describe('Blackout is dark whatever the light (R44-3)', () => {
  it('lit first: white, amber and the strobes are on the wire', async () => {
    const { tick, sent } = await rig();
    tick(2);
    const d = wire(sent);
    expect(at(d, 7, 1)).toEqual([255]);              // Lixada white
    expect(at(d, 45, 3)).toEqual([255, 255, 255]);   // uplight white, amber, UV
    expect(d[47]).toBeGreaterThan(10);               // uplight strobing
    expect(d[61]).toBeGreaterThan(10);               // bar strobing
  });
  it('Blackout: every emitter 0, a combined dimmer at its Closed, strobes off; the fog machine keeps its own rule', async () => {
    const { app, tick, sent } = await rig();
    tick(2);
    const fogBefore = wire(sent)[119];
    app.setBlackout(true); tick(2);
    const d = wire(sent);
    expectDark(d);
    expect(d[119]).toBe(fogBefore);                  // (fog isn't light: Blackout never changed it, and still doesn't)
    app.setBlackout(false); tick(2);
    expect(wire(sent)[6]).toBe(255);                 // back as it was
  });
  it('the grand master at 0: the same', async () => {
    const { app, tick, sent } = await rig();
    app.grandMaster = 0; tick(2);
    expectDark(wire(sent));
  });
  it('a light in the wrong mode: the uplight set to 6CH (R G B W A UV) while the show has 10CH is dark too', async () => {
    const { app, tick, sent } = await rig();
    app.setBlackout(true); tick(2);
    // what the uplight in 6CH reads from 41: R G B W A UV
    expect(at(wire(sent), 41, 6)).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it('blind, Blackout on (the box keeps the last live look, made dark): the same', async () => {
    const { app, tick, sent } = await rig();
    tick(2);
    app.setOutput('blind'); app.setBlackout(true); tick(2);
    expectDark(wire(sent));
  });
  it('the channel wizard trying a light: dark under Blackout too, back after', async () => {
    const { app, tick, sent } = await rig();
    app.testOverlay = { universe: 0, address: 200, values: [255, 255, 255] };
    tick(1);
    expect(at(wire(sent), 200, 3)).toEqual([255, 255, 255]);
    app.setBlackout(true); tick(1);
    expect(at(wire(sent), 200, 3)).toEqual([0, 0, 0]);
    app.setBlackout(false); tick(1);
    expect(at(wire(sent), 200, 3)).toEqual([255, 255, 255]);
  });
  it('at 0 by a look (not Blackout) a combined dimmer sits at its Closed, not the bottom of its span', async () => {
    const { app, tick, sent } = await rig();
    app.programmer = { lx: { intensity: 0 } }; tick(2);
    expect(wire(sent)[2]).toBe(4);
    app.programmer = { lx: { intensity: 0.5 } }; tick(2);
    expect(wire(sent)[2]).toBe(71);                  // (half of 8..134, as before)
  });
});
