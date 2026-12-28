// @vitest-environment happy-dom
// R45-2: every show has a strobe limit unless it says otherwise: a new show, the starter looks, a
// file from before without one. 3 flashes a second; a file that sets its own keeps it, and "no
// limit" chosen in the app travels with the file.
import { describe, expect, it } from 'vitest';
import { Engine, OUT_FPS } from './engine/engine';
import { DEFAULT_STROBE_MAX, limitHz, NO_STROBE_LIMIT, SAFE_HZ, strobeMaxOf } from './engine/flashLimit';
import { emptyShow, parseShow, serializeShow } from './model/format';
import type { Show } from './model/types';
import { freshApp } from './app.harness';

// a Drop's strobe (0.85 of a light's strobe channel, a bar blinking its level) for `secs`: its flashes
function dropOnsets(show: Show, secs = 4) {
  let t = 0;
  show.fixtures = [{ id: 'b', name: 'B', typeId: 'gen-bar8', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 }];
  const e = new Engine(() => show, () => t);
  e.live = { b: { intensity: 1, color: { r: 1, g: 1, b: 1 }, strobe: 0.85 } };
  const out: number[] = []; let on = false;
  for (let k = 0; k < secs * OUT_FPS; k++) { t = 1 + k / OUT_FPS; const v = e.tick().frames.get(0)![0]; if (v > 127 && !on) out.push(t); on = v > 127; }
  return out;
}
const minGap = (o: number[]) => Math.min(...o.slice(1).map((t, i) => t - o[i]));

describe('a strobe limit by default (R45-2)', () => {
  it('not set: 3 a second; 1: none; a number of its own: that', () => {
    expect(limitHz(strobeMaxOf(undefined))).toBeCloseTo(SAFE_HZ);
    expect(DEFAULT_STROBE_MAX * 20).toBeCloseTo(3);
    expect(limitHz(strobeMaxOf(NO_STROBE_LIMIT))).toBe(Infinity);
    expect(limitHz(strobeMaxOf(0.25))).toBeCloseTo(5);
  });
  it('a new show: a Drop flashes no faster than 3 a second on the wire', () => {
    const o = dropOnsets(emptyShow());
    expect(o.length).toBeGreaterThan(5);
    expect(minGap(o)).toBeGreaterThanOrEqual(1 / SAFE_HZ - 1 / OUT_FPS - 1e-6);
  });
  it('no limit chosen: the Drop as fast as it goes, and the file says so', () => {
    const s = emptyShow(); s.settings.strobeMax = NO_STROBE_LIMIT;
    expect(minGap(dropOnsets(s))).toBeLessThan(0.25);
    expect(parseShow(serializeShow(s)).settings.strobeMax).toBe(1);
  });
  it('a file from 1.19.0 without one gets the limit; one with its own keeps it', () => {
    const old = JSON.parse(serializeShow(emptyShow()));
    old.formatVersion = '1.19.0'; delete old.settings.strobeMax;
    const a = parseShow(JSON.stringify(old));
    expect(a.settings.strobeMax).toBeUndefined();          // (nothing written into it)
    expect(minGap(dropOnsets(a))).toBeGreaterThanOrEqual(1 / SAFE_HZ - 1 / OUT_FPS - 1e-6);
    old.settings.strobeMax = 0.5;
    expect(parseShow(JSON.stringify(old)).settings.strobeMax).toBe(0.5);
  });
  it('the starter looks on a new show are held to it too (the app reads the same setting)', async () => {
    const { app } = await freshApp();
    app.addFixtures('gen-drgbws', '', 2, 0, 'P');
    expect(app.makeStarterLooks()).toBeGreaterThan(0);
    expect(app.show.settings.strobeMax).toBeUndefined();
    expect(limitHz(strobeMaxOf(app.show.settings.strobeMax))).toBeCloseTo(3);
  });
});
