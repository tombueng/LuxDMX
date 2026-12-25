// What the rig costs: a parts list (BOM) from a show, with rough pro prices to rent per day or to
// buy, and the crew's hours to put it up, focus it, run it and take it down.
//
// Everything here is an ESTIMATE: list prices of professional gear (touring grade heads, F34 truss,
// powerCON / 5-pin cables) as a rental house or a dealer in Germany would roughly ask them in
// 2026, net, in EUR. Each price can be changed per show (settings.bomPrices, by the row's id: a
// light's type as "type:<type id>", else the row's key; an older show's price by a light's price
// class, "light.par", still counts for every type of that class without one of its own). A row can
// also be marked as yours ("own": listed, costs nothing to rent or to buy) and get a quantity of its
// own (two spare cables), the same entry.
//
// - lights: by type, each with a price class from what it is (a spot, a wash, a PAR, a pixel bar...)
// - truss: the room's trusses that carry lights (stage rooms; a theatre's bars, a church's beams and
//   the like are the venue's own and left out), and your own pieces (settings.stage3d.rig), cut into
//   F34 segments (3 m, and one of 0.5 to 2.5 m for the rest), with couplers; towers (base plate, top
//   block, mast) and chain hoists where the room hangs its truss from the roof; a box corner block
//   wherever two of your pieces' ends meet (each joined end with its coupler set; the piece 0.15 m
//   shorter there, a corner on a tower its top); hoists for your trusses that nothing stands under
//   (unheld: one where each end or joint of the frame hangs)
// - stage decks (yours): by plate size, a set of four legs per deck by its height, and two connector
//   clamps along each edge where two decks butt
// - a clamp and a safety cable per hung light (two on a long bar)
// - cables: DMX daisy-chained per universe in address order from the box, power in feeds of about
//   1.5 kW (8-10 LED lights, 2-3 heads) along one chain through all of them (by universe, then
//   address: a feed isn't started again for each universe), each piece rounded up to a stock length
// - crew: minutes per light, per truss metre, per tower and hoist, focus per head; load-out at half
//   the rigging time; an operator for each show day
import type { Fixture, FixtureMode, FixtureType, Show } from './types';
import { capsOf, kindOf, modeOf, typeLabel, typeMap, type FixtureKind } from './library';
import { DECK, TRUSS_HANG, defaultPlace, hangs, roomFor, type Room, type V3 } from '../stage3d/geometry';
import { cornersOf, deckBox, deckSize, hangsOn, towerUnder, trussEnds, trussLen, unheld, CORNER, DECK_HEIGHTS, JOINED, type RigDeck, type RigPiece, type RigTower, type RigTruss } from './rigPieces';

export type BomGroup = 'lights' | 'truss' | 'cables' | 'crew';
export const BOM_GROUPS: { id: BomGroup; label: string }[] = [
  { id: 'lights', label: 'Lights' }, { id: 'truss', label: 'Truss and rigging' }, { id: 'cables', label: 'Cables and power' }, { id: 'crew', label: 'Crew' },
];
// one line of the list: `rent` a day and `buy` once, each for one of it (crew: the hourly rate, both).
// `key`: its price class or part ("light.par", "dmx.10"); `id`: what the show's own price, quantity
// and "own" go by (a light: "type:<type id>"; else the key). `auto`: the quantity worked out, when
// the show has its own; `own`: you have it, it costs nothing.
export interface BomRow { group: BomGroup; key: string; id: string; item: string; note?: string; qty: number; auto?: number; own?: true; unit: 'pc' | 'h'; rent: number; buy: number }
export interface Bom { rows: BomRow[]; notes: string[]; metres: { truss: number; dmx: number; power: number }; universes: number; feeds: number; hung: number }
export type BomPrices = Record<string, BomOwn>;
export interface BomOwn { rent?: number; buy?: number; own?: true; qty?: number }
// a light type's row id
export const typeRowId = (typeId: string) => `type:${typeId}`;
// the crew's rows (their price is the rate: only a quantity of their own)
export const CREW_KEYS = ['crew.rig', 'crew.truss', 'crew.focus', 'crew.out'] as const;
// an id the show may keep its own entry under
export const rowIdOk = (k: string) => !!basePrice(k) || /^type:.{1,200}$/s.test(k) || (CREW_KEYS as readonly string[]).includes(k);

// ---- the prices (EUR, net; rent a day, buy once). Pro grade, rough: see the top of the file.
interface Price { label: string; rent: number; buy: number }
export const BOM_PRICES: Record<string, Price> = {
  'light.spot': { label: 'LED spot / profile moving head', rent: 95, buy: 5000 },
  'light.wash': { label: 'LED wash moving head (zoom)', rent: 75, buy: 3800 },
  'light.beam': { label: 'Beam / hybrid moving head', rent: 70, buy: 3500 },
  'light.head': { label: 'LED moving head', rent: 55, buy: 2500 },
  'light.movebar': { label: 'Moving bar (several heads)', rent: 65, buy: 2800 },
  'light.par': { label: 'LED PAR (RGBW / 6-in-1)', rent: 18, buy: 650 },
  'light.white': { label: 'LED white light (fresnel, soft)', rent: 30, buy: 1200 },
  'light.blinder': { label: 'Blinder', rent: 15, buy: 500 },
  'light.conventional': { label: 'Conventional light + dimmer channel', rent: 12, buy: 350 },
  'light.strobe': { label: 'LED strobe', rent: 45, buy: 1900 },
  'light.bar': { label: 'LED pixel bar / batten', rent: 25, buy: 950 },
  'light.matrix': { label: 'LED pixel matrix / ring', rent: 40, buy: 1600 },
  'light.fog': { label: 'Fog machine', rent: 35, buy: 1100 },
  'light.haze': { label: 'Hazer', rent: 50, buy: 2200 },
  'light.winch': { label: 'Kinetic winch', rent: 80, buy: 2500 },
  'light.machinery': { label: 'Stage machinery (curtain track, fly bar)', rent: 200, buy: 6000 },
  'light.mirrorball': { label: 'Mirror ball with motor', rent: 25, buy: 350 },
  'light.other': { label: 'Other DMX device', rent: 20, buy: 600 },
  'sfx.confetti': { label: 'Confetti cannon', rent: 45, buy: 900 },
  'sfx.flame': { label: 'Flame projector', rent: 150, buy: 3000 },
  'sfx.sparks': { label: 'Cold spark machine', rent: 90, buy: 1500 },
  'sfx.co2': { label: 'CO2 jet', rent: 45, buy: 700 },
  'sfx.bubbles': { label: 'Bubble machine', rent: 20, buy: 350 },
  'truss.0.5': { label: 'F34 truss, 0.5 m', rent: 3, buy: 60 },
  'truss.1': { label: 'F34 truss, 1 m', rent: 4, buy: 95 },
  'truss.1.5': { label: 'F34 truss, 1.5 m', rent: 5, buy: 130 },
  'truss.2': { label: 'F34 truss, 2 m', rent: 6, buy: 165 },
  'truss.2.5': { label: 'F34 truss, 2.5 m', rent: 7, buy: 200 },
  'truss.3': { label: 'F34 truss, 3 m', rent: 8, buy: 235 },
  'truss.coupler': { label: 'Truss coupler set (4 cones, pins)', rent: 0.5, buy: 14 },
  'truss.base': { label: 'Tower base plate', rent: 8, buy: 180 },
  'truss.top': { label: 'Tower top / corner block', rent: 6, buy: 140 },
  'truss.corner': { label: 'F34 box corner (0.3 m cube, 6-way)', rent: 5, buy: 120 },
  'deck.2x1': { label: 'Stage deck 2 x 1 m (aluminium frame, plywood top)', rent: 12, buy: 420 },
  'deck.1x1': { label: 'Stage deck 1 x 1 m', rent: 8, buy: 280 },
  'deck.2x0.5': { label: 'Stage deck 2 x 0.5 m', rent: 8, buy: 260 },
  'deck.custom': { label: 'Stage deck, made to size', rent: 15, buy: 500 },
  'deck.leg.20': { label: 'Deck legs 0.2 m (set of 4)', rent: 2, buy: 40 },
  'deck.leg.40': { label: 'Deck legs 0.4 m (set of 4)', rent: 2, buy: 48 },
  'deck.leg.60': { label: 'Deck legs 0.6 m (set of 4)', rent: 3, buy: 56 },
  'deck.leg.80': { label: 'Deck legs 0.8 m (set of 4)', rent: 3, buy: 64 },
  'deck.leg.100': { label: 'Deck legs 1 m (set of 4)', rent: 4, buy: 72 },
  'deck.clamp': { label: 'Deck connector clamp', rent: 0.5, buy: 12 },
  'truss.hoist': { label: 'Chain hoist 500 kg (D8+)', rent: 45, buy: 1900 },
  'truss.hoistctl': { label: 'Hoist controller, 4 channels', rent: 60, buy: 2200 },
  'rig.clamp': { label: 'Truss clamp (half coupler)', rent: 1, buy: 18 },
  'rig.safety': { label: 'Safety cable', rent: 0.5, buy: 9 },
  'dmx.term': { label: 'DMX terminator', rent: 1, buy: 15 },
  'node': { label: 'Art-Net node, 2 universes (a LuxDMX box)', rent: 20, buy: 450 },
  'power.distro': { label: 'Power distro (32 A in, 6 x 16 A out)', rent: 35, buy: 950 },
};
// stock cable lengths (m), and what one piece costs by its length
export const DMX_LENGTHS = [1, 3, 5, 10, 15, 20, 30, 50];
export const POWER_LENGTHS = [1, 3, 5, 10, 15, 20, 25, 30, 50];
export const NET_LENGTHS = [20, 30, 50, 75, 100];
const r1 = (v: number) => Math.round(v * 10) / 10;
const CABLES: Record<'dmx' | 'power' | 'net', { label: (m: number) => string; rent: (m: number) => number; buy: (m: number) => number }> = {
  dmx: { label: (m) => `DMX cable 5-pin, ${m} m`, rent: (m) => r1(1 + 0.1 * m), buy: (m) => Math.round(12 + 2.2 * m) },
  power: { label: (m) => `Power cable 3 x 2.5 mm² (powerCON TRUE1), ${m} m`, rent: (m) => r1(1.5 + 0.15 * m), buy: (m) => Math.round(25 + 3 * m) },
  net: { label: (m) => `Network cable Cat6 (etherCON), front of house to stage, ${m} m`, rent: (m) => r1(3 + 0.1 * m), buy: (m) => Math.round(30 + 1.5 * m) },
};
export const DEFAULT_RATE = 45;     // EUR an hour, a crew member (stagehand, rigger, operator: one rate)
export const DEFAULT_DAYS = 1;

// the default price of a key (a cable's from its length: "dmx.10"), undefined if it isn't one
export function basePrice(key: string): Price | undefined {
  if (Object.prototype.hasOwnProperty.call(BOM_PRICES, key)) return BOM_PRICES[key];
  const m = /^(dmx|power|net)\.(\d+)$/.exec(key);
  if (!m) return undefined;
  const c = CABLES[m[1] as 'dmx' | 'power' | 'net'], len = Number(m[2]);
  if (!{ dmx: DMX_LENGTHS, power: POWER_LENGTHS, net: NET_LENGTHS }[m[1] as 'dmx'].includes(len)) return undefined;
  return { label: c.label(len), rent: c.rent(len), buy: c.buy(len) };
}
// a key's price: the show's own where it has one, else the default. `id` (a light's type row): its
// own price first, then the class's (an older show's), then the default
export function priceOf(key: string, over?: BomPrices, id?: string): { rent: number; buy: number } {
  const b = basePrice(key) ?? { rent: 0, buy: 0 }, o = over?.[key], t = id && id !== key ? over?.[id] : undefined;
  return { rent: t?.rent ?? o?.rent ?? b.rent, buy: t?.buy ?? o?.buy ?? b.buy };
}

// ---- what a light is, for its price
export function priceClass(t: FixtureType | undefined, m: FixtureMode | undefined, k: FixtureKind): string {
  const has = (a: string) => !!m?.channels.some((c) => c.attr === a);
  const c = capsOf(m), model = t?.model ?? '';
  if (has('hoist')) return /curtain|fly bar/i.test(model) ? 'light.machinery' : 'light.winch';
  if (/mirror ?ball|disco ?ball/i.test(model)) return 'light.mirrorball';
  for (const s of ['confetti', 'flame', 'sparks', 'co2', 'bubbles']) if (has(s)) return `sfx.${s}`;
  if (k === 'fog') return has('haze') && !has('fog') ? 'light.haze' : 'light.fog';
  if (k === 'mover') {
    if (c.heads > 1) return 'light.movebar';
    const beam = t?.physical?.beamDeg;
    if (/beam|hybrid/i.test(model) || (beam && beam[1] <= 5) || has('panRotation') || has('roll')) return 'light.beam';
    if (has('gobo') || /spot|profile/i.test(model)) return 'light.spot';
    if (has('zoom') || /wash/i.test(model)) return 'light.wash';
    return 'light.head';
  }
  if (k === 'bar') return m?.layout || /matrix|panel|ring|disc/i.test(model) ? 'light.matrix' : 'light.bar';
  if (k === 'strobe') return 'light.strobe';
  if (k === 'par') return c.color ? 'light.par' : 'light.white';
  if (k === 'dimmer') return /blinder/i.test(model) ? 'light.blinder' : 'light.conventional';
  return 'light.other';
}
// what a light draws, for the power feeds (W, rough, at full)
const WATTS: Record<string, number> = {
  'light.spot': 550, 'light.wash': 500, 'light.beam': 450, 'light.head': 350, 'light.movebar': 400, 'light.par': 150, 'light.white': 200,
  'light.blinder': 300, 'light.conventional': 750, 'light.strobe': 800, 'light.bar': 120, 'light.matrix': 250, 'light.fog': 1400, 'light.haze': 1200,
  'light.winch': 300, 'light.machinery': 1500, 'light.mirrorball': 30, 'light.other': 100,
  'sfx.confetti': 50, 'sfx.flame': 300, 'sfx.sparks': 700, 'sfx.co2': 50, 'sfx.bubbles': 150,
};
export const FEED_W = 1500;        // one power feed (a 16 A line kept well under its limit, inrush and all)

// ---- truss
// a length (m) cut into stock F34 segments: 3 m pieces, then one of 0.5, 1, 1.5, 2 or 2.5 m for the
// rest (rounded up to the next half metre; a hair over, up to 5 cm, doesn't need a longer piece).
// Keyed by the piece's length: truss.<len> in the price list.
export const SEG_LENGTHS = [0.5, 1, 1.5, 2, 2.5, 3] as const;
export type Segs = Record<(typeof SEG_LENGTHS)[number], number>;
export function trussSegments(len: number): Segs {
  const m = Math.max(0.5, Math.ceil((len - 0.05) * 2) / 2);
  const n3 = Math.floor(m / 3 + 1e-9), rest = Math.round((m - n3 * 3) * 2) / 2;
  const out: Segs = { 0.5: 0, 1: 0, 1.5: 0, 2: 0, 2.5: 0, 3: n3 };
  if (rest > 0) out[rest as keyof Segs]++;
  return out;
}
// a cable run (m) as stock pieces: 50 m ones while it's longer, the rest rounded up to the next length
export function cablePieces(len: number, lengths: number[]): number[] {
  const out: number[] = [], top = lengths[lengths.length - 1];
  let l = Math.max(0, len);
  while (l > top) { out.push(top); l -= top; }
  out.push(lengths.find((x) => x >= l - 1e-9) ?? top);
  return out;
}

// a deck's price row: its standard plate size, or one made to size
const deckKey = (d: RigDeck) => { const z = deckSize(d); return z ? `deck.${z.w}x${z.d}` : 'deck.custom'; };
// how many edges two decks share (butted along at least 20 cm): two clamps hold each
export function buttedEdges(decks: RigDeck[]): number {
  let n = 0;
  const ov = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
  decks.forEach((a, i) => decks.slice(i + 1).forEach((b) => {
    if (Math.abs(a.h - b.h) > 0.01) return;
    const p = deckBox(a), q = deckBox(b);
    if ((Math.abs(p.x1 - q.x0) < 0.02 || Math.abs(q.x1 - p.x0) < 0.02) && ov(p.z0, p.z1, q.z0, q.z1) >= 0.2) n++;
    else if ((Math.abs(p.z1 - q.z0) < 0.02 || Math.abs(q.z1 - p.z0) < 0.02) && ov(p.x0, p.x1, q.x0, q.x1) >= 0.2) n++;
  }));
  return n;
}

// rooms whose bars are the venue's own (a theatre's flying bars, a church's beams, a bar's ceiling
// rail): what hangs there needs clamps, but no truss is brought in
const HOUSE_BARS = new Set(['theatre', 'church', 'cinema', 'bar', 'ballroom']);
type Run = { len: number; why: string };

// the room's spans that carry lights, with what holds them up
function roomTruss(room: Room, hall: boolean, at: V3[]): { runs: Run[]; towers: number[]; hoists: number } {
  const runs: Run[] = [], towers: number[] = [], ends: { x: number; z: number }[] = [];
  let hoists = 0;
  const near = (a: number, b: number, d: number) => Math.abs(a - b) <= d;
  room.truss.forEach((t, i) => {
    const carries = at.some((p) => near(p.z, t.z, 0.5) && near(p.y, t.y - TRUSS_HANG, 0.5));
    if (!carries) return;
    const mid = t.y + 0.15, name = room.truss.length > 1 ? `truss ${i + 1} of ${room.truss.length}` : 'the truss';
    const spans = (room.frame ?? []).filter(([a, b]) => near(a[2], t.z, 0.05) && near(b[2], t.z, 0.05) && near(a[1], mid, 0.05) && near(b[1], mid, 0.05) && Math.abs(a[0] - b[0]) > 0.5);
    if (spans.length) for (const [a, b] of spans) { runs.push({ len: Math.abs(a[0] - b[0]), why: name }); ends.push({ x: a[0], z: t.z }, { x: b[0], z: t.z }); }
    else {
      const len = hall ? room.W + 1.8 : Math.min(2 * room.walls.x - 0.7, room.W + 2);
      runs.push({ len, why: name });
      if (hall) { towers.push(t.y + 0.3, t.y + 0.3); hoists += 2; }
      else hoists += len <= 8 ? 2 : Math.ceil(len / 6) + 1;
    }
  });
  // the rest of the frame that meets those spans: side pieces joining them, and the towers under them
  const touches = (x: number, z: number) => ends.some((e) => Math.hypot(e.x - x, e.z - z) < 0.5);
  const spanTowers = new Set<string>();
  for (const [a, b] of room.frame ?? []) {
    const vertical = near(a[0], b[0], 0.01) && near(a[2], b[2], 0.01) && Math.abs(a[1] - b[1]) > 0.5;
    if (vertical) {
      const key = `${a[0].toFixed(2)}:${a[2].toFixed(2)}`;
      if (touches(a[0], a[2]) && !spanTowers.has(key)) { spanTowers.add(key); towers.push(Math.max(a[1], b[1])); }
    } else if (!near(a[2], b[2], 0.05) && (touches(a[0], a[2]) || touches(b[0], b[2]))) runs.push({ len: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), why: 'side joints' });
  }
  return { runs, towers, hoists };
}

export interface BomOpts { rate?: number }

export function bomOf(show: Show, opts: BomOpts = {}): Bom {
  const types = typeMap(show), s3 = show.settings.stage3d, room = roomFor(s3), over = show.settings.bomPrices;
  const rate = opts.rate ?? show.settings.bom?.rate ?? DEFAULT_RATE;
  const rows: BomRow[] = [], notes: string[] = [];
  const add = (group: BomGroup, key: string, qty: number, item?: string, note?: string, id = key) => {
    if (!(qty > 0)) return;
    const had = rows.find((r) => r.key === key && r.id === id && r.group === group && r.item === (item ?? basePrice(key)?.label ?? key));
    if (had) { had.qty += qty; return; }
    const p = priceOf(key, over, id);
    rows.push({ group, key, id, item: item ?? basePrice(key)?.label ?? key, ...(note ? { note } : {}), qty, unit: 'pc', rent: p.rent, buy: p.buy });
  };

  // ---- the lights: what each is and where it is
  const here = show.fixtures.filter((f) => !f.absent), away = show.fixtures.length - here.length;
  if (away) notes.push(`${away} light${away > 1 ? 's' : ''} not here tonight (another venue's rig) left out.`);
  interface L { f: Fixture; cls: string; k: FixtureKind; p: V3; hung: boolean }
  const rig = (s3?.rig ?? []) as RigPiece[], own = rig.filter((r): r is RigTruss => r.kind === 'truss');
  const lights: L[] = here.map((f) => {
    const t = types.get(f.typeId), m = modeOf(t, f.mode), k = kindOf(m);
    const p = f.p3 ?? defaultPlace(f, k, room).p;
    // (on a truss, the room's or your own; or up high anywhere else: on the venue's own bars)
    const onTruss = room.truss.some((tr) => Math.abs(p.z - tr.z) <= 0.5 && Math.abs(p.y - (tr.y - TRUSS_HANG)) <= 0.5) || own.some((tr) => hangsOn(p, tr));
    const hung = (onTruss || (hangs(k) && p.y > DECK + 1.5)) && k !== 'fog' && k !== 'sfx';
    return { f, cls: priceClass(t, m, k), k, p, hung };
  });
  // grouped by type (and its class: one type is one price)
  const byType = new Map<string, { t: FixtureType | undefined; cls: string; n: number }>();
  for (const l of lights) {
    const key = `${l.f.typeId}|${l.cls}`, had = byType.get(key);
    if (had) had.n++; else byType.set(key, { t: types.get(l.f.typeId), cls: l.cls, n: 1 });
  }
  // (each type its own row, priced on its own: two generic types of one class are two rows)
  const tid = (x: { t: FixtureType | undefined; id: string }) => typeRowId(x.t?.id ?? x.id);
  for (const x of [...byType.entries()].map(([k, v]) => ({ ...v, id: k.split('|')[0] })).sort((a, b) => priceOf(b.cls, over, tid(b)).buy - priceOf(a.cls, over, tid(a)).buy || b.n - a.n)) {
    const { t, cls, n } = x, generic = !t || t.source === 'generic';
    add('lights', cls, n, generic ? BOM_PRICES[cls].label : typeLabel(t!), generic ? (t ? `stands in for "${t.model}"` : undefined) : BOM_PRICES[cls].label, tid(x));
  }

  // ---- truss: the room's (stage rooms) and your own
  const hall = room.id === 'hall' && !s3?.hideVenue && !s3?.model;
  const houseBars = HOUSE_BARS.has(room.id);
  const roomOn = !s3?.hideVenue && !s3?.model && !houseBars;
  const fromRoom = roomOn ? roomTruss(room, hall, lights.filter((l) => l.hung).map((l) => l.p)) : { runs: [], towers: [], hoists: 0 };
  if (houseBars && lights.some((l) => l.hung)) notes.push('The room\'s bars and beams are taken as the venue\'s own: no truss counted for them, only clamps and safeties.');
  // (your own pieces: a truss end joined to another's sits in a corner block, half of it (0.15 m)
  // inside the length measured through the joint, so the piece itself is that much shorter; a corner
  // on a tower is the tower's top, its mast shorter by the corner)
  const corners = cornersOf(rig), ends = trussEnds(rig);
  const inCorner = (p: V3) => corners.some((c) => Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) <= JOINED);
  const joinedEnds = ends.filter((e) => inCorner(e.p)).length;
  const ownTowers = rig.filter((r): r is RigTower => r.kind === 'tower');
  const capped = ownTowers.filter((w) => corners.some((c) => towerUnder(w, c)));
  const runs: Run[] = [...fromRoom.runs, ...own.map((t) => ({ len: trussLen(t) - CORNER / 2 * [t.a, t.b].filter(inCorner).length, why: 'your own truss' }))];
  const towers = [...fromRoom.towers, ...ownTowers.map((w) => capped.includes(w) ? Math.max(0.5, w.h - CORNER) : w.h)];
  const segs: Segs = { 0.5: 0, 1: 0, 1.5: 0, 2: 0, 2.5: 0, 3: 0 };
  let couplers = 0, trussM = 0;
  for (const r of [...runs.map((x) => x.len), ...towers]) {
    const s = trussSegments(r);
    let n = 0;
    for (const l of SEG_LENGTHS) { segs[l] += s[l]; n += s[l]; trussM += l * s[l]; }
    couplers += n - 1;
  }
  const tw = towers.length ? `, ${towers.length} tower${towers.length > 1 ? 's' : ''}` : '';
  const longest = [...SEG_LENGTHS].reverse().find((l) => segs[l] > 0);
  for (const l of [...SEG_LENGTHS].reverse()) add('truss', `truss.${l}`, segs[l], undefined, l === longest ? `${runs.length} run${runs.length === 1 ? '' : 's'}${tw}` : undefined);
  // (your pieces' joints: a box corner each, and a coupler set on every end that meets one)
  add('truss', 'truss.coupler', couplers + towers.length + joinedEnds);       // (and one where the truss sits on each tower)
  add('truss', 'truss.base', towers.length);
  add('truss', 'truss.top', towers.length - capped.length);
  add('truss', 'truss.corner', corners.length, undefined, corners.length ? `where your truss ends meet${capped.length ? ` (${capped.length} on a tower: its top)` : ''}` : undefined);
  // (your trusses that nothing stands under: chain hoists from the roof, one where each end or
  // joint of the frame hangs, model/rigPieces.ts unheld)
  let ownHoists = 0;
  for (const f of unheld(rig)) {
    ownHoists += f.points.length;
    const names = f.ids.map((id) => id.replace(/^truss(\d+)$/, '$1'));
    const who = f.ids.length === 1 ? `Truss ${names[0]}` : `Trusses ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    notes.push(f.none
      ? `${who} ${f.ids.length === 1 ? 'hangs' : 'hang'} from nothing: ${f.points.length} hoist${f.points.length === 1 ? '' : 's'} counted (or add towers).`
      : `${who} ${f.ids.length === 1 ? 'has' : 'have'} ${f.points.length === 1 ? 'an end' : `${f.points.length} ends`} on nothing: ${f.points.length === 1 ? 'a hoist' : `${f.points.length} hoists`} counted (or a tower under ${f.points.length === 1 ? 'it' : 'them'}).`);
  }
  const hoists = fromRoom.hoists + ownHoists;
  // ---- your stage decks: plates by size, legs by height, clamps where two butt
  const decks = rig.filter((r): r is RigDeck => r.kind === 'deck');
  for (const d of decks) add('truss', deckKey(d), 1);
  for (const d of decks) add('truss', `deck.leg.${Math.round((DECK_HEIGHTS.find((h) => h >= d.h - 0.005) ?? 1) * 100)}`, 1);
  add('truss', 'deck.clamp', 2 * buttedEdges(decks));
  add('truss', 'truss.hoist', hoists);
  add('truss', 'truss.hoistctl', Math.ceil(hoists / 4));
  const hung = lights.filter((l) => l.hung);
  const clamps = hung.reduce((n, l) => n + (l.k === 'bar' && (l.f.dims?.w ?? types.get(l.f.typeId)?.physical?.dims?.w ?? 1) > 1.2 ? 2 : 1), 0);
  add('truss', 'rig.clamp', clamps);
  add('truss', 'rig.safety', hung.length);

  // ---- cables: the box at the side of the stage, on the floor; DMX chains per universe by address.
  // Power feeds along one chain through all the lights (by universe, then address): a feed carries
  // lights of more than one universe, it isn't started again for each (4 PARs on 4 universes: 1 feed)
  const box: V3 = { x: -((room.deck.x > 0 ? room.deck.x : room.W / 2) + 0.5), y: 0, z: room.zc };
  const run = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * 1.1 + 0.6;     // (along truss and floor: a bit of slack and the drops)
  const unis = [...new Set(lights.map((l) => l.f.universe))].sort((a, b) => a - b);
  const dmx: number[] = [], power: number[] = [];
  let dmxM = 0, powerM = 0, feeds = 0;
  for (const u of unis) {
    let prev = box;
    for (const l of lights.filter((x) => x.f.universe === u).sort((a, b) => a.f.address - b.f.address)) {
      const d = run(prev, l.p);
      dmxM += d; dmx.push(...cablePieces(d, DMX_LENGTHS)); prev = l.p;
    }
  }
  let load = Infinity, pPrev = box;
  for (const l of [...lights].sort((a, b) => a.f.universe - b.f.universe || a.f.address - b.f.address)) {
    const lw = WATTS[l.cls] ?? 100;
    if (load + lw > FEED_W) { feeds++; load = 0; pPrev = box; }
    load += lw;
    const pd = run(pPrev, l.p);
    powerM += pd; power.push(...cablePieces(pd, POWER_LENGTHS)); pPrev = l.p;
  }
  const tally = (list: number[]) => { const m = new Map<number, number>(); for (const x of list) m.set(x, (m.get(x) ?? 0) + 1); return [...m.entries()].sort((a, b) => a[0] - b[0]); };
  for (const [len, n] of tally(dmx)) add('cables', `dmx.${len}`, n);
  add('cables', 'dmx.term', unis.length);
  for (const [len, n] of tally(power)) add('cables', `power.${len}`, n);
  add('cables', 'power.distro', Math.ceil(feeds / 6));
  add('cables', 'node', Math.ceil(unis.length / 2));
  if (lights.length) {
    const foh = room.views.foh.pos, d = Math.hypot(foh[0] - box.x, foh[2] - box.z) * 1.2 + 5;
    for (const len of cablePieces(d, NET_LENGTHS)) add('cables', `net.${len}`, 1);
  }

  // ---- crew (hours): rigging the lights, the truss, focus, load-out, an operator a show day
  const cables = dmx.length + power.length;
  const rigMin = hung.length * 15 + (lights.length - hung.length) * 8 + cables * 2 + Math.ceil(feeds / 6) * 30 + Math.ceil(unis.length / 2) * 15;
  const trussMin = trussM * 12 + towers.length * 45 + hoists * 30 + corners.length * 5 + decks.length * 10;
  const focusMin = lights.filter((l) => l.k === 'mover').length * 10 + lights.filter((l) => l.k !== 'mover' && l.k !== 'fog' && l.k !== 'sfx' && l.k !== 'laser').length * 4;
  const h = (min: number) => Math.round((min / 60) * 2) / 2;    // (to the half hour)
  const crew = (key: string, item: string, hours: number, note?: string) => { if (hours > 0) rows.push({ group: 'crew', key, id: key, item, ...(note ? { note } : {}), qty: hours, unit: 'h', rent: rate, buy: rate }); };
  crew('crew.rig', 'Rigging the lights (hanging, safeties, cabling)', h(rigMin), `${lights.length} lights, ${cables} cables`);
  const dk = decks.length ? `${trussM ? ', ' : ''}${decks.length} deck${decks.length > 1 ? 's' : ''}` : '';
  crew('crew.truss', decks.length ? 'Truss, towers, hoists and decks' : 'Truss, towers and hoists', h(trussMin), trussM || dk ? `${trussM ? `${trussM} m of truss${tw}` : ''}${dk}` : undefined);
  crew('crew.focus', 'Focus (heads lined up, lights pointed)', h(focusMin));
  crew('crew.out', 'Load-out', h((rigMin + trussMin) / 2), 'half the setup');
  if (lights.length) crew('crew.op', 'Operator, a show day (10 h)', 10, 'per show day');
  // ---- the show's own: a quantity of its own (the worked-out one kept as `auto`), and what you have
  // (the crew's hours can be your own number too; nobody owns an operator)
  for (const r of rows) {
    const o = over?.[r.id];
    if (!o) continue;
    if (typeof o.qty === 'number' && r.key !== 'crew.op' && o.qty !== r.qty) { r.auto = r.qty; r.qty = o.qty; }
    if (o.own && r.group !== 'crew') r.own = true;
  }
  return { rows, notes, metres: { truss: trussM, dmx: Math.round(dmxM), power: Math.round(powerM) }, universes: unis.length, feeds, hung: hung.length };
}

// ---- totals: equipment rented for `days` (a day rate each day) or bought; the crew at its rate
// (the operator for every show day)
export interface BomTotals { lights: number; truss: number; cables: number; crew: number; equipment: number; total: number }
export function rowTotal(r: BomRow, mode: 'rent' | 'buy', days: number): number {
  if (r.own) return 0;
  if (r.group === 'crew') return r.qty * r.rent * (r.key === 'crew.op' ? days : 1);
  return mode === 'rent' ? r.qty * r.rent * days : r.qty * r.buy;
}
export function rowQty(r: BomRow, days: number): number { return r.key === 'crew.op' ? r.qty * days : r.qty; }
export function bomTotals(rows: BomRow[], mode: 'rent' | 'buy', days: number): BomTotals {
  const t = { lights: 0, truss: 0, cables: 0, crew: 0 };
  for (const r of rows) t[r.group] += rowTotal(r, mode, days);
  const equipment = t.lights + t.truss + t.cables;
  return { ...t, equipment, total: equipment + t.crew };
}

// ---- export: a table for a spreadsheet (CSV, or tab-separated to paste)
export function bomTable(b: Bom, mode: 'rent' | 'buy', days: number, sep: ',' | ';' | '\t' = ',', decimal: '.' | ',' = '.'): string {
  const num = (v: number) => { const s = (Math.round(v * 100) / 100).toFixed(2); return decimal === ',' ? s.replace('.', ',') : s; };
  const cell = (v: string) => (sep === '\t' ? v.replace(/[\t\r\n]/g, ' ') : /["\n\r]/.test(v) || v.includes(sep) ? `"${v.replace(/"/g, '""')}"` : v);
  const price = mode === 'rent' ? `Rent a day (EUR)` : 'Buy (EUR)';
  const out = [['Group', 'Item', 'Note', 'Quantity', 'Unit', price, mode === 'rent' ? `Total, ${days} day${days === 1 ? '' : 's'} (EUR)` : 'Total (EUR)']];
  // (yours: "own" in the note, nothing to pay)
  for (const g of BOM_GROUPS) for (const r of b.rows.filter((x) => x.group === g.id))
    out.push([g.label, r.item, [r.own ? 'own' : '', r.note ?? ''].filter(Boolean).join('; '), num(rowQty(r, days)), r.unit, num(r.own ? 0 : r.group === 'crew' ? r.rent : mode === 'rent' ? r.rent : r.buy), num(rowTotal(r, mode, days))]);
  const t = bomTotals(b.rows, mode, days);
  out.push(['', 'Equipment', '', '', '', '', num(t.equipment)], ['', 'Crew', '', '', '', '', num(t.crew)], ['', 'Total (estimate, net)', '', '', '', '', num(t.total)]);
  return out.map((r) => r.map(cell).join(sep)).join('\r\n') + '\r\n';
}
