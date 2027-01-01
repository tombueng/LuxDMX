// Reading and writing show files. FORMAT.md explains the rules; in short:
//   - `formatVersion` is semver. A reader opens any file whose `minReaderVersion` it satisfies.
//   - A file listing a `requiredFeatures` entry the reader doesn't know is refused, everything
//     else unknown is kept and written back as it was (we never rebuild objects field by field).
//   - Older files are brought up to date by one migration step per version, in order.
import type { Show } from './types';
import { isObj, mendShow } from './mend';
export { mendPastedCue } from './mend';

export const FORMAT = 'luxdmx-show';
export const FORMAT_VERSION = '1.26.0';
export const MIN_READER = '1.0.0';
// 'cells': cues, presets, groups or effects with single cells of pixel lights (a reader that
// doesn't know them would play those looks wrong: it must refuse the file)
// 'laser' (1.19.0, R43-7): a light whose mode is a laser (`modes[].laser`, 1.10.0): it stays dark
// until Arm. A reader that doesn't know that plays the laser from its looks, unarmed.
// 'pyro' (1.19.0, R43-7): a pyro ignition node in the patch (`modes[].pyro`) or a cue that fires
// jacks (1.17.0): a reader that doesn't know the node's safety protocol must not drive its channels.
// The rule (FORMAT.md): a field that makes something safer is a required feature, never just an
// optional field an older reader may skip.
export const KNOWN_FEATURES: string[] = ['cells', 'laser', 'pyro', 'handout'];
export const APP = 'LuxDMX Sequencer 0.2';

export function semverCmp(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0), pb = b.split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0) ? -1 : 1;
  return 0;
}

export function emptyShow(name = 'New show'): Show {
  const now = new Date().toISOString();
  return {
    format: FORMAT, formatVersion: FORMAT_VERSION, minReaderVersion: MIN_READER, requiredFeatures: [],
    meta: { name, created: now, modified: now, app: APP },
    fixtureTypes: [], fixtures: [], groups: [], presets: [], cueLists: [], effects: [], pages: [],
    outputs: { devices: [] }, settings: { bpm: 120 }, extensions: {},
  };
}

// `needs`: the file is from a newer version of the app (the format it needs to be read), R32-14
// `features`: it needs features this version doesn't have (R50-7)
export class FormatError extends Error { constructor(message: string, readonly needs?: string, readonly features?: string[]) { super(message); } }
// a newer file this older app saved says so in its extensions (FORMAT.md, "A newer file")
export const OLDER_MARK = 'org.luxdmx.savedByOlder';

// Migrations from each version to the next. Each takes the file as parsed JSON and returns it one
// version newer. Add one entry per format change; never edit an old one.
const MIGRATIONS: { from: string; to: string; run: (s: any) => any }[] = [
  // 1.1.0 specified effects and pages; 1.0.0 files had none in use, nothing to change.
  { from: '1.0.0', to: '1.1.0', run: (s) => s },
  // 1.2.0 added cells, fixture numbers, console MIDI, RDM ids and new attributes: all new fields.
  { from: '1.1.0', to: '1.2.0', run: (s) => s },
  // 1.3.0 added meta.id and meta.changed and the venues' fuller `kept` ({ was, now }); a 1.2.0 venue's
  // kept (raw and cells) is still read as it was: nothing to change.
  { from: '1.2.0', to: '1.3.0', run: (s) => s },
  // 1.4.0 added a venue's hang (`h`), `room` and `focus`, the outputs' sACN `priority` and `yield`, a
  // song's `skip` and the set list's `orders`: all new and optional, nothing to change (an old venue
  // without them leaves the hang, the room and the presets as they are)
  { from: '1.3.0', to: '1.4.0', run: (s) => s },
  // 1.5.0 added `settings.quiet` (a quiet room: the made-up Live page keeps Blinder and Drop off the
  // keys) and a live fader's `whileLocked`: new and optional, nothing to change (an old show plays
  // exactly as it did)
  { from: '1.4.0', to: '1.5.0', run: (s) => s },
  // 1.6.0 added a cue's `scene` (it starts a scene or an act of a play, with that name): new and
  // optional, nothing to change
  { from: '1.5.0', to: '1.6.0', run: (s) => s },
  // 1.7.0 added the designer's `notes` and `settings.notesRun`: new and optional, nothing to change
  // (a show without notes has no `notes` at all)
  { from: '1.6.0', to: '1.7.0', run: (s) => s },
  // 1.8.0 added a song part's own tempo (`sections[].bpm`, a tempo change) and a song cue's fade in
  // counts (`fadeBeats` on a timeline goto): new and optional, nothing to change (a song without
  // them has one tempo and fades in seconds, as before)
  { from: '1.7.0', to: '1.8.0', run: (s) => s },
  // 1.9.0 added `meta.client` (who the show is for, the venue) and `settings.contact` (who to call,
  // printed on the install handover): new and optional, nothing to change
  { from: '1.8.0', to: '1.9.0', run: (s) => s },
  // 1.10.0 added a fixture mode's `laser` (a laser: it waits for Arm like a machine): new and optional,
  // nothing to change (a show without lasers plays exactly as it did)
  { from: '1.9.0', to: '1.10.0', run: (s) => s },
  // 1.11.0 added the hazers' own level (`settings.haze`), `settings.autopilot`, the Autopilot, Energy
  // and Haze buttons (a special's `do`) and the Haze fader (a fader's `target`): new and optional,
  // nothing to change
  { from: '1.10.0', to: '1.11.0', run: (s) => s },
  // 1.12.0 added `settings.backTime` (how long Back and "As it was" take): new and optional, nothing
  // to change (a show without it goes back in 1 s, where Back used to take the earlier cue's fade)
  { from: '1.11.0', to: '1.12.0', run: (s) => s },
  // 1.13.0 added a cue's `block` (tracking stops there) and `page` (the script page), and a light's
  // paperwork (`purpose`, `position`, `gel`, `circuit`, `notes`): new and optional, nothing to change
  // (a show without a block tracks through to the end as before)
  { from: '1.12.0', to: '1.13.0', run: (s) => s },
  // 1.14.0 added `meta.basedOn` (a copy of another show, the patch brought over from it, R38-10): new
  // and optional, nothing to change
  { from: '1.13.0', to: '1.14.0', run: (s) => s },
  // 1.15.0 added a light's `reversed` (a bar or a strip that runs the other way, R39-3): new and
  // optional, nothing to change
  { from: '1.14.0', to: '1.15.0', run: (s) => s },
  // 1.16.0 added a group's `surface` (its lights as one pixel picture, R39-5), a light's `pxPerUni`
  // (pixels its controller takes a universe, R39-11) and longer videos in a Picture (frame times as
  // runs, `40*750`): new and optional, nothing to change
  { from: '1.15.0', to: '1.16.0', run: (s) => s },
  // 1.17.0 added pyro (OpenFireworks nodes, model/pyro.ts): a mode's `pyro`, a cue's `pyro` (the
  // jacks it fires), a Timeline moment `{ do: 'pyro', shots }` and the show's `pyroRuns` (what fired,
  // what didn't), and (R40-4, R40-7) the set's and a song's MIDI timecode start `tc` and the song
  // button's `do: 'hold'`: new and optional, nothing to change
  { from: '1.16.0', to: '1.17.0', run: (s) => s },
  // 1.18.0 (R41): `settings.phones` (the phone remote's page, a guest phone); a timetable row's `night` (its days are the nights it closes); an FX speed fader's `free` (any speed, off the beat; without it the fader moves
  // in doublings); the strobe limit `settings.strobeMax` read as a share of 20 flashes a second
  // (the number stays; a light's own strobe channel is held a little slower than before): nothing
  // to change
  { from: '1.17.0', to: '1.18.0', run: (s) => s },
  // 1.19.0 (R43-7): `laser` and `pyro` in `requiredFeatures` when the show has a laser or a pyro
  // node (an older reader refuses it instead of playing a laser unarmed); no field changed, the
  // writer puts them in by itself: nothing to change
  { from: '1.18.0', to: '1.19.0', run: (s) => s },
  // 1.20.0 (R45-2): `settings.strobeMax` not set means the default limit, 3 flashes a second
  // (engine/flashLimit.ts DEFAULT_STROBE_MAX), no longer no limit; 1 is "no limit", set on purpose.
  // An older file without the setting gets the default too (the busked show's Drop strobed 20 a
  // second); one that says a limit keeps it: nothing to change
  { from: '1.19.0', to: '1.20.0', run: (s) => s },
  // 1.21.0 (R46-7): Link's `protos`, a protocol per universe (`outputs.devices[].protos`); a file
  // without it sends every universe as `proto`, as it did: nothing to change. An older app leaves
  // it out and sends them all as `proto`
  { from: '1.20.0', to: '1.21.0', run: (s) => s },
  // 1.22.0 (R47-7): a pyro run's shot keeps what kept it from going off (`pyroRuns[].shots[].cause`:
  // the node not armed, not seeing the safety, not found over RDM); an older record has none: nothing
  // to change. An older app keeps it untouched and doesn't show it
  { from: '1.21.0', to: '1.22.0', run: (s) => s },
  // 1.23.0 (R49-2): a take of Rec presses records the hands too: the timeline's `fader`, `flash` and
  // `tempo` moments and an effect item's `hand`; an older file has none: nothing to change. An older
  // app keeps them untouched and plays nothing for them
  { from: '1.22.0', to: '1.23.0', run: (s) => s },
  // 1.24.0 (R55-5): a cue's `spread`, its delay fanned across its lights (`{ delay, group }`); an older
  // file has none: nothing to change. An older app keeps it and starts every light at the cue's delay
  { from: '1.23.0', to: '1.24.0', run: (s) => s },
  // 1.25.0 (R61-1, R61-3, R61-7): a timetable row's `sec` (the second it comes at) and `count` (counted down
  // to), `settings.phones.feel` and `settings.haze.room` (the haze on and off in turns); an older file has none: nothing to
  // change. An older app keeps them, plays the row on its minute and hazes without a break
  { from: '1.24.0', to: '1.25.0', run: (s) => s },
  // 1.26.0 (R63-3): `settings.handout`, a class handout's lock (the teacher's PIN as a hash, the
  // strobe and fog limits it can't go past) and `handout` in `requiredFeatures` with it (an older
  // reader refuses the file instead of letting the limits go); a list's `solo` (when it starts the
  // others let go, R63-4); an older file has none of either: nothing to change
  { from: '1.25.0', to: '1.26.0', run: (s) => s },
];

// `notes`, when given, collects what had to be mended to open the file, in plain words (see mend).
export function parseShow(text: string, notes?: string[]): Show {
  let raw: any;
  try { raw = JSON.parse(text); } catch { throw new FormatError('not a show file (not JSON)'); }
  return upgrade(raw, notes);
}

export function upgrade(raw: any, notes: string[] = []): Show {
  if (!isObj(raw)) throw new FormatError('not a show file');
  // (keys that would set an object's prototype later: "__proto__": {"flame": 1} hides a flame
  // from every risk mark while the engine still reads it. Gone, said.)
  const bad = stripProtoKeys(raw);
  if (bad) notes.push(`${bad} key${bad > 1 ? 's' : ''} named like JavaScript internals (__proto__) left out`);
  if (raw.format !== FORMAT) {
    if (raw.version === 1 && Array.isArray(raw.fixtures) && Array.isArray(raw.cues)) raw = fromDev(raw);
    else throw new FormatError('not a LuxDMX show file');
  }
  const ver = (v: unknown) => (typeof v === 'string' ? v : '1.0.0');
  if (semverCmp(ver(raw.minReaderVersion), FORMAT_VERSION) > 0)
    throw new FormatError(`made with a newer version (needs format ${raw.minReaderVersion}, this app reads ${FORMAT_VERSION})`, String(raw.minReaderVersion));
  if (!Array.isArray(raw.requiredFeatures)) raw.requiredFeatures = [];
  const unknown = raw.requiredFeatures.filter((f: unknown) => !KNOWN_FEATURES.includes(f as string));
  if (unknown.length) throw new FormatError(`needs features this version doesn't have: ${unknown.join(', ')}`, undefined, unknown.map(String));
  for (const m of MIGRATIONS) if (semverCmp(ver(raw.formatVersion), m.from) === 0) { raw = m.run(raw); raw.formatVersion = m.to; }
  // R50-3: a newer file keeps its newer values (mend), and its number: a newer app mustn't redo its
  // upgrades. It's marked as saved by this older one (OLDER_MARK), so the newer app knows to check
  // what this one couldn't keep. A file of this version or older drops a mark it may still have.
  const newer = semverCmp(ver(raw.formatVersion), FORMAT_VERSION) > 0 ? ver(raw.formatVersion) : '';
  const s = mendShow(raw, notes, emptyShow(), newer);
  if (newer) s.extensions[OLDER_MARK] = { formatVersion: FORMAT_VERSION, app: APP };
  else delete s.extensions[OLDER_MARK];
  return s;
}

// own keys "__proto__" anywhere in a parsed file, taken out (how many): the one name an assignment
// turns into a prototype ("constructor" and "prototype" are plain keys, an extension may use them)
const PROTO_KEYS = ['__proto__'];
function stripProtoKeys(root: unknown): number {
  let n = 0;
  const stack: unknown[] = [root];
  while (stack.length) {
    const o = stack.pop();
    if (!o || typeof o !== 'object') continue;
    for (const k of PROTO_KEYS) if (Object.prototype.hasOwnProperty.call(o, k)) { delete (o as Record<string, unknown>)[k]; n++; }
    for (const v of Object.values(o as Record<string, unknown>)) if (v && typeof v === 'object') stack.push(v);
  }
  return n;
}

// Pretty for files people may open; compact (pretty: false) for the browser's storage.
export function serializeShow(show: Show, pretty = true): string {
  Object.assign(show, headOf(show, usedFeatures(show)));
  show.meta.modified = new Date().toISOString();
  show.meta.app = APP;
  return JSON.stringify(show, null, pretty ? 2 : undefined);
}
// What every saved show says about its format, as serializeShow writes it
export type ShowHead = Pick<Show, 'format' | 'formatVersion' | 'minReaderVersion' | 'requiredFeatures' | 'meta'>;
function headOf(show: Omit<ShowHead, 'meta'>, used: string[]): Omit<ShowHead, 'meta'> {
  // what a reader must know to play it: the ones this show uses (cells, laser, pyro), and any
  // other a newer file brought (kept as it was)
  const req = new Set((show.requiredFeatures ?? []).filter((f) => !KNOWN_FEATURES.includes(f)));
  for (const f of used) req.add(f);
  return {
    format: FORMAT,
    // (a newer file this version opened keeps its own numbers: a later app mustn't redo its upgrades)
    formatVersion: !show.formatVersion || semverCmp(show.formatVersion, FORMAT_VERSION) < 0 ? FORMAT_VERSION : show.formatVersion,
    minReaderVersion: !show.minReaderVersion || semverCmp(show.minReaderVersion, MIN_READER) < 0 ? MIN_READER : show.minReaderVersion,
    requiredFeatures: [...req],
  };
}
// The same compact text as serializeShow(JSON.parse(json), false), from the show's compact text, its
// format fields and meta as they are in it (`show`), the features it uses (usedFeatures), without
// making the whole show into text again: only its format fields and its meta are put in (a big pixel
// show is megabytes: parsing and writing it again was most of every save, review 28). `meta`: what
// goes into the meta besides modified and app. Undefined when the text isn't laid out as expected
// (the caller does it the long way).
export function serializeFrom(json: string, show: ShowHead, used: string[], meta: Partial<Show['meta']> = {}): string | undefined {
  let out = json;
  const put = (key: string, was: unknown, now: unknown) => {
    const to = `"${key}":${JSON.stringify(now)}`;
    if (was === undefined) {
      if (out.includes(`"${key}":`) || !out.endsWith('}')) return false;
      out = out.slice(0, -1) + (out.length > 2 ? ',' : '') + to + '}';
      return true;
    }
    const from = `"${key}":${JSON.stringify(was)}`, at = out.indexOf(from);
    // (exactly once, and as a key of the show itself: right after its "{" or a ",")
    if (at < 1 || out.indexOf(from, at + 1) >= 0 || (out[at - 1] !== '{' && out[at - 1] !== ',')) return false;
    if (from !== to) out = out.slice(0, at) + to + out.slice(at + from.length);
    return true;
  };
  const head = headOf(show, used) as unknown as Record<string, unknown>, own = show as unknown as Record<string, unknown>;
  for (const k of ['format', 'formatVersion', 'minReaderVersion', 'requiredFeatures']) if (!put(k, own[k], head[k])) return undefined;
  if (!show.meta || !put('meta', show.meta, { ...show.meta, ...meta, modified: new Date().toISOString(), app: APP })) return undefined;
  return out;
}

// Could the show's text have single cells in it? (false: it has none, for sure; true: look, usesCells)
export const mayUseCells = (json: string) => json.includes('"cells":{"') || /"cells":\[[^\]]/.test(json);
// The required features the show uses, in KNOWN_FEATURES' order. `json`: the show's text when
// there is one (cells are looked for only when it may have any: a big show is quicker that way).
export function usedFeatures(s: Show, json?: string): string[] {
  const out: string[] = [];
  if ((json === undefined || mayUseCells(json)) && usesCells(s)) out.push('cells');
  const types = new Map(s.fixtureTypes.map((t) => [t.id, t]));
  const modeOf = (f: Show['fixtures'][number]) => { const t = types.get(f.typeId); return t?.modes.find((m) => m.name === f.mode) ?? t?.modes[0]; };
  let laser = false, pyro = false;
  for (const f of s.fixtures) { const m = modeOf(f); if (m?.laser) laser = true; if (m?.pyro) pyro = true; }
  if (!pyro) pyro = s.cueLists.some((l) => l.cues.some((c) => !!c.pyro?.length));
  if (laser) out.push('laser');
  if (pyro) out.push('pyro');
  // (a class handout, 1.26.0: an older reader would let its limits go, so it refuses the file)
  if (s.settings?.handout) out.push('handout');
  return out;
}
// single cells anywhere that changes how the show plays
export function usesCells(s: Show): boolean {
  const has = (v: { cells?: unknown } | undefined) => !!v?.cells && Object.keys(v.cells as object).length > 0;
  return s.cueLists.some((l) => l.cues.some((c) => Object.values(c.values).some(has)))
    || s.presets.some((p) => has(p.values) || Object.values(p.perFixture ?? {}).some(has))
    || s.groups.some((g) => !!g.cells?.length) || s.effects.some((e) => !!e.cells?.length);
}

// The format the first prototype saved (2026-10-26, never released): { version: 1, types,
// fixtures, cues, loop, devices }, attributes dim / color as an array.
function fromDev(old: any): any {
  const s: any = emptyShow();
  s.fixtureTypes = (Array.isArray(old.types) ? old.types.filter(isObj) : []).map((t: any) => ({
    id: t.id, manufacturer: 'Custom', model: t.name, source: 'user',
    modes: [{ name: 'default', channels: (t.channels ?? []).map((c: any) => ({ ...c, attr: c.attr === 'dimmer' ? 'intensity' : c.attr })) }],
  }));
  s.fixtures = old.fixtures.filter(isObj).map((f: any) => ({ ...f, typeId: devTypeId(f.typeId), mode: 'default' }));
  const vals = (l: any) => {
    const v: any = {};
    if (l.dim !== undefined) v.intensity = l.dim;
    if (l.color) v.color = { r: l.color[0], g: l.color[1], b: l.color[2] };
    for (const k of ['white', 'pan', 'tilt', 'strobe']) if (l[k] !== undefined) v[k] = l[k];
    return v;
  };
  const cues = old.cues.filter(isObj);
  if (cues.length) {
    s.cueLists = [{
      id: 'main', name: 'Main', end: old.loop ? 'loop' : 'stop',
      cues: cues.map((c: any) => ({
        id: c.id, name: c.name, fade: c.fade ?? 2, advance: { mode: 'manual' },
        values: Object.fromEntries(Object.entries(isObj(c.looks) ? c.looks : {}).filter(([, l]) => isObj(l)).map(([id, l]) => [id, vals(l)])),
      })),
    }];
  }
  s.outputs.devices = Array.isArray(old.devices) ? old.devices : [];
  return s;
}
// The prototype's generic ids map 1:1 onto the library's.
const devTypeId = (id: string) => id;
