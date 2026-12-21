// The rig as an MVR file (My Virtual Rig, the General Scene Description of DIN SPEC 15800, as
// GDTF-share.com has it), for CAD and the big desks: Vectorworks Spotlight, grandMA3, Capture,
// Depence, WYSIWYG and the rest read it. A .mvr is a zip with GeneralSceneDescription.xml at its
// root. What goes in:
//   - a "Lights" layer: a <Fixture> per light that's here tonight, its name, number (FixtureID),
//     DMX address (absolute: universe * 512 + address, our universe 0 is the file's universe 1),
//     where it hangs and how it's turned (Matrix), and its type as a GDTF file name
//     ("Maker@Model.gdtf"; the generic ones "Generic@<what it is>.gdtf"). No .gdtf files go along:
//     the program that opens it maps the name onto its own library (or asks).
//   - a "Rigging" layer: the trusses that carry lights (the room's, and every piece of yours) and
//     your towers, as <Truss> objects with a plain box of their size (a .glb in the archive), so
//     CAD shows where they are and how long they are; a box corner block (a 0.3 m cube <Truss>,
//     "corner_300mm.glb") wherever two of your trusses' ends meet.
//   - a "Staging" layer: your stage decks as <SceneObject>s with a box of their size
//     ("deck_<w>x<d>x<h>mm.glb", plate across X, deep along Y, its top h up: the origin is its
//     corner on the floor, downstage left).
//   - luxdmx-types.json: the show's own fixture types, by the GDTF name the fixtures say. Others
//     ignore it; opened here again, every light comes back as the type it was.
//
// Coordinates: MVR is millimetres, Z up, right-handed. Ours is metres, y up, the audience at +z. So
// MVR X = x, MVR Y = -z (upstage is +Y, as a plan is drawn with the audience at the bottom), MVR
// Z = y. A light's own frame: GDTF draws a fixture hanging with its beam down -Z, which is our head
// hanging (roll 180) with its beam (+y in its own frame) pointing down: its own x is -X, y is -Z
// and z (its front) is -Y. A hung head facing the audience is the identity matrix.
// Matrix: {u}{v}{w}{o}: the light's X, Y and Z axes in the scene and its origin (mm).
// The origin: a GDTF fixture's is its clamp or base plate. A light standing somewhere has its base
// where we keep it (p3). A hung light's p3 is TRUSS_HANG under the truss's bottom chord (where its
// body starts, the clamp drawn above it), so its origin goes up to the clamp: TRUSS_HANG back along
// its own up (its base faces down when it hangs, so that's up towards the truss, tipped as it's
// tipped). Opened again (ours or anyone's file) a hung light comes back down by as much.
// FixtureID: the light's number, else the next free number (never an empty one: MA3 and Vectorworks
// take an empty FixtureID as "no id" and some refuse the light).
import { strToU8, zipSync, type Zippable } from 'fflate';
import type { FixtureType, Show } from '../model/types';
import { toWorld, TRUSS_HANG, type Rot, type V3 } from '../stage3d/geometry';
import { rigScene } from './rigScene';

export type M3 = [number, number, number];
export interface Mat { u: M3; v: M3; w: M3; o: M3 }

// ---- the two frames
export const toMvr = (v: V3): M3 => [v.x, -v.z, v.y];
export const fromMvr = (m: M3): V3 => ({ x: m[0], y: m[2], z: -m[1] });
// a light's turn as the matrix's three axes (in the scene, MVR frame)
export function axesOf(rot: Rot): { u: M3; v: M3; w: M3 } {
  return { u: toMvr(toWorld({ x: -1, y: 0, z: 0 }, rot)), v: toMvr(toWorld({ x: 0, y: 0, z: -1 }, rot)), w: toMvr(toWorld({ x: 0, y: -1, z: 0 }, rot)) };
}
// hung: its base (its own up) faces down
const upOf = (rot: Rot) => toWorld({ x: 0, y: 1, z: 0 }, rot);
export const hungBy = (rot: Rot) => upOf(rot).y < -1e-3;
// where the file's origin is for a light at p turned rot (the clamp of a hung one), and back
export function clampOf(p: V3, rot: Rot): V3 {
  if (!hungBy(rot)) return { ...p };
  const u = upOf(rot);
  return { x: p.x - u.x * TRUSS_HANG, y: p.y - u.y * TRUSS_HANG, z: p.z - u.z * TRUSS_HANG };
}
export function placeAt(o: V3, rot: Rot): V3 {
  if (!hungBy(rot)) return { ...o };
  const u = upOf(rot);
  return { x: o.x + u.x * TRUSS_HANG, y: o.y + u.y * TRUSS_HANG, z: o.z + u.z * TRUSS_HANG };
}
const RAD = Math.PI / 180;
const unit = (a: M3): M3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const ang = (r: number) => { let d = Math.round((r / RAD) * 100) / 100; if (d <= -180) d += 360; return d + 0; };
// ... and back: yaw, pitch, roll (degrees) from the axes (our frame: R = Ry(yaw) Rx(pitch) Rz(roll))
export function rotOf(m: { u: M3; v: M3; w: M3 }): Rot {
  const ax = fromMvr(unit(m.u)), az = fromMvr(unit(m.v)), ay = fromMvr(unit(m.w));
  // (the light's own axes in our world: x = -u, z = -v, y = -w)
  const X = { x: -ax.x, y: -ax.y, z: -ax.z }, Y = { x: -ay.x, y: -ay.y, z: -ay.z }, Z = { x: -az.x, y: -az.y, z: -az.z };
  const sp = Math.max(-1, Math.min(1, -Z.y)), pitch = Math.asin(sp);
  if (Math.abs(sp) > 0.99999) return { yaw: ang(Math.atan2(-X.z, X.x)), pitch: ang(pitch), roll: 0 };
  return { yaw: ang(Math.atan2(Z.x, Z.z)), pitch: ang(pitch), roll: ang(Math.atan2(X.y, Y.y)) };
}

const n = (x: number, d = 6) => { const r = Math.round(x * 10 ** d) / 10 ** d; return Object.is(r, -0) ? '0' : String(r); };
const vec = (a: M3, d = 6) => `{${a.map((x) => n(x, d)).join(',')}}`;
export const matrixText = (m: Mat) => `${vec(m.u)}${vec(m.v)}${vec(m.w)}${vec(m.o, 3)}`;
const mm = (p: V3): M3 => toMvr(p).map((x) => x * 1000) as M3;

// a truss along a..b: its X along it, Z as near up as it can be, origin at a (mm)
function alongMat(a: V3, b: V3): Mat {
  const x = unit(toMvr({ x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }));
  let up: M3 = [0, 0, 1];
  if (Math.abs(x[2]) > 0.99) up = [0, -1, 0];          // (standing up: a tower; its Z faces the audience)
  const dot = up[0] * x[0] + up[1] * x[1] + up[2] * x[2];
  const w = unit([up[0] - dot * x[0], up[1] - dot * x[1], up[2] - dot * x[2]]);
  const v: M3 = [w[1] * x[2] - w[2] * x[1], w[2] * x[0] - w[0] * x[2], w[0] * x[1] - w[1] * x[0]];
  return { u: x, v, w, o: mm(a) };
}

// ---- names
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const fileWord = (s: string) => s.trim().replace(/[\\/:*?"<>|@]+/g, '').replace(/\s+/g, '_');
// the GDTF file name a light's type goes by: a GDTF type its own file, else "Maker@Model.gdtf"
export function specOf(t: FixtureType | undefined): string {
  if (t?.source === 'gdtf' && t.ref && /\.gdtf$/i.test(t.ref)) return t.ref;
  return `${fileWord(t?.manufacturer ?? '') || 'Generic'}@${fileWord(t?.model ?? '') || 'Fixture'}.gdtf`;
}

// A UUID that stays the same for the same light (Vectorworks and MA3 match lights on updates by it)
export function stableUuid(key: string): string {
  let hex = '';
  for (let s = 0; s < 4; s++) {
    let h = (0x811c9dc5 ^ Math.imul(s + 1, 0x9e3779b9)) >>> 0;
    for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    hex += (h >>> 0).toString(16).padStart(8, '0');
  }
  const c = hex.split('');
  c[12] = '5'; c[16] = '89ab'[parseInt(c[16], 16) & 3];
  const x = c.join('').toUpperCase();
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

// ---- a plain box for a truss or a tower (glTF binary, metres): `len` along X from 0, `s` square
// round its middle line
export function boxGlb(len: number, s = 0.3): Uint8Array {
  const h = s / 2;
  return boxBetween([0, -h, -h], [len, h, h], 'truss');
}
// a box from lo to hi (glTF frame), as boxGlb's
export function boxBetween(lo: number[], hi: number[], name = 'truss'): Uint8Array {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let a = 0; a < 3; a++) for (const sign of [1, -1]) {
    const b = (a + 1) % 3, c = (a + 2) % 3, base = pos.length / 3;
    let corners: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    if (sign < 0) corners = corners.reverse();
    for (const [cb, cc] of corners) {
      const p = [0, 0, 0], nn = [0, 0, 0];
      p[a] = sign > 0 ? hi[a] : lo[a]; p[b] = cb ? hi[b] : lo[b]; p[c] = cc ? hi[c] : lo[c]; nn[a] = sign;
      pos.push(...p); nor.push(...nn);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const P = new Float32Array(pos), N = new Float32Array(nor), I = new Uint16Array(idx);
  const binLen = P.byteLength + N.byteLength + I.byteLength, binPad = (4 - (binLen % 4)) % 4;
  const json = JSON.stringify({
    asset: { version: '2.0', generator: 'LuxDMX Sequencer' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name }],
    materials: [{ name, pbrMetallicRoughness: { baseColorFactor: [0.75, 0.76, 0.78, 1], metallicFactor: 0.8, roughnessFactor: 0.4 } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    buffers: [{ byteLength: binLen + binPad }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: P.byteLength, target: 34962 }, { buffer: 0, byteOffset: P.byteLength, byteLength: N.byteLength, target: 34962 },
      { buffer: 0, byteOffset: P.byteLength + N.byteLength, byteLength: I.byteLength, target: 34963 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: lo, max: hi }, { bufferView: 1, componentType: 5126, count: 24, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' }],
  });
  const J = strToU8(json), jPad = (4 - (J.length % 4)) % 4, jLen = J.length + jPad, total = 12 + 8 + jLen + 8 + binLen + binPad;
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jLen, true); dv.setUint32(16, 0x4e4f534a, true); out.set(J, 20); out.fill(0x20, 20 + J.length, 20 + jLen);
  let o = 20 + jLen;
  dv.setUint32(o, binLen + binPad, true); dv.setUint32(o + 4, 0x004e4942, true); o += 8;
  out.set(new Uint8Array(P.buffer), o); o += P.byteLength;
  out.set(new Uint8Array(N.buffer), o); o += N.byteLength;
  out.set(new Uint8Array(I.buffer), o);
  return out;
}

export const TYPES_FILE = 'luxdmx-types.json';
// where a show opened from an MVR keeps the file's uuids (by light id), so the next export keeps them
export const MVR_EXT = 'org.luxdmx.mvr';
export interface MvrTypes { format: 'luxdmx-mvr-types'; version: 1; types: FixtureType[]; spec: Record<string, string> }
export interface MvrOut { xml: string; files: Record<string, Uint8Array>; lights: number; trusses: number; decks: number; absent: number }

// The scene description and the files that go with it
export function mvrScene(show: Show): MvrOut {
  const sc = rigScene(show), seed = show.meta.created || show.meta.name;
  const kept = (show.extensions?.[MVR_EXT] as { uuids?: Record<string, string> } | undefined)?.uuids ?? {};
  const files: Record<string, Uint8Array> = {};
  const spec: Record<string, string> = {}, used = new Map<string, FixtureType>();
  const out: string[] = [];
  const line = (s: string, d: number) => out.push(`${'  '.repeat(d)}${s}`);
  line('<?xml version="1.0" encoding="UTF-8" standalone="no" ?>', 0);
  line('<GeneralSceneDescription verMajor="1" verMinor="6" provider="LuxDMX Sequencer" providerVersion="1">', 0);
  line('<UserData/>', 1);
  line('<Scene>', 1);
  line('<AUXData/>', 2);
  line('<Layers>', 2);
  line(`<Layer name="Lights" uuid="${stableUuid(`${seed}|layer|lights`)}">`, 3);
  line('<ChildList>', 4);
  // (a light without a number: the next one no light has)
  const nums = new Set(sc.lights.map((l) => l.f.num).filter((x): x is number => x !== undefined));
  let next = 1;
  const free = () => { while (nums.has(next)) next++; nums.add(next); return next; };
  for (const l of sc.lights) {
    const f = l.f, g = specOf(l.t), ax = axesOf(l.rot);
    spec[g] = f.typeId;
    if (l.t && l.t.source !== 'generic') used.set(l.t.id, l.t);
    const abs = f.universe * 512 + f.address;
    const id = String(f.num ?? free());
    line(`<Fixture name="${esc(f.name)}" uuid="${kept[f.id] ?? stableUuid(`${seed}|fixture|${f.id}`)}">`, 5);
    line(`<Matrix>${matrixText({ ...ax, o: mm(clampOf(l.p, l.rot)) })}</Matrix>`, 6);
    line(`<GDTFSpec>${esc(g)}</GDTFSpec>`, 6);
    line(`<GDTFMode>${esc(f.mode)}</GDTFMode>`, 6);
    line(`<FixtureID>${esc(id)}</FixtureID>`, 6);
    line(`<FixtureIDNumeric>${id}</FixtureIDNumeric>`, 6);
    line('<UnitNumber>0</UnitNumber>', 6);
    line(`<Addresses><Address break="0">${abs}</Address></Addresses>`, 6);
    line('<CustomIdType>0</CustomIdType>', 6);
    line('<CustomId>0</CustomId>', 6);
    line('</Fixture>', 5);
  }
  line('</ChildList>', 4);
  line('</Layer>', 3);
  // the rigging: each truss with a box of its length (one .glb per length), towers standing up
  const glb = (m: number) => { const name = `truss_${Math.round(m * 1000)}mm.glb`; files[name] ??= boxGlb(Math.round(m * 1000) / 1000); return name; };
  const pieces = [
    ...sc.trusses.map((t) => ({ id: t.id, name: t.name, mat: alongMat({ ...t.a, y: t.a.y + 0.15 }, { ...t.b, y: t.b.y + 0.15 }), len: Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y, t.b.z - t.a.z) })),
    ...sc.towers.map((t) => ({ id: t.id, name: t.name, mat: alongMat({ x: t.at.x, y: 0, z: t.at.z }, { x: t.at.x, y: t.h, z: t.at.z }), len: t.h })),
  ] as { id: string; name: string; mat: Mat; len: number; file?: string }[];
  // (the corner blocks: a 0.3 m cube round each joint's middle line)
  sc.corners.forEach((c, i) => pieces.push({ id: `corner${i + 1}`, name: 'Box corner 0.3 m', mat: alongMat({ x: c.x - 0.15, y: c.y + 0.15, z: c.z }, { x: c.x + 0.15, y: c.y + 0.15, z: c.z }), len: 0.3, file: 'corner_300mm.glb' } as typeof pieces[number]));
  if (pieces.length) {
    line(`<Layer name="Rigging" uuid="${stableUuid(`${seed}|layer|rigging`)}">`, 3);
    line('<ChildList>', 4);
    pieces.forEach((p, i) => {
      line(`<Truss name="${esc(p.name)}" uuid="${stableUuid(`${seed}|truss|${p.id}`)}">`, 5);
      line(`<Matrix>${matrixText(p.mat)}</Matrix>`, 6);
      if (p.file) files[p.file] ??= boxGlb(0.3);
      line(`<Geometries><Geometry3D fileName="${p.file ?? glb(p.len)}"/></Geometries>`, 6);
      line(`<FixtureID>T${i + 1}</FixtureID>`, 6);
      line('</Truss>', 5);
    });
    line('</ChildList>', 4);
    line('</Layer>', 3);
  }
  // the staging: each deck a box of its size, standing on the floor (glTF y up is MVR Z: the box
  // runs x 0..w, y 0..h, z -d..0 so that seen in MVR it's X 0..w, Y 0..d, Z 0..h)
  if (sc.decks.length) {
    line(`<Layer name="Staging" uuid="${stableUuid(`${seed}|layer|staging`)}">`, 3);
    line('<ChildList>', 4);
    sc.decks.forEach((d, i) => {
      const file = `deck_${Math.round(d.w * 1000)}x${Math.round(d.d * 1000)}x${Math.round(d.h * 1000)}mm.glb`;
      files[file] ??= boxBetween([0, 0, -d.d], [d.w, d.h, 0], 'deck');
      const o = mm({ x: d.at.x - d.w / 2, y: 0, z: d.at.z + d.d / 2 });
      line(`<SceneObject name="${esc(d.name)}" uuid="${stableUuid(`${seed}|deck|${d.id}`)}">`, 5);
      line(`<Matrix>${matrixText({ u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1], o })}</Matrix>`, 6);
      line(`<Geometries><Geometry3D fileName="${file}"/></Geometries>`, 6);
      line(`<FixtureID>D${i + 1}</FixtureID>`, 6);
      line('</SceneObject>', 5);
    });
    line('</ChildList>', 4);
    line('</Layer>', 3);
  }
  line('</Layers>', 2);
  line('</Scene>', 1);
  line('</GeneralSceneDescription>', 0);
  const types: MvrTypes = { format: 'luxdmx-mvr-types', version: 1, types: [...used.values()], spec };
  files[TYPES_FILE] = strToU8(JSON.stringify(types));
  return { xml: out.join('\n') + '\n', files, lights: sc.lights.length, trusses: pieces.length, decks: sc.decks.length, absent: sc.absent };
}

// The .mvr itself (a zip; the scene description first, as the spec asks it to be at the root)
export function mvrArchive(show: Show): { bytes: Uint8Array } & Omit<MvrOut, 'xml' | 'files'> {
  const { xml, files, ...rest } = mvrScene(show);
  const z: Zippable = { 'GeneralSceneDescription.xml': strToU8(xml) };
  for (const [k, v] of Object.entries(files)) z[k] = v;
  return { bytes: zipSync(z), ...rest };
}
