// The rig's plan as a DXF drawing (AutoCAD R12, ASCII: every CAD program opens it), seen from
// above, in metres. X to the audience's right, Y upstage (the audience at the bottom, as plans are
// drawn); 0,0 is the middle of the 3D stage. Layers:
//   LIGHTS        a circle per light (0.3 m across) and a short line the way it faces
//   LIGHT_LABELS  its name, number and DMX address ("12 Spot L  1.001": universe counted from 1, as
//                 MVR and most desks count it; our universe 0 is 1)
//   TRUSS         each truss carrying lights as two lines 0.3 m apart with its ends closed, towers
//                 and box corners as squares
//   STAGE         the deck's outline (when the room has one)
//   DECKS         your stage decks, each a rectangle with its size and height written in it
import type { Show } from '../model/types';
import { toWorld, type V3 } from '../stage3d/geometry';
import { rigScene } from './rigScene';

const n = (x: number) => { const r = Math.round(x * 10000) / 10000; return Object.is(r, -0) ? '0.0' : r.toFixed(4).replace(/0+$/, '').replace(/\.$/, '.0'); };
// R12 text is 8-bit: anything past ASCII goes as \U+XXXX, which AutoCAD and LibreCAD read
const txt = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7e]/g, (c) => `\\U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`);
const P = (p: { x: number; z: number }): [number, number] => [p.x, -p.z];

export const DXF_LAYERS: [string, number][] = [['LIGHTS', 1], ['LIGHT_LABELS', 7], ['TRUSS', 8], ['STAGE', 5], ['DECKS', 3]];

export function toDxf(show: Show): string {
  const sc = rigScene(show), out: string[] = [];
  const g = (code: number, v: string | number) => out.push(String(code), typeof v === 'number' ? n(v) : v);
  const line = (layer: string, a: [number, number], b: [number, number]) => { g(0, 'LINE'); g(8, layer); g(10, a[0]); g(20, a[1]); g(30, 0); g(11, b[0]); g(21, b[1]); g(31, 0); };
  const circle = (layer: string, c: [number, number], r: number) => { g(0, 'CIRCLE'); g(8, layer); g(10, c[0]); g(20, c[1]); g(30, 0); g(40, r); };
  const text = (layer: string, at: [number, number], h: number, s: string) => { g(0, 'TEXT'); g(8, layer); g(10, at[0]); g(20, at[1]); g(30, 0); g(40, h); g(1, txt(s)); };

  // ---- header and the tables CAD wants for the layers
  g(0, 'SECTION'); g(2, 'HEADER');
  g(9, '$ACADVER'); g(1, 'AC1009');
  g(9, '$INSUNITS'); out.push('70', '6');                 // metres
  g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES');
  g(0, 'TABLE'); g(2, 'LTYPE'); out.push('70', '1');
  g(0, 'LTYPE'); g(2, 'CONTINUOUS'); out.push('70', '0'); g(3, 'Solid line'); out.push('72', '65', '73', '0'); g(40, 0);
  g(0, 'ENDTAB');
  g(0, 'TABLE'); g(2, 'LAYER'); out.push('70', String(DXF_LAYERS.length));
  for (const [name, colour] of DXF_LAYERS) { g(0, 'LAYER'); g(2, name); out.push('70', '0', '62', String(colour)); g(6, 'CONTINUOUS'); }
  g(0, 'ENDTAB');
  g(0, 'ENDSEC');

  g(0, 'SECTION'); g(2, 'ENTITIES');
  if (sc.deck) {
    const d = sc.deck, c: [number, number][] = [[d.x0, -d.z0], [d.x1, -d.z0], [d.x1, -d.z1], [d.x0, -d.z1]];
    c.forEach((p, i) => line('STAGE', p, c[(i + 1) % 4]));
    text('STAGE', [d.x0 + 0.1, -d.z1 - 0.35], 0.2, 'Stage (front edge)');
  }
  for (const d of sc.decks) {
    const x0 = d.at.x - d.w / 2, x1 = d.at.x + d.w / 2, y0 = -(d.at.z + d.d / 2), y1 = -(d.at.z - d.d / 2);
    const c: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    c.forEach((p, i) => line('DECKS', p, c[(i + 1) % 4]));
    text('DECKS', [x0 + 0.08, y0 + 0.1], 0.1, `${d.w} x ${d.d} m, ${n(d.h)} m`);
  }
  const half = 0.15;
  for (const t of sc.trusses) {
    const a = P(t.a), b = P(t.b), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    if (l < 0.05) continue;                                 // (one standing straight up: a point from above)
    const nx = (-dy / l) * half, ny = (dx / l) * half;
    const a1: [number, number] = [a[0] + nx, a[1] + ny], b1: [number, number] = [b[0] + nx, b[1] + ny];
    const a2: [number, number] = [a[0] - nx, a[1] - ny], b2: [number, number] = [b[0] - nx, b[1] - ny];
    line('TRUSS', a1, b1); line('TRUSS', a2, b2); line('TRUSS', a1, a2); line('TRUSS', b1, b2);
    text('TRUSS', [a[0] + nx * 2, a[1] + ny * 2 + 0.05], 0.15, `${t.name}, ${n(t.a.y)} m high`);
  }
  // (a box corner where your trusses' ends meet: a 0.3 m square)
  for (const k of sc.corners) {
    const [x, y] = P(k), s = 0.15, c: [number, number][] = [[x - s, y - s], [x + s, y - s], [x + s, y + s], [x - s, y + s]];
    c.forEach((p, i) => line('TRUSS', p, c[(i + 1) % 4]));
  }
  for (const t of sc.towers) {
    const [x, y] = P(t.at), s = 0.2;
    const c: [number, number][] = [[x - s, y - s], [x + s, y - s], [x + s, y + s], [x - s, y + s]];
    c.forEach((p, i) => line('TRUSS', p, c[(i + 1) % 4]));
    text('TRUSS', [x + s + 0.05, y - s], 0.12, t.name);
  }
  for (const l of sc.lights) {
    const c = P(l.p), f = l.f;
    circle('LIGHTS', c, 0.15);
    // which way it faces (its front, flat on the plan; a hung head's front is the audience's way)
    const fr: V3 = toWorld({ x: 0, y: 0, z: 1 }, l.rot), fl = Math.hypot(fr.x, fr.z);
    if (fl > 0.2) line('LIGHTS', c, [c[0] + (fr.x / fl) * 0.25, c[1] - (fr.z / fl) * 0.25]);
    const addr = `${f.universe + 1}.${String(f.address).padStart(3, '0')}`;
    text('LIGHT_LABELS', [c[0] + 0.2, c[1] - 0.05], 0.1, `${f.num !== undefined ? `${f.num} ` : ''}${f.name}  ${addr}`);
  }
  g(0, 'ENDSEC');
  g(0, 'EOF');
  return out.join('\r\n') + '\r\n';
}
