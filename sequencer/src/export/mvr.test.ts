// @vitest-environment happy-dom
// MVR out and back in, and the DXF plan: a show's rig written as an .mvr, opened again as a new
// show (places within a millimetre, the same turns, addresses, numbers, names, types), a file the
// way another program writes one (groups with their own matrix, "universe.address", a type only
// guessed from its name), and the plan's entities.
import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { emptyShow } from '../model/format';
import type { Fixture, FixtureType, Show } from '../model/types';
import { toWorld, type Rot } from '../stage3d/geometry';
import { axesOf, boxGlb, clampOf, mvrArchive, mvrScene, placeAt, rotOf, stableUuid } from './mvr';
import { rigScene } from './rigScene';
import { toDxf } from './dxf';
import { fromMvrFile, guessGeneric, parseAddress, parseMatrix } from '../import/mvr';

const SPOT: FixtureType = { id: 'ofl:acme/spot-300', manufacturer: 'Acme', model: 'Spot 300', source: 'ofl', modes: [{ name: 'Basic', channels: [{ name: 'Pan', attr: 'pan' }, { name: 'Tilt', attr: 'tilt' }, { name: 'Dimmer', attr: 'intensity' }] }] };
const fx = (o: Partial<Fixture> & Pick<Fixture, 'id' | 'name' | 'typeId' | 'mode'>): Fixture => ({ universe: 0, address: 1, x: 0.5, y: 0.5, ...o });

function rig(): Show {
  const s = emptyShow('Club night');
  s.fixtureTypes = [SPOT];
  s.fixtures = [
    fx({ id: 'a', name: 'Spot L', num: 11, typeId: SPOT.id, mode: 'Basic', universe: 2, address: 100, p3: { x: -2.25, y: 4.65, z: 1.5 }, rot: { yaw: 0, pitch: 0, roll: 180 } }),
    fx({ id: 'b', name: 'Spot R', num: 12, typeId: SPOT.id, mode: 'Basic', universe: 2, address: 103, p3: { x: 2.25, y: 4.65, z: 1.5 }, rot: { yaw: 35, pitch: -20, roll: 160 } }),
    // no place of its own: where its kind puts it in the hall (on a truss)
    fx({ id: 'c', name: 'Wash PAR', num: 3, typeId: 'gen-drgb', mode: '4 ch', universe: 0, address: 1, x: 0.3, y: 0.9 }),
    fx({ id: 'd', name: 'Floor bar', typeId: 'gen-bar8', mode: '24 ch', universe: 1, address: 7, p3: { x: 0.4, y: 1.2, z: 3.9 }, rot: { yaw: -90, pitch: 45, roll: 0 } }),
    fx({ id: 'e', name: 'Not here', typeId: 'gen-dimmer', mode: '1 ch', universe: 0, address: 9, absent: true }),
  ];
  s.settings.stage3d = { rig: [{ id: 'truss1', kind: 'truss', a: { x: -3, y: 5, z: 1.5 }, b: { x: 3, y: 5, z: 1.5 } }, { id: 'tower1', kind: 'tower', at: { x: -3, z: 1.5 }, h: 5.3 }] };
  return s;
}
const beam = (r: Rot) => toWorld({ x: 0, y: 1, z: 0 }, r), front = (r: Rot) => toWorld({ x: 0, y: 0, z: 1 }, r);
const close = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, d: number) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.z - b.z)) <= d;
const noLibrary = async () => undefined;

describe('MVR export', () => {
  it('a valid scene description: layers, a Fixture per light here tonight, the trusses, the zip', () => {
    const s = rig(), { bytes } = mvrArchive(s);
    const files = unzipSync(bytes);
    expect(Object.keys(files)[0]).toBe('GeneralSceneDescription.xml');
    const doc = new DOMParser().parseFromString(strFromU8(files['GeneralSceneDescription.xml']), 'application/xml');
    const root = doc.documentElement;
    expect(root.localName).toBe('GeneralSceneDescription');
    expect(root.getAttribute('verMajor')).toBe('1');
    const fixtures = [...doc.getElementsByTagName('Fixture')];
    expect(fixtures.map((f) => f.getAttribute('name'))).toEqual(['Spot L', 'Spot R', 'Wash PAR', 'Floor bar']);
    const spot = fixtures[0], txt = (el: Element, n: string) => el.getElementsByTagName(n)[0]?.textContent;
    expect(txt(spot, 'GDTFSpec')).toBe('Acme@Spot_300.gdtf');
    expect(txt(spot, 'GDTFMode')).toBe('Basic');
    expect(txt(spot, 'FixtureID')).toBe('11');
    expect(txt(spot, 'Address')).toBe(String(2 * 512 + 100));
    expect(txt(fixtures[2], 'GDTFSpec')).toBe('Generic@Dimmer_+_RGB.gdtf');
    // a head hung straight, facing the audience: GDTF's own way round, the identity (and mm, Z up, Y
    // upstage); its origin the clamp on the truss's bottom chord (5 m), not its body 0.35 m under it
    expect(txt(spot, 'Matrix')).toBe('{1,0,0}{0,1,0}{0,0,1}{-2250,-1500,5000}');
    // the bar standing on the deck: its base where it is
    expect(txt(fixtures[3], 'Matrix')!.endsWith('{400,-3900,1200}')).toBe(true);
    // no light without an id: the floor bar has no number, it gets the first one free
    expect(fixtures.map((f) => txt(f, 'FixtureID'))).toEqual(['11', '12', '3', '1']);
    expect(fixtures.map((f) => txt(f, 'FixtureIDNumeric'))).toEqual(['11', '12', '3', '1']);
    // uuids stay the same from one export to the next, and differ per light
    const u = fixtures.map((f) => f.getAttribute('uuid'));
    expect(new Set(u).size).toBe(4);
    expect(u[0]).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-5[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/);
    expect(mvrScene(structuredClone(s)).xml).toBe(mvrScene(s).xml);
    // your truss and tower, and the hall's truss the PAR hangs on, each with a box of its length
    const trusses = [...doc.getElementsByTagName('Truss')];
    expect(trusses.map((t) => t.getAttribute('name'))).toEqual(['Room truss 3 (15.8 m)', 'Truss 6 m', 'Tower 5.3 m']);
    for (const t of trusses) expect(files[t.getElementsByTagName('Geometry3D')[0].getAttribute('fileName')!]).toBeDefined();
    expect(files['truss_6000mm.glb']).toBeDefined();
  });
  it('the box is a well-formed glTF binary', () => {
    const b = boxGlb(4), dv = new DataView(b.buffer);
    expect(dv.getUint32(0, true)).toBe(0x46546c67);
    expect(dv.getUint32(8, true)).toBe(b.length);
    const jl = dv.getUint32(12, true), json = JSON.parse(strFromU8(b.slice(20, 20 + jl)));
    expect(json.accessors[0].max).toEqual([4, 0.15, 0.15]);
    expect(dv.getUint32(20 + jl, true)).toBe(json.buffers[0].byteLength);
    expect(b.length % 4).toBe(0);
  });
  it('turns go into the matrix and come back as the same turn', () => {
    for (const r of [{ yaw: 0, pitch: 0, roll: 0 }, { yaw: 0, pitch: 0, roll: 180 }, { yaw: 35, pitch: -20, roll: 160 }, { yaw: -90, pitch: 45, roll: 0 }, { yaw: 120, pitch: 89, roll: -30 }, { yaw: 10, pitch: 90, roll: 0 }]) {
      const back = rotOf(axesOf(r));
      expect(close(beam(back), beam(r), 1e-4)).toBe(true);
      expect(close(front(back), front(r), 1e-4)).toBe(true);
    }
    // a hung light's clamp is up its own axis, tipped as it's tipped; and back exactly
    for (const r of [{ yaw: 0, pitch: 0, roll: 180 }, { yaw: 30, pitch: 140, roll: 0 }, { yaw: 35, pitch: -20, roll: 160 }]) {
      const p = { x: 1, y: 6, z: -2 }, o = clampOf(p, r), u = beam(r);
      expect(Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z)).toBeCloseTo(0.35, 6);
      expect(close(o, { x: p.x - u.x * 0.35, y: p.y - u.y * 0.35, z: p.z - u.z * 0.35 }, 1e-9)).toBe(true);
      expect(o.y).toBeGreaterThan(p.y);
      expect(close(placeAt(o, r), p, 1e-9)).toBe(true);
    }
    expect(clampOf({ x: 1, y: 1.2, z: 0 }, { yaw: 0, pitch: 45, roll: 0 })).toEqual({ x: 1, y: 1.2, z: 0 });
    expect(stableUuid('x')).toBe(stableUuid('x'));
    expect(stableUuid('x')).not.toBe(stableUuid('y'));
  });
});

describe('MVR import', () => {
  it('round trip: the show back from its .mvr, places within 1 mm, turns, addresses, numbers, types', async () => {
    const s = rig(), sc = rigScene(s);
    const { show, report } = await fromMvrFile(mvrArchive(s).bytes, noLibrary, 'Club night');
    expect(report.fixtures).toBe(4);
    expect(report.guessed).toBe(0);
    expect(show.fixtures.map((f) => f.name)).toEqual(['Spot L', 'Spot R', 'Wash PAR', 'Floor bar']);
    show.fixtures.forEach((f, i) => {
      const was = sc.lights[i];
      expect(close(f.p3!, was.p, 0.001)).toBe(true);
      expect(close(beam(f.rot!), beam(was.rot), 1e-4)).toBe(true);
      expect(close(front(f.rot!), front(was.rot), 1e-4)).toBe(true);
      expect([f.universe, f.address]).toEqual([was.f.universe, was.f.address]);
      expect(f.typeId).toBe(was.f.typeId);
      expect(f.mode).toBe(was.f.mode);
      expect(f.num).toBe(was.f.num ?? 1);                                // (the bar had none: it got 1)
    });
    expect(show.fixtureTypes.map((t) => t.id)).toEqual([SPOT.id]);
    // the trusses are yours now (the hall's one too), the tower stands where it stood
    const pieces = show.settings.stage3d!.rig!;
    const t6 = pieces.find((p) => p.kind === 'truss' && Math.abs(p.a.x + 3) < 0.001)!;
    expect(t6.kind === 'truss' && close(t6.a, { x: -3, y: 5, z: 1.5 }, 0.001) && close(t6.b, { x: 3, y: 5, z: 1.5 }, 0.001)).toBe(true);
    expect(pieces.filter((p) => p.kind === 'truss')).toHaveLength(2);
    expect(pieces.find((p) => p.kind === 'tower')).toEqual({ id: 'tower1', kind: 'tower', at: { x: -3, z: 1.5 }, h: 5.3 });
    expect(report.lengthGuessed).toBe(0);
    // every light on the plan of its new stage; the uuids kept, so the next export matches them
    for (const f of show.fixtures) { expect(f.x).toBeGreaterThan(0); expect(f.x).toBeLessThan(1); expect(f.y).toBeGreaterThan(0); expect(f.y).toBeLessThan(1); }
    const again = mvrScene(show).xml, first = mvrScene(s).xml, uu = (x: string) => [...x.matchAll(/<Fixture name="[^"]*" uuid="([^"]+)"/g)].map((m) => m[1]);
    expect(uu(again)).toEqual(uu(first));
    // (its stage has no trusses of its own: a light without a 3D place still gets one, nothing throws)
    delete show.fixtures[2].p3;
    expect(rigScene(show).lights[2].p.y).toBeGreaterThan(2);
  });
  it('a file from another program: groups with their own place, universe.address, types from the library or guessed', async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<GeneralSceneDescription verMajor="1" verMinor="5"><Scene><Layers>
  <Layer name="Rig" uuid="L1"><ChildList>
    <GroupObject name="FOH" uuid="G1"><Matrix>{1,0,0}{0,1,0}{0,0,1}{0,-6000,0}</Matrix><ChildList>
      <Fixture name="Wash 1" uuid="F1"><Matrix>{1,0,0}{0,1,0}{0,0,1}{1000,0,7000}</Matrix>
        <GDTFSpec>Robe_Lighting@Robin_600_LEDWash.gdtf</GDTFSpec><GDTFMode>Mode 1</GDTFMode><FixtureID>101</FixtureID>
        <Addresses><Address break="0">2.010</Address></Addresses></Fixture>
    </ChildList></GroupObject>
    <Fixture name="House 1" uuid="F2"><GDTFSpec>Generic@Dimmer.gdtf</GDTFSpec><GDTFMode>1 ch</GDTFMode><FixtureID>1</FixtureID><Addresses><Address break="0">513</Address></Addresses></Fixture>
    <Fixture name="Mystery" uuid="F3"><GDTFSpec>Acme@Thing.gdtf</GDTFSpec><GDTFMode>x</GDTFMode><FixtureID>101</FixtureID></Fixture>
    <Truss name="Box truss 4m" uuid="T1"><Matrix>{1,0,0}{0,1,0}{0,0,1}{-2000,-3000,6150}</Matrix></Truss>
    <Truss name="Ladder" uuid="T2"><Matrix>{0,1,0}{-1,0,0}{0,0,1}{0,0,5150}</Matrix></Truss>
    <SceneObject name="Stage" uuid="S1"/>
  </ChildList></Layer>
</Layers></Scene></GeneralSceneDescription>`;
    const asked: string[] = [];
    const lib = async (m: string, n: string) => { asked.push(`${m}|${n}`); return n === 'Thing' ? { ...SPOT, id: 'ofl:acme/thing', model: 'Thing' } : undefined; };
    const { show, report } = await fromMvrFile(xml, lib);
    expect(asked).toEqual(['Robe Lighting|Robin 600 LEDWash', 'Acme|Thing']);
    const [wash, house, mystery] = show.fixtures;
    // (the group's 6 m downstage added; hung, its origin is its clamp: it hangs 0.35 m under it)
    expect(close(wash.p3!, { x: 1, y: 6.65, z: 6 }, 1e-6)).toBe(true);
    expect(wash.typeId).toBe('gen-wash');
    expect([wash.universe, wash.address, wash.num]).toEqual([1, 10, 101]);
    expect([house.typeId, house.universe, house.address, house.num]).toEqual(['gen-dimmer', 1, 1, 1]);
    expect(mystery.typeId).toBe('ofl:acme/thing');
    expect(mystery.num).toBeUndefined();                                      // (101 is the wash's)
    expect(report).toMatchObject({ fixtures: 3, exact: 2, guessed: 1, guessedNames: ['Robe_Lighting@Robin_600_LEDWash.gdtf'], trusses: 2, lengthGuessed: 1, unpatched: 1, skipped: { SceneObject: 1 } });
    expect([mystery.universe, mystery.address]).toEqual([1, 24]);            // after the last one used (the wash: 10..23)
    const [t4, ladder] = show.settings.stage3d!.rig!;
    expect(t4).toEqual({ id: 'truss1', kind: 'truss', a: { x: -2, y: 6, z: 3 }, b: { x: 2, y: 6, z: 3 } });
    expect(ladder).toEqual({ id: 'truss2', kind: 'truss', a: { x: 0, y: 5, z: 0 }, b: { x: 0, y: 5, z: -3 } });
    expect(show.settings.stage3d!.room).toBe('custom');
  });
  it('addresses, matrices and names', () => {
    expect(parseAddress('1')).toEqual({ universe: 0, address: 1 });
    expect(parseAddress('512')).toEqual({ universe: 0, address: 512 });
    expect(parseAddress('513')).toEqual({ universe: 1, address: 1 });
    expect(parseAddress('3.045')).toEqual({ universe: 2, address: 45 });
    expect(parseAddress('x')).toBeUndefined();
    expect(parseMatrix('garbage').u).toEqual([1, 0, 0]);
    expect(guessGeneric('Martin MAC Aura XB').id).toBe('gen-wash');
    expect(guessGeneric('Robe Robin T1 Profile').id).toBe('gen-spotgobo');
    expect(guessGeneric('Clay Paky Sharpy').id).toBe('gen-mover16');
    expect(guessGeneric('Cameo Flat PAR 1 RGBW').id).toBe('gen-drgb');
    expect(guessGeneric('ETC Source Four 750').id).toBe('gen-dimmer');
    expect(guessGeneric('Martin Atomic 3000').id).toBe('gen-strobe');
  });
  it('not an MVR: said', async () => {
    await expect(fromMvrFile('<Workspace/>', noLibrary)).rejects.toThrow(/not an MVR/);
    await expect(fromMvrFile(new Uint8Array([1, 2, 3]), noLibrary)).rejects.toThrow(/damaged/);
  });
});

describe('DXF plan', () => {
  it('an entity per light, labelled with its address; trusses as double lines; the stage edge', () => {
    const s = rig(), d = toDxf(s), lines = d.split('\r\n');
    const entities = (type: string, layer: string) => lines.filter((l, i) => l === type && lines[i - 1] === '0' && lines[i + 2] === layer).length;
    expect(entities('CIRCLE', 'LIGHTS')).toBe(4);                 // (the one not here tonight left out)
    expect(entities('TEXT', 'LIGHT_LABELS')).toBe(4);
    expect(d).toContain('11 Spot L  3.100');
    expect(entities('LINE', 'TRUSS')).toBe(2 * 4 + 4);             // two trusses (4 lines each), a tower (a square)
    expect(entities('LINE', 'STAGE')).toBe(4);
    expect(lines[1]).toBe('SECTION');
    expect(lines.slice(-2)).toEqual(['EOF', '']);
    // a name with an umlaut goes as \\U+ (R12 is 8-bit)
    s.fixtures[0].name = 'Spot Bühne';
    expect(toDxf(s)).toContain('Spot B\\U+00FChne');
  });
});
