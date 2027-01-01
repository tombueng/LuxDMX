// The one place the app's small settings in the browser's storage (localStorage) are read, written
// and brought up to date. Each is kept as {"v": version, "data": value}; a value from before versions
// (a plain string or JSON) counts as version 0. Reading an older one runs its steps, one version at a
// time, and writes it back in the newest form at once; one that can't be read (or whose step fails)
// is put aside under `<key>.unreadable`, never thrown away, and the default is used. A value from a
// newer app is left as it is. At the start migrateKept() does this for every entry, so nothing reads
// an old form later. STORAGE.md has the rules and the list.

import type { KeptUndo } from '../app/history';

type Step = (old: unknown) => unknown;
export interface Kept<T> {
  readonly key: string;
  readonly version: number;
  get(): T;
  set(value: T): boolean;
  remove(): void;
}
type Where = 'local' | 'session';       // (session: this tab's, kept over its reloads only)
interface Entry { version: number; steps: Record<number, Step>; fallback: unknown; ok: (v: unknown) => boolean; where: Where }

// every entry, by key (a family: by its prefix, e.g. one per box)
const entries = new Map<string, Entry>();
const families = new Map<string, Entry>();

const store = (where: Where = 'local'): Storage | null => {
  try { return where === 'session' ? (typeof sessionStorage === 'undefined' ? null : sessionStorage) : typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
};
const isWrapped = (j: unknown): j is { v: number; data: unknown } =>
  !!j && typeof j === 'object' && !Array.isArray(j) && Number.isInteger((j as { v?: unknown }).v) && 'data' in j && Object.keys(j).length === 2;

// what's stored under a key, as {version, data}; null when nothing is
function readRaw(key: string, where: Where): { v: number; data: unknown; raw: string } | null {
  const s = store(where);
  let raw: string | null = null;
  try { raw = s?.getItem(key) ?? null; } catch { return null; }
  if (raw === null) return null;
  let j: unknown;
  try { j = JSON.parse(raw); } catch { return { v: 0, data: raw, raw }; }     // (a plain string from before)
  return isWrapped(j) ? { v: j.v, data: j.data, raw } : { v: 0, data: j, raw };
}
// (false: the browser didn't keep it, its storage full or blocked)
function write(key: string, e: Entry, data: unknown): boolean {
  try { const s = store(e.where); s?.setItem(key, JSON.stringify({ v: e.version, data })); return !!s; } catch { return false; }
}
function aside(key: string, e: Entry, raw: string) {
  // (once: a value read again and again isn't written aside again and again)
  try { const s = store(e.where); if (s && s.getItem(`${key}.unreadable`) !== raw) s.setItem(`${key}.unreadable`, raw); } catch { /* full: at least it isn't overwritten */ }
}

// the value under a key, brought up to date (and written back) when it was older
function read(key: string, e: Entry): unknown {
  const r = readRaw(key, e.where);
  if (!r) return e.fallback;
  // (one of this version that isn't a good value: put aside too, before the next set overwrites it)
  if (r.v === e.version) { if (e.ok(r.data)) return r.data; aside(key, e, r.raw); return e.fallback; }
  if (r.v > e.version) return e.fallback;                                    // (a newer app's: left alone)
  let data = r.data;
  try { for (let k = r.v + 1; k <= e.version; k++) data = e.steps[k] ? e.steps[k](data) : data; }
  catch { aside(key, e, r.raw); return e.fallback; }
  if (!e.ok(data)) { aside(key, e, r.raw); return e.fallback; }
  write(key, e, data);
  return data;
}
function handle<T>(key: string, e: Entry): Kept<T> {
  return {
    key, version: e.version,
    get: () => read(key, e) as T,
    set: (value: T) => write(key, e, value),
    remove: () => { try { store(e.where)?.removeItem(key); } catch { /* blocked */ } },
  };
}

// One setting: its key, its version, its default, its steps (to version n from n - 1), and what a
// good value looks like (a value that isn't one is put aside, the default used)
export function kept<T>(key: string, version: number, fallback: T, steps: Record<number, Step> = {}, ok: (v: unknown) => boolean = () => true, where: Where = 'local'): Kept<T> {
  const e: Entry = { version, steps, fallback, ok, where };
  entries.set(`${where}:${key}`, e);
  return handle<T>(key, e);
}
// A family of settings, one per something (a box, a show): `of(name)` is the one for `name`
export function keptFamily<T>(prefix: string, version: number, fallback: T, steps: Record<number, Step> = {}, ok: (v: unknown) => boolean = () => true, where: Where = 'local') {
  const e: Entry = { version, steps, fallback, ok, where };
  families.set(`${where}:${prefix}`, e);
  // (members: the names that have a value now)
  const members = () => { const st = store(where); try { return st ? Array.from({ length: st.length }, (_, i) => st.key(i) ?? '').filter((k) => k.startsWith(prefix) && k.length > prefix.length && !k.endsWith('.unreadable')).map((k) => k.slice(prefix.length)) : []; } catch { return []; } };
  return { prefix, of: (name: string) => handle<T>(prefix + name, e), members };
}

// Everything kept, brought up to date: run once at the start, before anything reads
export function migrateKept() {
  for (const [id, e] of entries) read(id.slice(id.indexOf(':') + 1), e);
  for (const where of ['local', 'session'] as const) {
    const s = store(where);
    let keys: string[] = [];
    try { keys = s ? Array.from({ length: s.length }, (_, i) => s.key(i) ?? '') : []; } catch { continue; }
    for (const k of keys) {
      if (k.endsWith('.unreadable') || entries.has(`${where}:${k}`)) continue;
      for (const [id, e] of families) { const prefix = id.slice(id.indexOf(':') + 1); if (e.where === where && k.startsWith(prefix) && k.length > prefix.length) { read(k, e); break; } }
    }
  }
}

// the common checks
export const isBool = (v: unknown) => typeof v === 'boolean';
export const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
export const isStr = (v: unknown) => typeof v === 'string';
export const oneOf = (...xs: unknown[]) => (v: unknown) => xs.includes(v);
// a step for a value from before versions that was stored as text: "1"/"0", "true"/"false", a number
export const boolFromText: Step = (o) => o === true || o === 1 || o === '1' || o === 'true';
export const numFromText = (fallback: number): Step => (o) => { const n = typeof o === 'number' ? o : Number(o); return Number.isFinite(n) ? n : fallback; };

// ---- Everything the app keeps in the browser's storage, in one list (STORAGE.md). All at version
// 1: what was kept before versions (version 0: "1"/"0", "off", a number as text, plain JSON) comes
// along by step 1. A change of form later: version 2, a step 2, and this step 1 left as it is.

const isObj = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
const clamp = (lo: number, hi: number, d: number) => (o: unknown) => { const n = Number(numFromText(d)(o)); return Math.max(lo, Math.min(hi, n)); };
// (a switch kept as "off" or "0" when off, nothing when on)
const onUnless = (off: string) => (o: unknown) => o !== off && o !== 0 && o !== false;

// the 3D stage
export const GLOW_3D = kept('luxdmx.seq.glow3', 1, 0.3, { 1: clamp(0, 0.8, 0.3) }, isNum);
export const HAZE_3D = kept('luxdmx.seq.haze', 1, 0.45, { 1: clamp(0, 1.5, 0.45) }, isNum);
export const AMBIENT_3D = kept('luxdmx.seq.ambient2', 1, 0.6, { 1: clamp(0, 1, 0.6) }, isNum);
export const SPILL_3D = kept('luxdmx.seq.spill', 1, 0.45, { 1: clamp(0, 1, 0.45) }, isNum);
export const SCREENS_LIVE = kept('luxdmx.seq.screensLive', 1, true, { 1: onUnless('0') }, isBool);
export const VIDEO_SIZE = kept<string>('luxdmx.seq.video3d', 1, '1080p', {}, isStr);
// (2: the old 4K, 30 s that every 3D stage stored as it opened goes to the new 1080p, 10 s; a size
// or length somebody picked stays)
export const RENDER_OPTS = kept<Record<string, unknown>>('luxdmx.seq.render3d', 2, {}, {
  2: (o) => (isObj(o) && (o as Record<string, unknown>).size === '4k' && (o as Record<string, unknown>).seconds === 30 ? { ...(o as object), size: '1080p', seconds: 10 } : o),
}, isObj);
export const SEL_PANEL_OPEN = kept('luxdmx.seq.sel3d', 1, true, { 1: (o) => o !== 'folded' }, isBool);
export const CAM_3D = kept<Record<string, unknown> | null>('luxdmx.seq.cam3d', 1, null, {}, (v) => v === null || isObj(v), 'session');
// the views
export const STAGE_3D = kept('luxdmx.seq.stage3d', 1, false, { 1: boolFromText }, isBool);
// What's on stage in words shown under the stage (R36-7; for a screen reader it's there either way)
export const STAGE_WORDS = kept('luxdmx.seq.stagewords', 1, false, { 1: boolFromText }, isBool);
export const HINTS = kept('luxdmx.seq.hints', 1, true, { 1: onUnless('0') }, isBool);
export const ZOOM = kept('luxdmx.seq.zoom', 1, 1, { 1: clamp(0.7, 1.6, 1) }, isNum);
// The screen dimmed for a dark booth (style.css html.dim), this browser's: the booth laptop keeps it
export const DIM = kept('luxdmx.seq.dim', 1, false, {}, isBool);
// bright for the sun (R32-7): this browser's, like Dim; the two never at once
export const SUN = kept('luxdmx.seq.sun', 1, false, {}, isBool);
export const PANEL_SIZES = kept<Record<string, number>>('luxdmx.seq.panels', 1, {}, {}, isObj);
// Shows last left on the Live page (this browser): they open there again on the next visit, a month
// later the volunteer finds the buttons, not the patch
export const LEFT_IN_LIVE = kept<string[]>('luxdmx.seq.leftinlive', 1, [], {}, (v) => Array.isArray(v) && v.every((x) => typeof x === 'string'));
export const LIVE_VIEW = kept<{ stage?: boolean; stagePhone?: boolean; tile?: number }>('luxdmx.seq.liveview', 1, {}, {}, isObj);
// a MIDI controller's pads light up with what's on (off until asked for: it sends notes back)
export const GL_SAID = kept('luxdmx.seq.gl', 1, '', {}, (v): v is '' | 'fast' | 'slow' => v === '' || v === 'fast' || v === 'slow');   // 3D drawn fast or not, said outright (the tests; whoever knows better); '' looks
// What the 3D stage measured here (R52-2, perf/gpu.ts frameTook): 'slow' starts new shows in 2D,
// 'fast' in 3D; '' not measured yet (the chip's name decides). A hint, never a lock.
export const GL_SEEN = kept('luxdmx.seq.glseen', 1, '', {}, (v): v is '' | 'fast' | 'slow' => v === '' || v === 'fast' || v === 'slow');
// The person switched the stage to 3D themselves (the 3D button, Show it in 3D): the demo opens in 3D
// for them even where draws3dFast() says no (R52-1). Pressing 2D takes it back.
export const STAGE_3D_MINE = kept('luxdmx.seq.stage3dmine', 1, false, {}, isBool);
export const MIC_SENS = kept('luxdmx.seq.micSens', 1, 'normal', {}, (v): v is 'low' | 'normal' | 'high' => v === 'low' || v === 'normal' || v === 'high');   // how easily a beat is heard (a quiet room high, a loud club low)
export const MIC_INPUT = kept('luxdmx.seq.micInput', 1, '', {}, (v): v is string => typeof v === 'string');   // the sound input the music is heard from ('' the browser's own)
export const MIDI_CLOCK = kept('luxdmx.seq.midiClock', 1, false, {}, isBool);   // the tempo follows a MIDI clock (DAW, drum machine)
// a Program Change picks song N of the set (R40-3): -1 off, 0 on any channel, 1..16 only on that channel
// which input's MIDI clock is followed (its name; '': the first that sends, R41-1)
export const MIDI_CLOCK_DEV = kept<string>('luxdmx.seq.midiClockDev', 1, '', {}, isStr);
// Lights earlier by this many ms (R41-6): the beat heard by ♪, a followed MIDI clock and MIDI
// timecode put this far ahead, for what the sound and the light each take to reach the room (the
// interface's buffer, the DMX line, the fixture). 0 to 300; 0 (the default) as before.
export const LIGHTS_EARLY = kept('luxdmx.seq.lightsEarly', 1, 0, {}, (v: unknown) => isNum(v) && (v as number) >= 0 && (v as number) <= 300);
export const MIDI_PC_SONG = kept('luxdmx.seq.midiPcSong', 1, -1, {}, (v) => Number.isInteger(v) && (v as number) >= -1 && (v as number) <= 16);
// the song follows MIDI timecode (MTC) from the playback rig (R40-4)
export const MIDI_TC = kept('luxdmx.seq.midiTc', 1, false, {}, isBool);
export const PAD_LIGHTS = kept('luxdmx.seq.padLights', 1, false, {}, isBool);
// A take of Rec presses that isn't in the show yet (R49-7): which show, the song's place in its set,
// whether it ran on the app's clock (no song), how long it ran (song time it got to) and its presses
// (timeline items). Written about once a second while recording, gone once the take is in the show;
// a reload or a crash mid-take finds it and puts the presses on the song.
export interface KeptTake { show: string; song: number; free: boolean; to: number; items: unknown[] }
export const TAKE = kept<KeptTake | null>('luxdmx.seq.take', 1, null, {}, (v) => v === null || (!!v && typeof v === 'object' && typeof (v as KeptTake).show === 'string' && Number.isInteger((v as KeptTake).song) && Array.isArray((v as KeptTake).items)));
// a look pressed on Live goes at once (0), on the next beat (1) or on the next bar line (4) (R45-8)
export const LOOK_ON = kept<0 | 1 | 4>('luxdmx.seq.lookOn', 1, 0, {}, (v): v is 0 | 1 | 4 => v === 0 || v === 1 || v === 4);
export const CONSOLE_STAGE = kept<boolean | null>('luxdmx.seq.console.stage', 1, null, { 1: (o) => (o === null ? null : boolFromText(o)) }, (v) => v === null || isBool(v));
export const WELCOMED = kept<string>('luxdmx.seq.welcomed', 1, '', {}, isStr);
// what the app opens on (a visit, not a reload): the person's own show, and the demo until there is
// one ('mine'), always the demo show playing, an empty show, or whatever was open last
export const START_WITH = kept<'mine' | 'demo' | 'empty' | 'last'>('luxdmx.seq.startwith', 1, 'mine', {}, oneOf('mine', 'demo', 'empty', 'last'));
// the demo show it opened on, while nobody has changed it (it goes when the next one comes)
export const DEMO_SHOW = kept<string>('luxdmx.seq.demoshow', 1, '', {}, isStr);
// the short intro over the demo, seen
export const INTRO_SEEN = kept('luxdmx.seq.introseen', 1, false, {}, isBool);
// the other demos' songs offered once for offline (R37-2: asked, with their size, never fetched unasked)
export const SONGS_OFFERED = kept('luxdmx.seq.songsoffered', 1, false, {}, isBool);
// this tab has opened already (a reload opens what was open)
export const OPENED = kept('luxdmx.seq.opened', 1, false, {}, isBool, 'session');
export const WELCOME_DEMOS_HIDDEN = kept('luxdmx.seq.welcomeDemos', 1, false, { 1: (o) => o === 'hidden' }, isBool);
export const WELCOME_SONGS = kept<Record<string, string>>('luxdmx.seq.demoSongs', 1, {}, {}, isObj);
export const QUALITY = kept<0 | 1 | 2>('luxdmx.seq.quality', 1, 2, { 1: (o) => (Number(o) === 0 || Number(o) === 1 ? Number(o) : 2) }, oneOf(0, 1, 2));
// (These are my lights: the last answers, so closing it or wanting one PAR more isn't starting over)
export const MY_LIGHTS = kept<Record<string, unknown> | null>('luxdmx.seq.myLights', 1, null, {}, (v) => v === null || isObj(v));
// sound
export const VOLUME = kept('luxdmx.seq.volume', 1, 0.8, { 1: clamp(0, 1, 0.8) }, isNum);
export const SOUND_HERE = kept('luxdmx.seq.sound', 1, true, { 1: onUnless('off') }, isBool);
export const CROWD_VOLUME = kept('luxdmx.seq.crowdVol', 1, 0.8, { 1: clamp(0, 1, 0.8) }, isNum);
export const CROWD_ON = kept('luxdmx.seq.crowd', 1, true, { 1: onUnless('off') }, isBool);
// how much later the lights come than this device's sound (ms; below 0: earlier): a Bluetooth
// speaker plays the music 150-300 ms late, so every hit was early on stage (R33-5). This device's.
export const LIGHTS_LAG = kept('luxdmx.seq.lightsLag', 1, 0, {}, (v) => isNum(v) && Math.abs(v as number) <= 2000);
// Snap on the Timeline, per song (R33-7): by the song's key (its music's, or its name)
export const SNAPS = kept<Record<string, string>>('luxdmx.seq.snaps', 1, {}, {}, isObj);
// effects and add-ons
export const AUTHOR = kept<string>('luxdmx.seq.author', 1, '', {}, isStr);
export const ADDONS_IMPORTED = kept<unknown[]>('luxdmx.seq.addons.imported', 1, [], {}, Array.isArray);
export const ADDON_SOURCES = kept<string[]>('luxdmx.seq.addons.sources', 1, [], {}, (v) => Array.isArray(v) && v.every(isStr));
// the show and its playing (the show itself carries its formatVersion: model/format.ts)
export const CURRENT_SHOW = kept<string>('luxdmx.seq.current', 1, '', {}, isStr);
// the show this tab has open (R43-2): a reload or a crash restore opens it, whatever another tab
// opened since; CURRENT_SHOW is only what a new tab starts with
export const TAB_SHOW = kept<string>('luxdmx.seq.tabShow', 1, '', {}, isStr, 'session');
// what the browser said when asked to keep the shows for good (its persist()): asked
// once, null until then (store/keepStorage.ts)
export const STORAGE_KEPT = kept<boolean | null>('luxdmx.seq.persist', 1, null, {}, (v) => v === null || isBool(v));
// a show kept aside (R38-1, store/aside.ts): its quick copy when the store was full and another show
// opened, one per show id, gone when the store takes it again
export const SHOW_ASIDE = keptFamily<{ meta: Record<string, unknown>; text: string; at: string } | null>('luxdmx.seq.aside.', 1, null, {}, (v) => v === null || (isObj(v) && typeof (v as { text?: unknown }).text === 'string' && isObj((v as { meta?: unknown }).meta)));
// the shows (and their pinned versions' names) the store had when it was last listed (R38-2): a show
// that's gone from the store next time, without being deleted here, was cleared by the browser
export const SHOWS_HERE = kept<{ id: string; name: string; pinned?: string[] }[]>('luxdmx.seq.showsHere', 1, [], {}, (v) => Array.isArray(v) && v.every((x) => isObj(x) && typeof (x as { id?: unknown }).id === 'string'));
// ...what was found cleared, until it's acknowledged or a backup is opened (Shows says it)
export const LOST = kept<{ at: string; shows: string[]; pinned: string[]; open?: string } | null>('luxdmx.seq.lost', 1, null, {}, (v) => v === null || (isObj(v) && Array.isArray((v as { shows?: unknown }).shows)));
// when the app last asked the browser to keep the shows for good, and how many starts since (R38-7)
export const STORAGE_ASKED = kept<{ at: number; starts: number }>('luxdmx.seq.persistAsked', 1, { at: 0, starts: 0 }, {}, isObj);
// the browser may clear them, said once where it's seen (ui/KeepNote.svelte): "Got it" or a copy
// saved, and it isn't said again in this browser
export const KEEP_NOTE_SEEN = kept('luxdmx.seq.keepnote', 1, false, {}, isBool);
// the Home Screen app's first start said "your shows from Safari aren't here: open a backup" (R42-2)
export const HOMESCREEN_SAID = kept('luxdmx.seq.homescreensaid', 1, false, {}, isBool);
// when each show was last saved as a file (or in a backup), by show id: its card says when it
// changed since (ui/ShowManager.svelte)
export const FILE_SAVED = kept<Record<string, string>>('luxdmx.seq.filesaved', 1, {}, {}, isObj);
// Shows: how the list is sorted (R34-10)
export const SHOW_SORT = kept<'changed' | 'name' | 'client'>('luxdmx.seq.showsort', 1, 'changed', {}, oneOf('changed', 'name', 'client'));
// the backup nudge (ui/backupNudge.ts) put off until then (ms since 1970; 0: not put off)
export const BACKUP_NUDGE = kept('luxdmx.seq.backupnudge', 1, 0, {}, isNum);
// My looks (R34-9, model/lookLib.ts): looks kept for every show in this browser, each mended as it's read
export const MY_LOOKS = kept<unknown[]>('luxdmx.seq.mylooks', 1, [], {}, Array.isArray);
// ...and when the start last said it (it says it at most once a day)
export const BACKUP_NUDGE_SAID = kept('luxdmx.seq.backupnudgeSaid', 1, 0, {}, isNum);
export const HELD = kept<Record<string, { v: number; at: number }>>('luxdmx.seq.held', 1, {}, {}, isObj);
export const OUTPUT_LOCKED_LIVE = kept('luxdmx.seq.output', 1, false, { 1: (o) => o === 'live' }, isBool);
export const OUTPUT_TAB = kept<'live' | 'blind'>('luxdmx.seq.output', 1, 'blind', { 1: (o) => (o === 'live' ? 'live' : 'blind') }, oneOf('live', 'blind'), 'session');
export const WAS_ARMED = kept('luxdmx.seq.wasArmed', 1, false, { 1: boolFromText }, isBool, 'session');
// this tab handed the box over to another computer (R32-2): it sends nothing until it takes it back,
// over a reload too
// guest mode (R32-4, app/guest.svelte.ts): who the house show is, its pinned version, what a guest may
// do, the PIN's hash; null when there's no guest. This browser's (a power cut comes back in guest mode)
// (kind 'volunteer': the Sunday volunteer's play only, R38-9: no house version, nothing to put back; boss: who to ask for changes)
export interface GuestKept { house: string; houseName: string; version: string; label: string; rules: { record: boolean; patch: boolean; boxes: boolean; lists: boolean; safety: boolean }; pin?: string; lists: string[]; at: string; kind?: 'volunteer'; boss?: string }
const isGuest = (v: unknown) => v === null || (isObj(v) && typeof (v as GuestKept).house === 'string' && typeof (v as GuestKept).version === 'string' && isObj((v as GuestKept).rules) && Array.isArray((v as GuestKept).lists));
export const GUEST = kept<GuestKept | null>('luxdmx.seq.guest', 1, null, {}, isGuest);
// who's on today (R38-8): a name, and when somebody last touched the page; gone after 12 hours of nothing
export const WHO_ON = kept<{ name: string; at: number } | null>('luxdmx.seq.whoOn', 1, null, {}, (v) => v === null || (isObj(v) && typeof (v as { name?: unknown }).name === 'string' && isNum((v as { at?: unknown }).at)));
// ...and per show, who changed it when (the newest change of each name), for "changes since Normal Sunday, by Anna"
export const EDITED_BY = keptFamily<{ name: string; at: string }[]>('luxdmx.seq.editedBy.', 1, [], {}, (v) => Array.isArray(v) && v.every((x) => isObj(x) && typeof (x as { name?: unknown }).name === 'string' && typeof (x as { at?: unknown }).at === 'string'));
export const BOX_HANDED = kept('luxdmx.seq.handedOver', 1, false, {}, isBool, 'session');
// one box (one stage) handed over, blind or blacked out, the others going on (R43-4): box addresses
// per state, this tab's, kept over its reloads (a reload doesn't take a stage back from its guest)
export interface BoxScope { handed: string[]; blind: string[]; black: string[] }
const isStrs = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');
export const BOX_SCOPE = kept<BoxScope>('luxdmx.seq.boxScope', 1, { handed: [], blind: [], black: [] }, {}, (v) => isObj(v) && ['handed', 'blind', 'black'].every((k) => isStrs((v as Record<string, unknown>)[k])), 'session');
export const LIVING_ROOM = kept<boolean>('luxdmx.seq.livingroom', 1, false, {}, (v) => typeof v === 'boolean');
export const GENTLE_TRY = kept<boolean>('luxdmx.seq.gentletry', 1, true, {}, (v) => typeof v === 'boolean');
export const PLAYING_TAB = kept<Record<string, unknown> | null>('luxdmx.seq.playing', 1, null, {}, (v) => v === null || isObj(v), 'session');
export const LAST_PLAYED = keptFamily<Record<string, unknown> | null>('luxdmx.seq.lastplay.', 1, null, {}, (v) => v === null || isObj(v));
export const SCHEDULE_LOOKED = keptFamily('luxdmx.seq.sched.', 1, 0, { 1: numFromText(0) }, isNum);
export const UNDO_TAB = kept<KeptUndo | null>('luxdmx.seq.undo', 1, null, {}, (v) => v === null || isObj(v), 'session');
// boxes and phones
export const BOX_NAME = keptFamily<string>('luxdmx.seq.boxname.', 1, '', {}, isStr);
// which box an address was last time (R44-A: its boxId from the box page, the factory MAC; '' when it never said)
export const BOX_ID = keptFamily<string>('luxdmx.seq.boxid.', 1, '', {}, isStr);
export const BOX_INFO = keptFamily<Record<string, unknown> | null>('luxdmx.seq.box.', 1, null, {}, (v) => v === null || isObj(v), 'session');
export const REMOTE_CODE = kept<{ code: string; at: number } | null>('luxdmx.seq.remote.code', 1, null, {}, (v) => v === null || isObj(v));
export const REMOTE_KEEP = kept<{ code: string } | null>('luxdmx.seq.remote.keep', 1, null, {}, (v) => v === null || isObj(v));
export const REMOTE_TAB = kept<{ on: boolean; code: string; mine?: string[]; feel?: import('../remote/host.svelte').Feel } | null>('luxdmx.seq.remote', 1, null, {}, (v) => v === null || isObj(v), 'session');
// the app's updates
export const UPDATED_FROM = kept<string>('luxdmx.seq.updated', 1, '', {}, isStr, 'session');
// stay on this version: no update goes in by itself until it's let in again (a tour on one tested
// version, R27-11); this browser's
export const HOLD_UPDATES = kept<boolean>('luxdmx.seq.holdUpdates', 1, false, {}, isBool);
