// @vitest-environment happy-dom
// Review 15: bringing new lights in. A dimmer whose top part strobes, a colour wheel typed by hand, and
// Set up lights lighting a warm/cool white panel and a UV bar.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { setUpLook } from './ui/setUpLook';
import { slotColour, spanFromRanges } from './model/library';

const ch = (name: string, attr: string, extra: object = {}) => ({ name, attr, ...extra });
const look = (app: any, values: object) => {
  app.show.cueLists.push({ id: 'L', name: 'Looks', end: 'stop', cues: [{ id: 'c', name: 'A', values, fade: 0, advance: { mode: 'manual' } }] });
  app.checkpoint(); app.engine.refresh(); app.jump('L', 0);
  return [...app.engine.tick().frames.get(0)!.slice(0, 8)];
};

describe('review 15: new lights', () => {
  it('"CH1 0-127 dimmer, 128-255 strobe" typed in: full is the top of the dimmer, not a strobe', async () => {
    const { app } = await freshApp();
    app.addType({ id: 'user:cheap', manufacturer: 'No name', model: 'Cheap PAR', source: 'user', modes: [{ name: '4 ch', channels: [
      ch('Dimmer/Strobe', 'intensity', { ranges: [{ from: 0, to: 127, label: 'Dimmer 0-100%', kind: 'other' }, { from: 128, to: 255, label: 'Strobe slow..fast', kind: 'strobe' }] }),
      ch('Red', 'red'), ch('Green', 'green'), ch('Blue', 'blue')] }] });
    app.show.fixtures.push({ id: 'a', name: 'PAR 1', typeId: 'user:cheap', mode: '4 ch', universe: 0, address: 1, x: 0.5, y: 0.5 });
    expect(look(app, { a: { intensity: 1, color: { r: 1, g: 1, b: 1 } } }).slice(0, 4)).toEqual([127, 255, 255, 255]);
  });
  it('the span comes from the range named for the job only', () => {
    expect(spanFromRanges({ name: 'Dim', attr: 'intensity', ranges: [{ from: 0, to: 9, label: 'Off' }, { from: 10, to: 255, label: 'Dimmer' }] } as never)).toEqual([10, 255]);
    expect(spanFromRanges({ name: 'Dim', attr: 'intensity', ranges: [{ from: 0, to: 127, label: 'A' }, { from: 128, to: 255, label: 'B' }] } as never)).toBeUndefined();
    expect(spanFromRanges({ name: 'Dim', attr: 'intensity', span: [0, 200], ranges: [{ from: 0, to: 127, label: 'Dimmer' }, { from: 128, to: 255, label: 'x' }] } as never)).toBeUndefined();
  });
  it('a colour wheel typed in with slot names: a red cue turns it to red', async () => {
    const { app } = await freshApp();
    app.addType({ id: 'user:wheel', manufacturer: 'X', model: 'Wheel spot', source: 'user', modes: [{ name: '2 ch', channels: [
      ch('Dimmer', 'intensity'), ch('Colour', 'colorWheel', { ranges: [{ from: 0, to: 15, label: 'White', kind: 'other' }, { from: 16, to: 31, label: 'Red', kind: 'other' }, { from: 32, to: 47, label: 'Blue', kind: 'other' }] })] }] });
    app.show.fixtures.push({ id: 'w', name: 'Spot', typeId: 'user:wheel', mode: '2 ch', universe: 0, address: 1, x: 0.5, y: 0.5 });
    const out = look(app, { w: { intensity: 1, color: { r: 1, g: 0, b: 0 } } });
    expect(out[1]).toBeGreaterThanOrEqual(16); expect(out[1]).toBeLessThanOrEqual(31);
    expect([slotColour('Dark blue'), slotColour('CTO'), slotColour('Open'), slotColour('Gobo 3')]).toEqual(['#1a0099', '#ffbf73', '#ffffff', undefined]);
  });
  it('Set up lights lights a warm/cool white panel and a UV bar too', async () => {
    const { app, sent, tick } = await freshApp();
    app.addType({ id: 'user:uv', manufacturer: 'X', model: 'UV bar', source: 'user', modes: [{ name: '1 ch', channels: [ch('UV', 'uv')] }] });
    app.show.fixtures.push({ id: 'w', name: 'WW', typeId: 'gen-wwcw', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 });
    app.show.fixtures.push({ id: 'u', name: 'UV', typeId: 'user:uv', mode: '1 ch', universe: 0, address: 3, x: 0.5, y: 0.5 });
    app.settingUp = Object.fromEntries(app.show.fixtures.map((f: any) => [f.id, setUpLook(app.caps(f.id), 1)]));
    tick(3);
    const out = sent.filter((f: any) => f.uni === 0).at(-1)!.data.slice(0, 3);
    expect(out.slice(0, 2).some((x) => x > 0)).toBe(true);    // the panel's whites
    expect(out[2]).toBe(255);                                 // the UV bar
  });
});
