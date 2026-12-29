// The OpenFireworks pyro ignition node (24 jacks) and how the sequencer talks to it. Built to the
// node's interface, draft v0.2a (2026-12-26): /home/tomb/feuerwerk/docs/DMX_RDM_INTERFACE.md (the
// firmware's side; never edited from here). Every value the owner may still change is a named
// constant in this one file, so a change of the interface is a change of one line here (what's still
// open is in ~/DMX/investigations/pyro/interface-notes.md; the mesh latency and SEQ RUNNING are left
// alone on the owner's word). test/fake-openfireworks.mjs has the node's side of the same numbers.
//
// The footprint (26 channels, personality 1):
//   1        safety: valid only while 153..204 (60-80 %) for at least 1 s; we send 178 (the middle)
//   2        key: 90 while the safety is up, 0 otherwise (the owner's decision of 2026-12-26, see KEY_ON)
//   3..26    fire J1..J24: a jack fires on a rising edge from below 26 to 128 or more, once per edge
//
// This file is pure (no engine, no DOM): the writer of the node's channels (`writeNode`), the
// built-in type, how a node is recognised over RDM, and what its sensors say.
import type { Channel, FixtureMode, FixtureType } from './types';

// ---- the interface (v0). Change these here, nowhere else.
export const SAFETY_ON = 178;            // the safety channel while armed for a show (window middle)
export const SAFETY_OFF = 0;
export const SAFETY_WINDOW: readonly [number, number] = [153, 204];   // node: valid only inside
export const SAFETY_STABLE_S = 1;        // node: the safety must sit in the window this long
// node (v0.2): valid less than this long ago, it's valid again after REVALID_FRAMES frames spanning at
// least REVALID_S (a pause, a few lost frames), not after SAFETY_STABLE_S
export const REVALID_GAP_S = 10;
export const REVALID_FRAMES = 3;
export const REVALID_S = 0.1;
// The key on channel 2: not "reserved 0" any more. The owner's decision of 2026-12-26 (interface-notes
// proposal 1): a light patched over the node's address, or a broadcast light universe, can put 60-80 %
// on channel 1, but not exactly 90 on channel 2 at the same time. The interface doc in ~/feuerwerk is
// updated by the owner. Sent with the safety, 0 whenever the safety is 0 (same frames).
export const KEY_ON = 0x5a;              // 90
export const KEY_OFF = 0;
export const FIRE_ON = 255;              // a fire channel while its jack fires
export const FIRE_OFF = 0;
export const FIRE_LOW = 26;              // node: a channel must have been below this ...
export const FIRE_HIGH = 128;            // ... and then reach this for a rising edge
// How long a fire channel stays at FIRE_ON: at least 100 ms and at least 3 frames at 20 fps (the
// slowest rate the node may see), so a lost UDP frame or two still leaves the edge.
export const PULSE_S = 0.2;
// The safety goes up this long before the first pyro cue (node needs SAFETY_STABLE_S, plus margin).
// A shot whose safety hasn't been up this long when it's due doesn't fire (it's skipped, said).
export const LEAD_S = 1.5;
// ... and after a gap shorter than REVALID_GAP_S (a pause, then Play): this long (REVALID_S and two
// frames at 40 fps to spare)
export const SHORT_LEAD_S = 0.15;
// A shot whose edge would reach the wire more than this after its moment is skipped ("late"), never
// sent late: one frame at the node's slowest rate (MIN_FPS). A page or a thread that was busy over
// the moment loses the shot, it doesn't fire it a moment later than the show said.
export const PYRO_LATE_S = 0.05;
// ... and once asked for in time, its edge goes out with the next output frame: built at most this
// much later (one frame at 40 fps). Lateness is measured from the shot's moment to the output frame
// that carries it, so a page frame 30-40 ms late doesn't lose a song's moment (PZ-4); on the wire at
// most PYRO_LATE_S + PYRO_FRAME_S (75 ms) after its moment, else skipped.
export const PYRO_FRAME_S = 0.025;
// A gap in the stream to the nodes longer than this (nothing handed to Link) counts as a resume: the
// next shot needs the short lead again (PZ-3). The node keeps its safety and edges over a gap of up to
// NO_FRAME_S (2 s, checked every ~20 ms) and resets after (firmware notes, "Gaps in the stream");
// this is under that with a margin for frames bunched or late on the network.
export const STREAM_RESET_S = 1.8;
// A song following a MIDI clock: no tick for this long and the song's safety goes down (the song waits
// where the clock left it; a pulled cable or a crashed DAW sends no Stop). Up again when the ticks
// are, with the short lead before the next shot (PZ-8). A clock ticks 24 times a beat: at 10 BPM
// that's 250 ms between ticks, so this is two missed ticks even at a crawl.
export const CLOCK_QUIET_S = 0.5;
// The output thread drops the safety and the key to 0 by itself when the page hasn't said anything
// for this long (a stalled or frozen page can't take Stop, Pause, Blackout or Blind, so the gate
// closes at once): the page talks to the thread every frame (25 ms, up to ~125 ms after a slow one).
// The machines' own limit (fog, haze) is longer, output/thread.ts PAGE_SILENT_MS.
export const PYRO_PAGE_SILENT_S = 0.25;
export const NO_FRAME_S = 2;             // node: no frame for this long, DMX fires are refused
export const MIN_FPS = 20;               // what the node needs to see at least (we send every frame, 40)
export const SENDER_S = 2;               // node (v0.2): a sender with a frame this recent must send a valid safety too
// node (v0.2): safety and fire only from unicast (broadcast Art-Net, multicast sACN are ignored for
// them). The node's universe by default: Art-Net 100 (sACN 101), not 0 where the lights are.
export const DEFAULT_UNIVERSE = 100;
// the layout (channel offsets from the start address, 0-based)
export const SAFETY_CH = 0;
export const KEY_CH = 1;
export const FIRE_CH = 2;                // J1; Jn at FIRE_CH + n - 1
export const JACKS = 24;
export const FOOTPRINT = 26;
// RDM: who it is. The maker id is the ESTA prototype range (Link's own controller id is in it too),
// so a node is told by its manufacturer label AND its model id, never by the maker id alone.
export const RDM_MAKER = 0x7ff0;
export const RDM_LABEL = 'OpenFireworks';
export const RDM_MODEL = 0x0001;
export const RDM_CATEGORY = 0x0402;      // E1.20 table A-5 PRODUCT_CATEGORY_ATMOSPHERIC_PYRO (the doc says EFFECT_PYRO)
export const SENSOR_COUNT = 28;
export const SENSOR_VSYS = 0, SENSOR_VFIRE = 1, SENSOR_TEMP = 2, SENSOR_STATE = 3, SENSOR_J1 = 4;
// the manufacturer PID PYRO_STATUS (v0.2, GET only): everything at once, 32 bytes big-endian:
// 0 state, 1-2 VSYS mV, 3-4 VFIRE mV, 5 temp °C signed, 6-29 J1..J24, 30 safety valid, 31 anomalies
export const PID_PYRO_STATUS = 0x8001;
export const PYRO_STATUS_LEN = 32;
// RDM NACK reason while ARMED for a SET of the address or the label (v0.2a: E1.20 table A-17 0x0004;
// 0x0008 is NR_PACKET_SIZE_UNSUPPORTED)
export const NR_WRITE_PROTECT = 0x0004;
// PYRO_STATUS byte 30 (the safety as the node sees it) should be 1 this long after ours went up; the
// node drops it 0.5 s after the last frame. Not 1 then: the node doesn't see our safety (DMX off on
// the node, which is its default; a wrong universe or address; not reachable)
export const SEEN_CHECK_S = 1.5;
// "Make a test cue" (the Pyro panel, R47-8): its list, and the delay its one cue fires after the GO
// (over LEAD_S, so the list's first cue may fire: the safety goes up with that GO)
export const TEST_LIST = 'Pyro test';
export const TEST_DELAY = 2;
export const SEEN_DROP_S = 0.5;
// the fleet master sends fire to at most this many nodes per mesh command: a moment on more nodes may
// be split and come late (v0.2a firmware notes)
export const NODES_PER_FIRE = 5;
// where the fleet's nodes sit by default: node n at 1 + (n - 1) x 26 (19 fit one universe)
export const defaultAddress = (n: number) => 1 + (Math.max(1, Math.floor(n)) - 1) * FOOTPRINT;
// sensor 3, the node's state
export const NODE_STATE = ['safe', 'armed', 'fault', 'seq'] as const;
export type NodeState = (typeof NODE_STATE)[number];
export const NODE_STATE_SAID: Record<NodeState, string> = { safe: 'SAFE', armed: 'ARMED', fault: 'FAULT', seq: 'SEQ RUNNING' };
// sensors 4..27, each jack's continuity
export const JACK_STATE = ['none', 'ok', 'open', 'short', 'fired', 'unknown'] as const;
export type JackState = (typeof JACK_STATE)[number];
export const JACK_SAID: Record<JackState, string> = { none: 'no plug', ok: 'match ok', open: 'open', short: 'short', fired: 'fired', unknown: 'unknown' };

// the protocol a mode speaks (FixtureMode.pyro, 1.17.0)
export const PYRO_PROTOCOL = 'openfireworks';
export const isPyro = (m: FixtureMode | undefined): boolean => m?.pyro === PYRO_PROTOCOL;
// a pyro mode the writer can drive: the protocol and the whole footprint (an edited copy that lost
// channels gets zeros on all of them, never a guess where its safety is)
export const pyroUsable = (m: FixtureMode | undefined): boolean => isPyro(m) && m!.channels.length === FOOTPRINT;
export const jackOk = (j: unknown): j is number => typeof j === 'number' && Number.isInteger(j) && j >= 1 && j <= JACKS;

// ---- the writer: the only code that puts anything but 0 on a node's channels (engine/pyro.ts calls
// it last in every frame, after every look, effect, flash, master and the channel wizard). `at`: the
// node's start channel in the universe, 0-based. Everything of the footprint is written: safety and
// key together, fire channels only for the jacks firing now, and only while the safety is up.
export function writeNode(buf: Uint8Array, at: number, safety: boolean, firing: ReadonlySet<number>, usable = true) {
  for (let i = 0; i < FOOTPRINT; i++) {
    const c = at + i;
    if (c < 0 || c >= buf.length) continue;
    let v = 0;
    if (usable && safety) v = i === SAFETY_CH ? SAFETY_ON : i === KEY_CH ? KEY_ON : i >= FIRE_CH && firing.has(i - FIRE_CH + 1) ? FIRE_ON : FIRE_OFF;
    buf[c] = v;
  }
}

// ---- the built-in type ("OpenFireworks Node (24 ch)" in Add fixtures)
export const PYRO_TYPE_ID = 'ofw-node24';
export function openFireworksType(): FixtureType {
  const channels: Channel[] = [
    { name: 'Safety', attr: 'control', default: 0 },
    { name: 'Key', attr: 'control', default: 0 },
    ...Array.from({ length: JACKS }, (_, i): Channel => ({ name: `Fire J${i + 1}`, attr: 'control', default: 0 })),
  ];
  return { id: PYRO_TYPE_ID, manufacturer: RDM_LABEL, model: 'Node (24 ch)', source: 'generic', modes: [{ name: '26 ch', channels, pyro: PYRO_PROTOCOL }] };
}

// ---- RDM: is this device a node, and what do its sensors say
export interface PyroRdm { uid: string; maker: string; modelId: number; sensors: { name: string; value: number; num?: number; prefix?: number; unit?: string }[]; footprint?: number }
export const isOpenFireworks = (d: Pick<PyroRdm, 'maker' | 'modelId'>) => d.maker.trim() === RDM_LABEL && d.modelId === RDM_MODEL;
// a sensor by its number (Link 1.5 says it; an older read gives them in order)
function sensor(d: PyroRdm, n: number) { return d.sensors.find((s) => s.num === n) ?? (d.sensors.every((s) => s.num === undefined) ? d.sensors[n] : undefined); }
export interface NodeHealth { state?: NodeState; vsys?: number; vfire?: number; temp?: number; jacks: (JackState | undefined)[]; valid?: boolean; anomalies?: number; from?: 'status' | 'sensors' }
// PYRO_STATUS's 32 bytes (undefined: not that)
export function parsePyroStatus(b: ArrayLike<number> | undefined): NodeHealth | undefined {
  if (!b || b.length < PYRO_STATUS_LEN) return undefined;
  const u16 = (o: number) => (b[o] << 8) | b[o + 1];
  return {
    state: NODE_STATE[b[0]], vsys: u16(1), vfire: u16(3), temp: b[5] > 127 ? b[5] - 256 : b[5],
    jacks: Array.from({ length: JACKS }, (_, i) => JACK_STATE[b[6 + i]] ?? 'unknown'),
    valid: b[30] === 1, anomalies: b[31], from: 'status',
  };
}
// a manufacturer GET's answer as Link says it (hex) to bytes (undefined: not hex)
export function fromHex(h: unknown): number[] | undefined {
  if (typeof h !== 'string' || h.length % 2 || !/^[0-9a-fA-F]*$/.test(h)) return undefined;
  const out: number[] = [];
  for (let i = 0; i < h.length; i += 2) out.push(parseInt(h.slice(i, i + 2), 16));
  return out;
}
// a refused SET because the node is armed (its NACK reason, as Link 1.5 says it)
export const isWriteProtect = (r: { ok: boolean; error?: string; nack?: number }) => !r.ok && (r.nack === NR_WRITE_PROTECT || /write.?protect/i.test(r.error ?? ''));
export const ARMED_NO_SET = 'the node is armed: disarm it in its own page to change the address';
// a voltage sensor in mV: with its prefix as Link 1.6.2 says it (milli: as it is; none: volts), an older
// Link drops the prefix and the node's sensor is in mV (its interface doc), so taken as that
const mv = (s: PyroRdm['sensors'][number] | undefined) => (s === undefined ? undefined : s.prefix === undefined || s.unit !== 'V' ? s.value : Math.round(s.value * 10 ** (s.prefix + 3)));
export function healthOf(d: PyroRdm): NodeHealth {
  const st = sensor(d, SENSOR_STATE)?.value;
  const jacks = Array.from({ length: JACKS }, (_, i) => { const v = sensor(d, SENSOR_J1 + i)?.value; return v === undefined ? undefined : JACK_STATE[v] ?? 'unknown'; });
  return { state: st === undefined ? undefined : NODE_STATE[st] ?? undefined, vsys: mv(sensor(d, SENSOR_VSYS)), vfire: mv(sensor(d, SENSOR_VFIRE)), temp: sensor(d, SENSOR_TEMP)?.value, jacks, from: 'sensors' };
}

// Pyro nodes whose 26 channels overlap in the patch: the node ignores both (v0.2a), so neither fires
export function overlaps(nodes: readonly { id: string; name: string; universe: number; address: number }[]): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < nodes.length; i++) for (let k = i + 1; k < nodes.length; k++) {
    const a = nodes[i], b = nodes[k];
    if (a.universe === b.universe && a.address < b.address + FOOTPRINT && b.address < a.address + FOOTPRINT) out.push([a.name, b.name]);
  }
  return out;
}
// the moments that fire jacks on more nodes than one fire command reaches (may be split, late)
export const tooManyNodes = (shots: readonly PyroShot[]) => new Set(shots.map((s) => s.fixture)).size > NODES_PER_FIRE;

// ---- a shot: jack n of a node (a fixture of the show)
export interface PyroShot { fixture: string; jack: number }
// What a cue list cue or a Timeline moment fires, cleaned: real jacks, each once
export function cleanShots(v: unknown): PyroShot[] {
  if (!Array.isArray(v)) return [];
  const out: PyroShot[] = [], seen = new Set<string>();
  for (const x of v) {
    if (!x || typeof x !== 'object') continue;
    const { fixture, jack } = x as PyroShot;
    if (typeof fixture !== 'string' || !jackOk(jack) || seen.has(`${fixture}:${jack}`)) continue;
    seen.add(`${fixture}:${jack}`);
    out.push({ fixture, jack });
  }
  return out;
}
export const shotSaid = (s: PyroShot, name: (id: string) => string) => `J${s.jack} of ${name(s.fixture)}`;
export function shotsSaid(shots: readonly PyroShot[], name: (id: string) => string): string {
  const by = new Map<string, number[]>();
  for (const s of shots) by.set(s.fixture, [...(by.get(s.fixture) ?? []), s.jack]);
  return [...by].map(([f, js]) => `${js.sort((a, b) => a - b).map((j) => `J${j}`).join(', ')} of ${name(f)}`).join('; ');
}

// ---- why a shot didn't fire (the engine's answer, kept with the run)
export type PyroSkip = 'early' | 'disarmed' | 'blind' | 'blackout' | 'link' | 'page' | 'nonode' | 'jumped' | 'notplayed' | 'stopped' | 'late' | 'stalled' | 'again' | 'other' | 'oldlink' | 'gap' | 'clock' | 'held' | 'slept';
export const SKIP_SAID: Record<PyroSkip, string> = {
  early: `the safety wasn't up long enough before it (${LEAD_S} s, ${SHORT_LEAD_S} s after a short pause)`,
  disarmed: 'Arm was off',
  blind: 'Blind (not on stage)',
  blackout: 'Blackout was on',
  link: 'LuxDMX Link wasn\'t connected',
  page: 'the page had stopped',
  nonode: 'no such node or jack in the patch',
  jumped: 'skipped: before the point the show was jumped or resumed to',
  notplayed: 'its cue wasn\'t played',
  stopped: 'the show stopped before it',
  late: 'it came too late (the page or the output was busy over its moment): never fired late',
  stalled: 'the page stalled over its moment: the output never fires on its own',
  again: 'already fired this run (a jack fires once per run)',
  other: 'another window is sending to the pyro nodes',
  oldlink: 'LuxDMX Link was too old: 1.6.1 or newer is needed for pyro (update it)',
  gap: `the stream to the node had a gap over ${STREAM_RESET_S} s just before it (the page or the output stalled): the node needs the safety again for a moment first`,
  clock: 'the clock the song follows (MIDI clock or timecode) had gone quiet: the safety was down',
  held: 'its part was held or looped: a moment fires the first time through, never on a repeat',
  slept: 'the computer slept over its moment: the song came back where it should be, nothing it slept over fires',
};

// ---- a jack used by more than one cue or moment (fires once per run: the second is skipped)
export interface JackUse { fixture: string; jack: number; where: string[] }
export function jackUses(show: { cueLists: readonly { id: string; name: string; cues: readonly { id: string; name?: string; pyro?: PyroShot[] }[] }[]; timeline?: { items: readonly { id: string; at: number; do: { do: string; shots?: PyroShot[] } }[] } }): Map<string, JackUse> {
  const out = new Map<string, JackUse>();
  const add = (s: PyroShot, where: string) => { const k = `${s.fixture}:${s.jack}`; const u = out.get(k) ?? { fixture: s.fixture, jack: s.jack, where: [] }; u.where.push(where); out.set(k, u); };
  for (const l of show.cueLists) l.cues.forEach((c, i) => { for (const s of cleanShots(c.pyro)) add(s, `${l.name}, cue ${i + 1}${c.name ? ` ${c.name}` : ''}`); });
  for (const i of show.timeline?.items ?? []) if (i.do.do === 'pyro') for (const s of cleanShots(i.do.shots)) add(s, `the song at ${Math.floor(i.at / 60)}:${(i.at % 60).toFixed(1).padStart(4, '0')}`);
  for (const [k, u] of out) if (u.where.length < 2) out.delete(k);
  return out;
}

// ---- a song's pyro moments for one play from `from` (`fresh`: Play pressed there, so a moment right
// at `from` happens): which are still to come and which count as skipped (before the start point:
// a jump, a resume after a reload or a crash never fires them late). Pure: the same play, the same
// answer (the determinism rule; pyro is one-shot, so "where it would be now" never fires anything).
export interface SongPyroItem { id: string; at: number; shots: PyroShot[] }
export function songPlan(items: readonly SongPyroItem[], from: number, fresh: boolean): { ahead: SongPyroItem[]; skipped: SongPyroItem[] } {
  const ahead: SongPyroItem[] = [], skipped: SongPyroItem[] = [];
  for (const i of items) (i.at > from || (fresh && i.at === from) ? ahead : skipped).push(i);
  ahead.sort((a, b) => a.at - b.at);
  return { ahead, skipped };
}
// When the safety should go up for a song played from `from` (song seconds): LEAD_S before its first
// moment still to come (never before the play starts); undefined: nothing to come
export function songWindowFrom(ahead: readonly SongPyroItem[], from: number): number | undefined {
  return ahead.length ? Math.max(from, ahead[0].at - LEAD_S - 0.25) : undefined;
}
