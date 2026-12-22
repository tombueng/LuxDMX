// The venue around the lights: a dark hall (block walls, a steel roof, doors and exit signs), the
// deck (a vinyl stage floor, black molton round it), aluminium truss on towers with chain hoists,
// the band's backdrop and two LED walls with banners under them, the band with a drum kit (mics on
// it), backline (cabs, heads, pedalboards, spare guitars), DI and stage boxes with their cables
// taped down, monitor world (desk, engineer, in-ear rack, side fills), line arrays and subs, racks
// and road cases in the wings, a barricade with a banner, the audience (crowd.ts), and FOH on its
// riser: sound and lighting desks with their engineers, a camera on a tripod; two follow spots on
// scaffold towers at the back (gear.ts). Materials are physically based (they catch the beams and
// the environment); textures come from textures.ts. Built once; everything that never moves is
// then baked into a few dozen meshes (gear.ts bake); the band, the crowd and the screens move with
// the beat (animate()).
//
// Or a small club / pub (Room 'pub' in geometry.ts): the same band on a smaller deck across the end
// of a room with brick walls and a low ceiling, two little trusses hung from it, a PA on poles, TVs
// on the walls, a bar at the back with its bartender, a few dozen people.
//
// The band's name (settings.bandName) goes on the banners, the screens and the kick drum; without
// one the backdrop and the scrims show the band's own picture. setBand() paints them again in place:
// the venue isn't built again for it.
//
// The demos' own rooms (a club with a DJ, a party room, the test truss) are built in rooms.ts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { D, DECK, ROOMS, TRUSS, W, type Room, type RoomId } from './geometry';
import { banner, boards, brick, concrete, darkWood, exitSign, liveBanner, nameLayout, neonSign, pleats, rackFront, screen, stageFloor } from './textures';
import { type Person, type Look } from './people';
import { bandSurface, type BandSurface } from './bandArt';
import { buildCrowd, crowdBeatLen, type Crowd } from './crowd';
import { buildRoom, isDemoRoom, softwareGL, type Stage } from './rooms';
import { LAYOUT } from './sceneSizes';
import { buildBand } from './band';
import {
  ampHead, bake, cab, cameraTripod, crewMember, desk, diBox, floorCable, followSpot, gearMats, guitarOnStand, hall, HALL,
  iemRack, ledWall, movingMeshes, rampRun, roadCase, rod, scaffold, sideFill, stageBox, tube, waterCrate, house,
} from './gear';

export const BAND = 'WE ARE NOT THE BAND';
type XZ = [number, number];
// the pub's room: walls at x = ±PUB.x, the stage's back wall at z0, the bar's at z1, the ceiling
export const PUB = { x: 4.6, z0: -1.8, z1: 14.6, h: ROOMS.pub.ceiling };
// two high tables by the walls, and the table with the laptop that runs the lights (x, z)
const PUB_TABLES: XZ[] = [[-3.85, 9.2], [3.85, 7.9]], PUB_LAPTOP: XZ = [3.65, 11.0];
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.05, ...o });
const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
// an object put somewhere (turned, scaled): returned, to add on
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, r?: [number, number, number], sc?: [number, number, number]) => {
  o.position.set(x, y, z); if (r) o.rotation.set(...r); if (sc) o.scale.set(...sc); return o;
};

export interface Venue extends Stage {
  group: THREE.Group; animate: (t: number, beat: number, energy: number, col: THREE.Color, music?: boolean) => void; crowdCount: number;
  // the band and the mics in front of them (for the tests: hands on things, mics at mouths)
  band: Person[]; mics: { stand: THREE.Object3D; person?: Person; singing?: () => boolean }[];
  // the drum kit as it's played (for the tests): the drummer, his sticks, where their tips land on
  // each drum (his space), a bar's hits, the pedals (their angles now, the boards, where the ball of
  // each foot goes); the guitar and bass players and their guitars
  drums: {
    p: Person; sticks: { L: THREE.Mesh; R: THREE.Mesh }; tips: Record<string, THREE.Vector3>;
    hits: (bar: number) => Record<'L' | 'R' | 'kick', [number, string][]>;
    pedals: { kick: number; hat: number; beater: number; open: number };
    kick: { board: THREE.Object3D; beater: THREE.Object3D; ball: () => THREE.Vector3 }; hat: { board: THREE.Object3D; top: THREE.Object3D; ball: () => THREE.Vector3 };
  };
  strummers: { p: Person; guitar: THREE.Object3D; bass: boolean }[];
  // the audience; the crew at work (hands on desks, a pan bar, follow spot handles: where each
  // wrist was sent and what the hand is on); the drum mics and the drum each points at
  crowd: Crowd;
  crew: { p: Person; wrists: { L?: THREE.Vector3; R?: THREE.Vector3 }; on: { L?: THREE.Vector3; R?: THREE.Vector3 } }[];
  drumMics: { mic: THREE.Object3D; drum: THREE.Object3D; r: number; h: number }[];
  // what the baking did: meshes merged, the meshes they became, their vertices
  baked: { meshes: number; batches: number; verts: number };
  room: RoomId;
  // the band's name on the banners, screens and kick drum (empty: their picture); and what each of
  // those pictures shows now, for the tests (its words, '' for the picture; its texture's version)
  setBand: (name?: string) => void;
  bandInfo: () => { name: string; surfaces: { what: string; shows: string; uuid: string; version: number }[] };
}

// The hall or the pub, with the band (a Venue); any other room is one of the demos' (a Stage).
// `act`: who is on the stage. 'band' (the default) plays; 'dj' a DJ (your own stage: the booth in the
// middle, the hall and the pub: their stage empty, the crowd as for a band); 'none' is a stage without them (a play, a
// service, a premiere): no band, no drum kit or backline, no flags or shoulders in the audience, the
// banners and screens with the show's own name.
export type Act = 'band' | 'dj' | 'none';
export function buildVenue(o?: { crowd?: number; room?: 'hall' | 'pub'; band?: string; act?: Act }): Venue;
export function buildVenue(o?: { crowd?: number; room?: RoomId; band?: string; act?: Act; custom?: Room }): Stage;
export function buildVenue(o: { crowd?: number; room?: RoomId; band?: string; act?: Act; custom?: Room } = {}): Venue | Stage {
  if (isDemoRoom(o.room)) return buildRoom(o.room, o);   // (your own stage: its room in o.custom)
  const room = o.room === 'pub' ? 'pub' : 'hall', pub = room === 'pub', L = LAYOUT[room];
  const M = {
    ...gearMats(),
    floor: std({ map: concrete(), roughness: 0.88 }),
    deck: std({ map: stageFloor(), roughness: 0.72 }),
    drape: std({ map: pleats(), roughness: 1 }),
  };
  const group = new THREE.Group();
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0) => { o.position.set(x, y, z); group.add(o); return o; };
  const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[], r = 0) => new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt: number, rb: number, h: number, m: THREE.Material, seg = 16) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);

  // ---- what shows the band: their picture or name (bandArt.ts), banners printed with the name,
  // the screens (painted ten times a second with the name), the kick drum's head
  const surfaces: { what: string; s: BandSurface }[] = [];
  const printed: { what: string; t: THREE.Texture; set: (name: string) => void; shows: () => string }[] = [];
  let bandName = '', screenName = BAND, lastScreen = -1;
  const showsBand = (what: string, aspect: number, fallback: THREE.Texture) => { const s = bandSurface(aspect, fallback); surfaces.push({ what, s }); return s.t; };
  const printBand = (what: string, o: Parameters<typeof liveBanner>[1]) => {
    let now = BAND;
    const b = liveBanner([BAND], o);
    printed.push({ what, t: b.t, set: (n) => { now = n || BAND; b.set([now]); }, shows: () => now });
    return b.t;
  };
  const scr = document.createElement('canvas'); scr.width = 1024; scr.height = 576;
  const scrTex = new THREE.CanvasTexture(scr); scrTex.colorSpace = THREE.SRGBColorSpace;
  const scrMat = new THREE.MeshBasicMaterial({ map: scrTex, toneMapped: false });
  scrMat.userData.live = true;            // (never baked: see Stage.screens)
  const screens = { mat: scrMat, painted: scrTex as THREE.Texture, still: false };
  function paintScreens(t: number, beat: number, energy: number, col: THREE.Color) {
    const g = scr.getContext('2d'), w = scr.width, h = scr.height;
    if (!g) return;                     // (no 2D canvas: a test runner)
    const c = `rgb(${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)})`;
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#05030a'); gr.addColorStop(1, '#100518'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const pulse = Math.pow(Math.max(0, Math.cos((beat % 1) * Math.PI * 2)), 4) * energy;
    for (let i = 0; i < 14; i++) { g.strokeStyle = c; g.globalAlpha = 0.12 + 0.25 * pulse; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, h / 2, ((t * 120 + i * 60) % 840), 0, Math.PI * 2); g.stroke(); }
    g.globalAlpha = 1; g.textAlign = 'center'; g.textBaseline = 'middle';
    // (the name fits the screen in whatever bold font this computer has: on two lines if that's bigger)
    const font = (px: number) => `900 ${px}px Impact, "Arial Black", sans-serif`;
    const { lines, px } = nameLayout(screenName, (s, p) => { g.font = font(p); return g.measureText(s).width; }, w * 0.88, 220);
    const size = Math.min(92, px), top = h / 2 - 20 - ((lines.length - 1) * size * 1.05) / 2;
    g.font = font(size); g.shadowColor = c; g.shadowBlur = 30 + 50 * pulse; g.fillStyle = '#fff';
    lines.forEach((l, i) => g.fillText(l, w / 2, top + i * size * 1.05)); g.shadowBlur = 0;
    g.font = '700 34px sans-serif'; g.fillStyle = '#cfd6e4'; g.fillText('LIVE', w / 2, top + (lines.length - 1) * size * 1.05 + 82);
    scrTex.needsUpdate = true;
  }

  // ---- truss: box truss spans, couplers every 3 m; chain hoists to the roof
  const chord = (L: number) => new THREE.CylinderGeometry(0.025, 0.025, L, 10);
  function truss(a: THREE.Vector3, b: THREE.Vector3, size = 0.3) {
    const dir = new THREE.Vector3().subVectors(b, a), L = dir.length(), s = size / 2, parts: THREE.BufferGeometry[] = [];
    for (const [x, z] of [[-s, -s], [s, -s], [s, s], [-s, s]]) parts.push(chord(L).translate(x, L / 2, z));
    const n = Math.max(1, Math.round(L / size));
    for (let i = 0; i < n; i++) {
      const y0 = (i / n) * L, y1 = ((i + 1) / n) * L;
      for (const [x0, z0, x1, z1] of [[-s, -s, s, -s], [s, -s, s, s], [s, s, -s, s], [-s, s, -s, -s]]) {
        const from = new THREE.Vector3(i % 2 ? x0 : x1, y0, i % 2 ? z0 : z1), to = new THREE.Vector3(i % 2 ? x1 : x0, y1, i % 2 ? z1 : z0);
        const d = new THREE.CylinderGeometry(0.011, 0.011, from.distanceTo(to), 6);
        d.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
        parts.push(d.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2));
      }
    }
    for (let y = 0; y <= L; y += 3) parts.push(new THREE.BoxGeometry(size + 0.03, 0.03, size + 0.03).translate(0, Math.min(L, y), 0));
    const m = new THREE.Mesh(merge(parts), M.alu);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()); m.position.copy(a);
    group.add(m);
  }
  function hoist(x: number, y: number, z: number) {
    const g = new THREE.Group();
    g.add(at(cyl(0.11, 0.11, 0.32, M.black), 0, 0.45, 0));
    g.add(at(box(0.18, 0.16, 0.26, M.black), 0, 0.62, 0));
    g.add(at(cyl(0.012, 0.012, 6, M.chrome, 5), 0, 3.6, 0));
    g.add(at(cyl(0.015, 0.015, 0.3, M.chrome, 5), 0, 0.15, 0));
    add(g, x, y, z);
  }

  // ---- the pub: brick walls, a low ceiling on dark beams, floorboards, the deck across the end of
  // the room (its front printed with the name), the band's banner on the wall behind it, two little
  // trusses hung from the ceiling, a PA on poles, TVs on the walls showing what the screens show,
  // the bar at the back (counter, taps, stools, bottles on the back bar, a neon sign, lamps), two
  // high tables, the laptop's table, a door with its exit sign
  function buildPub() {
    const { x: X, z0: Z0, z1: Z1, h: H } = PUB, Lr = Z1 - Z0, zc = (Z0 + Z1) / 2, room = ROOMS.pub;
    const P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    // (walls and ceiling unlit, as the hall's: the house light is their colour; a plane facing in,
    // its picture su x sv metres)
    const wall = (w: number, h: number, m: THREE.Material, su: number, sv: number) => {
      const p = new THREE.PlaneGeometry(w, h), uv = p.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / su, uv.getY(i) * h / sv);
      return new THREE.Mesh(p, m);
    };
    const wallM = house(new THREE.MeshBasicMaterial({ map: brick(), color: 0x8c817a }));
    group.add(at(wall(Lr, H, wallM, 2, 1), -X, H / 2, zc, [0, Math.PI / 2, 0]), at(wall(Lr, H, wallM, 2, 1), X, H / 2, zc, [0, -Math.PI / 2, 0]));
    group.add(at(wall(2 * X, H, wallM, 2, 1), 0, H / 2, Z0), at(wall(2 * X, H, wallM, 2, 1), 0, H / 2, Z1, [0, Math.PI, 0]));
    // dark wood panelling up to 1.1 m round the room (not behind the stage)
    const panel = house(new THREE.MeshBasicMaterial({ map: darkWood(), color: 0x9a8c84 })), pz = (D / 2 + Z1) / 2, pl = Z1 - D / 2;
    group.add(at(wall(pl, 1.1, panel, 1.2, 1.1), -X + 0.02, 0.55, pz, [0, Math.PI / 2, 0]), at(wall(pl, 1.1, panel, 1.2, 1.1), X - 0.02, 0.55, pz, [0, -Math.PI / 2, 0]));
    // the ceiling, and beams across it (both out of the way when the camera looks down from above)
    group.add(at(wall(2 * X, Lr, house(new THREE.MeshBasicMaterial({ map: darkWood(), color: 0x4a4440 })), 1.5, 3), 0, H, zc, [Math.PI / 2, 0, 0]));
    const beam = std({ map: darkWood(), roughness: 0.7 }); beam.userData.hideAbove = H - 0.6;
    for (let z = Z0 + 1.6; z < Z1; z += 2.4) add(box(2 * X, 0.24, 0.2, beam), 0, H - 0.12, z);
    // floorboards along the room (a picture is 2 x 2 m)
    const fl = new THREE.PlaneGeometry(2 * X, Lr);
    { const uv = fl.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * X, uv.getY(i) * Lr / 2); }
    add(new THREE.Mesh(fl.rotateX(-Math.PI / 2), std({ map: boards(), roughness: 0.62 })), 0, 0, zc);

    // the deck from wall to wall, its front printed; three steps up at the front, stage right
    const { x: dx, z0: dz0, z1: dz1 } = room.deck, dd = dz1 - dz0;
    const deckGeo = new THREE.BoxGeometry(2 * dx, DECK, dd);
    { const uv = deckGeo.attributes.uv; for (const [f, len] of [[0, dd], [1, dd], [5, 2 * dx]] as const) for (let i = f * 4; i < f * 4 + 4; i++) uv.setX(i, uv.getX(i) * len / 1.9); }
    const skirt = std({ map: printBand('skirt', { w: 2048, h: 270, logo: false }), roughness: 0.95 });
    add(new THREE.Mesh(deckGeo, [M.drape, M.drape, M.deck, M.black, skirt, M.drape]), 0, DECK / 2, (dz0 + dz1) / 2).name = 'deck';
    for (let i = 0; i < 3; i++) { const h = (DECK / 4) * (3 - i); add(box(0.9, h, 0.3, [M.black, M.black, M.deck, M.black, M.black, M.black]), -2.9, h / 2, dz1 + 0.15 + i * 0.3); }
    // the band's banner on the wall behind the stage (under the trusses' lights, seen from the bar)
    const BW = 8.0, BH = 2.9, back = new THREE.PlaneGeometry(BW, BH, 48, 3);
    { const p = back.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.4) * 0.04); back.computeVertexNormals(); }
    add(new THREE.Mesh(back, std({ map: showsBand('backdrop', BW / BH, banner('back', [BAND, 'WORLD TOUR · LIVE TONIGHT'], { w: 2048, h: 1024 })), roughness: 0.96 })), 0, DECK + 0.2 + BH / 2, Z0 + 0.12);
    // two trusses on steel wire from the ceiling (the lights hang under them: geometry.ts ROOMS.pub)
    for (const t of room.truss) {
      const y = t.y + 0.15;
      truss(P(-X + 0.35, y, t.z), P(X - 0.35, y, t.z));
      for (const x of [-2.6, 2.6]) { add(cyl(0.005, 0.005, H - (y + 0.15), M.chrome, 4), x, (H + y + 0.15) / 2, t.z); add(box(0.05, 0.06, 0.03, M.steel), x, y + 0.18, t.z); }
    }
    // the PA: a top on a pole over a sub, either side in front of the stage, turned in a little
    const cabMats = [M.tolex, M.tolex, M.tolex, M.tolex, M.grille, M.tolex];
    for (const sx of [-1, 1]) {
      const pa = new THREE.Group();
      pa.add(at(new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.62, 0.7, 2, 0.02), cabMats), 0, 0.31, 0));
      pa.add(at(cyl(0.019, 0.019, 1.15, M.black, 8), 0, 0.62 + 0.575, 0));
      pa.add(at(new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.66, 0.36, 2, 0.02), cabMats), 0, 0.62 + 1.1 + 0.33, 0));
      pa.rotation.y = -sx * 0.25; add(pa, sx * 4.0, 0, D / 2 + 0.6);
    }
    // TVs high on the side walls, turned towards the room: they show what the LED walls do in the hall
    for (const sx of [-1, 1]) {
      const tv = new THREE.Group();
      tv.add(at(box(1.32, 0.78, 0.06, M.plastic), 0, 0, 0), at(new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.71), scrMat), 0, 0, 0.031), at(box(0.08, 0.08, 0.4, M.steel), 0, 0, -0.22));
      tv.rotation.y = -sx * (Math.PI / 2 - 0.45); add(tv, sx * (X - 0.45), 3.75, 6.2);
    }

    // ---- the bar: the counter (a foot rail along it, taps on it), stools in front, the back bar
    // with bottles on lit shelves in front of a mirror, a neon sign over it, lamps over the counter
    const wood = std({ map: darkWood(), roughness: 0.38 }), BZ = Z1 - 1.6, bx0 = -X, bx1 = 2.3, bl = bx1 - bx0, bxc = (bx0 + bx1) / 2;
    add(box(bl, 1.0, 0.55, wood), bxc, 0.5, BZ + 0.05);
    add(box(bl + 0.08, 0.06, 0.78, wood), bxc + 0.04, 1.03, BZ - 0.02);
    add(rod(P(bx0 + 0.1, 0.2, BZ - 0.42), P(bx1 - 0.1, 0.2, BZ - 0.42), 0.022, M.brass, 10));
    for (let x = bx0 + 0.6; x < bx1; x += 1.2) add(rod(P(x, 0.02, BZ - 0.24), P(x, 0.2, BZ - 0.42), 0.012, M.brass, 6));
    const handle = std({ color: 0xc8a046, roughness: 0.4 });
    for (let i = 0; i < 5; i++) {
      const x = -2.6 + i * 0.32;
      add(cyl(0.02, 0.02, 0.3, M.chrome, 8), x, 1.21, BZ + 0.15); add(rod(P(x, 1.3, BZ + 0.15), P(x, 1.25, BZ + 0.02), 0.008, M.chrome, 6));
      add(cyl(0.012, 0.016, 0.16, i % 2 ? M.black : handle, 8), x, 1.44, BZ + 0.15);
    }
    for (let i = 0; i < 6; i++) {
      const x = -3.9 + i * 1.05, z = BZ - 0.78, ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 6, 16), M.steel);
      add(cyl(0.19, 0.17, 0.06, wood, 16), x, 0.78, z); add(cyl(0.025, 0.025, 0.75, M.steel, 8), x, 0.38, z); add(cyl(0.2, 0.22, 0.02, M.steel, 16), x, 0.01, z);
      ring.rotation.x = Math.PI / 2; add(ring, x, 0.3, z);
    }
    add(box(2 * X - 0.2, 0.95, 0.5, wood), 0, 0.475, Z1 - 0.28);
    add(at(new THREE.Mesh(new THREE.PlaneGeometry(6.6, 1.4), M.glass), 0, 1.95, Z1 - 0.02, [0, Math.PI, 0]));
    const glass = [0x2f6b2a, 0x8a4a12, 0xd8e2e0, 0x24406e, 0x6a1420].map((color) => std({ color, roughness: 0.15, metalness: 0.1 }));
    const strip = new THREE.MeshBasicMaterial({ color: 0xffb060, toneMapped: false });
    for (const [k, y] of [1.5, 1.95, 2.4].entries()) {
      add(box(6.4, 0.03, 0.24, wood), 0, y, Z1 - 0.14); add(box(6.4, 0.012, 0.02, strip), 0, y - 0.025, Z1 - 0.03);
      for (let i = 0; i < 18; i++) {
        const x = -3.0 + i * 0.35 + (k % 2) * 0.12, m = glass[(i * 3 + k) % glass.length], tall = (i + k) % 3 ? 0 : 0.05;
        add(cyl(0.036, 0.036, 0.2 + tall, m, 10), x, y + 0.115 + tall / 2, Z1 - 0.13);
        add(cyl(0.012, 0.036, 0.05, m, 10), x, y + 0.24 + tall, Z1 - 0.13); add(cyl(0.012, 0.012, 0.07, m, 8), x, y + 0.3 + tall, Z1 - 0.13);
      }
    }
    add(at(new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.65), new THREE.MeshBasicMaterial({ map: neonSign('Live Music', '#ff4fa8'), toneMapped: false })), 0, 3.35, Z1 - 0.03, [0, Math.PI, 0]));
    const bulb = new THREE.MeshBasicMaterial({ color: 0xffc27a, toneMapped: false });
    for (const x of [-3.2, -1.4, 0.4]) { add(cyl(0.004, 0.004, 1.0, M.black, 4), x, H - 0.5, BZ); add(cyl(0.05, 0.16, 0.16, M.black, 16), x, H - 1.08, BZ); add(new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), bulb), x, H - 1.17, BZ); }
    // high tables with a couple of glasses on them; the laptop's table (a LuxDMX box beside it)
    const beer = std({ color: 0xd8901c, roughness: 0.2 });
    for (const [x, z] of PUB_TABLES) {
      add(cyl(0.34, 0.34, 0.04, wood, 20), x, 1.08, z); add(cyl(0.04, 0.04, 1.06, M.steel, 8), x, 0.53, z); add(cyl(0.26, 0.28, 0.03, M.steel, 16), x, 0.015, z);
      for (const [gx, gz] of [[0.1, 0.05], [-0.12, -0.08]]) add(cyl(0.035, 0.03, 0.14, beer, 10), x + gx, 1.17, z + gz);
    }
    const [lx, lz] = PUB_LAPTOP;
    add(box(0.9, 0.04, 0.6, wood), lx, 1.0, lz);
    for (const [ex, ez] of [[-0.4, -0.25], [0.4, -0.25], [-0.4, 0.25], [0.4, 0.25]]) add(box(0.04, 0.98, 0.04, M.steel), lx + ex, 0.49, lz + ez);
    const lap = new THREE.Group(); lap.add(at(box(0.33, 0.015, 0.23, M.plastic), 0, 0.008, 0));
    const lid = box(0.33, 0.22, 0.01, M.plastic); lid.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.19), new THREE.MeshBasicMaterial({ map: screen('desk') })), 0, 0, 0.006));
    lap.add(at(lid, 0, 0.11, -0.12, [-0.25, 0, 0])); lap.rotation.y = Math.PI; add(lap, lx, 1.02, lz);
    add(box(0.18, 0.05, 0.12, M.plastic), lx - 0.32, 1.045, lz - 0.1); add(new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 4), M.ledBlue), lx - 0.26, 1.06, lz - 0.04);
    // a door out, its exit sign over it
    const dg = new THREE.Group(), door = std({ color: 0x23262b, metalness: 0.5, roughness: 0.5 });
    dg.add(at(box(1.0, 2.1, 0.05, door), 0, 1.05, 0.03), at(box(0.6, 0.04, 0.05, M.chrome), 0.15, 1.0, 0.08), at(box(0.5, 0.25, 0.05, M.plastic), 0, 2.4, 0.03));
    dg.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.22), new THREE.MeshBasicMaterial({ map: exitSign(), toneMapped: false })), 0, 2.4, 0.056));
    dg.rotation.y = Math.PI / 2; add(dg, -X, 0, 10.6);
  }

  // (the hall's backdrop banner: the crowd's flags carry it too)
  let backdrop: { map: THREE.Texture; aspect: number } | undefined;
  if (pub) buildPub();
  else {
  // ---- the hall (walls, roof, doors), its concrete floor, and the deck (one box: its top is the
  // stage floor, its front the skirt print, black molton in folds round the rest)
  group.add(hall(M));
  const floorGeo = new THREE.PlaneGeometry(2 * HALL.x, HALL.z1 - HALL.z0);
  // (the floor's picture keeps its size: 10 m a tile, as on the old 120 m floor)
  { const uv = floorGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (2 * HALL.x) / 120, uv.getY(i) * (HALL.z1 - HALL.z0) / 120); }
  add(new THREE.Mesh(floorGeo.rotateX(-Math.PI / 2), M.floor), 0, 0, (HALL.z0 + HALL.z1) / 2);
  const skirt = std({ map: printBand('skirt', { w: 4096, h: 256, logo: false }), roughness: 0.95 });
  const deckGeo = new THREE.BoxGeometry(W + 4, DECK, D + 0.4);
  // (the molton's folds every 24 cm whatever the side's length: faces +x, -x and -z)
  { const uv = deckGeo.attributes.uv; for (const [f, len] of [[0, D + 0.4], [1, D + 0.4], [5, W + 4]] as const) for (let i = f * 4; i < f * 4 + 4; i++) uv.setX(i, uv.getX(i) * len / 1.9); }
  const deck = add(new THREE.Mesh(deckGeo, [M.drape, M.drape, M.deck, M.black, skirt, M.drape]), 0, DECK / 2, -0.2);
  deck.name = 'deck';
  for (let i = 0; i < 5; i++) add(box(1.3, (DECK / 5) * (i + 1), 0.3, [M.black, M.black, M.deck, M.black, M.black, M.black]), W / 2 + 2.65, ((DECK / 5) * (i + 1)) / 2, D / 2 - 0.45 - i * 0.3);

  // ---- truss on towers
  for (const t of TRUSS) {
    const xl = -W / 2 - 0.9, xr = W / 2 + 0.9, y = t.y + 0.15;
    truss(new THREE.Vector3(xl, y, t.z), new THREE.Vector3(xr, y, t.z));
    for (const x of [xl, xr]) { truss(new THREE.Vector3(x, 0, t.z), new THREE.Vector3(x, y + 0.15, t.z)); add(box(0.9, 0.05, 0.9, M.alu), x, 0.025, t.z); }
    for (const x of [-W / 4, W / 4]) hoist(x, y + 0.15, t.z);
  }
  for (const x of [-W / 2 - 0.9, W / 2 + 0.9]) truss(new THREE.Vector3(x, TRUSS[0].y + 0.6, TRUSS[0].z), new THREE.Vector3(x, TRUSS[2].y + 0.6, TRUSS[2].z));

  // ---- the backdrop (fabric with soft folds) and two LED screens beside the deck
  const back = new THREE.PlaneGeometry(W + 2, 7.2, 64, 4);
  { const p = back.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.1) * 0.06); back.computeVertexNormals(); }
  // (the band's own banner artwork; the painted one until it has loaded)
  // (the crowd's flags carry the same banner)
  backdrop = { map: showsBand('backdrop', (W + 2) / 7.2, banner('back', [BAND, 'WORLD TOUR · LIVE TONIGHT'], { w: 2048, h: 1024 })), aspect: (W + 2) / 7.2 };
  add(new THREE.Mesh(back, std({ map: backdrop.map, roughness: 0.96 })), 0, DECK + 3.8, -D / 2 - 0.3);
  // (LED walls hung from bumpers with chains to the roof: cabinets on the back, the picture in front)
  for (const sx of [-1, 1]) { const lw = ledWall(M, 5.4, 3.2, scrMat, HALL.h - 0.9, 6.2); lw.rotation.y = -sx * 0.25; add(lw, sx * (W / 2 + 4.6), 6.2, D / 2 - 0.6); }

  // ---- PA: line arrays (rounded cabinets, a grille front) on frames with hoists; subs on the floor
  const cabMats = [M.tolex, M.tolex, M.tolex, M.tolex, M.grille, M.tolex];
  for (const sx of [-1, 1]) {
    const la = new THREE.Group();
    let y = 0, a = 0;
    for (let i = 0; i < 10; i++) {
      const cab = new THREE.Mesh(new RoundedBoxGeometry(1.24, 0.32, 0.58, 2, 0.02), cabMats); cab.position.set(0, y, 0); cab.rotation.x = a; la.add(cab);
      la.add(at(box(0.04, 0.3, 0.5, M.alu), -0.64, y, 0), at(box(0.04, 0.3, 0.5, M.alu), 0.64, y, 0));
      // rigging pins in the side plates, a badge on the grille, handles on the sides
      for (const ex of [-0.665, 0.665]) for (const ez of [-0.2, 0.2]) la.add(at(cyl(0.012, 0.012, 0.02, M.chrome, 6), ex, y + 0.1, ez, [0, 0, Math.PI / 2]));
      la.add(at(box(0.1, 0.022, 0.004, M.piping), -0.5, y - 0.12, 0.292));
      y -= 0.32 * Math.cos(a); a += 0.025 + i * 0.012;
    }
    la.add(at(box(1.4, 0.1, 0.7, M.alu), 0, 0.24, 0));
    for (const ex of [-0.5, 0.5]) { la.add(at(box(0.06, 0.12, 0.06, M.steel), ex, 0.35, 0)); la.add(at(cyl(0.012, 0.012, HALL.h - 0.9 - 11.6 - 0.4, M.chrome, 5), ex, 0.41 + (HALL.h - 0.9 - 11.6 - 0.4) / 2, 0)); }
    // (hung high: from the front and from FOH the hang clears the LED walls)
    la.rotation.y = -sx * 0.2; add(la, sx * (W / 2 + 2.5), 11.6, D / 2 + 0.3);
  }
  for (const x of [-6.2, -4.9, 4.9, 6.2]) for (let k = 0; k < 2; k++) {
    add(new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.62, 0.85, 2, 0.02), cabMats), x, 0.31 + k * 0.63, D / 2 + 0.8);
    for (const ex of [-0.58, 0.58]) add(rod(new THREE.Vector3(x + ex, 0.4 + k * 0.63, D / 2 + 0.6), new THREE.Vector3(x + ex, 0.4 + k * 0.63, D / 2 + 1.0), 0.01, M.chrome, 6));
    add(box(0.14, 0.03, 0.004, M.piping), x - 0.4, 0.07 + k * 0.63, D / 2 + 1.226);
  }
  // front fills on the stage lip
  for (const x of [-4, -1.4, 1.4, 4]) { const f = new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.22, 0.3, 2, 0.015), cabMats); f.rotation.x = 0.25; add(f, x, DECK + 0.11, D / 2 - 0.2); }

  // ---- the side of the stage: racks, road cases, a desk, behind a black scrim with the logo
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const h = 1.15 + (i % 2) * 0.35, rack = new THREE.Group();
      rack.add(at(new THREE.Mesh(new RoundedBoxGeometry(0.62, h, 0.72, 2, 0.02), M.tolex), 0, h / 2, 0));
      rack.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.5, h - 0.1), std({ map: rackFront(i + (sx > 0 ? 9 : 0)), roughness: 0.6, metalness: 0.4, emissive: 0x112233, emissiveIntensity: 0.25 })), 0, h / 2, 0.362));
      for (const e of [-0.31, 0.31]) rack.add(at(box(0.02, h, 0.74, M.caseAlu), e, h / 2, 0));
      // (a row in the wing on the deck, fronts towards the stage, clear of the truss towers)
      for (const [ex, ey] of [[-0.24, 0.12], [0.24, 0.12], [-0.24, h - 0.12], [0.24, h - 0.12]]) rack.add(at(cyl(0.035, 0.035, 0.03, M.rubber, 10), ex, ey, 0.37, [Math.PI / 2, 0, 0]));
      rack.rotation.y = -sx * Math.PI / 2; add(rack, sx * (W / 2 + 1.55), DECK, -4.3 + i * 0.75);
    }
    // road cases in the wing, on the deck: stencilled, on casters, one on top of another
    for (const [k, z, up] of (sx > 0 ? [[6, -1.2, 0], [0, -1.2, 1]] : [[3, -1.2, 0], [0, -1.2, 1], [4, -0.25, 0]]) as [number, number, number][]) {
      const c = roadCase(M, 0.9, 0.62, 0.6, { wheels: !up, stencil: k });
      c.rotation.y = -sx * Math.PI / 2; add(c, sx * (W / 2 + 1.6), DECK + (up ? 0.73 : 0), z);
    }
    // the band's banner hanging under the LED screen on this side: in the screen's own plane, at its
    // angle (facing the audience), from the screen's bottom edge down to 1.6 m (clear of the stage
    // stairs and the truss towers); the racks are behind it
    const SW = 5, SH = 3;
    const scrimGeo = new THREE.PlaneGeometry(SW, SH, 32, 2);
    { const p = scrimGeo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 3) * 0.03); scrimGeo.computeVertexNormals(); }
    const scrim = new THREE.Mesh(scrimGeo, std({ map: showsBand(sx < 0 ? 'scrim left' : 'scrim right', SW / SH, banner('scrim', [BAND], { w: 1024, h: 614, bg: '#08080c' })), roughness: 1, side: THREE.DoubleSide }));
    scrim.rotation.y = -sx * 0.25; add(scrim, sx * (W / 2 + 4.6), 4.6 - SH / 2, D / 2 - 0.6);
  }
  }
  // (everything from here to the people at work is the band's: left out when nobody plays)
  const bandFrom = group.children.length, noBand = o.act === 'none' || o.act === 'dj', calm = o.act === 'none';
  const { band, alive, mics, kitInfo, strummers, drumMics, printed: kickHead } = buildBand(group, M, L, DECK);
  printed.push(...kickHead);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, yaw = 0) => { o.position.set(x, y, z); o.rotation.y = yaw; group.add(o); return o; };
  // ---- the room's own backline: cabs and heads beside the amps, DI boxes, the stage box the band's
  // cables run to and the snakes from it to monitor world and, under a cable ramp through the crowd,
  // to FOH. Cables on the floor are gaffer-taped down.
  if (!pub) {
  const gtrCab = put(cab(M, '4x12'), -5.05, DECK, -0.45, 0.15); put(ampHead(M, M.brass), -5.05, DECK + gtrCab.userData.top, -0.47, 0.15);
  const bassCab = put(cab(M, '8x10'), 5.0, DECK, -0.5, -0.15); put(ampHead(M, M.caseAlu, 0.62), 5.0, DECK + bassCab.userData.top, -0.52, -0.15);
  put(diBox(M), 4.6, DECK, 0.08, -0.3); group.add(floorCable(M, [[4.6, -0.02], [3.2, -0.8], [1.6, -0.95], [1.12, -0.95]], DECK, { tape: 1.2 }));
  put(diBox(M, 0x7a2a2a), -3.75, DECK, -0.95, 0.2); group.add(floorCable(M, [[-3.7, -1.05], [-2.0, -1.0], [0.3, -0.92], [0.66, -0.95]], DECK, { tape: 1.2 }));
  put(stageBox(M, 14), 0.9, DECK, -1.0);
  group.add(floorCable(M, [[1.15, -1.13], [3.0, -1.2], [5.6, -1.15], [7.35, -0.6], [7.6, 0.6]], DECK, { r: 0.022, tape: 1.5 }));
  group.add(floorCable(M, [[0.85, -0.8], [0.7, -0.5], [0.62, 0.5], [0.62, 2.5], [0.62, 4.42]], DECK, { r: 0.022, tape: 1.1 }));
  group.add(tube([V(0.62, DECK + 0.022, 4.42), V(0.62, DECK + 0.01, 4.56), V(0.62, DECK - 0.4, 4.64), V(0.62, 0.05, 4.7), V(0.62, 0.03, 4.9)], 0.022, M.rubber, 16, 6));
  group.add(rampRun([0.62, 4.85], [0.62, D / 2 + 14.9]));
  } else {
    // the pub: DI boxes, the stage box beside the riser and its multicore off to the side
    put(diBox(M), 3.55, DECK, 1.0, -0.3); group.add(floorCable(M, [[3.55, 0.9], [2.7, -0.4], [2.15, -0.95]], DECK, { tape: 1.0 }));
    put(diBox(M, 0x7a2a2a), -2.2, DECK, -1.25, 0.2); group.add(floorCable(M, [[-2.15, -1.35], [-1.5, -1.5], [1.4, -1.5], [1.65, -1.1]], DECK, { tape: 1.2 }));
    put(stageBox(M, 10), 1.85, DECK, -0.95, -0.3);
    group.add(floorCable(M, [[2.1, -1.1], [3.4, -1.35], [4.45, -1.4]], DECK, { r: 0.02, tape: 1.0 }));
  }

  const bandTo = group.children.length;
  // the people at work (their hands on desks, a pan bar, handles, a counter)
  const crew: Venue['crew'] = [];
  const work = (look: Look, x: number, y: number, z: number, yaw: number, hands: { L?: THREE.Vector3; R?: THREE.Vector3 }, lean?: number) => {
    const c = crewMember(look, x, y, z, yaw, hands, lean); group.add(c.p.group); crew.push(c); return c;
  };
  // a point in o's own space, in the venue's
  const inVenue = (o: THREE.Object3D, p: THREE.Vector3) => { group.updateMatrixWorld(true); return p.clone().applyMatrix4(o.matrixWorld); };
  let FZ = 0;
  if (pub) {
    // ---- the pub's corners: a spare guitar, a case, water; the bartender with both hands on the
    // counter; the band's mate at the laptop that runs the lights
    put(guitarOnStand(M, 'acoustic', 0xc8a070), 3.95, DECK, 0.15, -Math.PI / 2 + 0.3);
    put(roadCase(M, 0.9, 0.62, 0.6, { wheels: true, stencil: 0 }), 3.95, DECK, -1.05, -Math.PI / 2);
    put(waterCrate(M), -4.0, DECK, 3.75, 0.3);
    work({ skin: 0xe8b896, shirt: 0x1d1d22, pants: 0x1a1a1e, shoes: 0x151515, hair: 0x5a3a22, style: 'bun', print: 'BAR' }, -1.5, 0, PUB.z1 - 1.0, Math.PI, { L: V(-1.75, 1.07, PUB.z1 - 1.45), R: V(-1.22, 1.07, PUB.z1 - 1.45) }, 0.14);
    work({ skin: 0xc98d68, shirt: 0x2a3a5a, pants: 0x23262e, shoes: 0xeeeeee, hair: 0x161210, style: 'cap', hat: 0x8a1f1f }, PUB_LAPTOP[0], 0, PUB_LAPTOP[1] + 0.55, Math.PI, { L: V(PUB_LAPTOP[0] - 0.1, 1.04, PUB_LAPTOP[1] + 0.1), R: V(PUB_LAPTOP[0] + 0.13, 1.04, PUB_LAPTOP[1] + 0.1) }, 0.15);
  } else {
  // ---- monitor world, stage left: the desk on its case facing the band, the engineer at it with
  // both hands on faders, the in-ear rack beside them; side fills either side of the stage. Stage
  // right: the guitar tech's spare guitars on stands, a case with a laptop, water.
  const mon = put(desk(M, 'monitor'), W / 2 + 1.0, DECK, 0.85, Math.PI / 2);
  work({ skin: 0xc98d68, shirt: 0x111111, pants: 0x1a1a1e, shoes: 0x111111, hair: 0x161210, style: 'cap', hat: 0x111111, print: 'CREW' },
    W / 2 + 1.62, DECK, 0.85, -Math.PI / 2, { L: inVenue(mon, mon.userData.hands.L), R: inVenue(mon, mon.userData.hands.R) });
  put(iemRack(M), W / 2 + 1.55, DECK, -0.35);
  for (const sx of [-1, 1]) put(sideFill(M), sx * 6.95, DECK, 1.35, sx > 0 ? -1.28 : 1.28);
  if (!noBand) ([['single', 0xc04a1a], ['acoustic', 0xc8a070], ['bass', 0x141414]] as const).forEach(([kind, c], i) => put(guitarOnStand(M, kind, c), -(W / 2 + 1.35), DECK, 0.75 + i * 0.55, Math.PI / 2));
  const tech = put(roadCase(M, 0.9, 0.78, 0.55, { stencil: 4 }), -(W / 2 + 1.4), DECK, 2.7, Math.PI / 2);
  { const lap = new THREE.Group(); lap.add(at(box(0.33, 0.015, 0.23, M.plastic), 0, 0.008, 0)); const l = box(0.33, 0.22, 0.01, M.plastic); l.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.19), new THREE.MeshBasicMaterial({ map: screen('laptop') })), 0, 0, 0.006)); lap.add(at(l, 0, 0.11, -0.12, [-0.25, 0, 0])); lap.position.set(0.1, 0.79, 0); tech.add(lap); }
  put(waterCrate(M), -(W / 2 + 0.85), DECK, 3.35, 0.3); put(waterCrate(M), W / 2 + 1.5, DECK, 2.1, -0.2);

  // ---- road cases on the hall floor beside the stage and behind it (stencilled, some stacked)
  for (const [x, z, yaw, k, up] of [[-10.3, -1.2, 0.1, 0, 0], [-10.3, -1.2, 0.1, 3, 1], [-10.5, -2.5, -0.05, 4, 0], [10.4, -1.5, -0.1, 6, 0], [10.4, -2.7, 0.05, 7, 0], [10.4, -2.7, 0.05, 1, 1],
    [-3.2, -6.6, 0.2, 0, 0], [-2.0, -6.9, -0.1, 3, 0], [3.4, -7.2, 0.3, 5, 0], [3.4, -7.2, 0.3, 1, 1]] as [number, number, number, number, number][]) {
    put(roadCase(M, 1.0, 0.75, 0.65, { wheels: !up, stencil: k }), x, up ? 0.86 : 0, z, yaw);
  }

  // ---- barricade with a banner
  for (let x = -12; x <= 12; x += 1.2) {
    const f = new THREE.Group(); f.add(at(box(1.15, 1.1, 0.05, M.alu), 0, 0.55, 0)); f.add(at(box(1.15, 0.03, 0.9, M.alu), 0, 0.02, 0.45));
    add(f, x, 0, D / 2 + 1.8);
  }
  const fence = new THREE.Mesh(new THREE.PlaneGeometry(25, 0.9), std({ map: printBand('barricade', { w: 4096, h: 160, accent: '#36d6e7', logo: false }), roughness: 0.9 }));
  fence.rotation.y = Math.PI; add(fence, 0, 0.6, D / 2 + 1.77);

  // ---- FOH: a carpeted riser behind the crowd (no roof: it's indoors, and the front view looks over
  // it), a barrier round it, the sound and lighting desks with their engineers, a rack, a camera on
  // a tripod with its operator
  FZ = D / 2 + 17; const FH = 0.3;
  const foh = put(new THREE.Group(), 0, 0, FZ);
  foh.add(at(box(6.4, FH, 4.0, [M.drape, M.drape, std({ color: 0x18181c, roughness: 1 }), M.black, M.drape, M.drape]), 0, FH / 2, 0));
  const rail = (x: number, z: number, yaw: number) => { const f = new THREE.Group(); f.add(at(box(1.15, 1.1, 0.05, M.alu), 0, 0.55, 0)); f.add(at(box(1.15, 0.03, 0.6, M.alu), 0, 0.02, 0.3)); foh.add(at(f, x, 0, z, [0, yaw, 0])); };
  for (let x = -2.4; x <= 2.41; x += 1.2) rail(x, -2.25, Math.PI);
  for (const sx of [-1, 1]) for (let z = -1.6; z <= 1.61; z += 1.2) rail(sx * 3.45, z, sx * Math.PI / 2);
  const sd = desk(M, 'sound'), ld = desk(M, 'light'); foh.add(at(sd, -1.45, FH, -0.55), at(ld, 1.45, FH, -0.55));
  const outboard = roadCase(M, 0.62, 1.0, 0.7, { stencil: 0 }); outboard.add(at(new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.6), std({ map: rackFront(23), roughness: 0.6, metalness: 0.4, emissive: 0x112233, emissiveIntensity: 0.25 })), 0, 0.5, 0.352)); foh.add(at(outboard, -2.75, FH, 0.55, [0, Math.PI / 2, 0]));
  const cam = cameraTripod(M); foh.add(cam);
  { const cx = 2.65, cz = -1.35; at(cam, cx, FH, cz, [0, Math.atan2(-cx, -(FZ + cz)), 0]); }
  group.updateMatrixWorld(true);
  const deskHands = (dk: THREE.Object3D) => ({ L: inVenue(dk, dk.userData.hands.L), R: inVenue(dk, dk.userData.hands.R) });
  work({ skin: 0xf1c8a8, shirt: 0x3a3d44, pants: 0x2a3a5a, shoes: 0x222222, hair: 0x7a5230, style: 'short', beard: true, sleeves: 'long' }, -1.45, FH, FZ + 0.07, Math.PI, deskHands(sd));
  work({ skin: 0xe0ac86, shirt: 0x121212, pants: 0x141418, shoes: 0x151515, hair: 0x3a2414, style: 'beanie', hat: 0x2a4a2a, print: 'LX' }, 1.45, FH, FZ + 0.07, Math.PI, deskHands(ld));
  { const p = inVenue(cam, V(-0.08, 0, -0.36)); work({ skin: 0x9c6544, shirt: 0x1f2f3b, pants: 0x222222, shoes: 0x111111, hair: 0x161210, style: 'curly' }, p.x, FH, p.z, cam.rotation.y, { L: inVenue(cam, cam.userData.hands.L), R: inVenue(cam, cam.userData.hands.R) }, 0.1); }

  // ---- two follow spots on scaffold towers at the back of the hall, on the singer, an operator
  // behind each with both hands on its handles
  for (const sx of [-1, 1]) {
    const T = V(sx * 10.6, 0, FZ + 3.2), top = 2.62, target = V(0, DECK + 1.6, 2.0);
    group.add(at(scaffold(M, 2.4, 2.6), T.x, 0, T.z));
    const d = V(target.x - T.x, 0, target.z - T.z).normalize(), sp = T.clone().addScaledVector(d, 0.45).setY(top);
    const spot = followSpot(M, target.clone().sub(sp)); spot.position.copy(sp); group.add(spot);
    const h = spot.userData.hands as { L: THREE.Vector3; R: THREE.Vector3 }, op = sp.clone().addScaledVector(d, -1.2);
    work(sx < 0 ? { skin: 0xf6d5bb, shirt: 0x111111, pants: 0x141418, shoes: 0x151515, hair: 0x9a6a34, style: 'bun', print: 'CREW' } : { skin: 0x7a4e34, shirt: 0x111111, pants: 0x1a1a1e, shoes: 0x111111, hair: 0x161210, style: 'short', print: 'CREW' },
      op.x, top, op.z, Math.atan2(d.x, d.z), { L: h.L.clone().add(sp), R: h.R.clone().add(sp) });
  }
  }

  // ---- the audience (crowd.ts): from behind the barricade back to FOH, round its riser; in the pub
  // a few dozen between the PA and the bar stools, round the tables (nobody on shoulders, no flags)
  // (a computer drawing without a graphics chip, like the test browser, gets a smaller crowd)
  const crowd = pub
    ? buildCrowd(o.crowd ?? (softwareGL() ? 24 : 40), {
      z0: D / 2 + 1.2, z1: PUB.z1 - 3.0, spread: () => PUB.x - 0.7, riders: 0, flags: 0,
      keepOut: (x, z) => PUB_TABLES.some(([tx, tz]) => Math.hypot(x - tx, z - tz) < 0.75) || (x > PUB_LAPTOP[0] - 0.8 && z > PUB_LAPTOP[1] - 0.6),
    })
    : buildCrowd(o.crowd ?? (softwareGL() ? 160 : 420), {
      z0: D / 2 + 2.6, z1: D / 2 + 15.8, spread: (z) => Math.min(14.5, 6 + (z - D / 2) * 0.6),
      keepOut: (x, z) => Math.abs(x) < 3.75 && z > FZ - 2.6, banner: backdrop, flags: noBand ? 0 : 10, ...(calm ? { riders: 0, calm: true } : {}),
    });
  group.add(crowd.group);
  let shown = 0;

  // the band's name everywhere it shows (empty: their picture, and the printed name they had)
  function setBand(n?: string) {
    const name = (n ?? '').trim();
    if (name === bandName) return;
    bandName = name;
    for (const { s } of surfaces) s.show(name);
    for (const p of printed) p.set(name.toUpperCase());
    screenName = name.toUpperCase() || BAND; lastScreen = -1;
  }
  const bandInfo = () => ({
    name: bandName,
    surfaces: [...surfaces.map(({ what, s }) => ({ what, shows: s.shown(), t: s.t })), ...printed.map((p) => ({ what: p.what, shows: p.shows(), t: p.t })), { what: 'screens', shows: screenName, t: scrTex as THREE.Texture }]
      .map(({ what, shows, t }) => ({ what, shows, uuid: t.uuid, version: t.version })),
  });

  // The beat as the engine counts it moves in steps (40 a second, the frames come at 60): the band
  // plays on a clock that runs on at the tempo between them and is pulled gently onto the count (a
  // jump in the song, or a moment out of order as the tests ask for, is taken as it is)
  let clock = NaN, clockT = 0;
  const beatAt = (t: number, beat: number) => {
    const dt = t - clockT; clockT = t;
    if (!(dt > 0 && dt < 0.1) || !Number.isFinite(clock)) return (clock = beat);
    clock += dt / crowdBeatLen();
    const err = beat - clock;
    if (Math.abs(err) > 0.25) clock = beat; else clock += err * 0.15;
    return clock;
  };
  let rest: number | null = null;
  function animate(t: number, beat: number, energy: number, col: THREE.Color, music = true) {
    // (the crowd comes in on the second frame: the first, with the stage and the hall, shows sooner)
    if (!crowd.group.visible && ++shown > 1) crowd.group.visible = true;
    // (an audience at a play or a service doesn't jump to the lights)
    crowd.update(t, beat, calm ? Math.min(energy, 0.15) : energy, col);
    // the band moves with the crowd's excitement (it follows the lights: calm in a quiet intro, all
    // out at a drop). No music: they stop where the last bar began (sticks down on the drums, the
    // strumming hands still) and wait, not miming to nothing
    if (!music) rest ??= Math.floor((Number.isFinite(clock) ? clock : beat) / 4) * 4;
    else rest = null;
    const b = rest ?? beatAt(t, beat), e = rest === null ? crowd.excitement() : 0;
    for (const m of band) m.play(b, e, t);
    // the screens: ten times a second is plenty (not while they show the live camera). Held still
    // at the lowest drawing quality, when the page is busiest: painted again only for a new name
    // (a big canvas with a soft glow and its upload, 10 times a second, exactly then)
    if (scrMat.map === scrTex && (lastScreen < 0 || (!screens.still && (t - lastScreen > 0.1 || t < lastScreen)))) { lastScreen = t; paintScreens(t, beat, energy, col); }
  }
  // Everything that never moves is baked into a few meshes (hundreds of props: a few dozen draws).
  // What moves is found by playing a few moments and looking (the band; the crowd and the screens
  // move through their shaders and pictures). What's left gets its matrices once.
  // nobody playing: the band's part goes before anything is baked (merged meshes can't lose a part)
  if (noBand) {
    for (const c of group.children.slice(bandFrom, bandTo)) group.remove(c);
    band.length = 0; drumMics.length = 0; mics.length = 0; strummers.length = 0;
  }
  const white = new THREE.Color(1, 1, 1);
  const live = movingMeshes(group, (k) => animate(k * 1.37, k ? 2.3 + k * 3.9 : 0, k ? 0.85 : 0, white));
  // (the band's bodies and limbs, the pedals and the hi-hat's top move whatever the moments played
  // showed: never baked into the stage, never frozen)
  const kept = new Set(alive);
  const baked = bake(group, (x) => live.has(x) || kept.has(x) || x === crowd.group);
  const moving = new Set<THREE.Object3D>([...band.map((b) => b.p.group), ...alive]);
  const freeze = (x: THREE.Object3D) => { if (moving.has(x)) return; x.updateMatrix(); x.matrixAutoUpdate = false; x.children.forEach(freeze); };
  group.children.forEach(freeze);
  crowd.group.visible = false;
  setBand(o.band);
  return { group, animate, crowdCount: crowd.count, band: band.map((b) => b.p), mics, drums: kitInfo, strummers, crowd, crew, drumMics, baked, room, setBand, bandInfo, screens };
}
