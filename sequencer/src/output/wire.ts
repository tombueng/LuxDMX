// What goes on the wire, the same from the page (bridge.ts, link.ts) and from the output thread
// (thread.ts): only what changed plus a heartbeat, the box's message, Link's frame and routes.

// A box drops a source after 4 s of silence: a static look goes 4 times a second instead of 40, and
// a box that stalls a moment on WiFi doesn't build up seconds of stale frames in its TCP buffer.
export const HEARTBEAT_MS = 250;
export type Sent = Map<number, { data: Uint8Array; at: number }>;

export function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
// ---- next to a house desk (R27-6): the show's sACN priority per universe, and the channels it leaves
// to the house desk. What goes out is read from the show's `outputs` each time (the page and the
// output thread each say where theirs is: setOutputs). `priority[uni]`: 1..200 (100 when not said),
// what a box merging by priority and Link's sACN use. `yield[uni]`: the first channel the house desk
// has: 1 sends nothing on that universe at all, 200 sends channels 1 to 199 only (a box in HTP leaves
// the rest to the other source; a desk can't share a channel range in the middle, that'd need the
// box's firmware).
export interface OutPolicy { priority?: Record<string, number>; yield?: Record<string, number> }
export const DEFAULT_PRIO = 100;
let policyOf: () => OutPolicy | undefined = () => undefined;
export function setOutputs(get: () => OutPolicy | undefined) { policyOf = get; }
export function prioOf(uni: number): number {
  const p = policyOf()?.priority?.[uni];
  return typeof p === 'number' && p >= 1 && p <= 200 ? Math.round(p) : DEFAULT_PRIO;
}
// the first channel left to the house desk on that universe (undefined: none)
export function yieldOf(uni: number): number | undefined {
  const y = policyOf()?.yield?.[uni];
  return typeof y === 'number' && y >= 1 && y <= 512 ? Math.round(y) : undefined;
}
// what of a frame goes out: all of it, the channels below the house desk's, or nothing
export function cut(uni: number, data: Uint8Array): Uint8Array | null {
  const y = yieldOf(uni);
  return y === undefined ? data : y <= 1 ? null : data.length >= y ? data.subarray(0, y - 1) : data;
}

// whether this universe's frame goes now (it changed, or the heartbeat's due); noted as sent if so
// (a universe left to the house desk never goes)
export function due(sent: Sent, uni: number, data: Uint8Array, t: number) {
  if (yieldOf(uni) === 1) return false;
  const l = sent.get(uni);
  if (l && t - l.at < HEARTBEAT_MS && sameBytes(l.data, data)) return false;
  sent.set(uni, { data: data.slice(), at: t });
  return true;
}

// to a box's /bridge page
export const dmxMessage = (uni: number, data: Uint8Array) => ({ luxdmx: 1, type: 'dmx', uni, prio: prioOf(uni), data: cut(uni, data) ?? new Uint8Array(0) });

// to LuxDMX Link: 'D', version 1, the universe (15 bits, low byte first), priority, a spare byte,
// then the channels
export function linkFrame(uni: number, data: Uint8Array) {
  const d = cut(uni, data) ?? new Uint8Array(0);
  const f = new Uint8Array(6 + d.length);
  f.set([68, 1, uni & 0xff, (uni >> 8) & 0x7f, prioOf(uni), 0]);
  f.set(d, 6);
  return f;
}
// what Link sends each universe as (it picks the nodes for Art-Net, the multicast group for sACN)
export type LinkProto = 'artnet' | 'sacn' | 'both';
// (`nodes`: the universes of pyro nodes, Link 1.6.0 on: asking for them (Link hands each to one
// connection at a time), and only unicast to the nodes that answered ArtPoll with it, never broadcast
// or multicast; a node ignores those for its safety. One protocol only: Art-Net, or sACN when the
// device is set to sACN alone, never both (two senders at the node, every jack would fire twice))
export const pyroProto = (proto: LinkProto): 'artnet' | 'sacn' => (proto === 'sacn' ? 'sacn' : 'artnet');
// (`own`, R46-7: a universe sent as another protocol than the rest; a pyro universe never: it goes
// as `proto` says, one protocol only, whatever `own` says)
export type LinkProtos = Readonly<Record<string, LinkProto>>;
// only the protocols this version sends (a newer file's other one is kept in the show, R50-3: that
// universe goes as the device's own protocol here)
export function knownProtos(p: Readonly<Record<string, string>> | undefined): LinkProtos | undefined {
  if (!p) return p;
  const ok = Object.entries(p).filter(([, v]) => v === 'artnet' || v === 'sacn' || v === 'both');
  return ok.length === Object.keys(p).length ? p as LinkProtos : ok.length ? Object.fromEntries(ok) as LinkProtos : undefined;
}
export const linkRoutes = (unis: Iterable<number>, proto: LinkProto, nodes: ReadonlySet<number> = new Set(), own: LinkProtos = {}) => JSON.stringify({ type: 'routes', routes: [...unis].map((uni) => (nodes.has(uni) ? { uni, proto: pyroProto(proto), to: 'nodes' } : { uni, proto: own[uni] ?? proto, to: 'auto' })) });
// (what Link was told, as one key: a change of either sends the routes again)
export const protoKey = (proto: LinkProto, own: LinkProtos = {}) => `${proto}${Object.keys(own).length ? ' ' + JSON.stringify(own) : ''}`;
// (Link 1.6.1: a refused window asks again for a pyro universe with a claim alone, not all its routes:
// Link's routes are per connection now, but a claim every 100 ms needn't resend them)
export const linkClaim = (uni: number, proto: LinkProto) => JSON.stringify({ type: 'claim', uni, proto: pyroProto(proto) });
// (Link 1.6.1: the universes of the show's pyro nodes, absent ones too, said on every hello and change:
// Link never sends one of them but from its holder, not even as a light universe another page plays)
export const linkPyro = (unis: Iterable<number>) => JSON.stringify({ type: 'pyro', unis: [...unis] });
// Link from this version on is given pyro universes (one sender per universe, one protocol; 1.6.1:
// nothing else ever reaches a pyro node, zeros when a universe is let go, a claim alone to ask again)
export const LINK_PYRO = '1.6.1';
// how long a refused claim waits before it's asked again: doubling from the first to the last (a
// "free" from Link asks at once)
export const CLAIM_RETRY_MS = 100, CLAIM_RETRY_MAX_MS = 2000;
// how many frames of safety 0, key 0 and every fire 0 go to a pyro universe before it's let go (the
// lock let go, Link switched off, the page closing): the node takes the safety down with the first
export const ZERO_FRAMES = 3;
// version v at least `than` (an empty or unreadable one isn't)
export function linkNewEnough(v: string | undefined, than: string): boolean {
  if (!v || !/^\d+(\.\d+)*$/.test(v)) return false;
  const a = v.split('.').map(Number), b = than.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
}
