// @vitest-environment happy-dom
// A head moved by hand: its beams stay on their spots (app.lightsMoved, model/keepAim.ts). That
// works the pan and tilt out again in the cues, the position presets AND the programmer. The toast's
// "Move with it" and Ctrl+Z took the show's step back, but the programmer kept the new aims
// (review 20): now both put the programmer's back too, and the toast's button only acts while that
// step is still the last one (it undid whatever came after). The move and the kept aims are one
// step: Ctrl+Z puts it all back; the button keeps the move and takes only the aims back.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

const tick = () => new Promise((r) => setTimeout(r, 20));

async function setUp() {
  const { app } = await freshApp();
  const { ui } = await import('./ui/ui.svelte');
  const s = app.show;
  s.fixtures.push({ id: 'h1', name: 'H1', typeId: 'gen-mover16', mode: app.types.get('gen-mover16').modes[0].name, universe: 0, address: 1, x: 0.3, y: 0.5 });
  s.cueLists.push({ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'c', name: 'c', values: { h1: { intensity: 1, pan: 0.4, tilt: 0.3 } }, effects: [], fade: 0, advance: { mode: 'manual' } }] });
  app.checkpoint();
  app.programmer = { h1: { intensity: 1, pan: 0.4, tilt: 0.3 } };
  app.checkpoint();
  let toast: { t: string; a?: { label: string; run: () => void } } | undefined;
  const orig = ui.toast.bind(ui);
  (ui as any).toast = (t: string, ms: number, a: any) => { toast = { t, a }; return orig(t, ms, a); };
  // what the 3D drag does: the lights as they were, checkpoint, move, let go
  const move = async () => {
    const before = JSON.parse(JSON.stringify(s.fixtures));
    app.checkpoint();
    const f = s.fixtures[0];
    f.p3 = { x: -1.5, y: 7.25, z: 0 }; f.rot = { yaw: 0, pitch: 0, roll: 180 };
    app.markDirty(0);
    app.lightsMoved(before);
    await tick();
  };
  return { app, s, move, toast: () => toast };
}

describe('keep aims, and taking that back', { timeout: 30000 }, () => {
  it('"Move with it" puts the cue AND the programmer back, the head stays where it went', async () => {
    const { app, s, move, toast } = await setUp();
    await move();
    expect(toast()?.t).toBe('Its beam stays on the same spots');
    expect(s.cueLists[0].cues[0].values.h1.pan).not.toBe(0.4);
    expect(app.programmer.h1.pan).not.toBe(0.4);
    expect(app.programmer.h1.pan).toBe(s.cueLists[0].cues[0].values.h1.pan);
    toast()!.a!.run();
    await tick();
    expect(s.cueLists[0].cues[0].values.h1).toMatchObject({ pan: 0.4, tilt: 0.3 });
    expect(app.programmer.h1).toEqual({ intensity: 1, pan: 0.4, tilt: 0.3 });
    expect(s.fixtures[0].p3).toEqual({ x: -1.5, y: 7.25, z: 0 });
    // (the button's change is a step: Ctrl+Z brings the kept aims back, the programmer's as well)
    app.undo();
    expect(s.cueLists[0].cues[0].values.h1.pan).not.toBe(0.4);
    expect(app.programmer.h1.pan).toBe(s.cueLists[0].cues[0].values.h1.pan);
    expect(s.fixtures[0].p3).toEqual({ x: -1.5, y: 7.25, z: 0 });
    // (redo: "Move with it" again, the programmer's aims as they were too)
    app.redo();
    expect(s.cueLists[0].cues[0].values.h1).toMatchObject({ pan: 0.4, tilt: 0.3 });
    expect(app.programmer.h1).toEqual({ intensity: 1, pan: 0.4, tilt: 0.3 });
    // (and two Ctrl+Z from there: before the move, aims and all)
    app.undo(); app.undo();
    expect(s.fixtures[0].p3).toBeUndefined();
    expect(s.cueLists[0].cues[0].values.h1.pan).toBe(0.4);
    expect(app.programmer.h1).toEqual({ intensity: 1, pan: 0.4, tilt: 0.3 });
  });
  it('Ctrl+Z: one step, the move and the kept aims back together (a drag is one undo); redo both', async () => {
    const { app, s, move } = await setUp();
    await move();
    app.undo();
    expect(s.cueLists[0].cues[0].values.h1.pan).toBe(0.4);
    expect(app.programmer.h1).toEqual({ intensity: 1, pan: 0.4, tilt: 0.3 });
    expect(s.fixtures[0].p3).toBeUndefined();
    app.redo();
    expect(s.fixtures[0].p3).toEqual({ x: -1.5, y: 7.25, z: 0 });
    expect(s.cueLists[0].cues[0].values.h1.pan).not.toBe(0.4);
    expect(app.programmer.h1.pan).toBe(s.cueLists[0].cues[0].values.h1.pan);
  });
  it('the button does nothing once something else changed since (it took that back instead)', async () => {
    const { app, s, move, toast } = await setUp();
    await move();
    const kept = s.cueLists[0].cues[0].values.h1.pan, button = toast()!.a!;
    app.checkpoint();
    s.fixtures[0].name = 'Renamed';
    app.checkpoint();
    button.run();
    await tick();
    expect(toast()?.t).toMatch(/^Something else changed since/);
    expect(s.fixtures[0].name).toBe('Renamed');
    expect(s.cueLists[0].cues[0].values.h1.pan).toBe(kept);
    expect(app.programmer.h1.pan).toBe(kept);
  });
  it('only the programmer held an aim: the button puts it back, the move stays', async () => {
    const { app, s, move, toast } = await setUp();
    s.cueLists[0].cues[0].values.h1 = { intensity: 1 };
    app.checkpoint();
    await move();
    expect(app.programmer.h1.pan).not.toBe(0.4);
    toast()!.a!.run();
    expect(app.programmer.h1).toEqual({ intensity: 1, pan: 0.4, tilt: 0.3 });
    expect(s.fixtures[0].p3).toEqual({ x: -1.5, y: 7.25, z: 0 });
  });
});

// R20-10: a PAR moved turns to keep its spot; Undo and "Move with it" put its turn back too
describe('a fixed light keeps its spot', { timeout: 30000 }, () => {
  async function parUp() {
    const { app } = await freshApp();
    const { ui } = await import('./ui/ui.svelte');
    const s = app.show;
    s.fixtures.push({ id: 'p1', name: 'P1', typeId: 'gen-drgb', mode: app.types.get('gen-drgb').modes[0].name, universe: 0, address: 1, x: 0.3, y: 0.5, p3: { x: -2, y: 7.25, z: 0 }, rot: { yaw: 20, pitch: 150, roll: 0 } });
    app.checkpoint();
    let toast: { t: string; a?: { label: string; run: () => void } } | undefined;
    const orig = ui.toast.bind(ui);
    (ui as any).toast = (t: string, ms: number, a: any) => { toast = { t, a }; return orig(t, ms, a); };
    const move = async () => {
      const before = JSON.parse(JSON.stringify(s.fixtures));
      app.checkpoint();
      s.fixtures[0].p3 = { x: 0, y: 7.25, z: 0 };
      app.markDirty(0);
      app.lightsMoved(before);
      await tick();
    };
    return { app, s, move, toast: () => toast };
  }
  it('moved: turned towards the old spot, the toast says so; "Move with it" puts the turn back, the light stays', async () => {
    const { app, s, move, toast } = await parUp();
    expect(app.kinds.p1).toBe('par');
    await move();
    expect(toast()?.t).toBe('1 PAR turned to keep its spot');
    expect(s.fixtures[0].rot).not.toEqual({ yaw: 20, pitch: 150, roll: 0 });
    toast()!.a!.run();
    await tick();
    expect(s.fixtures[0].rot).toEqual({ yaw: 20, pitch: 150, roll: 0 });
    expect(s.fixtures[0].p3).toEqual({ x: 0, y: 7.25, z: 0 });
  });
  it('Ctrl+Z: the move and the turn back in one step', async () => {
    const { app, s, move } = await parUp();
    await move();
    app.undo();
    expect(s.fixtures[0].rot).toEqual({ yaw: 20, pitch: 150, roll: 0 });
    expect(s.fixtures[0].p3).toEqual({ x: -2, y: 7.25, z: 0 });
  });
  it('moveAim "with": it moves with its turn, the toast offers to keep the spot', async () => {
    const { s, move, toast } = await parUp();
    s.settings.moveAim = 'with';
    await move();
    expect(s.fixtures[0].rot).toEqual({ yaw: 20, pitch: 150, roll: 0 });
    expect(toast()?.t).toBe('Its beam moved with it');
    toast()!.a!.run();
    await tick();
    expect(s.fixtures[0].rot).not.toEqual({ yaw: 20, pitch: 150, roll: 0 });
    expect(toast()?.t).toBe('1 PAR turned to keep its spot');
  });
});
