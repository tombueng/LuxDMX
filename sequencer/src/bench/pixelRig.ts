// The round 28 pixel rig (src/bench/round28.test.ts): K pixel strips of 170 RGB, one universe each
// (1..K), and a church rig on universe 0 (6 dimmers, 12 RGB PARs, 4 16-bit heads); rainbow and fire
// on the wall, a chase on the PARs, a circle on the heads; 4 looks with 2 s fades. `cells`: the looks
// carry a colour per pixel too.
import { Builder } from '../content/templates';

export function pixelRig(K: number, cells = false) {
  const b = new Builder(`Pixel wall ${K}`);
  const dim = b.add('gen-dimmer', 6, 'House', 0.95), par = b.add('gen-drgb', 12, 'PAR', 0.6), mov = b.add('gen-mover16', 4, 'Mover', 0.3);
  const wall: string[] = [];
  for (let u = 1; u <= K; u++) wall.push(...b.add('gen-strip170', 1, `Strip ${u}`, 0.05, { universe: u }));
  const gW = b.group('Wall', wall), gP = b.group('PARs', par), gM = b.group('Movers', mov);
  const rb = b.effect('Wall rainbow', 'rainbow', gW, { speed: 2 }), fi = b.effect('Wall fire', 'fire', gW, {}); b.effect('PAR chase', 'chase', gP, {});
  const circ = b.effect('Mover circle', 'circle', gM, { speed: 1 });
  const l = b.list('Show');
  const cols = [{ r: 1, g: 0, b: 0 }, { r: 0, g: 0, b: 1 }, { r: 1, g: 0.5, b: 0 }, { r: 0.2, g: 1, b: 0.4 }];
  for (let q = 0; q < 4; q++) {
    const c = b.cue(l, `Look ${q + 1}`, [[wall, { intensity: 1, color: cols[q] }], [par, { intensity: 1, color: cols[(q + 1) % 4] }], [dim, { intensity: 0.4 }], [mov, { intensity: 1, pan: q / 4, tilt: 0.5 }]], { fade: 2, effects: q % 2 ? [rb, circ] : [fi, circ] });
    if (cells) for (const id of wall) c.values[id].cells = Object.fromEntries([...Array(170).keys()].map((k) => [k, { color: { r: (k % 17) / 17, g: q / 4, b: ((k * 7) % 13) / 13 } }]));
  }
  return b.done();
}
