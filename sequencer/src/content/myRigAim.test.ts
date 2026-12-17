import { describe, expect, it } from 'vitest';
import { aimsOf } from './looks';
import { myRig, SIZES, type Spot } from './myRig';
import { GENERIC, kindOf, modeOf } from '../model/library';
import { emptyShow } from '../model/format';
import { opticsOf } from '../model/fixtureSetup';
import { beamDir, customRoom, defaultPlace, groundAt, pivotOf } from '../stage3d/geometry';

describe('the starter looks point the heads', () => {
  it('hung ones land on the stage in every size, front truss or back; the crowd look goes out over the crowd', () => {
    for (const { size, id } of SIZES) for (const spot of ['front', 'back', 'floor', 'floorfront'] as Spot[]) {
      const s = emptyShow(), room = customRoom(size), type = GENERIC.find((g) => g.id === 'gen-mover16')!;
      let n = 0; myRig(s, [{ type, count: 4, name: 'Head', spot }], size, (p) => `${p}${++n}`);
      const aim = aimsOf(s);
      for (const f of s.fixtures) {
        const a = aim(f.id)!, def = defaultPlace(f, kindOf(modeOf(type, f.mode)), room), p = f.p3 ?? def.p, rot = f.rot ?? def.rot, o = opticsOf(f, type);
        const from = pivotOf(p, rot), d = beamDir(a.stage!.pan, a.stage!.tilt, rot, o), say = `${id} ${spot} ${f.name}`;
        if (!spot.startsWith('floor')) {
          const t = (groundAt(0, 0, room) - from.y) / d.y, x = from.x + d.x * t, z = from.z + d.z * t;
          expect(t, say).toBeGreaterThan(0); expect(Math.abs(x), say).toBeLessThan(size.w / 2); expect(Math.abs(z - room.zc), say).toBeLessThan(size.d / 2);
        } else expect(d.y, say).toBeGreaterThan(0.2);
        expect(beamDir(a.crowd!.pan, a.crowd!.tilt, rot, o).z, say).toBeGreaterThan(0.3);
      }
    }
  });
});
