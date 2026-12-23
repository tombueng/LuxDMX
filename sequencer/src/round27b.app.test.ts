// @vitest-environment happy-dom
// Round 27, batch B: the touring band's lighting person again. Focus that travels (positions by
// preset, per venue), a venue that knows how the rig hangs, lights not here tonight left out of
// chases, the set list on the day, an sACN priority next to a house desk, and the generic heads'
// stated range.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp } from './app.harness';
import { effectTargets } from './engine/engine';
import { EFFECT_MAP, paramsOf } from './engine/effects';
import { modeOf } from './model/library';

const fx = (app: any, id: string) => app.show.fixtures.find((f: { id: string }) => f.id === id)!;
const list = (cues: unknown[], id = 'L') => ({ id, name: 'Show', end: 'stop', cues });
const cue = (id: string, values: unknown) => ({ id, name: id, fade: 0, advance: { mode: 'manual' }, values });

describe('generic heads say their range', () => {
  it('gen-mover8 and the other generic heads: 540 / 270; a PAR none', async () => {
    const { app } = await freshApp();
    for (const id of ['gen-mover8', 'gen-mover16', 'gen-wash', 'gen-spotgobo', 'gen-endless', 'gen-profile', 'gen-roll', 'gen-headbar4'])
      expect(app.types.get(id).physical, id).toMatchObject({ panDeg: 540, tiltDeg: 270 });
    expect(app.types.get('gen-roll').physical.rollDeg).toBe(360);
    expect(app.types.get('gen-drgb').physical?.panDeg).toBeUndefined();
  });

  it('a generic head swapped for a 630 / 230 head goes over by angle, and the console\'s degrees agree', async () => {
    const { app } = await freshApp();
    const base = JSON.parse(JSON.stringify(app.types.get('gen-mover8')));
    const house = { ...base, id: 'user/house', source: 'user', manufacturer: 'Test', model: 'House head', physical: { panDeg: 630, tiltDeg: 230 } };
    app.addType(house);
    app.show.fixtures.push({ id: 'h', name: 'Head 1', typeId: 'gen-mover8', mode: '', universe: 0, address: 1, x: 0.5, y: 0.3 } as never);
    app.show.effects.push({ id: 'e1', name: 'Circle', kind: 'circle', fixtures: ['h'], params: {} } as never);
    app.show.cueLists.push(list([cue('q1', { h: { intensity: 1, pan: 0.3, tilt: 0.7 } })]) as never);
    app.checkpoint();
    // "pan 30" on the generic head: 30 degrees of its 540
    app.selected = ['h'];
    app.aimDeg({ pan: 30 });
    expect((app.programmer.h.pan - 0.5) * 540).toBeCloseTo(30, 6);
    app.programmer = {};
    app.replaceLights({ h: 1 }, app.types.get('user/house'), house.modes[0].name);
    const v = app.show.cueLists[0].cues[0].values.h;
    // the position the circle runs round lands where it did: -108 and 54 degrees
    expect((v.pan - 0.5) * 630).toBeCloseTo(-108, 3);
    expect((v.tilt - 0.5) * 230).toBeCloseTo(54, 3);
  });
});

describe('R27-8 lights not here tonight are left out of effects', () => {
  const eight = async () => {
    const { app, tick } = await freshApp();
    for (let k = 1; k <= 8; k++) app.show.fixtures.push({ id: `d${k}`, name: `Bar ${k}`, typeId: 'gen-dimmer', mode: '', universe: 0, address: k, x: k / 10, y: 0.5 } as never);
    app.show.groups.push({ id: 'g', name: 'Bars', fixtures: ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8'] } as never);
    app.show.effects.push({ id: 'e1', name: 'Chase', kind: 'chase', group: 'g', params: { speed: 4 } } as never);
    app.checkpoint();
    return { app, tick };
  };
  const targets = (app: any) => {
    const e = app.show.effects[0], def = EFFECT_MAP.get(e.kind)!;
    const modes = new Map(app.show.fixtures.map((f: any) => [f.id, modeOf(app.types.get(f.typeId), f.mode)]));
    return effectTargets(app.show, e, def, paramsOf(e.kind, e.params), modes as never).map((t) => t.fixture);
  };

  it('a chase over 8 with 2 away runs over the 6 that are here; back again: all 8', async () => {
    const { app } = await eight();
    expect(targets(app)).toHaveLength(8);
    app.setAbsent(['d3', 'd4'], true);
    expect(targets(app)).toEqual(['d1', 'd2', 'd5', 'd6', 'd7', 'd8']);
    app.setAbsent(['d3', 'd4'], false);
    expect(targets(app)).toHaveLength(8);
  });

  it('on the stage: never a moment with nothing lit, and the same show with the same lights away chases the same', async () => {
    const run = async () => {
      vi.useFakeTimers({ toFake: ['performance'] });
      const { app, tick } = await eight();
      app.setAbsent(['d3', 'd4'], true);
      app.fireWidget({ id: 'wfx', type: 'effect', effect: 'e1', action: 'toggle' } as never, true);
      const seq: string[] = [];
      for (let i = 0; i < 48; i++) {
        vi.advanceTimersByTime(125);     // (120 BPM, a chase step of half a beat: two samples a step)
        tick();
        seq.push(app.show.fixtures.filter((f: any) => !f.absent && (app.stageNow[f.id]?.intensity ?? 0) > 0.5).map((f: any) => f.id).join('+') || '-');
      }
      vi.useRealTimers();
      return seq;
    };
    const a = await run(), b = await run();
    expect(a.slice(1).filter((s) => s === '-')).toHaveLength(0);      // (before: d1 d2 d2 - - - - d5 ... a dark gap each round)
    expect(a.filter((s) => s.includes('d3') || s.includes('d4'))).toHaveLength(0);
    expect(a).toEqual(b);
  });

  it('the programmer\'s fan spaces over the heads that are here', async () => {
    const { app } = await freshApp();
    for (let k = 1; k <= 3; k++) app.show.fixtures.push({ id: `h${k}`, name: `Head ${k}`, typeId: 'gen-mover8', mode: '', universe: 0, address: k * 10, x: k / 4, y: 0.3 } as never);
    app.checkpoint();
    app.setAbsent(['h2'], true);
    app.selected = ['h1', 'h2', 'h3'];
    app.fan(0.5);
    expect(app.programmer.h1.pan).toBeCloseTo(0.25, 6);
    expect(app.programmer.h3.pan).toBeCloseTo(0.75, 6);
    expect(app.programmer.h2?.pan).toBeUndefined();
  });
});
