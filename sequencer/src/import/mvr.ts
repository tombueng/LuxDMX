// An MVR file (.mvr, or its GeneralSceneDescription.xml on its own) -> a new show: the rig someone
// drew in Vectorworks, grandMA3, Capture or another tool (export/mvr.ts has the format and the
// frames). What comes over:
//   - every <Fixture>, wherever it sits in the layers, groups and trusses: its name, number
//     (FixtureID), DMX address (absolute or "universe.address"), where it is and how it's turned
//   - its type: the show's own (a file from here), a .gdtf in the archive, a generic type of ours by
//     its name, the fixture library (Open Fixture Library and QLC+) by maker and model, or a generic
//     type guessed from its name (a "spot" becomes a spot head, a "PAR" an RGB PAR): those are counted
//   - <Truss> objects -> your own truss pieces (straight, from the matrix; the length from the
//     object's name or its geometry's file name, else 3 m, counted); standing up: towers. Our own
//     box corners ("corner_300mm.glb") are left out: they come back where the trusses' ends meet.
//   - <SceneObject>s whose geometry is one of our deck boxes ("deck_<w>x<d>x<h>mm.glb") -> your
//     stage decks (turned a quarter in the file: w and d swap)
// What's not taken: other scene objects, video screens, projectors, supports, focus points (counted).
import { strFromU8 } from 'fflate';
import { ENTRY_LIMITS, unzipSafe, ZipLimitError } from '../store/zipLimits';
import { mendFixtureType, mendFixtureTypes } from '../model/mend';
import type { Fixture, FixtureType, Show } from '../model/types';
import { emptyShow } from '../model/format';
import { GENERIC, bestMode } from '../model/library';
import { worldToPlan, customRoom, type V3 } from '../stage3d/geometry';
import type { RigPiece } from '../model/rigPieces';
import { fromMvr, MVR_EXT, placeAt, rotOf, TYPES_FILE, type M3, type Mat, type MvrTypes } from '../export/mvr';
import { fromGdtf } from './gdtf';
import { kid, kids, parseXml, text } from './xml';

export interface MvrReport {
  kind: 'mvr';
  fixtures: number;
  exact: number;              // as the type it is (this show's own, a .gdtf in the file, the library)
  guessed: number;            // a generic type picked by its name
  guessedNames: string[];     // (which types those were)
  notes: string[];            // what was put right in the file's own types (R34-3)
  trusses: number;
  towers: number;
  decks: number;
  lengthGuessed: number;      // trusses that didn't say how long they are (3 m)
  unpatched: number;          // fixtures without an address (given the next free ones)
  skipped: Record<string, number>;
}
// a fixture library lookup by maker and model (the app asks its catalog)
export type MvrResolver = (manufacturer: string, model: string) => Promise<FixtureType | undefined>;

const SKIP = ['SceneObject', 'VideoScreen', 'Projector', 'Support', 'FocusPoint'];
const ID: Mat = { u: [1, 0, 0], v: [0, 1, 0], w: [0, 0, 1], o: [0, 0, 0] };

export function parseMatrix(s: string | undefined): Mat {
  const g = [...(s ?? '').matchAll(/\{([^}]*)\}/g)].map((m) => m[1].split(',').map((x) => parseFloat(x)));
  if (g.length < 4 || g.some((a) => a.length < 3 || a.slice(0, 3).some((x) => !Number.isFinite(x)))) return ID;
  return { u: g[0].slice(0, 3) as M3, v: g[1].slice(0, 3) as M3, w: g[2].slice(0, 3) as M3, o: g[3].slice(0, 3) as M3 };
}
// parent then child: p = R_parent (R_child q + o_child) + o_parent
function compose(p: Mat, c: Mat): Mat {
  const r = (x: M3): M3 => [p.u[0] * x[0] + p.v[0] * x[1] + p.w[0] * x[2], p.u[1] * x[0] + p.v[1] * x[1] + p.w[1] * x[2], p.u[2] * x[0] + p.v[2] * x[1] + p.w[2] * x[2]];
  const o = r(c.o);
  return { u: r(c.u), v: r(c.v), w: r(c.w), o: [o[0] + p.o[0], o[1] + p.o[1], o[2] + p.o[2]] };
}

// "1234" (absolute, from 1) or "3.045" (universe from 1, address): ours from universe 0
export function parseAddress(s: string): { universe: number; address: number } | undefined {
  const t = s.trim();
  const dot = /^(\d+)\.(\d+)$/.exec(t);
  if (dot) { const u = +dot[1], a = +dot[2]; return a >= 1 && a <= 512 && u >= 1 ? { universe: u - 1, address: a } : undefined; }
  const abs = parseInt(t, 10);
  if (!Number.isFinite(abs) || abs < 1) return undefined;
  return { universe: Math.floor((abs - 1) / 512), address: ((abs - 1) % 512) + 1 };
}

// "Robe_Lighting@Robin_600_LEDWash.gdtf" -> maker and model, as words
export function specWords(spec: string): { maker: string; model: string } {
  const base = spec.replace(/\.gdtf$/i, '');
  const [maker = '', model = '', ] = base.split('@');
  const w = (s: string) => s.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return model ? { maker: w(maker), model: w(model) } : { maker: '', model: w(maker) };
}

// a generic type for a light by the words it goes by (its name, its type's name, its mode)
export function guessGeneric(words: string): FixtureType {
  const s = words.toLowerCase();
  const mover = /moving|mover|\bhead\b|robin|\bmac\b|sharpy|bmfl|pointe|scanner|\bscan\b|\bbeam\b|spiider|b-?eye|aura|quantum|viper|tarrantula|\bspot\b/.test(s)
    || (/\bwash\b/.test(s) && !/\b(par|bar|batten|cyc|flood|strip)\b/.test(s));
  const id =
    /\b(haze|hazer)/.test(s) ? 'gen-hazer'
    : /\b(fog|smoke)/.test(s) ? 'gen-fog'
    : /blinder|molefay|mole fay|audience/.test(s) ? 'gen-blinder2'
    : /strobe|atomic/.test(s) ? 'gen-strobe'
    : mover && /wash|aura|quantum|spiider|b-?eye/.test(s) ? 'gen-wash'
    : mover && /spot|gobo|profile|hybrid|pointe|bmfl|viper/.test(s) ? 'gen-spotgobo'
    : mover ? 'gen-mover16'
    : /\b(pixel|batten|bar|strip|tube)\b/.test(s) ? 'gen-drgbw'
    : /\b(par|led|rgb|rgbw|wash|cyc|flood)\b/.test(s) ? 'gen-drgb'
    : 'gen-dimmer';
  return GENERIC.find((t) => t.id === id)!;
}

const lengthIn = (s: string): number | undefined => {
  const m = /(\d+(?:[.,]\d+)?)\s*(mm|cm|m)(?![a-z])/i.exec(s);
  if (!m) return undefined;
  const v = parseFloat(m[1].replace(',', '.')) / (m[2].toLowerCase() === 'mm' ? 1000 : m[2].toLowerCase() === 'cm' ? 100 : 1);
  return v >= 0.2 && v <= 100 ? v : undefined;
};
const r4 = (v: number) => Math.round(v * 10000) / 10000 + 0;
// a hung light: the file's origin is its clamp, ours is under it (export/mvr.ts clampOf)
const hungAt = (m: Mat): V3 => { const o = fromMvr(m.o), p = placeAt({ x: o.x / 1000, y: o.y / 1000, z: o.z / 1000 }, rotOf(m)); return { x: r4(p.x), y: r4(p.y), z: r4(p.z) }; };
const at = (o: M3): V3 => { const p = fromMvr(o); return { x: r4(p.x / 1000), y: r4(p.y / 1000), z: r4(p.z / 1000) }; };

export async function fromMvrFile(src: Uint8Array | string, resolve: MvrResolver, name = 'MVR rig'): Promise<{ show: Show; report: MvrReport }> {
  let xml: string, files: Record<string, Uint8Array> = {};
  if (typeof src === 'string') xml = src;
  else {
    // (only what's read: the scene, the show's own types, the .gdtf files; its 3D models stay packed.
    // Each within its limit, R34-5)
    const cap = (n: string) => (/(^|\/)GeneralSceneDescription\.xml$/i.test(n) ? ENTRY_LIMITS.scene : n === TYPES_FILE ? ENTRY_LIMITS.types : /\.gdtf$/i.test(n) ? ENTRY_LIMITS.gdtf : undefined);
    try { files = unzipSafe(src, cap); } catch (e) { throw e instanceof ZipLimitError ? e : new Error('could not read the file (a damaged .mvr?)'); }
    const gsd = files['GeneralSceneDescription.xml'] ?? Object.entries(files).find(([k]) => /(^|\/)GeneralSceneDescription\.xml$/i.test(k))?.[1];
    if (!gsd) throw new Error('this .mvr has no GeneralSceneDescription.xml');
    xml = strFromU8(gsd);
  }
  const root = parseXml(xml).documentElement;
  if (root.localName !== 'GeneralSceneDescription') throw new Error('not an MVR scene (GeneralSceneDescription)');
  const scene = kid(root, 'Scene');
  const report: MvrReport = { kind: 'mvr', fixtures: 0, exact: 0, guessed: 0, guessedNames: [], notes: [], trusses: 0, towers: 0, decks: 0, lengthGuessed: 0, unpatched: 0, skipped: {} };
  const show = emptyShow(name);
  // the show's own types, when the file was written here
  let own: MvrTypes | undefined;
  try { own = files[TYPES_FILE] ? JSON.parse(strFromU8(files[TYPES_FILE])) as MvrTypes : undefined; } catch { own = undefined; }
  if (own?.format !== 'luxdmx-mvr-types') own = undefined;
  // (its own types mended as any type from outside is: a broken one is left out, the light then
  // found as any other, R34-3; what was put right goes into the report)
  if (own) { own.types = mendFixtureTypes(own.types, report.notes); if (!own.spec || typeof own.spec !== 'object') own.spec = {}; }
  const fileByName = new Map(Object.entries(files).map(([k, v]) => [k.split('/').pop()!.toLowerCase(), v]));

  const cache = new Map<string, Promise<{ t: FixtureType; exact: boolean }>>();
  const typeFor = (spec: string, hint: string) => {
    if (!cache.has(spec)) cache.set(spec, (async () => {
      const ownId = own?.spec[spec];
      if (ownId) {
        const t = own!.types.find((x) => x.id === ownId) ?? GENERIC.find((x) => x.id === ownId);
        if (t) return { t, exact: true };
      }
      const g = spec && fileByName.get(spec.toLowerCase());
      if (g) { try { const t = mendFixtureType(fromGdtf(g, spec), report.notes); if (t) return { t, exact: true }; } catch { /* a broken .gdtf: on to the library */ } }
      const { maker, model } = specWords(spec);
      const nn = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
      if (/^generic$/i.test(maker)) { const t = GENERIC.find((x) => nn(x.model) === nn(model)); if (t) return { t, exact: true }; }
      if (maker && model) { const t = await resolve(maker, model).catch(() => undefined); if (t) return { t, exact: true }; }
      return { t: guessGeneric(`${maker} ${model} ${hint}`), exact: false };
    })());
    return cache.get(spec)!;
  };

  interface Found { el: Element; m: Mat }
  const fixtures: Found[] = [], trusses: Found[] = [], decks: (Found & { w: number; d: number; h: number })[] = [];
  const deckGeo = (el: Element) => { for (const g of kids(kid(el, 'Geometries'))) { const m = /deck_(\d+)x(\d+)x(\d+)mm\.glb$/i.exec(g.getAttribute('fileName') ?? ''); if (m) return { w: +m[1] / 1000, d: +m[2] / 1000, h: +m[3] / 1000 }; } return undefined; };
  const walk = (el: Element, parent: Mat) => {
    for (const c of kids(kid(el, 'ChildList'))) {
      const m = compose(parent, parseMatrix(text(kid(c, 'Matrix')) || undefined));
      if (c.localName === 'Fixture') fixtures.push({ el: c, m });
      else if (c.localName === 'Truss') { if (!kids(kid(c, 'Geometries')).some((g) => /corner_\d+mm\.glb$/i.test(g.getAttribute('fileName') ?? ''))) trusses.push({ el: c, m }); }
      else if (c.localName === 'SceneObject' && deckGeo(c)) decks.push({ el: c, m, ...deckGeo(c)! });
      else if (SKIP.includes(c.localName)) report.skipped[c.localName] = (report.skipped[c.localName] ?? 0) + 1;
      walk(c, m);
    }
  };
  for (const layer of kids(kid(scene, 'Layers'), 'Layer')) walk(layer, parseMatrix(text(kid(layer, 'Matrix')) || undefined));

  // ---- fixtures
  const uuids: Record<string, string> = {}, taken = new Set<number>(), guessedNames = new Set<string>();
  const unaddressed: Fixture[] = [];
  let i = 0;
  for (const { el, m } of fixtures) {
    i++;
    const spec = text(kid(el, 'GDTFSpec')), modeName = text(kid(el, 'GDTFMode')), fname = el.getAttribute('name')?.trim() || `Fixture ${i}`;
    const { t, exact } = await typeFor(spec, `${fname} ${modeName}`);
    if (exact) report.exact++; else { report.guessed++; guessedNames.add(spec || fname); }
    if (t.source !== 'generic' && !show.fixtureTypes.some((x) => x.id === t.id)) show.fixtureTypes.push(t);
    const mode = t.modes.find((x) => x.name === modeName) ?? t.modes.find((x) => x.name.toLowerCase() === modeName.toLowerCase()) ?? bestMode(t);
    const addrs = kids(kid(el, 'Addresses'), 'Address');
    const addrEl = addrs.find((a) => (a.getAttribute('break') ?? '0') === '0') ?? addrs[0];
    const addr = addrEl ? parseAddress(text(addrEl)) : undefined;
    const idNum = parseInt(text(kid(el, 'FixtureIDNumeric')) || text(kid(el, 'FixtureID')), 10);
    const num = Number.isInteger(idNum) && idNum > 0 && !taken.has(idNum) ? idNum : undefined;
    if (num !== undefined) taken.add(num);
    const id = `m${i}`;
    const f: Fixture = { id, name: fname, ...(num !== undefined ? { num } : {}), typeId: t.id, mode: mode.name, universe: addr?.universe ?? 0, address: addr?.address ?? 1, x: 0.5, y: 0.5, p3: hungAt(m), rot: rotOf(m) };
    show.fixtures.push(f);
    if (!addr) unaddressed.push(f);
    const u = el.getAttribute('uuid');
    if (u) uuids[id] = u;
  }
  // (no address in the file: after the last one used, each its own channels)
  if (unaddressed.length) {
    report.unpatched = unaddressed.length;
    const width = (f: Fixture) => { const t = show.fixtureTypes.find((x) => x.id === f.typeId) ?? GENERIC.find((x) => x.id === f.typeId); return Math.max(1, t?.modes.find((x) => x.name === f.mode)?.channels.length ?? 1); };
    let next = Math.max(0, ...show.fixtures.filter((f) => !unaddressed.includes(f)).map((f) => f.universe * 512 + f.address - 1 + width(f)));
    for (const f of unaddressed) {
      const w = width(f);
      if ((next % 512) + w > 512) next = (Math.floor(next / 512) + 1) * 512;
      f.universe = Math.floor(next / 512); f.address = (next % 512) + 1; next += w;
    }
  }
  report.fixtures = show.fixtures.length;
  report.guessedNames = [...guessedNames];

  // ---- trusses: straight pieces along their X; standing up, towers
  const rig: RigPiece[] = [];
  for (const { el, m } of trusses) {
    const geo = kids(kid(el, 'Geometries')).map((g) => g.getAttribute('fileName') ?? '').join(' ');
    const said = lengthIn(geo) ?? lengthIn(el.getAttribute('name') ?? '') ?? lengthIn(text(kid(el, 'GDTFSpec')));
    const len = said ?? 3;
    if (said === undefined) report.lengthGuessed++;
    const l = Math.hypot(...m.u) || 1, dir = fromMvr([m.u[0] / l, m.u[1] / l, m.u[2] / l]), o = at(m.o);
    if (Math.abs(dir.y) > 0.9) {
      const foot = dir.y > 0 ? o : { ...o, y: r4(o.y + dir.y * len) };
      rig.push({ id: `tower${++report.towers}`, kind: 'tower', at: { x: foot.x, z: foot.z }, h: r4(Math.max(0.5, foot.y + len)) });
      continue;
    }
    // (the box's middle line: the bottom chord is 0.15 m under it)
    const a = { x: o.x, y: r4(o.y - 0.15), z: o.z };
    rig.push({ id: `truss${++report.trusses}`, kind: 'truss', a, b: { x: r4(a.x + dir.x * len), y: r4(a.y + dir.y * len), z: r4(a.z + dir.z * len) } });
  }

  // ---- decks: the box's corner (origin) on the floor, across its X and deep along its Y
  for (const { m, w, d, h } of decks) {
    const l = Math.hypot(...m.u) || 1, ux = fromMvr([m.u[0] / l, m.u[1] / l, m.u[2] / l]), lv = Math.hypot(...m.v) || 1, vy = fromMvr([m.v[0] / lv, m.v[1] / lv, m.v[2] / lv]);
    const o = at(m.o), c = { x: o.x + ux.x * w / 2 + vy.x * d / 2, z: o.z + ux.z * w / 2 + vy.z * d / 2 };
    const across = Math.abs(ux.x) >= Math.abs(ux.z);
    if (w < 0.2 || d < 0.2 || w > 20 || d > 20 || h > 5) continue;
    rig.push({ id: `deck${++report.decks}`, kind: 'deck', at: { x: r4(c.x), z: r4(c.z) }, w: across ? w : d, d: across ? d : w, h });
  }

  // ---- the stage: your own, wide and deep enough that every light is on the plan (no deck: the
  // file says nothing about one), no trusses of its own (the file's are yours now)
  const xs = show.fixtures.map((f) => Math.abs(f.p3!.x)), zs = show.fixtures.map((f) => Math.abs(f.p3!.z));
  const size = { w: Math.min(40, Math.max(2, Math.ceil(2 * Math.max(0, ...xs) + 1))), d: Math.min(25, Math.max(1.5, Math.ceil(2 * Math.max(0, ...zs) + 1))), riser: false, trusses: 0 };
  show.settings.stage3d = { room: 'custom', size, ...(rig.length ? { rig } : {}) };
  const room = customRoom(size);
  for (const f of show.fixtures) Object.assign(f, worldToPlan(f.p3!.x, f.p3!.z, room));
  if (Object.keys(uuids).length) show.extensions[MVR_EXT] = { uuids };
  return { show, report };
}

// what the import did, in a sentence
export function mvrSaid(r: MvrReport): string {
  const skipped = Object.entries(r.skipped).map(([k, n]) => `${n} ${k}`).join(', ');
  const rig = [r.trusses ? `${r.trusses} truss${r.trusses > 1 ? 'es' : ''}` : '', r.towers ? `${r.towers} tower${r.towers > 1 ? 's' : ''}` : '', r.decks ? `${r.decks} deck${r.decks > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ');
  return `MVR: ${r.fixtures} light${r.fixtures === 1 ? '' : 's'}` +
    (r.guessed ? ` (${r.guessed} as a generic type guessed from the name: ${r.guessedNames.slice(0, 4).join(', ')}${r.guessedNames.length > 4 ? '…' : ''})` : '') +
    (rig ? `, ${rig}${r.lengthGuessed ? ` (${r.lengthGuessed} without a length: 3 m)` : ''}` : '') +
    (r.unpatched ? `. ${r.unpatched} had no address: given the next free ones` : '') +
    (skipped ? `. Not imported: ${skipped}` : '') +
    (r.notes?.length ? `. Put right: ${r.notes.slice(0, 3).join('; ')}${r.notes.length > 3 ? ` and ${r.notes.length - 3} more` : ''}` : '');
}
