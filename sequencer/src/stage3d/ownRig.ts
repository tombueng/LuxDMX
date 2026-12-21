// Your own truss, towers and stage decks on the 3D stage (model/rigPieces.ts), drawn as the room's
// are (rooms.ts trussPiece: 0.3 m box truss, a base plate under a tower), a deck as a black plate on
// four legs, and a 0.3 m box corner block wherever two of your trusses' ends meet (cornersOf). Each
// piece is a group of its own, made once for its shape and only moved when it moves (a drag mustn't
// rebuild the truss 60 times a second). The selected ones glow orange; a click's ray picks one.
import * as THREE from 'three';
import { trussPiece } from './rooms';
import { std } from './gear';
import { CORNER, cornersOf, type RigPiece } from '../model/rigPieces';

const shapeOf = (p: RigPiece) => p.kind === 'truss' ? `t:${(p.b.x - p.a.x).toFixed(3)}:${(p.b.y - p.a.y).toFixed(3)}:${(p.b.z - p.a.z).toFixed(3)}` : p.kind === 'deck' ? `d:${p.w.toFixed(3)}:${p.d.toFixed(3)}:${p.h.toFixed(3)}` : `w:${p.h.toFixed(3)}`;
// where a piece's group sits: a truss at its `a` end (its middle line, 0.15 m over the bottom chord), a tower or a deck on the floor
export const originOf = (p: RigPiece) => p.kind === 'truss' ? new THREE.Vector3(p.a.x, p.a.y + 0.15, p.a.z) : new THREE.Vector3(p.at.x, 0, p.at.z);
// the middle of a piece (where the gizmo sits; a deck's: on its top)
export const middleOf = (p: RigPiece) => p.kind === 'truss' ? new THREE.Vector3((p.a.x + p.b.x) / 2, (p.a.y + p.b.y) / 2 + 0.15, (p.a.z + p.b.z) / 2) : p.kind === 'deck' ? new THREE.Vector3(p.at.x, p.h, p.at.z) : new THREE.Vector3(p.at.x, p.h / 2, p.at.z);

export class OwnRig {
  group = new THREE.Group();
  private alu = std({ color: 0xdfe3e9, metalness: 0.92, roughness: 0.3 });
  private lit = std({ color: 0xffb040, metalness: 0.5, roughness: 0.35, emissive: 0xff8a00, emissiveIntensity: 0.55 });
  // (a box round each piece for the clicks: the truss itself is mostly air, a click between its
  // lacing went through it)
  private hitMat = new THREE.MeshBasicMaterial({ visible: false });
  private top = std({ color: 0x1b1c1f, metalness: 0.1, roughness: 0.85 });
  private parts = new Map<string, { g: THREE.Group; shape: string }>();
  // the corner blocks (one group, made again when the joints change)
  private corners = new THREE.Group();
  private cornerKey = '';
  private cornerGeo = new THREE.BoxGeometry(CORNER + 0.02, CORNER + 0.02, CORNER + 0.02);
  constructor() { this.group.name = 'own rig'; this.corners.name = 'corners'; this.group.add(this.corners); }
  get cornerCount() { return this.corners.children.length; }
  get pieceCount() { return this.parts.size; }

  // the pieces as they are now (made, moved, gone), `sel` the ones lit (selected, or a truss whose
  // entry in a list is under the pointer)
  set(rig: RigPiece[], sel: ReadonlySet<string>) {
    const ids = new Set(rig.map((p) => p.id));
    for (const [id, x] of this.parts) if (!ids.has(id)) { this.group.remove(x.g); this.drop(x.g); this.parts.delete(id); }
    for (const p of rig) {
      const shape = shapeOf(p);
      let x = this.parts.get(p.id);
      if (!x || x.shape !== shape) {
        if (x) { this.group.remove(x.g); this.drop(x.g); }
        x = { g: this.make(p), shape };
        this.parts.set(p.id, x); this.group.add(x.g);
      }
      x.g.position.copy(originOf(p));
      const on = sel.has(p.id), m = on ? this.lit : this.alu;
      x.g.traverse((o) => { if ((o as THREE.Mesh).isMesh && !o.userData.hit) (o as THREE.Mesh).material = o.userData.deckTop && !on ? this.top : m; });
    }
    // (the corners: a cube round each joint's middle line)
    const cs = cornersOf(rig), key = cs.map((c) => `${c.x},${c.y},${c.z}`).join(';');
    if (key !== this.cornerKey) {
      this.cornerKey = key;
      this.corners.clear();
      for (const c of cs) { const b = new THREE.Mesh(this.cornerGeo, this.alu); b.position.set(c.x, c.y + CORNER / 2, c.z); this.corners.add(b); }
    }
  }
  // the piece a click's ray hits first, and how far along the ray
  pick(ray: THREE.Raycaster): { id: string; dist: number } | undefined {
    // (a corner block in front isn't a piece: the truss behind it is)
    for (const hit of ray.intersectObject(this.group, true)) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.rigPiece) o = o.parent;
      if (o) return { id: o.userData.rigPiece as string, dist: hit.distance };
    }
    return undefined;
  }
  private make(p: RigPiece): THREE.Group {
    const g = new THREE.Group();
    g.userData.rigPiece = p.id;
    if (p.kind === 'deck') {
      // (a plate 2 cm thick on its top, a leg in each corner, a skirt-less frame under the plate)
      const plate = new THREE.Mesh(new THREE.BoxGeometry(p.w - 0.01, 0.025, p.d - 0.01), this.top);
      plate.position.y = p.h - 0.0125; plate.userData.deckTop = true; g.add(plate);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(p.w - 0.03, 0.06, p.d - 0.03), this.alu);
      frame.position.y = p.h - 0.055; g.add(frame);
      const lh = Math.max(0.02, p.h - 0.085);
      for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, lh, 8), this.alu);
        leg.position.set(x * (p.w / 2 - 0.06), lh / 2, z * (p.d / 2 - 0.06)); g.add(leg);
      }
      const hit = new THREE.Mesh(new THREE.BoxGeometry(p.w, Math.max(0.05, p.h), p.d), this.hitMat);
      hit.userData.hit = true; hit.position.y = Math.max(0.05, p.h) / 2; g.add(hit);
      return g;
    }
    const d = p.kind === 'truss' ? new THREE.Vector3(p.b.x - p.a.x, p.b.y - p.a.y, p.b.z - p.a.z) : new THREE.Vector3(0, p.h, 0);
    g.add(trussPiece([[0, 0, 0], [d.x, d.y, d.z]], this.alu));
    if (p.kind === 'tower') { const plate = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.8), this.alu); plate.position.y = 0.025; g.add(plate); }
    const hit = new THREE.Mesh(new THREE.BoxGeometry(0.34, d.length(), 0.34), this.hitMat);
    hit.userData.hit = true;
    hit.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()); hit.position.copy(d.clone().multiplyScalar(0.5));
    g.add(hit);
    return g;
  }
  private drop(g: THREE.Object3D) { g.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
  dispose() { for (const x of this.parts.values()) this.drop(x.g); this.parts.clear(); this.corners.clear(); this.cornerGeo.dispose(); this.alu.dispose(); this.lit.dispose(); this.top.dispose(); this.hitMat.dispose(); }
}
