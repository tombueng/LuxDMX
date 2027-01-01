// Mending what a show file holds (format.ts reads it, upgrades it, then hands it here): anything
// missing filled in without touching what's there, what can't be used mended or left out, and
// notes in plain words on what was. Also for a cue pasted from the clipboard (mendPastedCue).
import { mendHandout } from './handout';
import { cleanShots, PYRO_PROTOCOL } from './pyro';
import { cleanRuns } from './pyroRuns';
import { cleanBright } from './beamMatch';
import { mendNotes } from './notes';
import { isPinHash, pinHash } from './pin';
import { MAX_NUM } from './numbers';
import { validEntry } from './schedule';
import { mendRules } from '../remote/phoneRules';
import { cleanLayout, MAX_PIXELS } from './pixelLayout';
import { cleanSurface } from './pixelSurface';
import { cleanCurve } from './ledCurve';
import { AROUND_MAX, cleanCrowd, cleanLevels, cleanSections, validItem, validTimeline } from './timeline';
import { parseTc } from '../input/mtc';
import { NUM_ATTRS, PAPER_FIELDS, PAPER_MAX, type Cue, type FixtureType, type Show } from './types';
import { isGated, safeDefault, SAFE_WHAT } from './safety';
import { mendPiece, mendSeq, type RigPiece } from './rigPieces';
import { prune, prunedText } from './prune';
import { rowIdOk, type BomOwn } from './bom';
import { KNOBS, cleanColors, isColor } from '../engine/fxkit';

// Fill in anything missing (a hand-written or partial file), without touching what's there, and
// mend what can't be used.
// R50-3: a file from a newer app (`newer`: its format version). A value this version doesn't know in
// a field it knows (a newer 3D room, list priority, song button, Link protocol) is kept as it is and
// played as this version can (the big stage, normal, nothing); what plays otherwise here is said
// once, field by field, in the note that starts with NEWER_NOTE.
export const NEWER_NOTE = 'From a newer app';
let later: string[] | null = null;
const keepNewer = (v: unknown, said: string): boolean => { if (!later || typeof v !== 'string' || !v || v.length > 60) return false; later.push(said); return true; };
export function mendShow(s: any, notes: string[], d: Show, newer = ''): Show {
  later = newer ? [] : null;
  try { return mendAll(s, notes, d, newer); } finally { later = null; }
}
function mendAll(s: any, notes: string[], d: Show, newer: string): Show {
  const note = noteTo(notes);
  const at = notes.length;
  if (newer) notes.push('');                   // (its place: first, filled in at the end)
  for (const k of Object.keys(d) as (keyof Show)[]) if (s[k] === undefined) s[k] = d[k];
  if (!isObj(s.meta)) s.meta = {};
  for (const k of ['name', 'created', 'modified', 'app', 'id', 'changed']) if (s.meta[k] !== undefined && (typeof s.meta[k] !== 'string' || ((k === 'id' || k === 'changed') && !s.meta[k]))) delete s.meta[k];
  if (s.meta.changed !== undefined && Number.isNaN(Date.parse(s.meta.changed))) delete s.meta.changed;
  // who it's for (1.9.0): words, at most 120 characters, or none
  if (s.meta.client !== undefined) { if (typeof s.meta.client === 'string' && s.meta.client.trim()) s.meta.client = s.meta.client.trim().slice(0, 120); else delete s.meta.client; }
  // a copy of another show (1.14.0, R38-10): its id and name as words, a time, the lights as ids; else none
  if (s.meta.basedOn !== undefined) {
    const b = s.meta.basedOn;
    if (!isObj(b) || typeof b.id !== 'string' || !b.id || typeof b.name !== 'string' || typeof b.at !== 'string' || Number.isNaN(Date.parse(b.at))) delete s.meta.basedOn;
    else s.meta.basedOn = { id: b.id, name: b.name.slice(0, 200), at: b.at, ...(Array.isArray(b.lights) ? { lights: b.lights.filter((x: unknown) => typeof x === 'string') } : {}) };
  }
  s.meta = { ...d.meta, ...s.meta };
  s.outputs = { devices: [], ...(isObj(s.outputs) ? s.outputs : {}) };
  s.outputs.devices = objects(s.outputs.devices, 'Devices', note).filter((x) => typeof x.host === 'string');
  // (Link's protocol per universe, 1.21.0: a universe number and one of the three, else left out)
  for (const d of s.outputs.devices as Record<string, unknown>[]) {
    if (d.protos === undefined) continue;
    const o = isObj(d.protos) ? d.protos : {};
    if (!isObj(d.protos)) note("Link's protocol per universe couldn't be read, left out");
    for (const [u, v] of Object.entries(o)) if (!/^\d+$/.test(u) || +u > 32767 || !['artnet', 'sacn', 'both'].includes(v as string)) { if (/^\d+$/.test(u) && +u <= 32767 && keepNewer(v, `Link's protocol "${String(v)}" for universe ${u} goes as ${d.proto === 'sacn' ? 'sACN' : d.proto === 'both' ? 'Art-Net and sACN' : 'Art-Net'} here`)) continue; delete o[u]; note(`Universe ${u}: Link's protocol ${shown(v)} can't be right, left out`); }
    if (Object.keys(o).length) d.protos = o; else delete d.protos;
  }
  // (next to a house desk: a priority 1..200 and a first channel 1..512 per universe, else left out)
  for (const [k, lo, hi, what] of [['priority', 1, 200, 'sACN priority'], ['yield', 1, 512, 'channel left to the house desk']] as const) {
    const o = s.outputs[k];
    if (o === undefined) continue;
    if (!isObj(o)) { delete s.outputs[k]; note(`The ${what} per universe couldn't be read, left out`); continue; }
    for (const [u, v] of Object.entries(o)) if (!/^\d+$/.test(u) || +u > 32767 || typeof v !== 'number' || !(v >= lo && v <= hi)) { delete o[u]; note(`Universe ${u}: ${what} ${shown(v)} can't be right, left out`); } else o[u] = Math.round(v as number);
    if (!Object.keys(o).length) delete s.outputs[k];
  }
  if (!isObj(s.settings)) { note('The show settings couldn\'t be read: the defaults are used'); s.settings = {}; }
  s.settings = { ...d.settings, ...s.settings };
  if (!isObj(s.extensions)) s.extensions = {};
  mendSettings(s.settings, note);
  mendTimeline(s, note);
  mendNotes(s, note);
  // the pyro runs' records (1.17.0, model/pyroRuns.ts): the ones that make sense, the last 20
  if (s.pyroRuns !== undefined) { const r = cleanRuns(s.pyroRuns); if (r) s.pyroRuns = r; else delete s.pyroRuns; }

  s.fixtureTypes = withIds(s.fixtureTypes, 'Fixture types', note, false);
  for (const t of s.fixtureTypes) mendType(t, note);
  s.fixtures = withIds(s.fixtures, 'Fixtures', note).filter((f) => mendFixture(f, note));
  s.groups = withIds(s.groups, 'Groups', note);
  // (numbers: whole, from 1; the app gives out missing and doubled ones when it opens the show)
  for (const f of s.fixtures) if (f.num !== undefined && !(Number.isInteger(f.num) && f.num >= 1 && f.num <= MAX_NUM)) { note(`${f.name}: its number "${String(f.num)}" isn't one, it gets a new one`); delete f.num; }
  const groupNums = new Set<number>();
  for (const g of s.groups) {
    g.fixtures = strings(g.fixtures);
    // (its console number: whole, from 1, its own; else it counts by its place)
    if (g.max !== undefined && !(typeof g.max === 'number' && g.max >= 0 && g.max < 1)) { if (!(g.max === 1)) note(`Group ${String(g.name)}: its limit "${String(g.max)}" isn't a level, left out`); delete g.max; }
    if (g.num !== undefined) {
      if (!(Number.isInteger(g.num) && g.num >= 1 && g.num <= MAX_NUM) || groupNums.has(g.num)) { note(`Group ${String(g.name)}: its number "${String(g.num)}" ${groupNums.has(g.num) ? 'is another group\'s' : "isn't one"}, it counts by its place`); delete g.num; }
      else groupNums.add(g.num);
    }
    // (a group of cells: whole numbers from 0; none that can be read: the whole lights)
    if (g.cells !== undefined) {
      const was = Array.isArray(g.cells) ? g.cells.length : 1;
      const ok = Array.isArray(g.cells) ? g.cells.filter((x: unknown) => Number.isInteger(x) && (x as number) >= 0 && (x as number) < MAX_PIXELS) : [];
      if (ok.length < was) note(`Group ${String(g.name)}: ${was - ok.length} of its cells couldn't be read${ok.length ? ', left out' : ': a group of whole lights now'}`);
      if (ok.length) g.cells = ok; else delete g.cells;
    }
    // (one surface: places of its own lights, whole LEDs, quarter turns; none that can be read: each light alone)
    if (g.surface !== undefined) {
      const c = cleanSurface(g.surface, new Set(g.fixtures));
      if (c) g.surface = c; else { note(`Group ${String(g.name)}: its surface can't be read, its lights play each on their own`); delete g.surface; }
    }
  }
  s.presets = withIds(s.presets, 'Presets', note);
  for (const p of s.presets) mendPreset(p, note);
  s.cueLists = withIds(s.cueLists, 'Cue lists', note);
  for (const l of s.cueLists) mendList(l, note);
  s.effects = withIds(s.effects, 'Effects', note).filter((e) => mendEffect(e, note));
  s.pages = withIds(s.pages, 'Live pages', note);
  for (const pg of s.pages) mendPage(pg, note);
  // the venues: each light's universe and address there (a broken entry is left out, said)
  if (s.venues !== undefined) {
    const ok = (p: unknown): boolean => !!p && typeof p === 'object' && Number.isInteger((p as Obj).u) && (p as Obj).u >= 0 && (p as Obj).u <= 32767 && Number.isInteger((p as Obj).a) && (p as Obj).a >= 1 && (p as Obj).a <= 512;
    const vs = Array.isArray(s.venues) ? s.venues.filter((v: Obj) => v && typeof v.id === 'string' && typeof v.name === 'string' && v.patch && typeof v.patch === 'object') : [];
    if (vs.length !== (Array.isArray(s.venues) ? s.venues.length : 1)) note('A venue that couldn\'t be read was left out');
    for (const v of vs) for (const [k, p] of Object.entries(v.patch as Obj)) { if (ok(p)) { if (typeof (p as Obj).t !== 'string') delete (p as Obj).t; if (typeof (p as Obj).m !== 'string') delete (p as Obj).m; } if (!ok(p)) { delete v.patch[k]; note(`Venue "${v.name}": a light's place there couldn't be read, left out`); } else if ((p as Obj).absent !== undefined && (p as Obj).absent !== true) delete (p as Obj).absent; }
    for (const v of vs) if (v.kept !== undefined && (typeof v.kept !== 'object' || v.kept === null || Array.isArray(v.kept))) delete v.kept;
    // (1.4.0: how each light hangs there, the room and the venue's own focus; what can't be read goes,
    // and the light then hangs as it does when the venue is picked)
    for (const v of vs) {
      for (const p of Object.values(v.patch as Obj)) if ((p as Obj).h !== undefined) { const h = hangOf((p as Obj).h); if (h) (p as Obj).h = h; else delete (p as Obj).h; }
      if (v.room !== undefined) {
        if (!isObj(v.room)) delete v.room;
        else {
          const st: Obj = { bpm: 120, ...(isObj(v.room.stage3d) ? { stage3d: v.room.stage3d } : {}), ...(v.room.marks !== undefined ? { marks: v.room.marks } : {}) };
          mendSettings(st, (m) => note(`Venue "${v.name}": ${m}`));
          if (isObj(st.stage3d)) delete st.stage3d.views;
          v.room = { ...(isObj(st.stage3d) && Object.keys(st.stage3d).length ? { stage3d: st.stage3d } : {}), ...(st.marks ? { marks: st.marks } : {}) };
          if (!Object.keys(v.room).length) delete v.room;
        }
      }
      if (v.focus !== undefined) {
        if (!isObj(v.focus)) delete v.focus;
        else {
          const bad = { n: 0 };
          for (const [k, e] of Object.entries(v.focus as Obj)) {
            if (!isObj(e) || !isObj((e as Obj).values)) { delete v.focus[k]; bad.n++; continue; }
            mendValues((e as Obj).values, bad);
            if ((e as Obj).perFixture !== undefined) (e as Obj).perFixture = mendByFixture((e as Obj).perFixture, bad);
          }
          if (bad.n) note(`Venue "${v.name}": ${plural(bad.n, 'focus value', 'focus values')} that couldn't be used left out or brought into range`);
          if (!Object.keys(v.focus).length) delete v.focus;
        }
      }
    }
    if (vs.length) s.venues = vs; else delete s.venues;
  }
  if (s.venue !== undefined && !s.venues?.some((v: Obj) => v.id === s.venue)) delete s.venue;
  // what points at a list, a cue, an effect, a group or a preset that isn't in the show (a hand edit,
  // a list deleted by another program): taken off, and said (R27-12). Effects waiting for lights stay.
  const gone = prunedText(prune(s as Show, () => true, true));
  if (gone) note(`Pointed at something that isn't in the show, taken off: ${gone}`);
  if (newer) {
    const l = later ?? [];
    notes[at] = `${NEWER_NOTE} (format ${newer}): ${l.length ? `${l.slice(0, 4).join('; ')}${l.length > 4 ? `; and ${l.length - 4} more` : ''}. All of it` : 'what this version doesn\'t know of it'} stays in the file as it is`;
  }
  return s as Show;
}

// ---------------------------------------------------------------- mending what a file holds
//
// A show file can hold anything: written by hand or by a script, damaged on the way. Nothing in it
// may stop the frames going out (a null in a list, a word where a number goes, a palette colour
// that isn't one) or hang the page (a tempo of 0 or less, an endless number). What can't be used
// is mended or left out here, and the notes say what, in plain words. Unknown fields stay.

type Obj = Record<string, any>;
type Note = (msg: string) => void;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const isRef = (v: unknown) => isObj(v) && typeof v.preset === 'string';
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const shown = (v: unknown) => (typeof v === 'string' ? `"${v.slice(0, 24)}"` : typeof v === 'number' ? String(v) : String(JSON.stringify(v) ?? v).slice(0, 24));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const MAX_NOTES = 40;
const noteTo = (notes: string[]): Note => (m) => {
  if (notes.length < MAX_NOTES) notes.push(m); else if (notes.length === MAX_NOTES) notes.push('...and more like these');
};

// A number from what the file has (a number written as text, "0", counts), brought into lo..hi;
// NaN when it isn't one.
function numIn(v: unknown, lo: number, hi: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : NaN;
}
// Field k of o as a number in lo..hi: brought into the range, or (not a number at all) set to
// `or`, or left out when there's no `or`. Missing: `or`, if there is one. Notes what it changed.
function fixNum(o: Obj, k: string, lo: number, hi: number, where: string, note: Note, or?: number, whole = false) {
  const v = o[k];
  if (v === undefined) { if (or !== undefined) o[k] = or; return; }
  let n = numIn(v, lo, hi);
  if (whole) n = Math.round(n);
  if (n === v) return;
  if (Number.isFinite(n)) { o[k] = n; note(`${where}: ${k} ${shown(v)} is now ${n}`); }
  else if (or !== undefined) { o[k] = or; note(`${where}: ${k} ${shown(v)} isn't a usable number, now ${or}`); }
  else { delete o[k]; note(`${where}: ${k} ${shown(v)} isn't a usable number, left out`); }
}
// A cue action, a timeline moment's or a timetable entry's: what it names is there, its numbers are
// numbers (a word as a goto's fade went in as NaN and the lights stayed dark, review 13), `on` is a
// real true ("false" as a word turned a blackout on). False: it can't run, left out.
function mendAction(a: Obj, where: string, note: Note): boolean {
  const LISTED = ['start', 'stop', 'go', 'release', 'goto', 'master'];
  if (LISTED.includes(a.do as string) && typeof a.list !== 'string') { note(`${where}: an action without its list was left out`); return false; }
  if (a.do === 'goto') {
    if (typeof a.cue !== 'string') { note(`${where}: a "play this cue" without its cue was left out`); return false; }
    fixNum(a, 'fade', 0, 3600, where, note);
    fixNum(a, 'fadeBeats', 0, 256, where, note);
  }
  if (a.do === 'master') fixNum(a, 'level', 0, 1, where, note, 1);
  if (a.do === 'song') { fixNum(a, 'song', 0, 999, where, note, undefined, true); if (a.part !== undefined && typeof a.part !== 'string') { note(`${where}: a song's part ${shown(a.part)} isn't a name, left out (from its start)`); delete a.part; } }
  if (a.do === 'blackout' && a.on !== true && a.on !== false) { note(`${where}: blackout ${shown(a.on)} is now ${a.on === 'true' ? 'on' : 'off'}`); a.on = a.on === 'true'; }
  return true;
}
// Only the objects of a list (a null, a number or a word where an entry goes is left out); not a
// list at all: an empty one.
function objects(v: unknown, what: string, note: Note): Obj[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) { note(`${what}: not a list, left empty`); return []; }
  const out = v.filter(isObj);
  if (out.length < v.length) note(`${what}: ${plural(v.length - out.length, 'empty or broken entry', 'empty or broken entries')} left out`);
  return out;
}
// ...and of those, the ones with an id of their own (what everything else refers to them by; a
// second one with the same id would be a different thing under the same name). `named`: a name to
// show (the id, when it has none).
function withIds(v: unknown, what: string, note: Note, named = true): Obj[] {
  const all = objects(v, what, note), seen = new Set<string>();
  const out = all.filter((o) => typeof o.id === 'string' && o.id !== '' && !seen.has(o.id) && !!seen.add(o.id));
  if (out.length < all.length) note(`${what}: ${plural(all.length - out.length, 'entry', 'entries')} without an id of its own left out`);
  if (named) for (const o of out) if (typeof o.name !== 'string') o.name = o.id;
  return out;
}

function mendSettings(st: Obj, note: Note) {
  fixNum(st, 'bpm', 20, 300, 'The show\'s tempo', note, 120);
  if (st.stage !== undefined) {
    if (!isObj(st.stage)) delete st.stage;
    else { if (st.stage.image !== undefined && typeof st.stage.image !== 'string') delete st.stage.image; fixNum(st.stage, 'opacity', 0, 1, 'The stage picture', note); }
  }
  if (st.stage3d !== undefined && !isObj(st.stage3d)) delete st.stage3d;
  if (isObj(st.stage3d) && st.stage3d.views !== undefined) {
    const v3 = (a: unknown) => Array.isArray(a) && a.length === 3 && a.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e4);
    const all = Array.isArray(st.stage3d.views) ? st.stage3d.views : [];
    const good = all.filter((v: any) => isObj(v) && typeof v.name === 'string' && v.name.trim() && v3(v.p) && v3(v.t)).slice(0, 40).map((v: any) => ({ name: String(v.name).slice(0, 60), p: v.p, t: v.t }));
    if (good.length < all.length || !Array.isArray(st.stage3d.views)) note(`${Math.max(1, all.length - good.length)} of the saved camera views couldn't be read, left out`);
    if (good.length) st.stage3d.views = good; else delete st.stage3d.views;
  }
  // the 3D stage's room: one it knows, or the big stage (a room from a newer version: that one)
  if (isObj(st.stage3d) && st.stage3d.room !== undefined && !['hall', 'pub', 'club', 'party', 'truss', 'custom', 'cinema', 'bar', 'theatre', 'church', 'ballroom'].includes(st.stage3d.room as string)
    && !keepNewer(st.stage3d.room, `the 3D room "${String(st.stage3d.room)}" shows as the big stage here`)) delete st.stage3d.room;
  // your own stage's size: numbers in metres, brought into range (geometry.ts stageSize); not an
  // object: none (8 x 5 m)
  if (isObj(st.stage3d) && st.stage3d.size !== undefined) {
    const z = st.stage3d.size;
    if (!isObj(z)) delete st.stage3d.size;
    else {
      const num = (k: string, lo: number, hi: number, d: number) => { const v = z[k]; z[k] = typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
      num('w', 2, 40, 8); num('d', 1.5, 25, 5); num('trussY', 2.5, 15, 5); num('trusses', 0, 4, 2); z.trusses = Math.round(z.trusses as number);
      if (typeof z.riser !== 'boolean') z.riser = true;
    }
  }
  // your own truss and towers: the pieces that can be read (unique ids), at most 200
  if (isObj(st.stage3d) && st.stage3d.rig !== undefined) {
    const all = Array.isArray(st.stage3d.rig) ? st.stage3d.rig : [], seen = new Set<string>();
    const good = all.map(mendPiece).filter((r): r is RigPiece => !!r && !seen.has(r.id) && !!seen.add(r.id)).slice(0, 200);
    if (good.length < all.length || !Array.isArray(st.stage3d.rig)) note(`${Math.max(1, all.length - good.length)} of the 3D stage's truss pieces couldn't be read, left out`);
    if (good.length) st.stage3d.rig = good; else delete st.stage3d.rig;
  }
  // (the ids handed out so far: whole numbers per kind, or none)
  if (isObj(st.stage3d) && st.stage3d.rigSeq !== undefined) { const q = mendSeq(st.stage3d.rigSeq); if (q) st.stage3d.rigSeq = q; else delete st.stage3d.rigSeq; }
  if (isObj(st.stage3d) && st.stage3d.act !== undefined && !['band', 'dj', 'none'].includes(st.stage3d.act as string)
    && !keepNewer(st.stage3d.act, `who's on the 3D stage, "${String(st.stage3d.act)}", shows as the band here`)) delete st.stage3d.act;
  // the band's name: words, at most 60 characters, or none (their picture)
  if (st.bandName !== undefined) { if (typeof st.bandName === 'string' && st.bandName.trim()) st.bandName = st.bandName.trim().slice(0, 60); else delete st.bandName; }
  for (const k of ['lockPin', 'lockPage']) if (st[k] !== undefined && typeof st[k] !== 'string') delete st[k];
  // what the phones get (R41-7): only what means something, nothing at all is as before
  if (st.phones !== undefined) { const r = mendRules(st.phones); if (r) st.phones = r; else delete st.phones; }
  // who to call (1.9.0, the install handover): words, at most 500 characters, or none
  if (st.contact !== undefined) { if (typeof st.contact === 'string' && st.contact.trim()) st.contact = st.contact.trim().slice(0, 500); else delete st.contact; }
  if (st.lockTouch !== undefined && st.lockTouch !== true) delete st.lockTouch;
  if (st.quiet !== undefined && st.quiet !== true) delete st.quiet;
  // the PIN kept as its hash (model/pin.ts): a show from before that kept the digits gets it now
  if (typeof st.lockPin === 'string') { if (!st.lockPin.trim()) delete st.lockPin; else if (!isPinHash(st.lockPin)) st.lockPin = pinHash(st.lockPin); }
  // a timetable written by hand: the entries that can run (one bad line mustn't stop the clock)
  // (a row's second and its Count down, 1.25.0: a bad one is dropped, not the row)
  if (Array.isArray(st.schedule)) for (const e of st.schedule) if (e && typeof e === 'object') {
    if (e.sec !== undefined && !(Number.isInteger(e.sec) && e.sec >= 0 && e.sec <= 59)) delete e.sec;
    if (e.sec === 0) delete e.sec;
    if (e.count !== undefined && e.count !== true) delete e.count;
  }
  if (st.schedule !== undefined) st.schedule = Array.isArray(st.schedule) ? st.schedule.filter(validEntry) : [];
  // (a night's row, 1.18.0: only true; anything else is the calendar days, as before)
  if (Array.isArray(st.schedule)) for (const e of st.schedule) if (e.night !== undefined && e.night !== true) delete e.night;
  // (a list's master set by a timetable entry: a level, else full: a word there went in as NaN and
  // the list went dark, as cue actions are mended too)
  if (st.schedule) st.schedule = st.schedule.filter((e: { do?: unknown }) => !isObj(e.do) || mendAction(e.do as Obj, 'The timetable', note));
  // your own 3D venue: numbers that are numbers, or it goes
  const vm = st.stage3d?.model;
  if (vm && !(typeof vm.name === 'string' && typeof vm.store === 'string' && ['scale', 'x', 'y', 'z', 'yaw'].every((k) => Number.isFinite((vm as unknown as Record<string, number>)[k])))) delete st.stage3d!.model;
  if (st.scheduleOff !== undefined && typeof st.scheduleOff !== 'boolean') delete st.scheduleOff;
  if (st.schedulePause !== undefined && !Number.isFinite(st.schedulePause)) delete st.schedulePause;
  if (st.stageMoves !== undefined && typeof st.stageMoves !== 'boolean') delete st.stageMoves;
  // the stage's marks: each with a name and a place, or left out
  if (st.marks !== undefined) {
    const ok = (m: any) => m && typeof m.id === 'string' && typeof m.name === 'string' && m.p && ['x', 'y', 'z'].every((k) => Number.isFinite(m.p[k]));
    const list = Array.isArray(st.marks) ? st.marks : [];
    const good = list.filter(ok).map((m: any) => ({ id: m.id, name: m.name, p: { x: m.p.x, y: m.p.y, z: m.p.z } }));
    if (good.length < list.length || !Array.isArray(st.marks)) note(`${(Array.isArray(st.marks) ? list.length : 1) - good.length} of the stage's marks couldn't be read, left out`);
    if (good.length) st.marks = good; else delete st.marks;
  }
  if (st.recordChanges !== undefined && typeof st.recordChanges !== 'boolean') delete st.recordChanges;
  if (st.moveAim !== undefined && st.moveAim !== 'with') delete st.moveAim;
  if (st.progFade !== undefined && !(typeof st.progFade === 'number' && st.progFade > 0 && st.progFade <= 10)) delete st.progFade;
  // (the back time, 1.12.0: seconds from 0 to 60, or 'cue'; anything else, the default 1 s)
  if (st.backTime !== undefined && !(st.backTime === 'cue' || (typeof st.backTime === 'number' && st.backTime >= 0 && st.backTime <= 60))) delete st.backTime;
  if (st.strobeMax !== undefined && !(typeof st.strobeMax === 'number' && st.strobeMax >= 0 && st.strobeMax <= 1)) delete st.strobeMax;
  // (a fog limit: seconds in a window of a minute to an hour; anything else, the default)
  if (st.fogDuty !== undefined && !(isObj(st.fogDuty) && typeof st.fogDuty.on === 'number' && st.fogDuty.on >= 0 && st.fogDuty.on <= 600 && typeof st.fogDuty.per === 'number' && st.fogDuty.per >= 60 && st.fogDuty.per <= 3600)) delete st.fogDuty;
  // a class handout's lock (1.26.0, R63-3): a broken one goes, a good one holds the show's own limits to it
  mendHandout(st as Show['settings']);
  // (the hazers' level and limit, 1.11.0: a number out of range goes, the default takes its place)
  if (st.haze !== undefined) {
    if (!isObj(st.haze)) delete st.haze;
    else {
      if (st.haze.level !== undefined && !(typeof st.haze.level === 'number' && st.haze.level >= 0 && st.haze.level <= 1)) delete st.haze.level;
      if (st.haze.max !== undefined && !(typeof st.haze.max === 'number' && st.haze.max >= 0.05 && st.haze.max <= 1)) delete st.haze.max;
      if (!Object.keys(st.haze).length) delete st.haze;
    }
  }
  if (st.autopilot !== undefined && st.autopilot !== true) delete st.autopilot;
  // the parts list's own prices (model/bom.ts): ids it knows (a part's key, a light type's
  // "type:<id>", a crew row), each a rent and/or a buy price in EUR from 0 to a million, own: true
  // (you have it), a quantity of its own (0 to 100000; the crew's rows only that); the rest goes
  // (said once). Its days (1-365) and crew rate (0-1000 an hour).
  if (st.bomPrices !== undefined) {
    const src = isObj(st.bomPrices) ? st.bomPrices : {}, good: Record<string, BomOwn> = {};
    const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e6;
    const okQ = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1e5;
    let bad = isObj(st.bomPrices) ? 0 : 1;
    for (const [k, v] of Object.entries(src).slice(0, 300)) {
      const crew = k.startsWith('crew.');
      const p: BomOwn = isObj(v) ? { ...(!crew && ok(v.rent) ? { rent: v.rent } : {}), ...(!crew && ok(v.buy) ? { buy: v.buy } : {}), ...(!crew && v.own === true ? { own: true as const } : {}), ...(okQ(v.qty) ? { qty: Math.round(v.qty * 10) / 10 } : {}) } : {};
      if (rowIdOk(k) && Object.keys(p).length) good[k] = p; else bad++;
    }
    if (bad) note(`${bad} of the parts list's own prices couldn't be read, left out`);
    if (Object.keys(good).length) st.bomPrices = good; else delete st.bomPrices;
  }
  if (st.bom !== undefined) {
    const b = isObj(st.bom) ? st.bom : {}, out: { days?: number; rate?: number; buy?: true } = {};
    if (typeof b.days === 'number' && Number.isFinite(b.days)) out.days = Math.max(1, Math.min(365, Math.round(b.days)));
    if (typeof b.rate === 'number' && Number.isFinite(b.rate)) out.rate = Math.max(0, Math.min(1000, b.rate));
    if (b.buy === true) out.buy = true;
    if (Object.keys(out).length) st.bom = out; else delete st.bom;
  }
  // the console's faders on MIDI controls: what they move and which control, each readable
  if (st.consoleMidi !== undefined) {
    const ok = (b: any) => b && typeof b.to === 'string' && /^(grand|(list|group|light):.+)$/s.test(b.to) && b.midi && (b.midi.kind === 'cc' || b.midi.kind === 'note')
      && Number.isInteger(b.midi.ch) && b.midi.ch >= 1 && b.midi.ch <= 16 && Number.isInteger(b.midi.num) && b.midi.num >= 0 && b.midi.num <= 127;
    const list = Array.isArray(st.consoleMidi) ? st.consoleMidi : [];
    // (one control moves one fader: of two for the same control or the same fader, the later stays)
    const good: { to: string; midi: { kind: string; ch: number; num: number; dev?: string } }[] = [];
    for (const b of list.filter(ok)) {
      const m = { kind: b.midi.kind, ch: b.midi.ch, num: b.midi.num, ...(typeof b.midi.dev === 'string' && b.midi.dev ? { dev: b.midi.dev } : {}) };
      for (let i = good.length - 1; i >= 0; i--) if (good[i].to === b.to || (good[i].midi.kind === m.kind && good[i].midi.ch === m.ch && good[i].midi.num === m.num && (good[i] as { midi: { dev?: string } }).midi.dev === m.dev)) good.splice(i, 1);
      good.push({ to: b.to, midi: m });
    }
    const unread = list.length - list.filter(ok).length;
    if (unread > 0 || !Array.isArray(st.consoleMidi)) note(`${Math.max(1, unread)} of the console's MIDI controls couldn't be read, left out`);
    if (good.length) st.consoleMidi = good; else delete st.consoleMidi;
  }
  if (st.place !== undefined) { const p = st.place; if (!p || !(Math.abs(p.lat) <= 90) || !(Math.abs(p.lon) <= 180)) delete st.place; }
}

// the timeline: well-formed or gone; items that aren't, dropped. Its tempo and length bounded (the
// ruler draws a line per beat or bar: a tempo of 0 or less never ends)
// (the same for every song of a set list: the timeline is the song that's up, the others sit in
// setlist.before and setlist.after)
function mendTimeline(s: Obj, note: Note) {
  // (the lists a song's levels can be for: the file's, read before the lists are mended)
  const lists = new Set((Array.isArray(s.cueLists) ? s.cueLists : []).map((l: unknown) => (isObj(l) ? l.id : undefined)).filter((id): id is string => typeof id === 'string'));
  if (s.timeline !== undefined && !mendSong(s.timeline, 'The timeline', note, lists)) { delete s.timeline; note('The timeline couldn\'t be read and was left out'); }
  mendSetlist(s, note, lists);
}
// one song; false: it can't be used at all
function mendSong(tl: unknown, where: string, note: Note, lists: ReadonlySet<string>): boolean {
  if (isObj(tl)) fixNum(tl, 'duration', 0, 86400, where, note);
  if (!validTimeline(tl)) return false;
  // the time before and after the song (things before the show's start can't be played: left out)
  fixNum(tl as Obj, 'lead', 0, AROUND_MAX, where, note);
  fixNum(tl as Obj, 'tail', 0, AROUND_MAX, where, note);
  const seen = new Set<string>(), n = tl.items.length, from = -(tl.lead ?? 0);
  tl.items = tl.items.filter((i) => validItem(i) && i.at >= from && !seen.has(i.id) && !!seen.add(i.id) && (!isObj(i.do) || mendAction(i.do as unknown as Obj, where, note)));
  for (const i of tl.items) if (i.do.do === 'master') fixNum(i.do as unknown as Obj, 'level', 0, 1, where, note, 1);
  if (tl.items.length < n) note(`${where}: ${plural(n - tl.items.length, 'thing', 'things')} on it that couldn't be read left out`);
  if (tl.crowd !== undefined) {
    const k = Array.isArray(tl.crowd) ? tl.crowd.length : 0, c = cleanCrowd(tl.crowd, from);
    if ((c?.length ?? 0) < k) note(`${where}: ${plural(k - (c?.length ?? 0), 'crowd moment', 'crowd moments')} that couldn't be read left out`);
    if (c) tl.crowd = c; else delete tl.crowd;
  }
  if (tl.levels !== undefined) { const l = cleanLevels(tl.levels, lists); if (l) tl.levels = l; else delete tl.levels; }
  fixNum(tl as Obj, 'bpm', 20, 300, where, note);
  fixNum(tl as Obj, 'offset', -60, 86400, where, note);
  if (tl.name !== undefined) { if (typeof tl.name !== 'string') delete tl.name; else if (tl.name.length > 80) tl.name = tl.name.slice(0, 80); }
  if (tl.sections !== undefined) { const c = cleanSections(tl.sections); if (c?.length) tl.sections = c; else delete tl.sections; }
  if (tl.demo !== undefined && typeof tl.demo !== 'boolean' && typeof tl.demo !== 'string') delete tl.demo;
  if (tl.skip !== undefined && tl.skip !== true) delete tl.skip;              // (not tonight: true or not there)
  if (tl.id !== undefined && (typeof tl.id !== 'string' || !tl.id)) delete tl.id;
  if (tl.tc !== undefined && !tcOk(tl.tc)) { delete tl.tc; note(`${where}: its timecode start couldn't be read, left out`); }
  const a = tl.audio as Obj | undefined;
  if (a !== undefined) {
    if (!isObj(a)) { delete tl.audio; return true; }
    if (typeof a.name !== 'string') a.name = '';
    fixNum(a, 'duration', 0, 86400, 'The song', note, tl.duration);
    for (const k of ['store', 'catalog', 'credit']) if (a[k] !== undefined && typeof a[k] !== 'string') delete a[k];
  }
  return true;
}
// a timecode start (R40-4): "HH:MM:SS:FF", read at 30 fps at most (the frames are the rig's)
const tcOk = (v: unknown) => typeof v === 'string' && parseTc(v, 30) !== undefined;
// The rest of the set: the songs that can be used, in order; without a timeline, one of them is up.
// The look between songs names a cue; the count-in is 0 to 2 bars.
function mendSetlist(s: Obj, note: Note, lists: ReadonlySet<string>) {
  const sl = s.setlist;
  if (sl === undefined) return;
  if (!isObj(sl)) { delete s.setlist; note('The set list couldn\'t be read and was left out'); return; }
  const songs = (k: 'before' | 'after', first: number) => {
    if (sl[k] !== undefined && !Array.isArray(sl[k])) note(`The set list: its songs ${k} the one that's up couldn't be read`);
    const all: unknown[] = Array.isArray(sl[k]) ? sl[k] : [];
    // (said by its name, or its place in the set as the file has it)
    const ok = all.filter((t, i) => mendSong(t, isObj(t) && typeof t.name === 'string' && t.name.trim() ? `The song "${t.name.trim().slice(0, 40)}"` : `The set list, song ${first + i}`, note, lists));
    if (ok.length < all.length) note(`The set list: ${plural(all.length - ok.length, 'song', 'songs')} that couldn't be read left out`);
    return ok;
  };
  sl.before = songs('before', 1);
  sl.after = songs('after', sl.before.length + 2);
  if (s.timeline === undefined) { const t = sl.after.shift() ?? sl.before.pop(); if (t) s.timeline = t; }
  if (sl.between !== undefined && !(isObj(sl.between) && typeof sl.between.list === 'string' && typeof sl.between.cue === 'string')) delete sl.between;
  fixNum(sl, 'countIn', 0, 2, 'The set list', note, undefined, true);
  if (sl.tc !== undefined && !tcOk(sl.tc)) { delete sl.tc; note('The set list: its timecode start couldn\'t be read, left out'); }
  // saved set orders: a name and song ids each (ids no song has stay: that song may come back)
  if (sl.orders !== undefined) {
    const all: unknown[] = Array.isArray(sl.orders) ? sl.orders : [];
    const ok = all.filter((o): o is Obj => isObj(o) && typeof o.name === 'string' && !!o.name.trim() && Array.isArray(o.songs)).map((o) => ({ name: o.name, songs: (o.songs as unknown[]).filter((x): x is string => typeof x === 'string') }));
    if (ok.length < all.length || !Array.isArray(sl.orders)) note(`The set list: ${plural(Math.max(1, all.length - ok.length), 'saved order', 'saved orders')} that couldn't be read left out`);
    if (ok.length) sl.orders = ok; else delete sl.orders;
  }
  // (two songs with the same id: the later one gets none, its order entries go to the first)
  const seen = new Set<string>();
  for (const t of [...sl.before, ...(isObj(s.timeline) ? [s.timeline] : []), ...sl.after] as Obj[]) if (typeof t.id === 'string') { if (seen.has(t.id)) delete t.id; else seen.add(t.id); }
}

function mendType(t: Obj, note: Note) {
  const where = `Fixture type "${t.model ?? t.id}"`;
  for (const k of ['manufacturer', 'model']) if (typeof t[k] !== 'string') t[k] = k === 'model' ? t.id : '';
  t.modes = objects(t.modes, `${where}, modes`, note);
  t.modes.forEach((m: Obj, i: number) => { if (typeof m.name !== 'string') m.name = `Mode ${i + 1}`; });
  // (a light has at most a universe of channels; more only as pixels, whole ones on each universe
  // (model/pixelLayout.ts spansOf), and never past MAX_MODE_CHANNELS: a 3000-channel dimmer mode was
  // taken, R34-12)
  t.modes = t.modes.filter((m: Obj) => {
    const n = Array.isArray(m.channels) ? m.channels.length : 0;
    const cells = n > 512 && (m.channels as unknown[]).some((c) => isObj(c) && typeof c.cell === 'number');
    if (n <= 512 || (cells && n <= MAX_MODE_CHANNELS)) return true;
    note(`${where}: mode "${m.name}" has ${n} channels, ${cells ? `more than the ${MAX_MODE_CHANNELS} a pixel light can have` : 'more than one universe (512) and no pixels to split it by'}: left out`);
    return false;
  });
  // a laser (1.10.0): `true` or nothing, and every mode of the type, since one of its modes says so
  // (a laser in another mode is still a laser)
  const laser = t.modes.some((m: Obj) => m.laser === true);
  t.modes.forEach((m: Obj) => { if (laser) m.laser = true; else delete m.laser; });
  // a pyro node (1.17.0): its protocol's name on the mode, or nothing (an unknown one is no node: its
  // channels then are plain channels, never written by the pyro protocol)
  t.modes.forEach((m: Obj) => { if (m.pyro !== undefined && m.pyro !== PYRO_PROTOCOL) { note(`${where}: mode "${m.name}": pyro protocol ${shown(m.pyro)} isn't known, left out`); delete m.pyro; } });
  t.modes.forEach((m: Obj) => {
    m.channels = objects(m.channels, `${where}, mode "${m.name}"`, note);
    for (const c of m.channels) {
      if (typeof c.attr !== 'string') c.attr = 'raw';
      if (typeof c.name !== 'string') c.name = '';
      if (c.fine !== undefined && typeof c.fine !== 'boolean') delete c.fine;
      fixNum(c, 'default', 0, 255, where, note, undefined, true);
      // which pixel: one of this mode's channels at most (a huge one would make endless pixels)
      fixNum(c, 'cell', 0, Math.max(0, m.channels.length - 1), where, note, undefined, true);
      if (c.span !== undefined && !(Array.isArray(c.span) && c.span.length === 2 && c.span.every((x: unknown) => typeof x === 'number' && x >= 0 && x <= 255))) {
        delete c.span; note(`${where}: a channel's span couldn't be read, it uses the whole channel`);
      }
      if (c.ranges !== undefined) {
        const rs = objects(c.ranges, `${where}, channel "${c.name}"`, note);
        for (const r of rs) {
          fixNum(r, 'from', 0, 255, where, note); fixNum(r, 'to', 0, 255, where, note);
          if (typeof r.label !== 'string') r.label = '';
          if (r.color !== undefined && typeof r.color !== 'string') delete r.color;
        }
        c.ranges = rs.filter((r) => r.from !== undefined && r.to !== undefined);
      }
    }
    // (a default that would fog the room, strobe or fire a machine with nothing asking: off, said, R34-1)
    const machine = m.laser === true || m.channels.some((c: Obj) => isGated(c.attr)), off = new Set<string>();
    for (const c of m.channels) {
      const safe = safeDefault(c as never, machine);
      if (safe === (c.default ?? 0)) continue;
      off.add(SAFE_WHAT[c.attr] ?? c.attr);
      if (safe) c.default = safe; else delete c.default;
    }
    if (off.size) note(`${where}: its ${[...off].join(' and ')} channel${off.size > 1 ? 's' : ''} had a default that would ${off.has('fog') || off.has('haze') ? 'fog the room' : 'put it on'} with nothing asking; ${off.size > 1 ? 'they sit' : 'it sits'} at off now (a look, a button or an effect still sets ${off.size > 1 ? 'them' : 'it'})`);
    // (after its channels: a cell written "3", or one brought into range, counts as it ends up)
    if (m.layout !== undefined) {
      // (its shape has to fit its pixels; without one it's still a strip)
      const cells = m.channels.reduce((n: number, c: Obj) => Math.max(n, typeof c.cell === 'number' ? c.cell + 1 : 0), 0);
      const shape = cleanLayout(m.layout, cells);
      if (shape) m.layout = shape;
      else { delete m.layout; note(`${where}: its ring or matrix layout doesn't fit its ${cells} pixels, it runs as a strip`); }
    }
  });
  if (t.physical !== undefined) {
    if (!isObj(t.physical)) delete t.physical;
    else {
      for (const k of ['panDeg', 'tiltDeg', 'rollDeg']) fixNum(t.physical, k, 1, 1080, where, note);
      fixNum(t.physical, 'travel', 0.1, 100, where, note); fixNum(t.physical, 'hoistSpeed', 0.01, 10, where, note);
      if (t.physical.beamDeg !== undefined) { const b = beamDegOf(t.physical.beamDeg); if (b) t.physical.beamDeg = b; else { note(`${where}: beam angle ${shown(t.physical.beamDeg)} can't be right, left out`); delete t.physical.beamDeg; } }
      if (t.physical.dims !== undefined) { const d = dimsOf(t.physical.dims); if (d) t.physical.dims = d; else { note(`${where}: size ${shown(t.physical.dims)} can't be right, left out`); delete t.physical.dims; } }
    }
  }
}

// The most channels one light's mode may have: 32 universes, a 4096-pixel matrix of RGBW
export const MAX_MODE_CHANNELS = 16384;

// One fixture type on its own, from anywhere that isn't a show file: My fixtures as this browser
// keeps them, a backup's, an MVR's own types, an imported or downloaded fixture file (R34-3). Mended
// as a show's types are (the safe defaults too), plus: an id of its own, and at least one mode with
// channels. What can't be used: undefined, with a note (a broken one stopped Add fixtures for good).
export function mendFixtureType(x: unknown, notes: string[]): FixtureType | undefined {
  const note = noteTo(notes);
  if (!isObj(x) || typeof x.id !== 'string' || !x.id) { note('A fixture type without an id of its own couldn\'t be read: left out'); return undefined; }
  let t: Obj;
  try { t = JSON.parse(JSON.stringify(x)); } catch { note(`Fixture type "${String(x.model ?? x.id)}" couldn't be read: left out`); return undefined; }
  if (t.source !== undefined && typeof t.source !== 'string') delete t.source;
  mendType(t, note);
  const empty = t.modes.filter((m: Obj) => !m.channels.length).length;
  t.modes = t.modes.filter((m: Obj) => m.channels.length);
  if (!t.modes.length) { note(`Fixture type "${t.model}" has no mode with channels in it: left out`); return undefined; }
  if (empty) note(`Fixture type "${t.model}": ${plural(empty, 'mode', 'modes')} without channels left out`);
  return t as FixtureType;
}
// The same for a list of them (each one's own: a broken one doesn't take the rest with it)
export function mendFixtureTypes(xs: unknown, notes: string[]): FixtureType[] {
  if (!Array.isArray(xs)) { if (xs !== undefined) noteTo(notes)('The fixture types couldn\'t be read (not a list): left out'); return []; }
  return xs.flatMap((x) => { const t = mendFixtureType(x, notes); return t ? [t] : []; });
}

// A fixture is left out when it can't say where it is: a universe (0..32767) and an address
// (1..512) that are whole numbers. "0" (text) is 0; as text it would get a universe of its own.
function mendFixture(f: Obj, note: Note): boolean {
  const where = `Fixture "${f.name}"`;
  if (typeof f.typeId !== 'string') { note(`${where}: no fixture type, left out`); return false; }
  if (f.universe === undefined) { f.universe = 0; note(`${where}: no universe, now 0`); }
  if (f.absent !== undefined && f.absent !== true) delete f.absent;      // (only true means not here tonight)
  // (the paperwork: words, trimmed and capped; a number is taken as its text, anything else dropped)
  for (const k of PAPER_FIELDS) {
    const v = f[k];
    if (v === undefined) continue;
    const t = typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
    if (t) f[k] = t.slice(0, PAPER_MAX[k]); else delete f[k];
  }
  for (const [k, lo, hi] of [['universe', 0, 32767], ['address', 1, 512]] as const) {
    const v = f[k], n = Math.round(numIn(v, -Infinity, Infinity));
    // (kept, with its part in every look: on the nearest address it could have, not here tonight until it gets a real one)
    if (!(n >= lo && n <= hi)) { f[k] = Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo; f.absent = true; note(`${where}: ${k} ${shown(v)} can't be right. It's kept, not here tonight: give it its address (Name, address, mode) and right-click, Here again`); continue; }
    if (n !== v) { f[k] = n; note(`${where}: ${k} ${shown(v)} is now ${n}`); }
  }
  if (typeof f.mode !== 'string') f.mode = 'default';
  fixNum(f, 'x', 0, 1, where, note, 0.5); fixNum(f, 'y', 0, 1, where, note, 0.5);
  for (const k of ['invertPan', 'invertTilt', 'swapPanTilt', 'panReversed', 'tiltReversed']) if (f[k] !== undefined && typeof f[k] !== 'boolean') delete f[k];
  // its own pan / tilt range (degrees): a number a head can have, or gone (the type's, or 540 / 270)
  for (const k of ['panDeg', 'tiltDeg']) if (f[k] !== undefined && !(typeof f[k] === 'number' && f[k] >= 1 && f[k] <= 1080)) { note(`${where}: ${k} ${shown(f[k])} can't be right, left out`); delete f[k]; }
  if (f.beamDeg !== undefined) { const b = beamDegOf(f.beamDeg, true); if (b) f.beamDeg = b; else { note(`${where}: beam angle ${shown(f.beamDeg)} can't be right, left out`); delete f.beamDeg; } }
  if (f.bright !== undefined) { const b = cleanBright(f.bright); if (b) f.bright = b; else delete f.bright; }
  if (f.dims !== undefined) { const d = dimsOf(f.dims); if (d) f.dims = d; else { note(`${where}: size ${shown(f.dims)} can't be right, left out`); delete f.dims; } }
  // (a winch's soft limits: two parts of its travel, the top one first; anything else isn't kept, and
  // the winch has its whole travel)
  if (f.hoistLimits !== undefined) {
    const h = f.hoistLimits;
    if (Array.isArray(h) && h.length === 2 && h.every((x: unknown) => typeof x === 'number' && x >= 0 && x <= 1)) f.hoistLimits = [Math.min(h[0], h[1]), Math.max(h[0], h[1])];
    else { note(`${where}: winch limits ${shown(h)} can't be right, left out`); delete f.hoistLimits; }
  }
  // the 3D place and turn: well-formed or gone (a hand-edited file mustn't break the 3D stage)
  const ok = (o: unknown, k: string[]) => !!o && typeof o === 'object' && k.every((x) => Number.isFinite((o as Record<string, number>)[x]));
  if (f.p3 !== undefined && !ok(f.p3, ['x', 'y', 'z'])) delete f.p3;
  if (f.rot !== undefined && !ok(f.rot, ['yaw', 'pitch', 'roll'])) delete f.rot;
  for (const k of ['panOffset', 'tiltOffset'] as const) if (f[k] !== undefined && !Number.isFinite(f[k])) delete f[k];
  // lined up on the marks: what was measured, or none of it
  if (f.lined !== undefined) { const l = linedOf(f.lined); if (l) f.lined = l; else delete f.lined; }
  // its own ring or matrix layout: well-formed or gone (whether it fits the type's pixels is
  // checked where it's used: one that doesn't is ignored, the type's counts)
  if (f.layout !== undefined) { const l = cleanLayout(f.layout); if (l) f.layout = l; else { delete f.layout; note(`${where}: its own LED layout can't be used, it has its type's`); } }
  // the other way round: true or nothing
  if (f.reversed !== undefined && f.reversed !== true) delete f.reversed;
  // pixels a universe: a whole number of them that fits, or as many as fit
  if (f.pxPerUni !== undefined && !(Number.isInteger(f.pxPerUni) && f.pxPerUni >= 1 && f.pxPerUni <= 512)) { note(`${where}: ${String(f.pxPerUni)} pixels a universe can't be right, as many as fit`); delete f.pxPerUni; }
  // how its LEDs light, set by hand: in range or gone (the box's or the usual then)
  if (f.led !== undefined) { const c = cleanCurve(f.led); if (c) f.led = c; else delete f.led; }
  // the real light it is (RDM): a well-formed UID or none
  if (f.uid !== undefined) { if (typeof f.uid === 'string' && /^[0-9A-Fa-f]{4}:[0-9A-Fa-f]{8}$/.test(f.uid)) f.uid = f.uid.toUpperCase(); else delete f.uid; }
  return true;
}

// how a light hangs at a venue (Venue patch `h`): the fields a fixture has for it, each well-formed or left out
function hangOf(x: unknown): Obj | undefined {
  if (!isObj(x)) return undefined;
  const h: Obj = {}, ok = (o: unknown, k: string[]) => !!o && typeof o === 'object' && k.every((y) => Number.isFinite((o as Record<string, number>)[y]));
  for (const k of ['x', 'y']) if (typeof x[k] === 'number' && x[k] >= 0 && x[k] <= 1) h[k] = x[k];
  if (ok(x.p3, ['x', 'y', 'z'])) h.p3 = { x: x.p3.x, y: x.p3.y, z: x.p3.z };
  if (ok(x.rot, ['yaw', 'pitch', 'roll'])) h.rot = { yaw: x.rot.yaw, pitch: x.rot.pitch, roll: x.rot.roll };
  for (const k of ['invertPan', 'invertTilt', 'swapPanTilt', 'panReversed', 'tiltReversed']) if (x[k] === true) h[k] = true;
  for (const k of ['panOffset', 'tiltOffset']) if (Number.isFinite(x[k])) h[k] = x[k];
  if (x.lined !== undefined) { const l = linedOf(x.lined); if (l) h.lined = l; }
  return h;
}

// a head's marks (model/lineUp.ts): the place it started from and what its motors got on each mark
function linedOf(x: unknown): Obj | undefined {
  const hung = (h: unknown) => { const o = h as Obj; return isObj(h) && ['x', 'y', 'z'].every((k) => Number.isFinite((o.p as Record<string, number>)?.[k])) && ['yaw', 'pitch', 'roll'].every((k) => Number.isFinite((o.rot as Record<string, number>)?.[k])); };
  if (!isObj(x) || !hung(x.base) || !isObj(x.seen)) return undefined;
  const two = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isFinite(n) && n >= 0 && n <= 1080);
  const seen: Record<string, { pan: number; tilt: number }> = {}, part = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;
  for (const [id, v] of Object.entries(x.seen)) if (isObj(v) && part(v.pan) && part(v.tilt)) seen[id] = { pan: v.pan, tilt: v.tilt };
  if (!Object.keys(seen).length) return undefined;
  return { base: x.base, ...(hung(x.at) ? { at: x.at } : {}), seen, ...(x.sure === true ? { sure: true } : {}), ...(x.rev === true ? { rev: true } : {}),
    ...(isObj(x.range) && two(x.range.was) && two(x.range.now) ? { range: x.range } : {}) };
}

// a light's size: w, h, d in metres, each from 2 cm to 100 m (one that isn't: left out); none: no size
function dimsOf(x: unknown): { w?: number; h?: number; d?: number } | undefined {
  if (!isObj(x)) return undefined;
  const out: { w?: number; h?: number; d?: number } = {};
  for (const k of ['w', 'h', 'd'] as const) { const v = (x as Record<string, unknown>)[k]; if (typeof v === 'number' && v >= 0.02 && v <= 100) out[k] = v; }
  return Object.keys(out).length ? out : undefined;
}
// a beam's opening angle, narrowest and widest: two numbers from half a degree to 180, the narrow one first
// (`asIs`: a light's own, at zoom 0 % and 100 %: the order says which way its zoom runs)
function beamDegOf(x: unknown, asIs = false): [number, number] | undefined {
  if (!Array.isArray(x) || x.length !== 2 || !x.every((v) => typeof v === 'number' && v >= 0.5 && v <= 180)) return undefined;
  return asIs ? [x[0], x[1]] : [Math.min(x[0], x[1]), Math.max(x[0], x[1])];
}
// Values (a cue's, a preset's): levels in 0..1, colours with r, g, b in 0..1, raw channels 0..255,
// or a preset reference. What isn't is left out (the light keeps what it had). Counts the changes.
const NUM_SET = new Set<string>(NUM_ATTRS);
// (a wheel running round goes either way: -1..1)
const SIGNED_ATTRS = new Set(['goboScroll', 'gobo2Scroll']);
function mendValues(v: Obj, bad: { n: number }) {
  // (a level a hair outside its range, from rounding, is put right without counting as a change)
  const off = (was: unknown, now: number) => !(typeof was === 'number' && Math.abs(was - now) < 1e-6);
  for (const [k, x] of Object.entries(v)) {
    if (k === 'color') {
      if (isRef(x) || isColor(x)) continue;
      const [c] = cleanColors([x]);
      if (c) v.color = c; else delete v.color;
      if (!c || off(x.r, c.r) || off(x.g, c.g) || off(x.b, c.b)) bad.n++;
    } else if (k === 'raw') {
      if (!isObj(x)) { delete v.raw; bad.n++; continue; }
      for (const [ch, d] of Object.entries(x)) {
        const n = numIn(d, 0, 255);
        if (n === d) continue;
        if (Number.isFinite(n)) x[ch] = Math.round(n); else delete x[ch];
        if (off(d, n)) bad.n++;
      }
    } else if (k === 'cells') {
      // single cells by number (0, 1, 2 ...: "01" is no cell number), each mended like a light's
      // values; what a cell doesn't use yet is kept (a newer app may)
      if (!isObj(x)) { delete v.cells; bad.n++; continue; }
      for (const [ci, c] of Object.entries(x)) {
        if (!/^(0|[1-9]\d*)$/.test(ci) || +ci >= MAX_PIXELS || !isObj(c)) { delete x[ci]; bad.n++; continue; }
        // (a cell has no cells or channels of its own)
        if ('cells' in c) { delete c.cells; bad.n++; }
        if ('raw' in c) { delete c.raw; bad.n++; }
        mendValues(c, bad);
        if (!Object.keys(c).length) delete x[ci];
      }
      if (!Object.keys(x).length) delete v.cells;
    } else if (NUM_SET.has(k) && !isRef(x)) {
      const n = numIn(x, SIGNED_ATTRS.has(k) ? -1 : 0, 1);
      if (n === x) continue;
      if (Number.isFinite(n)) v[k] = n; else delete v[k];
      if (off(x, n)) bad.n++;
    }
  }
}
// the values of each fixture (by id) in a cue or a preset's perFixture
function mendByFixture(o: unknown, bad: { n: number }): Obj {
  if (!isObj(o)) { bad.n++; return {}; }
  for (const [fid, v] of Object.entries(o)) { if (isObj(v)) mendValues(v, bad); else { delete o[fid]; bad.n++; } }
  return o;
}

function mendPreset(p: Obj, note: Note) {
  const bad = { n: 0 };
  if (typeof p.kind !== 'string') p.kind = 'color';
  if (!isObj(p.values)) { p.values = {}; bad.n++; } else mendValues(p.values, bad);
  if (p.perFixture !== undefined) p.perFixture = mendByFixture(p.perFixture, bad);
  if (p.mark !== undefined && typeof p.mark !== 'string') delete p.mark;
  if (bad.n) note(`Preset "${p.name}": ${plural(bad.n, 'value', 'values')} that couldn't be used left out or brought into range`);
}

const PRIOS = ['low', 'normal', 'high'], RESTARTS = ['first', 'resume'];
function mendList(l: Obj, note: Note) {
  const where = `Cue list "${l.name}"`, bad = { n: 0 };
  if (typeof l.end !== 'string') l.end = 'stop';
  if (l.priority !== undefined && !PRIOS.includes(l.priority) && !keepNewer(l.priority, `list "${l.name}": priority "${String(l.priority)}" plays as normal here`)) delete l.priority;
  if (l.restart !== undefined && !RESTARTS.includes(l.restart) && !keepNewer(l.restart, `list "${l.name}": restart "${String(l.restart)}" starts from its first cue here`)) delete l.restart;
  fixNum(l, 'releaseTime', 0, 3600, where, note);
  fixNum(l, 'bpm', 20, 300, where, note);
  if (l.play !== undefined && typeof l.play !== 'boolean') delete l.play;
  if (l.markMoves !== undefined && typeof l.markMoves !== 'boolean') delete l.markMoves;
  if (l.solo !== undefined && l.solo !== true) delete l.solo;
  fixNum(l, 'markDelay', 0, 60, where, note);
  if (l.record !== undefined && l.record !== 'changes' && l.record !== 'looks') delete l.record;
  if (l.color !== undefined && typeof l.color !== 'string') delete l.color;
  l.cues = withIds(l.cues, `${where}, cues`, note);
  for (const c of l.cues) mendCue(c, `${where}, cue "${c.name}"`, note, bad);
  if (bad.n) note(`${where}: ${plural(bad.n, 'value', 'values')} that couldn't be used left out or brought into range`);
}
// One cue, as a show file has it or as it's pasted (any tab or app can write the clipboard)
function mendCue(c: Obj, cw: string, note: Note, bad: { n: number }) {
  c.values = mendByFixture(c.values ?? {}, bad);
  fixNum(c, 'fade', 0, 3600, cw, note, 0);
  fixNum(c, 'fadeOut', 0, 3600, cw, note); fixNum(c, 'delay', 0, 3600, cw, note);
  fixNum(c, 'fadeBeats', 0, 256, cw, note);
  if (c.energy !== undefined && c.energy !== 'calm' && c.energy !== 'medium' && c.energy !== 'big') delete c.energy;
  // (fades of its own for colour, position, beam: each a number of seconds, or not there)
  if (c.times !== undefined) {
    if (!isObj(c.times)) { delete c.times; note(`${cw}: its colour / position / beam times couldn't be read, it uses its fade`); }
    else { for (const k of ['color', 'position', 'beam']) fixNum(c.times, k, 0, 3600, cw, note); if (!Object.keys(c.times).length) delete c.times; }
  }
  // (a fanned delay, 1.24.0: seconds, and a group by id; none or 0: not there)
  if (c.spread !== undefined) {
    if (!isObj(c.spread)) delete c.spread;
    else {
      fixNum(c.spread, 'delay', 0, 600, cw, note);
      if (c.spread.group !== undefined && typeof c.spread.group !== 'string') delete c.spread.group;
      if (!(c.spread.delay > 0)) delete c.spread;
    }
  }
  c.advance = mendAdvance(c.advance, cw, note);
  if (c.effects !== undefined) { if (Array.isArray(c.effects)) c.effects = strings(c.effects); else delete c.effects; }
  if (c.actions !== undefined) {
    // (a pyro shot is never a cue's action: it's the cue's own `pyro`, below)
    c.actions = objects(c.actions, `${cw}, actions`, note).filter((a) => typeof a.do === 'string' && a.do !== 'pyro' && mendAction(a, cw, note));
  }
  // pyro (1.17.0): the jacks it fires, real ones, each once; none: not there
  if (c.pyro !== undefined) {
    const s = cleanShots(c.pyro), n = Array.isArray(c.pyro) ? c.pyro.length : 1;
    if (s.length < n) note(`${cw}: ${plural(n - s.length, 'pyro jack', 'pyro jacks')} that can't be one left out`);
    if (s.length) c.pyro = s; else delete c.pyro;
  }
  if (c.num !== undefined && !Number.isFinite(c.num)) delete c.num;
  if (c.note !== undefined && typeof c.note !== 'string') delete c.note;
  // (a scene that starts here: a name, trimmed and not too long; anything else is no scene)
  if (c.scene !== undefined) { const t = typeof c.scene === 'string' ? c.scene.trim().slice(0, 80) : ''; if (t) c.scene = t; else delete c.scene; }
  // (a block, 1.13.0: true or nothing; the script page: a short text, "12", "34a")
  if (c.block !== undefined && c.block !== true) delete c.block;
  if (c.page !== undefined) { const t = typeof c.page === 'string' || typeof c.page === 'number' ? String(c.page).trim().slice(0, 20) : ''; if (t) c.page = t; else delete c.page; }
}
// A cue from the clipboard, mended like one from a file (a cue without its `advance` threw on every
// frame while it was on stage): undefined when it's no cue at all
export function mendPastedCue(x: unknown): Cue | undefined {
  if (!isObj(x)) return undefined;
  const c = JSON.parse(JSON.stringify(x)) as Obj;
  if (typeof c.name !== 'string') c.name = 'Cue';
  mendCue(c, `The pasted cue "${c.name}"`, () => {}, { n: 0 });
  return c as unknown as Cue;
}
// what comes after a cue: a wait, a follow or a count of beats needs its time (else: on GO)
function mendAdvance(a: unknown, where: string, note: Note): Obj {
  if (!isObj(a) || typeof a.mode !== 'string') { if (a !== undefined) note(`${where}: what comes next couldn't be read, it waits for GO`); return { mode: 'manual' }; }
  const k = a.mode === 'wait' || a.mode === 'follow' ? 'time' : a.mode === 'beats' ? 'beats' : undefined;
  if (!k) return a;
  const n = numIn(a[k], 0, k === 'time' ? 86400 : 10000);
  if (Number.isFinite(n)) { if (n !== a[k]) { note(`${where}: ${k} ${shown(a[k])} is now ${n}`); a[k] = n; } return a; }
  note(`${where}: ${k} ${shown(a[k])} isn't a usable number, it waits for GO`);
  return { mode: 'manual' };
}

// An effect: its knobs in range (FORMAT.md), its palette only colours. A knob that isn't a number
// is left out, so the effect's own default plays.
function mendEffect(e: Obj, note: Note): boolean {
  const where = `Effect "${e.name}"`;
  if (typeof e.kind !== 'string') { note(`${where}: no kind of effect, left out`); return false; }
  if (e.group !== undefined && typeof e.group !== 'string') delete e.group;
  if (e.fixtures !== undefined) { if (Array.isArray(e.fixtures)) e.fixtures = strings(e.fixtures); else { delete e.fixtures; note(`${where}: its lights couldn't be read`); } }
  // (cells: whole numbers from 0; what isn't one is left out, none left: the whole lights)
  if (e.cells !== undefined) {
    const ok = Array.isArray(e.cells) ? e.cells.filter((x: unknown) => Number.isInteger(x) && (x as number) >= 0 && (x as number) < MAX_PIXELS) : [];
    if (!Array.isArray(e.cells) || ok.length !== e.cells.length) note(`${where}: cells that couldn't be read left out`);
    if (ok.length) e.cells = ok; else delete e.cells;
  }
  if (!isObj(e.params)) { if (e.params !== undefined) note(`${where}: its settings couldn't be read, it plays its defaults`); e.params = {}; }
  const p = e.params;
  for (const [k, r] of Object.entries(KNOBS)) fixNum(p, k, r.lo, r.hi, where, note, undefined, k === 'blocks');
  if (p.colors !== undefined) {
    const cs = cleanColors(p.colors);
    if (!cs.length) { delete p.colors; note(`${where}: its colours couldn't be read, it plays its own`); }
    else if (cs.length !== p.colors.length || cs.some((c, i) => c !== p.colors[i])) { p.colors = cs; note(`${where}: colours that couldn't be read left out`); }
  }
  return true;
}

function mendPage(pg: Obj, note: Note) {
  const where = `Live page "${pg.name}"`;
  if (pg.locked !== undefined && typeof pg.locked !== 'boolean') delete pg.locked;
  pg.widgets = withIds(pg.widgets, `${where}, buttons`, note, false).filter((w) => typeof w.type === 'string');
  // a song button does one of three things; one that says something else is left out
  const songs = pg.widgets.length;
  pg.widgets = pg.widgets.filter((w: Obj) => w.type !== 'song' || ['play', 'next', 'part', 'hold'].includes(w.do) || keepNewer(w.do, `${where}: the song button "${String(w.label ?? w.do)}" ("${String(w.do)}") does nothing here`));
  if (pg.widgets.length < songs) note(`${where}: ${plural(songs - pg.widgets.length, 'song button', 'song buttons')} that couldn't be read left out`);
  for (const w of pg.widgets) {
    const ww = `${where}, button "${w.label ?? w.id}"`;
    for (const k of ['label', 'color', 'key']) if (w[k] !== undefined && typeof w[k] !== 'string') delete w[k];
    if (w.size !== undefined && w.size !== 1 && w.size !== 2) delete w.size;
    if (w.hold !== undefined && w.hold !== true) delete w.hold;
    if (w.whileLocked !== undefined && (w.whileLocked !== true || w.type !== 'fader')) delete w.whileLocked;
    // (FX speed at any speed, 1.18.0: only on an FX speed fader)
    if (w.free !== undefined && (w.free !== true || w.type !== 'fader' || w.target !== 'fxSpeed')) delete w.free;
    const m = w.midi;
    if (m !== undefined && isObj(m) && m.dev !== undefined && typeof m.dev !== 'string') delete m.dev;
    if (m !== undefined && !(isObj(m) && (m.kind === 'note' || m.kind === 'cc' || m.kind === 'pc') && Number.isInteger(m.ch) && m.ch >= 1 && m.ch <= 16 && Number.isInteger(m.num) && m.num >= 0 && m.num <= 127)) delete w.midi;
    if (w.type === 'fog') {
      // a fog button always stops by itself: without a usable maximum it gets one
      if (!(numIn(w.max, 1, 60) >= 1)) { w.max = 10; note(`${ww}: no usable time limit, now 10 s`); }
      w.fixtures = strings(w.fixtures);
      fixNum(w, 'level', 0, 1, ww, note, 1); fixNum(w, 'burst', 0, 60, ww, note, 3); fixNum(w, 'max', 1, 60, ww, note, 10);
    } else if (w.type === 'group') {
      fixNum(w, 'level', 0, 1, ww, note, 1); fixNum(w, 'strobe', 0, 1, ww, note);
      if (w.white !== undefined && typeof w.white !== 'boolean') delete w.white;
    } else if (w.type === 'special') fixNum(w, 'seconds', 0.5, 60, ww, note);
  }
}
