// The band: the drummer on the riser, the singer, the guitarist, the bass player and the keys player,
// their instruments, amps, wedges, mics and cables; every hand on something, every mic at a mouth.
// Built where a layout says (sceneSizes.ts), on the deck or the floor: in the hall and the pub
// (venue.ts) and on your own stage (rooms.ts), as many of them as fit there.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { banner, grille, liveCanvas, paintKick, pleats, rug, sparkle } from './textures';
import { ARM, HIP, Person, SOLE, twoBone, type Look } from './people';
import { crowdBeatLen } from './crowd';
import type { BandLayout } from './sceneSizes';
import type { Venue } from './venue';
import { aimMic, clipMic, floorCable, gearMats, pedalboard, rod, stageBox, tube } from './gear';

// The drum kit in its own space (on the riser, the kick drum's back head at z = -0.12): the throne
// (where the drummer sits), the snare; the hi-hat (its bottom cymbal's height and size); the two
// pedals (where each footboard's heel end is, the kick pedal's axle height and where its beater
// swings). A footboard is `len` long and rises at `rest` radians, `down` when pressed.
// The fretting hand: how far it's rolled round the neck from straight under it (towards the front:
// the wrist stays under the neck, the forearm comes in at a wrist players can hold), its elbow's way
const FRET = { roll: 1.2, pole: [0.6, -0.4, -0.7] as [number, number, number] };
export const KIT = {
  throne: { z: -0.65 },
  snare: { x: 0.33, y: 0.64, z: -0.12 },
  hat: { x: 0.5, y: 0.88, z: 0.05, r: 0.17 },
  kick: { x: -0.04, z: -0.47, axle: 0.13, beat: -0.16 },
  hatPedal: { x: 0.48, z: -0.27 },
};
export const PEDAL = { len: 0.27, rest: 0.4, down: 0.19 };
const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.05, ...o });
const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
// an object put somewhere (turned, scaled): returned, to add on
const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, r?: [number, number, number], sc?: [number, number, number]) => {
  o.position.set(x, y, z); if (r) o.rotation.set(...r); if (sc) o.scale.set(...sc); return o;
};

type Printed = { what: string; t: THREE.Texture; set: (name: string) => void; shows: () => string };
// `Y`: the height they stand at (the deck's top, or 0 on the floor)
export function buildBand(group: THREE.Group, gear: ReturnType<typeof gearMats>, L: BandLayout, Y: number) {
  const M = { ...gear, drape: std({ map: pleats(), roughness: 1 }) };
  const printed: Printed[] = [], has = (who: 'drums' | 'guitar' | 'bass' | 'keys') => !L.without?.includes(who);
  const add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0) => { o.position.set(x, y, z); group.add(o); return o; };
  const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[], r = 0) => new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d), m);
  const cyl = (rt: number, rb: number, h: number, m: THREE.Material, seg = 16) => new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  // a drum riser with a carpet, and the drummer's rug on it
  const riser = add(box(L.riser[2], 0.4, L.riser[3], [M.drape, M.drape, std({ color: 0x2a1418, roughness: 1 }), M.black, M.drape, M.drape]), L.riser[0], Y + 0.2, L.riser[1]);
  const carpet = add(new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.9).rotateX(-Math.PI / 2), std({ map: rug(), roughness: 1 })), L.kit[0], Y + 0.402, L.kit[1] - 0.05);

  // ---- the band: jointed people (people.ts); every hand on something, every mic at a mouth
  const band: { p: Person; play: (beat: number, energy: number, t: number) => void }[] = [];
  const mics: Venue['mics'] = [];
  function guitar(color: number, bass = false) {
    const g = new THREE.Group(), s = new THREE.Shape();
    s.moveTo(-0.17, 0); s.bezierCurveTo(-0.23, 0.17, -0.07, 0.2, -0.1, 0.32); s.bezierCurveTo(-0.15, 0.43, 0.15, 0.43, 0.1, 0.32);
    s.bezierCurveTo(0.07, 0.2, 0.23, 0.17, 0.17, 0); s.bezierCurveTo(0.13, -0.13, -0.13, -0.13, -0.17, 0);
    g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2, curveSegments: 18 }), std({ color, roughness: 0.25, metalness: 0.15 })));
    g.add(at(box(0.12, 0.14, 0.006, std({ color: 0xf2efe6, roughness: 0.4 })), 0.02, 0.12, 0.054));
    const L = bass ? 0.86 : 0.66;
    g.add(at(box(0.048, L, 0.022, std({ color: 0x4a2a14, roughness: 0.5 })), 0, 0.32 + L / 2, 0.03));
    g.add(at(box(0.08, 0.16, 0.02, std({ color: 0x111111, roughness: 0.4 })), 0, 0.32 + L + 0.07, 0.03));
    // (the six strings: one mesh)
    g.add(new THREE.Mesh(merge(Array.from({ length: 6 }, (_, i) => new THREE.BoxGeometry(0.003, L, 0.003).translate(-0.015 + i * 0.006, 0.32 + L / 2, 0.045))), M.chrome));
    g.userData.neck = L;
    return g;
  }
  // a mic stand at `base` with its mic pointing at `mouth` (both in the stand's parent's
  // coordinates): straight, or a boom reaching in from the side; the grille a hand's width from the
  // mouth. `look`: a mic that points somewhere else (an overhead hangs at `mouth` looking at `look`)
  function micStand(base: THREE.Vector3, mouth: THREE.Vector3, boom = true, look?: THREE.Vector3) {
    const g = new THREE.Group(); g.position.copy(base);
    const m = mouth.clone().sub(base), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 3; i++) { const leg = cyl(0.008, 0.008, 0.36, M.black, 5); leg.rotation.z = 1.2; leg.rotation.y = (i * Math.PI * 2) / 3; leg.position.y = 0.06; g.add(leg); }
    const H = look ? m.y - 0.45 : boom ? m.y - 0.3 : m.y - 0.24, top = new THREE.Vector3(0, H, 0);
    g.add(at(cyl(0.011, 0.011, H, M.black, 8), 0, H / 2, 0));
    // the mic: its grille end 6 cm short of the mouth (or at `mouth`, looking at `look`)
    const dir = look ? look.clone().sub(base).sub(m).normalize() : m.clone().sub(top).normalize();
    const head = look ? m.clone() : m.clone().addScaledVector(dir, -0.06), tail = head.clone().addScaledVector(dir, -0.18);
    const mic = new THREE.Group(); mic.position.copy(head); mic.quaternion.setFromUnitVectors(up, dir);
    mic.add(at(cyl(0.024, 0.016, 0.15, M.black, 14), 0, -0.1, 0));
    mic.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.027, 16, 12), M.grille), 0, -0.012, 0));
    mic.add(at(cyl(0.0255, 0.0255, 0.012, M.chrome, 14), 0, -0.035, 0));
    g.add(mic);
    // the boom (or the clip on a straight stand) from the pole top to the mic's tail
    const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number) => { const v = b.clone().sub(a); if (v.length() < 0.01) return; const c = cyl(r, r, v.length(), M.black, 6); c.position.copy(a).addScaledVector(v, 0.5); c.quaternion.setFromUnitVectors(up, v.normalize()); g.add(c); };
    rod(top, tail, boom || look ? 0.008 : 0.007);
    if (boom || look) g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), M.black), top.x, top.y, top.z));
    g.userData.mic = mic;
    return g;
  }
  function wedge() {
    const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.56, 0); s.lineTo(0.1, 0.38); s.lineTo(0, 0.38); s.lineTo(0, 0);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }); geo.translate(0, 0, -0.3); geo.rotateY(Math.PI / 2);
    const g = new THREE.Group(); g.add(new THREE.Mesh(geo, M.tolex));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.44), M.grille); face.rotation.x = -Math.PI / 2 + 0.69; face.position.set(0, 0.2, 0.29); g.add(face);
    return g;
  }
  function amp(x: number, z: number) {
    const g = new THREE.Group();
    g.add(at(new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.8, 0.38, 2, 0.02), [M.tolex, M.tolex, M.tolex, M.tolex, std({ map: grille(), color: 0x998877, roughness: 0.9 }), M.tolex]), 0, 0.4, 0));
    g.add(at(new THREE.Mesh(new RoundedBoxGeometry(0.76, 0.26, 0.36, 2, 0.02), M.tolex), 0, 0.95, 0));
    g.add(at(box(0.6, 0.06, 0.01, M.brass), 0, 0.95, 0.185));
    for (let i = 0; i < 6; i++) g.add(at(cyl(0.012, 0.012, 0.02, M.chrome, 8), -0.22 + i * 0.09, 0.95, 0.19, [Math.PI / 2, 0, 0]));
    add(g, x, Y, z);
  }
  // the kick drum's front head: the band's logo, or its name
  let kickShows = 'WANTB';
  const kick = liveCanvas(256, 256, (g, w, h) => paintKick(g, w, h, kickShows));
  printed.push({ what: 'kick drum', t: kick.t, set: (n) => { kickShows = n || 'WANTB'; kick.draw((g, w, h) => paintKick(g, w, h, kickShows)); }, shows: () => kickShows });
  function drumKit() {
    const g = new THREE.Group(), hoop = M.chrome, head = std({ color: 0xece6d8, roughness: 0.55 });
    const wrap = std({ map: sparkle('#7a0f22'), roughness: 0.3, metalness: 0.35 });
    const drums: { d: THREE.Object3D; r: number; h: number }[] = []; g.userData.drums = drums;
    const drum = (r: number, h: number, x: number, y: number, z: number, rx = 0, front?: THREE.Material) => {
      const d = new THREE.Group(); drums.push({ d, r, h });
      d.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28, 1, true), wrap));
      for (const sy of [-1, 1]) {
        const top = new THREE.Mesh(new THREE.CircleGeometry(r, 28), sy < 0 || !front ? head : front); top.rotation.x = -sy * Math.PI / 2; top.position.y = (sy * h) / 2; d.add(top);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 6, 28), hoop); ring.rotation.x = Math.PI / 2; ring.position.y = (sy * h) / 2; d.add(ring);
      }
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; d.add(at(box(0.015, h * 0.5, 0.02, hoop), Math.cos(a) * (r + 0.008), 0, Math.sin(a) * (r + 0.008))); }
      d.position.set(x, y, z); d.rotation.x = rx; g.add(d);
    };
    // (the snare and the toms tipped towards the drummer, as they're set up)
    drum(0.29, 0.44, 0, 0.3, 0.1, Math.PI / 2, std({ map: kick.t, color: 0xb8b8b8, roughness: 0.92 }));
    drum(0.18, 0.14, KIT.snare.x, KIT.snare.y, KIT.snare.z, -0.12); drum(0.13, 0.16, -0.12, 0.8, 0.05, -0.32); drum(0.15, 0.18, 0.15, 0.82, 0.05, -0.32); drum(0.2, 0.36, -0.44, 0.42, -0.2);
    const cymbal = (x: number, y: number, z: number, r: number, tilt: number) => {
      g.add(at(cyl(0.01, 0.012, y, M.chrome, 6), x, y / 2, z));
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.12, r, 0.018, 32), M.brass); c.position.set(x, y, z); c.rotation.z = tilt; g.add(c);
    };
    cymbal(-0.62, 1.36, 0.15, 0.25, 0.25); cymbal(0.46, 1.46, 0.25, 0.23, -0.3); cymbal(-0.2, 1.52, 0.36, 0.27, 0.15);
    // the hi-hat: a stand on three legs, the bottom cymbal fixed, the top one on the pull rod (it moves
    // with the pedal: the drummer's part)
    const H = KIT.hat;
    g.add(at(cyl(0.011, 0.013, H.y, M.chrome, 6), H.x, H.y / 2, H.z), at(cyl(0.005, 0.005, 0.22, M.chrome, 5), H.x, H.y + 0.1, H.z));
    for (let i = 0; i < 3; i++) { const a = 1.2 + (i * Math.PI * 2) / 3; g.add(rod(new THREE.Vector3(H.x, 0.22, H.z), new THREE.Vector3(H.x + Math.cos(a) * 0.24, 0.01, H.z + Math.sin(a) * 0.24), 0.006, M.chrome, 5)); }
    g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(H.r, H.r * 0.12, 0.016, 32), M.brass), H.x, H.y, H.z));
    g.add(at(cyl(0.17, 0.17, 0.08, std({ color: 0x1a1a1a, roughness: 0.6 }), 16), 0, 0.52, KIT.throne.z));
    g.add(at(cyl(0.025, 0.025, 0.48, M.chrome, 8), 0, 0.24, KIT.throne.z));
    // the two pedals' frames (what doesn't move): base plates, the kick pedal's posts and axle
    for (const p of [KIT.kick, KIT.hatPedal]) g.add(at(box(0.1, 0.012, PEDAL.len + 0.04, M.steel), p.x, 0.006, p.z + (PEDAL.len + 0.04) / 2 - 0.02));
    const K = KIT.kick;
    for (const sx of [-1, 1]) g.add(at(box(0.014, K.axle, 0.02, M.steel), K.x + sx * 0.06, K.axle / 2, K.beat));
    g.add(at(cyl(0.006, 0.006, 0.13, M.chrome, 6), K.x, K.axle, K.beat, [0, 0, Math.PI / 2]));
    return g;
  }
  const kit = drumKit(); add(kit, L.kit[0], Y + 0.4, L.kit[1]);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
  const smooth = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
  const frac = (x: number) => x - Math.floor(x);
  // 1 on the beat, falling off to 0 half way to the next (k: how sharp)
  const onBeat = (b: number, k = 4) => Math.pow(Math.abs(Math.cos(Math.PI * frac(b))), k);
  // 1 on every `every`-th beat, 0 a beat or more either side of it
  const near = (b: number, every: number) => { const d = Math.abs(b / every - Math.round(b / every)) * every; return d < 1 ? Math.pow(Math.cos((Math.PI * d) / 2), 2) : 0; };
  // the beats a second (the crowd measures the beat's length from the count)
  const rate = () => 1 / crowdBeatLen();
  // A jump that lands on a beat (every `every` beats): how high off the floor, `h` at the top; it's
  // in the air as long as a ball thrown that high would be
  const jumpAt = (b: number, h: number, every = 1) => {
    if (h < 0.005) return 0;
    const air = Math.min(0.8 * every, 2 * Math.sqrt((2 * h) / 9.81) * rate()), to = every * (1 - frac(b / every));
    if (to > air) return 0;
    const s = 1 - to / air; return 4 * h * s * (1 - s);
  };
  // Who's at their mic when, in an 8 bar phrase (32 beats), on bar lines: the singer sings bars 1 to
  // 6 and steps back for the last two (when it's loud enough to); the others sing along in bars 5 and
  // 6 (a chorus) and move about the rest of the time. A move takes a beat: the hips all the way
  // through, the left foot steps in its first half, the right one in its second (each lifted a bit).
  const PHRASE = 32;
  const inPhrase = (b: number) => frac(b / PHRASE) * PHRASE;
  const moveOf = (p: number, from: number, to: number) => {
    const go = clamp01(p - from), back = clamp01(p - (to - 1));
    const foot = (k: number) => smooth(2 * go - k) * (1 - smooth(2 * back - k));
    const lift = (k: number) => 0.06 * (Math.sin(Math.PI * clamp01(2 * go - k)) + Math.sin(Math.PI * clamp01(2 * back - k)));
    return { hips: smooth(go) * (1 - smooth(back)), L: foot(0), R: foot(1), liftL: lift(0), liftR: lift(1) };
  };
  // (the feet where they stand, moved by `d` (x, z) as far as each has got; lifted; off the floor)
  const STAND = { x: HIP.x + 0.02, y: 0.085, z: 0.03 };
  const stand = (pp: Person, m: ReturnType<typeof moveOf>, dx: number, dz: number, up = 0, stomp = { L: 0, R: 0 }) => {
    pp.foot('L', V(STAND.x + dx * m.L, STAND.y + up + m.liftL + stomp.L, STAND.z + dz * m.L));
    pp.foot('R', V(-STAND.x + dx * m.R, STAND.y + up + m.liftR + stomp.R, STAND.z + dz * m.R));
  };
  // what moves with the band but isn't a person (the pedals, the hi-hat's top): never baked or frozen
  const alive: THREE.Object3D[] = [];

  // ---- the drummer on the throne: a stick in each fist (out between the thumb and the fingers,
  // forward and in a little), the right foot on the kick pedal, the left on the hi-hat's. The right
  // hand keeps eighths on the hi-hat (crossed over the left), the left the backbeat on the snare,
  // the kick on 1 and 3 (every beat when it's loud), a fill round the toms ends every fourth bar and
  // the crash starts the next. He turns a little towards what he plays and nods on the beat (bangs
  // his head when it's loud).
  const STICK = { tip: 0.29, butt: 0.12 };
  type Drum = 'snare' | 'hat' | 'crash' | 'tom1' | 'tom2' | 'floor' | 'kick';
  type Hits = Record<'L' | 'R' | 'kick', [number, Drum][]>;
  function barHits(bar: number, e: number): Hits {
    const h: Hits = { L: [], R: [], kick: [] }, fill = bar % 4 === 3 ? (e > 0.6 ? 2 : 3) : 4;
    for (let b = 0; b < fill; b += 0.5) h.R.push([b, b === 0 && (bar % 4 === 0 || e > 0.85) ? 'crash' : 'hat']);
    for (const b of [1, 3]) if (b < fill) h.L.push([b, 'snare']);
    // the fill: sixteenths hand to hand, the toms first, then the floor tom and the snare
    for (let b = fill; b < 4; b += 0.25) { const late = (b - fill) / (4 - fill) >= 0.5, right = (b - fill) % 0.5 === 0; (right ? h.R : h.L).push([b, right ? (late ? 'floor' : 'tom1') : late ? 'snare' : 'tom2']); }
    for (const b of e > 0.6 ? [0, 1, 2, 3] : [0, 2]) h.kick.push([b, 'kick']);
    return h;
  }
  // (a bar's hits are settled the first time it's played: a change of mood mid-bar waits for the next)
  const played = new Map<number, Hits>();
  const hitsOf = (bar: number, e: number) => {
    let h = played.get(bar);
    if (!h) { h = barHits(bar, e); played.set(bar, h); if (played.size > 8) played.delete(played.keys().next().value!); }
    return h;
  };
  // the hit before (or on) beat b and the next one, for a hand or the kick
  const around = (who: 'L' | 'R' | 'kick', b: number, e: number) => {
    const bar = Math.floor(b / 4);
    let pt = -Infinity, pd: Drum = 'snare', nt = Infinity, nd: Drum = 'snare';
    for (let k = bar - 2; k <= bar + 2; k++) for (const [at, dr] of hitsOf(k, e)[who]) {
      const tt = k * 4 + at;
      if (tt <= b && tt > pt) { pt = tt; pd = dr; } else if (tt > b && tt < nt) { nt = tt; nd = dr; }
    }
    return { pt, pd, nt, nd };
  };
  // How far a stick is wound up between two hits (0 on each): quick strokes rise and fall in one go;
  // with time to spare it rests a little up, bounces up after a hit and winds up for the next
  const raise = (b: number, pt: number, nt: number) => {
    const span = nt - pt, after = b - pt, before = nt - b;
    if (span <= 0.6) return Math.sin((Math.PI * after) / span);
    const wind = before < 0.5 ? Math.sin(Math.PI * (1 - before / 0.5)) : 0;
    const bounce = after < 0.3 ? 0.45 * Math.sin((Math.PI * after) / 0.3) : 0;
    return Math.max(wind, bounce, 0.35 * Math.min(1, after / 0.3, before / 0.2));
  };
  const drummer = new Person({ skin: 0xd9a07a, shirt: 0x252a36, pants: 0x1a1c22, shoes: 0x111111, hair: 0x2b1d14, style: 'long', beard: true, print: 'WANTB|world tour' });
  const kitInfo = {} as Venue['drums'];
  {
    const d = drummer;
    d.group.position.set(0, 0, KIT.throne.z); kit.add(d.group);
    d.pose({ seat: 0.57 });
    const K = (p: THREE.Vector3) => p.add(V(0, 0, -KIT.throne.z));           // the kit's space -> his
    const drums = kit.userData.drums as { d: THREE.Object3D; r: number; h: number }[];
    // where a tip lands: on a drum's head, `inset` from its middle towards him; on the hi-hat's top
    // near its edge; on the crash's edge
    const head = (i: number, inset: number) => { const { d: dr, h } = drums[i]; dr.updateMatrix(); return K(V(0, h / 2 + 0.008, inset).applyMatrix4(dr.matrix)); };
    const tips: Record<Exclude<Drum, 'kick'>, THREE.Vector3> = {
      snare: head(1, -0.05), tom1: head(2, -0.04), tom2: head(3, -0.04), floor: head(4, -0.07),
      hat: K(V(KIT.hat.x - 0.06, KIT.hat.y + 0.032, KIT.hat.z - 0.08)), crash: K(V(-0.48, 1.36, -0.03)),
    };
    // Where each hand is with its stick down on a drum: the arm reaches the tip with the forearm, the
    // hand and the stick in one line (as drummers hold them), the elbow out to its side for that drum
    // (well off the line to the hand, so it never flips; crossing over to the hi-hat down and forward,
    // the upper arm in front of the body, never in it). He turns a little towards the right hand's drum
    // (the hi-hat's on his left, the floor tom and the crash on his right).
    const elbows: Record<'L' | 'R', Partial<Record<Drum, THREE.Vector3>>> = {
      L: { snare: V(1, -0.3, -0.5), tom2: V(0.9, -0.4, -0.4) },
      R: { hat: V(-0.8, -0.5, 0.5), crash: V(-0.9, -0.3, -0.1), tom1: V(-0.9, -0.25, -0.3), floor: V(-0.9, -0.5, -0.4) },
    };
    const turns: Partial<Record<Drum, number>> = { hat: 0.16, snare: 0.04, tom2: 0.04, tom1: 0, floor: -0.16, crash: -0.14 };
    const onDrum: Record<'L' | 'R', Partial<Record<Drum, { g: THREE.Vector3; d: THREE.Vector3; pole: THREE.Vector3; turn: number }>>> = { L: {}, R: {} };
    for (const s of ['L', 'R'] as const) for (const [k, pole] of Object.entries(elbows[s]) as [Exclude<Drum, 'kick'>, THREE.Vector3][]) {
      const turn = turns[k] ?? 0;
      d.lean({ x: 0.12, y: turn });
      const S = d.arms[s].root.position.clone().applyMatrix4(d.body.matrix), n = pole.clone().applyQuaternion(d.body.quaternion).normalize();
      const dir = tips[k].clone().sub(twoBone(S, tips[k], ARM.a, ARM.b + 0.08 + STICK.tip, n)).normalize();
      onDrum[s][k] = { g: tips[k].clone().addScaledVector(dir, -STICK.tip), d: dir, pole: pole.clone().normalize(), turn };
    }
    d.lean();
    const wood = std({ color: 0xd8b98a, roughness: 0.6 });
    const stickGeo = mergeGeometries([
      new THREE.CylinderGeometry(0.0062, 0.0085, STICK.tip + STICK.butt, 8).translate(0, (STICK.tip - STICK.butt) / 2, 0).toNonIndexed(),
      new THREE.SphereGeometry(0.0075, 8, 6).scale(1, 1.4, 1).translate(0, STICK.tip, 0).toNonIndexed(),
    ])!;
    const sticks = { L: new THREE.Mesh(stickGeo, wood), R: new THREE.Mesh(stickGeo, wood) };
    d.inHand('L', sticks.L); d.inHand('R', sticks.R);
    // the pedals: a footboard hinged at its heel end, the kick's beater on its axle, the hi-hat's top
    // cymbal on its pull rod (they go into the kit; the drummer moves them)
    const board = (p: { x: number; z: number }) => {
      const g = new THREE.Group(); g.position.set(p.x, 0.02, p.z);
      g.add(at(box(0.085, 0.016, PEDAL.len, M.alu), 0, 0.008, PEDAL.len / 2)); kit.add(g); alive.push(g); return g;
    };
    const kickBoard = board(KIT.kick), hatBoard = board(KIT.hatPedal);
    const felt = std({ color: 0x1c1c1e, roughness: 0.95 });
    const beater = new THREE.Group(); beater.position.set(KIT.kick.x, KIT.kick.axle, KIT.kick.beat);
    beater.add(new THREE.Mesh(mergeGeometries([new THREE.CylinderGeometry(0.004, 0.004, 0.17, 6).translate(0, 0.085, 0).toNonIndexed(), new THREE.CylinderGeometry(0.028, 0.028, 0.05, 14).rotateZ(Math.PI / 2).translate(0, 0.19, 0).toNonIndexed()])!, felt));
    kit.add(beater); alive.push(beater);
    const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(KIT.hat.r * 0.12, KIT.hat.r, 0.016, 32), M.brass);
    hatTop.position.set(KIT.hat.x, KIT.hat.y + 0.014, KIT.hat.z); kit.add(hatTop); alive.push(hatTop);
    // a point on a footboard's top (`s` along it from the heel end) at angle `phi`, in his space
    const onBoard = (p: { x: number; z: number }, phi: number, s: number) => K(V(p.x, 0.02 + 0.016 * Math.cos(phi) + s * Math.sin(phi), p.z - 0.016 * Math.sin(phi) + s * Math.cos(phi)));
    // the ankle for a foot whose ball is on that point, its toes up by `pitch`
    const ankleOver = (ball: THREE.Vector3, pitch: number) => ball.clone().sub(V(0, SOLE.y * Math.cos(pitch) + SOLE.ball * Math.sin(pitch), -SOLE.y * Math.sin(pitch) + SOLE.ball * Math.cos(pitch)));
    const BALL = 0.19;     // where the ball of the foot is on a footboard (from its heel end)
    // a hand's stick at beat b: the hand moving between drums, the stick wound up about the wrist
    const stickAt = (s: 'L' | 'R', b: number, e: number) => {
      const { pt, pd, nt, nd } = around(s, b, e), A = onDrum[s][pd]!, B = onDrum[s][nd]!, span = nt - pt;
      const m = span <= 0.6 ? smooth((b - pt) / span) : smooth((b - (nt - 0.5)) / 0.35);
      const g = A.g.clone().lerp(B.g, m), dir = A.d.clone().lerp(B.d, m).normalize();
      d.arms[s].pole.copy(A.pole).lerp(B.pole, m);
      // (on the way between two drums far apart the stick keeps more in line with the forearm)
      if (pd !== nd) {
        const S = d.arms[s].root.position.clone().applyMatrix4(d.body.matrix), fl = g.clone().sub(twoBone(S, g, ARM.a, ARM.b + 0.08, d.arms[s].pole.clone().applyQuaternion(d.body.quaternion))).normalize();
        dir.lerp(fl, 0.6 * Math.sin(Math.PI * m)).normalize();
      }
      const turn = A.turn + (B.turn - A.turn) * m;
      const up = raise(b, pt, nt), th = up * (s === 'L' || nd === 'crash' ? 1.3 : 1) * (0.32 + 0.5 * e);
      const lift = V(0, 1, 0).addScaledVector(dir, -dir.y).normalize();
      dir.multiplyScalar(Math.cos(th)).addScaledVector(lift, Math.sin(th)).normalize();
      g.y += up * (0.015 + 0.04 * e); g.z -= up * 0.015;
      return { g, dir, turn };
    };
    const pedals = { kick: PEDAL.rest, hat: PEDAL.down, beater: 0, open: 0 };
    band.push({ p: d, play: (b, e) => {
      const r = stickAt('R', b, e), l = stickAt('L', b, e);
      // the kick: the board goes down on each kick (the foot comes down over the last sixth of a beat)
      // and springs back; the heel's up off the board (more when it's loud) and drops on the kick
      const k = around('kick', b, e), press = Math.pow(Math.max(clamp01(1 - (k.nt - b) / 0.16), clamp01(1 - (b - k.pt) / 0.3)), 1.5);
      const kp = PEDAL.rest - (PEDAL.rest - PEDAL.down) * press, heel = 0.16 + 0.22 * e * (1 - press);
      // the hi-hat: the ball of the foot holds it shut, the heel keeps time; loud, it opens on the "and"
      const open = smooth((e - 0.65) / 0.25) * Math.pow(Math.max(0, Math.sin(Math.PI * frac(b))), 6);
      const hp = PEDAL.down + (PEDAL.rest - PEDAL.down) * 0.55 * open, tap = (0.06 + 0.16 * e) * (1 - onBeat(b, 2));
      pedals.kick = kp; pedals.hat = hp; pedals.open = open; pedals.beater = -0.7 + (0.7 + 0.063) * press;
      kickBoard.rotation.x = -kp; hatBoard.rotation.x = -hp; beater.rotation.x = pedals.beater;
      hatTop.position.y = KIT.hat.y + 0.014 + 0.03 * open;
      // he leans in, turns a little after his right hand (the hi-hat's on his left), dips on a kick
      d.lean({ x: 0.1 + 0.05 * e, y: r.turn, drop: 0.012 * press * e });
      d.head.rotation.set(0.05 + (0.04 + 0.3 * e * e) * onBeat(b, 6), 0.3 * r.g.x, 0);
      for (const [s, x] of [['L', l], ['R', r]] as const) d.hold(s, x.g, { shape: 'fist', axis: x.dir, palm: V(s === 'L' ? -0.35 : 0.35, -1, 0.15), follow: true });
      d.foot('R', ankleOver(onBoard(KIT.kick, kp, BALL), kp + heel), kp + heel);
      d.foot('L', ankleOver(onBoard(KIT.hatPedal, hp, BALL), hp + 0.05 + tap), hp + 0.05 + tap);
      d.update();
    } });
    Object.assign(kitInfo, {
      p: d, sticks, tips, pedals, hits: (bar: number) => played.get(bar) ?? barHits(bar, 0),
      kick: { board: kickBoard, beater, ball: () => onBoard(KIT.kick, pedals.kick, BALL) }, hat: { board: hatBoard, top: hatTop, ball: () => onBoard(KIT.hatPedal, pedals.hat, BALL) },
    });
  }

  // ---- the singer, the guitarist, the bass player and the keys player
  const front = [
    { x: L.mic[0], z: L.mic[1], look: { skin: 0xe7b58f, shirt: 0x8b1e3f, pants: 0x16171c, shoes: 0xeeeeee, hair: 0x3a2414, style: 'long', print: 'WE ARE NOT|THE BAND' }, inst: 'mic' },
    { x: L.guitar[0], z: L.guitar[1], look: { skin: 0xc98d68, shirt: 0x1f3b6b, pants: 0x23262e, shoes: 0x222222, hair: 0x111111, style: 'cap', hat: 0x111111, print: '*' }, inst: 'guitar', gc: 0xd94f1c },
    { x: L.bass[0], z: L.bass[1], look: { skin: 0x8d5a3b, shirt: 0x1e4d2b, pants: 0x2a2d35, shoes: 0x1a1a1a, hair: 0x161616, style: 'curly', beard: true }, inst: 'bass', gc: 0x2c5fd9 },
    { x: L.keys[0], z: L.keys[1], look: { skin: 0xf0c4a0, shirt: 0x4a3b6b, pants: 0x1d1e24, shoes: 0x2a2a2a, hair: 0x9a6a34, style: 'bun', sleeves: 'long' }, inst: 'keys' },
  ] as const;
  const strummers: Venue['strummers'] = [];
  let keysPlayer: Person | undefined;
  front.forEach((pl, i) => {
    if (pl.inst !== 'mic' && !has(pl.inst)) return;
    const pp = new Person(pl.look as Look), g = pp.group; add(g, pl.x, Y, pl.z);
    // (the mic goes where the mouth is while they sing: leaning over the keys or the guitar a little)
    const atMic = pl.inst === 'keys' ? 0.1 : pl.inst === 'mic' ? 0 : 0.08;
    pp.lean({ x: atMic, drop: 0.012 });
    const mouth = pp.mouth();
    // their head on the beat: a nod, a headbang when it's loud and they're free to
    const nod = (b: number, e: number, free: number) => (0.04 + (0.05 + 0.32 * e * e) * free) * onBeat(b, 6) - 0.02;
    if (pl.inst === 'mic') {
      // the singer: a straight stand, the mic at the mouth; the left hand on it while she sings, the
      // right one reaching out to the crowd on the loud parts. Stepped back she jumps (loud) or claps
      // over her head on the beat, and comes back to the mic for the next phrase.
      const st = micStand(V(0, 0, 0.36), mouth, false); g.add(st);
      st.updateMatrixWorld(true);
      const mic = st.userData.mic as THREE.Object3D;
      const micAt = V(0, -0.11, 0).applyMatrix4(mic.matrix).applyMatrix4(st.matrix), micDir = V(0, 1, 0).applyQuaternion(mic.quaternion);
      let out = 0;
      mics.push({ stand: st, person: pp, singing: () => out < 1e-4 });
      band.push({ p: pp, play: (b, e, t) => {
        const want = smooth((e - 0.3) / 0.25), m = moveOf(inPhrase(b), 24, 32), D = -0.42 * want, z0 = D * m.hips;
        out = want * m.hips;
        // stepped back on a loud part she jumps on every beat (the knees dip as she lands)
        const loud = smooth((e - 0.6) / 0.15), free = smooth((out - 0.85) / 0.15);
        const jump = jumpAt(b, 0.14 * loud * free), dip = 0.04 * loud * free * onBeat(b, 8);
        // (at the mic the knees give only a little: the mouth stays on it)
        const bob = (0.005 + 0.007 * e + (0.01 + 0.03 * e) * free) * onBeat(b, 2);
        pp.lean({ x: -0.03 * out + 0.06 * free * onBeat(b, 3), z: 0.03 * Math.sin(b * Math.PI) * (0.3 + e), drop: 0.012 + bob + dip - jump, shift: { z: z0 } });
        stand(pp, m, 0, D, jump);
        if (out < 0.08) {
          // at the mic: the left hand on it, the right one reaching out to the crowd now and then
          pp.hold('L', micAt, { shape: 'fist', axis: micDir, palm: V(-1, 0, -0.4) });
          const up = e * (0.5 + 0.5 * Math.sin(t * 0.7));
          pp.hand('R', V(-0.3 - 0.1 * up, 0.9 + 0.75 * up, 0.08 + 0.25 * up + z0));
        } else if (loud < 0.5) {
          // claps over her head on the beat
          const c = onBeat(b, 3);
          for (const [s, sx] of [['L', 1], ['R', -1]] as const) pp.hand(s, V(sx * (0.018 + 0.18 * (1 - c)), 1.76 + 0.04 * c + jump, 0.2 + z0), { fingers: V(0, 1, 0.15), palm: V(-sx, 0, 0) });
        } else {
          // both fists up, pumping on the beat
          const pump = 0.16 * onBeat(b, 2);
          for (const [s, sx] of [['L', 1], ['R', -1]] as const) pp.hold(s, V(sx * 0.24, 1.7 + pump + jump, 0.16 + z0), { shape: 'fist', fingers: V(sx * 0.15, 1, 0.1), palm: V(0, 0, -1) });
        }
        pp.head.rotation.x = out < 0.08 ? 0.05 * Math.sin(b * Math.PI * 2) * e : nod(b, e, 1);
        pp.update();
      } });
    } else if (pl.inst === 'guitar' || pl.inst === 'bass') {
      // a guitar on a strap: neck up to the player's left; it hangs from the body (it leans and bobs
      // with the player), flat in front of the belly with a little air (never into it)
      const bass = pl.inst === 'bass', gt = guitar(pl.gc, bass); pp.body.add(gt);
      gt.rotation.set(-0.18, 0, -1.1); gt.position.set(-0.24, 0.92, 0.175); gt.updateMatrix();     // (its top tipped up a little, as players hold it)
      // (the fretting elbow down by the side, the strumming one out to the right and forward)
      pp.arms.L.pole.set(FRET.pole[0], FRET.pole[1], FRET.pole[2]); pp.arms.R.pole.set(-0.8, -0.1, 1.3);
      const NL = gt.userData.neck as number, G = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(gt.matrix);
      const strap = new THREE.CatmullRomCurve3([G(0, -0.1, 0.02), V(-0.2, 1.0, -0.06), V(-0.02, 1.27, -0.13), V(0.16, 1.47, -0.03), V(0.15, 1.36, 0.1), G(0, 0.33, 0.03)]);
      pp.body.add(new THREE.Mesh(new THREE.TubeGeometry(strap, 48, 0.012, 5), std({ color: 0x1b1b1b, roughness: 0.8 })));
      // backing vocals: a boom stand in front, a little to the side, reaching in
      const bv = micStand(V(pl.x < 0 ? 0.25 : -0.25, 0, 0.62), mouth, true); g.add(bv);
      let out = 1;
      mics.push({ stand: bv, person: pp, singing: () => out < 1e-4 });
      // in the guitar's space as the body is now: a point, a direction (into the person's space)
      const at3 = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(gt.matrix).applyMatrix4(pp.body.matrix);
      const dir3 = (x: number, y: number, z: number) => V(x, y, z).transformDirection(gt.matrix).transformDirection(pp.body.matrix);
      // the chords: a fret a bar (the hand slides there just before the bar line); where the hand is
      // for a fret (just behind it, from the nut down the neck: a 648 mm scale, a bass's 864 mm)
      const FRETS = bass ? [5, 5, 7, 9] : [5, 3, 7, 5], scale = bass ? 0.864 : 0.648;
      const fretY = (n: number) => 0.32 + NL - scale * (1 - Math.pow(2, -(n - 0.45) / 12));
      const side = Math.sign(pl.x) || 1;
      band.push({ p: pp, play: (b, e) => {
        // a step back from the mic (and out to the side) except in the chorus; there, free, they
        // groove harder: knees on the beat, a headbang, a stomp, rocking back on the one of every
        // other bar; on the loudest parts a jump that lands on the next phrase's first beat
        const m = moveOf(inPhrase(b), 15, 25);
        out = 1 - m.hips;
        const free = out, loud = smooth((e - 0.45) / 0.35);
        const stomp = loud * free * 0.05, sL = stomp * Math.max(0, Math.sin(2 * Math.PI * frac(b / 2))), sR = stomp * Math.max(0, -Math.sin(2 * Math.PI * frac(b / 2)));
        const jump = jumpAt(b, 0.16 * smooth((e - 0.8) / 0.15) * free, PHRASE);
        const rockBack = free * loud * near(b, 8);
        const bob = (0.005 + 0.007 * e + (0.008 + 0.04 * e) * free) * onBeat(b, 2);
        const dz = -(0.2 + 0.08 * e), dx = side * 0.12;
        pp.lean({ x: atMic + free * (0.06 * e * onBeat(b, 4) - 0.2 * rockBack), z: free * side * 0.06 * loud * Math.sin(Math.PI * b), drop: 0.012 + bob - jump, shift: { x: dx * free, z: dz * free } });
        // (they step away from the mic: the same move the other way round)
        stand(pp, { hips: free, L: 1 - m.L, R: 1 - m.R, liftL: m.liftL, liftR: m.liftR }, dx, dz, jump, { L: sL, R: sR });
        // the left hand round the neck at the chord's fret (thumb behind, wrist under it), sliding to
        // the next chord just before the bar line
        const bar = Math.floor(b / 4), slide = smooth((frac(b / 4) * 4 - 3.75) / 0.25);
        const y = fretY(FRETS[bar % 4]) + (fretY(FRETS[(bar + 1) % 4]) - fretY(FRETS[bar % 4])) * slide + 0.003 * Math.sin(b * Math.PI * 8) * loud;
        pp.hold('L', at3(0, y, 0.03), { shape: 'fret', axis: dir3(0, 1, 0), palm: dir3(-Math.sin(FRET.roll), 0, -Math.cos(FRET.roll)) });
        // the right hand strums across the strings (down on the beat, up on the "and"), over the
        // pickups: fingers towards the high strings, the palm to the top; a flick of the wrist with it
        const sw = Math.sin(2 * Math.PI * b), A = bass ? 0.022 + 0.015 * e : 0.035 + 0.035 * e;
        const x = A * Math.sign(sw) * Math.pow(Math.abs(sw), 0.7), w = -0.25 * Math.cos(2 * Math.PI * b) * (bass ? 0.3 : 1);
        pp.hold('R', at3(x, bass ? 0.1 : 0.16, 0.088), { shape: 'fist', fingers: dir3(Math.cos(w), 0, Math.sin(w)), palm: dir3(Math.sin(w), 0, -Math.cos(w)) });
        pp.head.rotation.x = nod(b, e, free);
        pp.update();
      } });
      strummers.push({ p: pp, guitar: gt, bass });
      amp(pl.x + (pl.x < 0 ? -0.6 : 0.6), pl.z - 1.6);
    } else {
      // keys: both hands on the keyboard, wandering along it; swaying (more when not singing)
      const kb = new THREE.Group();
      kb.add(at(new THREE.Mesh(new RoundedBoxGeometry(1.25, 0.08, 0.36, 2, 0.015), std({ color: 0x1a1a1d, roughness: 0.4 })), 0, 0.98, 0));
      kb.add(at(box(1.15, 0.02, 0.15, std({ color: 0xf4f4f0, roughness: 0.35 })), 0, 1.03, -0.08));
      for (let k = 0; k < 36; k++) if ([1, 3, 6, 8, 10].includes(k % 12)) kb.add(at(box(0.018, 0.025, 0.09, std({ color: 0x0a0a0a, roughness: 0.3 })), -0.56 + (k * 1.12) / 36, 1.045, -0.11));
      for (const lx of [-0.45, 0.45]) { const leg = cyl(0.015, 0.015, 1.3, M.black, 6); leg.rotation.z = lx > 0 ? 0.6 : -0.6; leg.position.set(lx, 0.48, 0); kb.add(leg); }
      kb.position.set(0, 0, 0.5); g.add(kb);
      const kv = micStand(V(0.55, 0, 0.75), mouth, true); g.add(kv); keysPlayer = pp;
      let out = 1;
      mics.push({ stand: kv, person: pp, singing: () => out < 1e-4 });
      band.push({ p: pp, play: (b, e) => {
        const m = moveOf(inPhrase(b), 15, 25);
        out = 1 - m.hips;
        const sway = out * (0.3 + 0.7 * e), bob = (0.005 + 0.007 * e + 0.02 * e * out) * onBeat(b, 2);
        pp.lean({ x: atMic + out * 0.05 * e * onBeat(b, 4), z: 0.07 * sway * Math.sin(Math.PI * b), drop: 0.012 + bob, shift: { x: 0.04 * sway * Math.sin(Math.PI * b) } });
        stand(pp, { hips: 0, L: 0, R: 0, liftL: 0, liftR: 0 }, 0, 0);
        const w = Math.sin(b * 0.5) * 0.12, press = (o: number) => 0.012 * Math.max(0, Math.sin((b + o) * Math.PI * 2));
        // (loud, the right hand comes off the keys and up on the first beat of every other bar)
        const wave = out * smooth((e - 0.7) / 0.2) * near(b - 0.5, 8);
        pp.hold('L', V(0.2 + w, 1.045 - press(0), 0.42), { fingers: V(0, -0.5, 1), palm: V(0, -1, 0) });
        pp.hold('R', V(-0.22 + w * 0.7, 1.045 - press(0.5) + 0.75 * wave, 0.42 - 0.1 * wave), { fingers: V(0, -0.5 + 1.5 * wave, 1 - wave), palm: V(0, -1 + wave, wave) });
        pp.head.rotation.x = 0.22 + nod(b, e, out);
        pp.update();
      } });
    }
    g.rotation.y = -pl.x * 0.05;
    const wd = wedge(); wd.rotation.y = Math.PI; add(wd, pl.x, Y, pl.z + 1.4);
    const cable = new THREE.CatmullRomCurve3([[pl.x, pl.z + 0.4], [pl.x * 0.8, pl.z - 0.4], [pl.x * 0.4, L.cableZ], L.cableEnd].map(([x, z]) => new THREE.Vector3(x, Y + 0.015, z)));
    group.add(new THREE.Mesh(new THREE.TubeGeometry(cable, 40, 0.012, 6), M.rubber));
    // a setlist taped to the floor, a towel, a bottle
    const sl = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.3).rotateX(-Math.PI / 2), std({ map: banner(`setlist${i}`, ['SET', '1 Intro · 2 Groove · 3 Drop'], { w: 210, h: 300, bg: '#f3f1ea', logo: false }), roughness: 0.9 }));
    sl.rotation.y = 0.2; add(sl, pl.x + 0.4, Y + 0.004, pl.z + 0.9);
    add(cyl(0.035, 0.035, 0.22, std({ color: 0x9fd0ff, roughness: 0.1, transparent: true, opacity: 0.55 }), 12), pl.x - 0.45, Y + 0.11, pl.z + 0.7);
  });
  // (feet that step, jump and work pedals are never baked; the keys player's never leave the floor:
  // his shoes go into the stage like everything else that stays put)
  for (const b of band) { b.play(0, 0, 0); alive.push(b.p.body, ...(b.p === keysPlayer ? [] : [b.p.legs.L.root, b.p.legs.R.root])); }
  // overhead mics on the riser, pointing down into the kit
  if (has('drums')) for (const x of [-1.2, 1.2]) group.add(micStand(new THREE.Vector3(L.kit[0] + x, Y + 0.4, L.kit[1] + 0.9), new THREE.Vector3(L.kit[0] + x * 0.4, Y + 0.4 + 2.0, L.kit[1] + 0.1), true, new THREE.Vector3(L.kit[0] + x * 0.15, Y + 0.4 + 0.8, L.kit[1])));

  // ---- backline: a 4x12 with a head for the guitar, an 8x10 with a head for the bass, pedalboards
  // in front of the players with their cables to the amps, DI boxes, the stage box the band's cables
  // run to (in front of the riser) and the snakes from it to monitor world and, under a cable ramp
  // through the crowd, to FOH. Cables on the floor are gaffer-taped down.
  const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number, yaw = 0) => { o.position.set(x, y, z); o.rotation.y = yaw; group.add(o); return o; };
  // (the pedalboards in front of the guitar and the bass, their cables to the amps beside them)
  for (const sx of [-1, 1]) {
    if (!has(sx < 0 ? 'guitar' : 'bass')) continue;
    const pl = sx < 0 ? L.guitar : L.bass, amp = [pl[0] + sx * 0.6, pl[1] - 1.6];
    const pb = put(pedalboard(M, sx > 0 ? 11 : 5), pl[0] + sx * 0.12, Y, pl[1] + 0.52, -sx * 0.18);
    pb.updateMatrix(); const out = (pb.userData.out as THREE.Vector3).clone().applyMatrix4(pb.matrix);
    group.add(floorCable(M, [[out.x, out.z], [amp[0] - sx * 0.25, amp[1] + 1.5], [amp[0] - sx * 0.1, amp[1] + 0.7], [amp[0], amp[1] + 0.25]], Y, { tape: 1.0 }));
  }
  // ---- drum mics: clip mics on the snare and toms pointing into their heads, a kick mic in front of
  // the logo head on a short stand, a pencil mic over the hi-hat; cables down to a sub-snake on the riser
  const drumMics: Venue['drumMics'] = [];
  {
    const list = kit.userData.drums as { d: THREE.Object3D; r: number; h: number }[];
    const snake = V(1.2, 0, -1.05);
    const sub = stageBox(M, 0); sub.scale.setScalar(0.6); sub.position.copy(snake); sub.rotation.y = -0.4; kit.add(sub);
    const cableTo = (from: THREE.Vector3, side: number, tail = 0.1) => kit.add(tube([from, from.clone().add(V(side * 0.12, -0.12, 0.05)), V(side * 0.48, 0.012, from.z + 0.15), V(side < 0 ? -0.3 : 0.62, 0.012, 0.72 + tail), V(0.75, 0.012, 0.6), V(1.0, 0.012, -0.2), snake.clone().add(V(-0.05, 0.05, 0.12))], 0.005, M.rubber, 40, 5));
    for (const [i, a] of [[1, 0.9], [2, -0.5], [3, 0.6], [4, -0.9]] as const) {
      const { d, r, h } = list[i]; d.updateMatrix();
      const P = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(d.matrix), sa = Math.sin(a), ca = Math.cos(a);
      // the grille a few cm over the head near the rim, pointing in at the head a third of the way in
      const tip = P(sa * r * 0.78, h / 2 + 0.055, ca * r * 0.78), target = P(sa * r * 0.3, h / 2, ca * r * 0.3);
      const mic = aimMic(clipMic(M), tip, target); kit.add(mic);
      const axis = target.clone().sub(tip).normalize(), back = tip.clone().addScaledVector(axis, -0.1);
      kit.add(rod(P(sa * (r + 0.012), h / 2 + 0.01, ca * (r + 0.012)), back, 0.006, M.black, 6));
      cableTo(tip.clone().addScaledVector(axis, -0.125), Math.sign(sa), i * 0.02);
      drumMics.push({ mic, drum: d, r, h });
    }
    const k = list[0]; k.d.updateMatrix();
    const kc = V(0, k.h / 2, 0).applyMatrix4(k.d.matrix), ktip = kc.clone().add(V(0.07, -0.06, 0.1));
    const km = aimMic(clipMic(M, 'kick'), ktip, kc); kit.add(km);
    const kAxis = kc.clone().sub(ktip).normalize(), kb = V(0.42, 0, 0.66), kTop = kb.clone().add(V(0, 0.28, 0));
    for (let j = 0; j < 3; j++) { const ang = (j / 3) * Math.PI * 2; kit.add(rod(kb.clone().add(V(0, 0.05, 0)), kb.clone().add(V(Math.cos(ang) * 0.18, 0, Math.sin(ang) * 0.18)), 0.006, M.black, 5)); }
    kit.add(rod(kb, kTop, 0.009, M.black, 6)); kit.add(rod(kTop, ktip.clone().addScaledVector(kAxis, -0.17), 0.007, M.black, 6));
    drumMics.push({ mic: km, drum: k.d, r: k.r, h: k.h });
    // (a pencil mic over the hi-hat, from the back, clamped to its stand)
    const hh = V(KIT.hat.x, KIT.hat.y + 0.02, KIT.hat.z), htip = hh.clone().add(V(0.08, 0.18, 0.13)), hm = aimMic(clipMic(M, 'pencil'), htip, hh.clone().add(V(-0.03, 0, 0.03))); kit.add(hm);
    kit.add(rod(V(KIT.hat.x, KIT.hat.y - 0.2, KIT.hat.z), htip.clone().addScaledVector(hh.clone().sub(htip).normalize(), -0.13), 0.006, M.black, 6));
    cableTo(htip.clone().addScaledVector(hh.clone().sub(htip).normalize(), -0.14), 1, 0.08);
  }
  // no room for the drums: the riser, the kit and the drummer on it go again
  if (!has('drums')) {
    group.remove(riser, carpet, kit);
    band.splice(band.findIndex((b) => b.p === drummer), 1);
    for (let i = alive.length - 1; i >= 0; i--) { let x: THREE.Object3D | null = alive[i]; while (x && x !== kit) x = x.parent; if (x) alive.splice(i, 1); }
    drumMics.length = 0; printed.length = 0;
  }
  return { band, alive, mics, kitInfo, strummers, drumMics, printed };
}
