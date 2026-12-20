// @vitest-environment happy-dom
// Review 15: a fixture type changed after cues were recorded (mode renamed or gone, channels moved, mode switched).
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

const ch = (name: string, attr: string, extra: object = {}) => ({ name, attr, ...extra });
// a "manual" PAR: 8 ch mode and a 3 ch mode
const par = () => ({
  id: 'user:par', manufacturer: 'Acme', model: 'Party PAR', source: 'user',
  modes: [
    { name: '3 ch', channels: [ch('Red', 'red'), ch('Green', 'green'), ch('Blue', 'blue')] },
    { name: '8 ch', channels: [ch('Dimmer', 'intensity'), ch('Red', 'red'), ch('Green', 'green'), ch('Blue', 'blue'), ch('Strobe', 'strobe'), ch('Mode', 'control'), ch('Program speed', 'raw'), ch('Shake', 'raw')] },
  ],
});
const one = (app: any, values: object) => {
  app.show.cueLists.push({ id: 'L', name: 'Looks', end: 'stop', cues: [{ id: 'c', name: 'Warm', values, fade: 0, advance: { mode: 'manual' } }] });
  app.checkpoint();
};
const frame = (app: any, uni = 0) => { app.engine.refresh(); app.jump('L', 0); return [...app.engine.tick().frames.get(uni)!.slice(0, 16)]; };

describe('review 15: type edited after cues', () => {
  it('renaming a mode in the editor keeps its lights in it', async () => {
    const { app } = await freshApp();
    app.addType(par());
    app.show.fixtures.push({ id: 'a', name: 'PAR 1', typeId: 'user:par', mode: '8 ch', universe: 0, address: 1, x: 0.3, y: 0.5 });
    app.show.fixtures.push({ id: 'b', name: 'PAR 2', typeId: 'user:par', mode: '8 ch', universe: 0, address: 9, x: 0.6, y: 0.5 });
    const t = JSON.parse(JSON.stringify(app.types.get('user:par')));
    t.modes[1].name = '8-channel';                  // only a typo fixed in "Mode name"
    app.saveType(t);
    const f = app.show.fixtures.find((x: any) => x.id === 'a');
    expect(f.mode).toBe('8-channel');
    // (the editor says so outright: the same with what it sends)
    t.modes[1].name = '8 ch (v2)';
    app.saveType(t, undefined, { names: { '8-channel': '8 ch (v2)' } });
    expect(app.show.fixtures.map((x: any) => x.mode)).toEqual(['8 ch (v2)', '8 ch (v2)']);
  });
  it('deleting a mode lights use: they go to the mode most like it', async () => {
    const { app } = await freshApp();
    app.addType(par());
    app.show.fixtures.push({ id: 'a', name: 'PAR 1', typeId: 'user:par', mode: '8 ch', universe: 0, address: 1, x: 0.3, y: 0.5 });
    const t = JSON.parse(JSON.stringify(app.types.get('user:par')));
    t.modes.splice(1, 1);
    t.modes.push({ name: '7 ch', channels: [ch('Dimmer', 'intensity'), ch('Red', 'red'), ch('Green', 'green'), ch('Blue', 'blue'), ch('Strobe', 'strobe'), ch('Mode', 'control'), ch('Program speed', 'raw')] });
    app.saveType(t);
    expect(app.show.fixtures[0].mode).toBe('7 ch');  // the mode most like the one that's gone, not mode 1
  });
  it('a channel inserted in the editor: the cue\'s value set by number stays on its channel', async () => {
    const { app } = await freshApp();
    app.addType(par());
    app.show.fixtures.push({ id: 'a', name: 'PAR 1', typeId: 'user:par', mode: '8 ch', universe: 0, address: 1, x: 0.3, y: 0.5 });
    one(app, { a: { intensity: 1, color: { r: 1, g: 0, b: 0 }, raw: { 6: 200 } } });   // program speed 200 by hand
    const t = JSON.parse(JSON.stringify(app.types.get('user:par')));
    // the manual had a "Fine dimmer" at 2 the first time round: inserted
    t.modes[1].channels.splice(1, 0, ch('Dimmer fine', 'intensity', { fine: true }));
    app.saveType(t);
    const out = frame(app);
    // the 8th channel (index 7) is the program speed now; index 6 is "Mode"
    expect(out[6]).toBe(0);                          // FAILS: 200 on the Mode channel (auto program)
    expect(out[7]).toBe(200);
  });
  it('mode changed on the Patch tab: a value set by number goes to the same channel in the new mode', async () => {
    const { app } = await freshApp();
    app.addType(par());
    app.show.fixtures.push({ id: 'a', name: 'PAR 1', typeId: 'user:par', mode: '8 ch', universe: 0, address: 1, x: 0.3, y: 0.5 });
    one(app, { a: { intensity: 1, color: { r: 0, g: 0, b: 1 }, raw: { 1: 255 } } });   // red channel by hand to full? (index 1 = Red in 8 ch)
    app.setMode('a', '3 ch');                        // the Patch tab's Mode
    const out = frame(app);
    expect(out.slice(0, 3)).toEqual([255, 0, 255]); // the red set by number stays on red (index 0 now), green stays dark
  });
  it('changeType to the same type keeps raw on its channel', async () => {
    const { app } = await freshApp();
    app.addType(par());
    app.show.fixtures.push({ id: 'a', name: 'PAR 1', typeId: 'user:par', mode: '8 ch', universe: 0, address: 1, x: 0.3, y: 0.5 });
    one(app, { a: { intensity: 1, raw: { 1: 255 } } });
    app.changeType('a', 'user:par', '3 ch');
    expect(app.show.cueLists.at(-1).cues[0].values.a.raw).toEqual({ 0: 255 });   // Red: channel 2 in 8 ch, channel 1 in 3 ch
  });
});
