// @vitest-environment happy-dom
// Review 16: a MIDI controller unplugged and plugged in again mid-gig.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

async function rig() {
  const r = await freshApp();
  const s = r.app.show;
  s.fixtures.push({ id: 'a', name: 'A', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
  s.pages.push({ id: 'P', name: 'Band', widgets: [
    { id: 'gm', type: 'fader', target: 'grand', midi: { kind: 'cc', ch: 1, num: 7, dev: 'Pad' } },
    { id: 'fl', type: 'list', list: 'L', action: 'flash', midi: { kind: 'note', ch: 1, num: 36, dev: 'Pad' } },
  ] } as never);
  s.cueLists.push({ id: 'L', name: 'Looks', end: 'stop', cues: [{ id: 'c1', name: 'Verse', values: { a: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } }] } as never);
  r.app.page = 'P';
  return r;
}
const cc = (app: any, v: number) => app.midiIn.take({ kind: 'cc', ch: 1, num: 7, value: v, dev: 'Pad' });

describe('MIDI controller unplugged and replugged', () => {
  it('soft takeover before the unplug: a hardware fader far from the screen does not jump it', async () => {
    const { app } = await rig();
    cc(app, 0.1);                                   // fader at the bottom, master at 100 %
    expect(app.grandMaster).toBe(1);                // (soft takeover works from cold)
  });
  it('after unplug + replug, the first touch of the hardware master fader must not jump the master', async () => {
    const { app } = await rig();
    cc(app, 1); cc(app, 0.8);                        // taken over, master at 80 %
    expect(app.grandMaster).toBeCloseTo(0.8, 2);
    app.midiIn.releaseAll();                         // what onMidiInputs does when the controller goes
    app.setFader(app.show.pages.at(-1).widgets[0], 1);   // operator brings the master back up with the mouse
    expect(app.grandMaster).toBe(1);
    // replugged; the fader got knocked to the bottom in the meantime; first CC it sends:
    cc(app, 0.02);
    expect(app.grandMaster, 'master jumped from 100 % to 2 % on the first touch after replug').toBe(1);
  });
  it('same without any unplug: master moved on the phone / screen, then the hardware fader jumps it', async () => {
    const { app } = await rig();
    cc(app, 1); cc(app, 0.8);
    app.setFader(app.show.pages.at(-1).widgets[0], 1);   // the phone remote's fader (remote 'fader' -> app.setFader)
    cc(app, 0.79);                                        // a hair of hardware movement
    expect(app.grandMaster, 'screen/phone change is undone by the next tiny hardware move').toBe(1);
  });
  it('unplug releases a pad held on ANOTHER controller that is still plugged in', async () => {
    const { app } = await rig();
    app.midiIn.take({ kind: 'note', ch: 1, num: 36, value: 1, dev: 'Pad' });     // pad held (a flash button)
    const before = app.engine.status('L').running;
    // the foot pedal (a different device) is unplugged: onMidiInputs sees one input fewer
    app.midiIn.releaseAll(['Pedal']);
    expect({ before, after: app.engine.status('L').running }).toEqual({ before: true, after: true });
  });
});
