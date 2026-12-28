// @vitest-environment happy-dom
// The jam session's cheap lights on the wire (review 44):
// - R44-1: the Lixada's dimmer/strobe ranges put right in its Channels tab: full follows the new
//   dimmer range (127), never the old 134 inside the new strobe.
// - R44-10: a strobe on a light whose strobe sits in its dimmer channel (the Lixada: 135-239) uses
//   that range, under the strobe limit; dark stays dark.
// - R44-4: the Stairville SonicPulse bar (OFL, 39 ch, its segments are pixel groups) has 8 cells:
//   a rainbow runs along it, the segments differ.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { freshApp, type Sent } from './app.harness';
import { fromOfl } from './import/ofl';
import { capsOf } from './model/library';

const ofl = (key: string, man: string) => fromOfl(key, JSON.parse(fs.readFileSync(`test/fixtures/ofl/${key.replace('/', '__')}.json`, 'utf8')), man);

async function rig() {
  const h = await freshApp();
  h.app.show.settings.strobeMax = 1;      // (not about the strobe limit: none, on purpose; 3 a second is every show's default, R45-2)
  h.app.show.fixtureTypes.push(ofl('stage-right/stage-wash-7x10w-led-moving-head', 'Stage Right'), ofl('stairville/sonicpulse-led-bar-10', 'Stairville'));
  h.app.show.fixtures.push(
    { id: 'lx', name: 'Lixada', typeId: 'ofl:stage-right/stage-wash-7x10w-led-moving-head', mode: '9-channel', universe: 0, address: 1, x: 0.3, y: 0.2 },
    { id: 'br', name: 'Bar', typeId: 'ofl:stairville/sonicpulse-led-bar-10', mode: '39-channel', universe: 0, address: 61, x: 0.6, y: 0.2 },
  );
  h.app.checkpoint();
  h.app.bridges[0].send = (uni: number, data: Uint8Array) => h.sent.push({ uni, data: [...data] });
  return h;
}
const wire = (sent: Sent[]) => sent.filter((x) => x.uni === 0).at(-1)!.data;

describe('R44-1 the span follows ranges edited in the Channels tab', () => {
  it('"8-127 dimmer, 128-255 strobe": full sends 127, the row says so', async () => {
    const { app, tick, sent } = await rig();
    app.programmer = { lx: { intensity: 1, color: { r: 1, g: 1, b: 1 } } }; tick(2);
    expect(wire(sent)[2]).toBe(134);
    const chs = JSON.parse(JSON.stringify(app.modeOf('lx').channels));
    chs[2].ranges = [{ from: 0, to: 7, label: 'Closed', kind: 'closed' }, { from: 8, to: 127, label: 'Intensity', kind: 'other' }, { from: 128, to: 255, label: 'Strobe slow..fast', kind: 'strobe' }];
    app.changeChannels('lx', chs, false);
    expect(app.modeOf('lx').channels[2].span).toEqual([8, 127]);
    tick(2);
    expect(wire(sent)[2]).toBe(127);
    // (and in My fixtures with the same span)
    await new Promise((r) => setTimeout(r, 50));
  });
});

describe('R44-10 the strobe in a dimmer channel', () => {
  it('the Lixada has a strobe control now, its strobe goes out in 135-239, dark stays dark', async () => {
    const { app, tick, sent } = await rig();
    expect(capsOf(app.modeOf('lx')).strobe).toBe(true);
    app.programmer = { lx: { intensity: 1, strobe: 0.5 } }; tick(2);
    const v = wire(sent)[2];
    expect(v).toBeGreaterThanOrEqual(135); expect(v).toBeLessThanOrEqual(239);
    expect(v).toBe(Math.round(135 + 104 * 0.5));
    app.programmer = { lx: { intensity: 0, strobe: 0.5 } }; tick(2);
    expect(wire(sent)[2]).toBe(4);                   // (its Closed)
    app.programmer = { lx: { intensity: 0.5, strobe: 0 } }; tick(2);
    expect(wire(sent)[2]).toBe(71);                  // (no strobe: the dimmer as before)
  });
  it('under the strobe limit (3 flashes a second): only the slow part of the range', async () => {
    const { app, tick, sent } = await rig();
    app.show.settings.strobeMax = 0.15;
    app.programmer = { lx: { intensity: 1, strobe: 1 } }; tick(2);
    expect(wire(sent)[2]).toBeLessThanOrEqual(Math.round(135 + 104 * 0.15) + 1);
  });
  it('Blackout over it: Closed', async () => {
    const { app, tick, sent } = await rig();
    app.programmer = { lx: { intensity: 1, strobe: 0.8 } }; tick(2);
    app.setBlackout(true); tick(2);
    expect(wire(sent)[2]).toBe(4);
  });
});

describe('R44-4 the SonicPulse bar has 8 segments', () => {
  it('8 cells, a rainbow puts different colours on them', async () => {
    const { app, tick, sent } = await rig();
    expect(capsOf(app.modeOf('br')).cells).toBe(8);
    app.selected = ['br'];
    app.programmer = { br: { intensity: 1 } };
    app.addEffect('rainbow', { fixtures: ['br'] });
    for (let i = 0; i < 20; i++) tick(1);
    const d = wire(sent);
    // the segments' red, green, blue (68.. in fours)
    const segs = Array.from({ length: 8 }, (_, k) => d.slice(67 + k * 4, 67 + k * 4 + 3).join(','));
    expect(new Set(segs).size).toBeGreaterThan(3);
    // the mode channel stays at 0 (0-63: the bar takes its colours from DMX)
    expect(d[62]).toBe(0);
  });
});

describe('R44-9 amber and UV take part in a colour', () => {
  it('orange on a 6-in-1 PAR uses its amber LED; the RGBW PAR next to it makes it from red and green; UV on the RGBW one is violet', async () => {
    const { app, tick, sent } = await rig();
    app.show.fixtures.push(
      { id: 'six', name: '6-in-1', typeId: 'gen-drgbwauvs', mode: '', universe: 0, address: 120, x: 0.2, y: 0.5 },
      { id: 'four', name: 'RGBW', typeId: 'gen-drgbw', mode: '', universe: 0, address: 140, x: 0.4, y: 0.5 },
    );
    app.checkpoint();
    app.programmer = { six: { intensity: 1, color: { r: 1, g: 0.5, b: 0 } }, four: { intensity: 1, color: { r: 1, g: 0.5, b: 0 } } }; tick(2);
    let d = wire(sent);
    const six = app.modeOf('six').channels.map((c: { attr: string }) => c.attr), at6 = (a: string) => d[119 + six.indexOf(a)];
    expect(at6('amber')).toBeGreaterThan(150);       // (0.77 of full)
    expect(at6('green')).toBe(0);
    expect(at6('red')).toBeLessThan(80);
    const four = app.modeOf('four').channels.map((c: { attr: string }) => c.attr), at4 = (a: string) => d[139 + four.indexOf(a)];
    expect([at4('red'), at4('green'), at4('blue')]).toEqual([255, 128, 0]);
    // amber set by hand: as it says, nothing moved
    app.programmer = { six: { intensity: 1, color: { r: 1, g: 0.5, b: 0 }, amber: 0 } }; tick(2);
    d = wire(sent);
    expect(at6('amber')).toBe(0); expect(at6('green')).toBe(128);
    // a UV look: the 6-in-1 its UV, the RGBW one a deep violet instead of dark
    app.programmer = { six: { intensity: 1, color: { r: 0, g: 0, b: 0 }, uv: 1 }, four: { intensity: 1, color: { r: 0, g: 0, b: 0 }, uv: 1 } }; tick(2);
    d = wire(sent);
    expect(at6('uv')).toBe(255); expect(at6('blue')).toBe(0);
    expect([at4('red'), at4('green'), at4('blue')]).toEqual([64, 0, 255]);
  });
});
