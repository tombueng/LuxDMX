// App state: the show, the engine, undo, devices, and the 40 Hz output loop.
//
// Record stores the fixtures you touched (the programmer), each with its full current look.
// Fixtures you didn't touch stay out of the cue, so playing it leaves them alone: that's what
// lets a fog timer or a house-light list run next to the show without being recorded into it.
import { planToWorld, roomFor } from './stage3d/geometry';
import { reconcile } from './model/reconcile';
import { placeNew } from './model/place';
import { patchCsv, planPatch, readPatchCsv, type PlanItem } from './model/patchCsv';
import { typesFileText } from './store/typesFile';
import { installSheetHtml, type InstallSheet } from './export/installSheet';
import { widgetFace } from './ui/widgetFace';
import { fitLook as fitMyLook, lookFrom, looksFileText, mendLook, type MyLook } from './model/lookLib';
import { freezeGroupNumbers, nextGroupNumber } from './model/groupnum';
import { focusEntry, focusOf, hangOf, putFocus, putHang, putRoom, roomOf, sameHang } from './model/venueKeep';
import { positionsToPresets, type PositionPass } from './model/positionPresets';
import { DEFAULT_PRIO, setOutputs } from './output/wire';
import { cleanHost, hostProblem } from './model/host';
import { mendPastedCue, parseShow, serializeShow, FormatError, FORMAT_VERSION, type ShowHead } from './model/format';
import { capsOf, channelMap, withSpans, headCellsOf, isFogTimer, isLooks, isPlay, kindOf, lightName, modeOf, typeMap, type FixtureKind } from './model/library';
import { isWide, layoutOfLight, placesOfLight, spansOf } from './model/pixelLayout';
import { ledOfLight, ledShown, unservedPixels } from './app/leds';
import { clockSource, engineNow, moveEngineClock, restAfter } from './app/clock';
import { CELL_ATTRS, CELL_MOVES, type CellMove, type CellValues, type Channel, type Color, type NumAttr, type Cue, type CueList, type DesignerNote, type Effect, type Fixture, type Venue, type Group, type FixtureType, type PaperField, type Page, type Preset, type PresetRef, type PresetKind, type Resolved, type Show, type Values, type Widget } from './model/types';
import { calMarks, opticsOf, type PanTilt } from './model/fixtureSetup';
import { keepAims, keepFixedAims, keptNote, turnedNote, turnsToAim, type KeptAims } from './model/keepAim';
import type { Rig } from './model/lineUp';
import type { RigPiece } from './model/rigPieces';
import { EFFECT_MAP, hsv, paramsOf } from './engine/effects';
import { pictureOf } from './engine/custom';
import { momentSaid, Moments, sameBut, type Moment } from './app/moments';
import { autoNext, autoNextBy, autoEveryFor, bySize, sectionEnergy, type Energy } from './model/autoGo';
import { looksFor } from './content/lightSong';
import type { OneGuess, OneWhy } from './input/downbeat';
import { openFresh, openUnseen, type Unseen } from './app/unseen';
import type { EditResult } from './app/edit';
import { cueRisk, isGated, isHeld, isKinetic, isLaser, isMachine, listRisk } from './model/safety';
import { machines, plainFrom } from './ui/risk';
import { addStandardPresets } from './content/presets';
import { isMachineList } from './content/busking';
import { fromQxw, type QxwReport } from './import/qxw';
import { toQxw } from './export/qxw';
import { cueSheetCsv, cueSheetHtml } from './export/cuesheet';
import { handoverHtml, keysFor, looksOf, type Handover } from './export/handover';
import { patchSheetHtml } from './export/patchsheet';
import { hookupHtml, magicSheetHtml, type HookupBy } from './export/hookup';
import { pictureColors } from './content/pictureColors';
import { aimsOf, starterLooks } from './content/looks';
import { findFixture, findQlc } from './library/catalog';
import { mvrArchive } from './export/mvr';
import { toDxf } from './export/dxf';
import { fromMvrFile, mvrSaid, type MvrReport } from './import/mvr';
import { onMidi, onMidiClock, onMidiInputs } from './input/midi';
import { MidiClock } from './input/midiClock';
import { beatAt, bpmAt, playedItems, timeOfBeat } from './model/tempomap';
import { FogDuty } from './model/fogDuty';
import { HAZE_FAN, hazeLevelOf, hazeMaxOf } from './model/haze';
import { steadyPulse } from './input/tempo';
import { MidiIn } from './app/midi.svelte';
import { describeChange } from './model/diff';
import { cueNumber, fitNumbers, freezeNumbers, numbersFor, outOfOrder, renumber } from './model/cuenum';
import { cuesSaid, trackedValues } from './model/tracking';
import { rawCellMap, rawCells, rawType, rawTypes } from './model/raw';
import { BEAM_ATTRS, dropCellKeys, groupFlash, refsIn, splitCell, toHsv, trimCells } from './model/values';
import { current, passed, validEntry, whenSaid, type ScheduleEntry } from './model/schedule';
import { guessPlace, type Place } from './model/sun';
import { actionText } from './model/actions';
import { cctColor, fitLook, slotsOf, tintColor, whiteTemperature } from './engine/render';
import { MusicListener, type MusicState } from './input/audio';
import { readShow, writeShow, listMyTypes, saveMyType, deleteMyType, setOnBlocked, type ShowMeta } from './store/shows';
import { isBackup, makeBackup, readBackup, restoreShows, type Restored } from './store/backup';
import { ui } from './ui/ui.svelte';
import { newerText, sayCantOpen } from './ui/newerFile';
import { copyClip, readClip } from './store/clipboard';
import { bundle, isZip, keepBundled, remapStore, storedOf, unbundle, zipList } from './store/bundle';
import { FILE_LIMITS, tooBig } from './store/zipLimits';
import { mendFixtureType } from './model/mend';
import { History, hashText } from './app/history';
import { Versions, versionWhen, whySaid } from './app/versions.svelte';
import { readVersion } from './store/versions';
import { compareShows, type Comparison } from './model/compare';
import { NOTE_MAX, RUN_MAX, notesCsv, notesHtml, notesText } from './model/notes';
import { openPaper } from './export/paper';
import { MIDI_CLOCK, CURRENT_SHOW, FILE_SAVED, HELD, LEFT_IN_LIVE, LIVING_ROOM, LAST_PLAYED, OUTPUT_LOCKED_LIVE, OUTPUT_TAB, PLAYING_TAB, SCHEDULE_LOOKED, UNDO_TAB, WAS_ARMED, BOX_HANDED, DEMO_SHOW, MY_LOOKS } from './store/kept';
import { Senders } from './app/boxShare.svelte';
import { Guest } from './app/guest.svelte';
import { fitLosses } from './model/fitRig';
import { contentKey, getModel, getSong, isContentKey, putModel, putSong } from './store/audio';
import { moveCueRefs, prune, prunedText } from './model/prune';
import { cueLooks } from './engine/cuelook';
import { DEFAULT_MARK_DELAY } from './engine/markMoves';
import { cellLookAt, resolveValues } from './engine/resolve';
import { numberFixtures } from './model/numbers';
import { runCommand } from './app/command';
import { untrack } from 'svelte';
import { Engine, GENTLE_LEVEL, LIGHT, type Frame } from './engine/engine';
import { load } from './perf/load.svelte';
import { atmosAndMachines, machinesSafe, zeroedFrames } from './output/safe';
import { OutputThread } from './output/host.svelte';
import { longestFade, type PlayerStatus } from './engine/player';
import { Bridge, listen } from './output/bridge';
import { LINK, LinkOutput } from './output/link';
import { RemoteHost } from './remote/host.svelte';
import { TimelinePlayer } from './timeline/player.svelte';
import { missingText } from './timeline/missing';
import { songSpace, sweepSongs } from './store/songSweep';
import type { BurstAttr, TimelineAction, TimelineItem } from './model/timeline';
import { curvesAt, firstLook, nextPlayed, spanOf, keepSongUp, levelsAt, pickSong, songIndex, songName, songsOf, stateAt, burstSecs, burstsAt, isLightBurst } from './model/timeline';
import * as rec from './app/recording.svelte';
import { newId } from './app/ids';
import * as store from './app/persist.svelte';
import { KEY, KEY_ID, PRETTY_MAX, freshShow, textSum } from './app/persist.svelte';
import * as live from './app/livePages.svelte';
import { GROUP_FLASH_MAX, HOLD_MS, MAX_FOG } from './app/livePages.svelte';
export { HOLD_MS, MAX_FOG };
export { PRETTY_MAX };


// per mode name: old cell -> new cell (null: gone); cells not in it stay where they are
export type CellMaps = Record<string, Record<string, number | null>>;
// What the fixture editor changed in a type's modes, by the mode's name before: its new name, and where
// each of its channels went (null: deleted). Without it, modes and channels are matched by name.
// a light as it was before another type (app.swapType): its values per cue and preset as text, its own fields
type LightSnap = { slots: Map<string, string>; light: { name: string; panDeg?: number; tiltDeg?: number } };
type KeptSlot = NonNullable<Venue['kept']>[string][string];
export interface TypeEdits { names?: Record<string, string>; channels?: Record<string, Record<number, number | null>> }
const selKey = (ids: string[]) => [...ids].sort().join('\n');

const FPS = 40;
const UNDO_DEPTH = 1000;            // undo steps kept (patches: a step is what changed, app/history.ts)
const UNDO_BYTES = 30_000_000;      // and never more than this much text in the undo history
const UNDO_KEPT_BYTES = 1_500_000;  // what of it survives a reload of the tab (sessionStorage)
const UNDO_KEPT_STEPS = 300;
// ms: a reload, not a tab restored hours later (a few minutes: a tab that crashed after hours and was
// reloaded 90 s later came back with its cues but the song stopped at 0, review 16)
const RESUME_WITHIN = 10 * 60_000;
// Is this page a reload of its tab? (Not a new tab opened from another, nor a duplicated one: those
// get a copy of the tab's session storage, and must start afresh. Unknown: as a reload.)
function reloaded() {
  try { const nav = (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type; return !nav || nav === 'reload'; } catch { return true; }
}
// runs after the current task and the screen updates it caused (a message to ourselves)
const pingAfter = (() => {
  if (typeof MessageChannel === 'undefined') return (f: () => void) => setTimeout(f, 0);
  const ch = new MessageChannel(), todo: (() => void)[] = [];
  ch.port1.onmessage = () => todo.shift()?.();
  return (f: () => void) => { todo.push(f); ch.port2.postMessage(0); };
})();
// (said when a box connects while blind; gone the moment you go on stage)
const BLIND_TOAST = 'Connected. You are blind';
const TAKE_BACK_S = 3;            // taking the box back fades the master in from dark over this (R32-2)
const NO_OVER: Record<string, Record<string, number>> = {};
const NO_LEVELS: Record<string, number> = {};
const NO_GHOST: Record<string, Values> = {};
// where the winches were last sent armed (held there over a reload): { "fixture:hoist": { v: byte,
// at: ms } }, anything else isn't kept
function keptHeld(): Record<string, { v: number; at: number }> {
  return Object.fromEntries(Object.entries(HELD.get()).flatMap(([k, x]) => {
    const e = x as { v?: unknown; at?: unknown };
    return e && typeof e.v === 'number' && e.v >= 0 && e.v <= 255 ? [[k, { v: e.v, at: typeof e.at === 'number' ? e.at : 0 }]] : [];
  }));
}
const hasLocks = () => typeof navigator !== 'undefined' && !!(navigator as unknown as { locks?: LockManager }).locks?.request;
const COLD_WITHIN = 3 * 3600_000;   // ms: a tablet restarted during the evening, not the next morning (the box may have been off)
// Back and "As it was" (R36-2): seconds, unless the show sets its own `settings.backTime`
export const BACK_TIME = 1;
export const backTimeSaid = (b: number | 'cue' | undefined) => b === 'cue' ? "the cue's own fade" : `${b ?? BACK_TIME} s`;
const GO_GUARD_MS = 300;     // a second GO this soon on the same list is a double press (a beat at 200 BPM still gets through)
// the Drop's hit Auto GO fires on a drop ("by the energy", its hit ticked): a bar long, then let go
// (deleting this many cues at once asks first, review 28)
export const DELETE_ASKS = 5;
// seconds a look saved off stage into the cue on stage takes to fade in, when asked to (R30-2)
export const KEPT_FADE = 3;
const AUTO_DROP: Widget = { id: 'auto:drop', type: 'special', do: 'drop' };
// A fog timer's pause is at least this long, and at least as long as its burst (machines reheat).
export const fogPause = (minutes: number, seconds: number) => Math.max(minutes * 60 - seconds, 15, seconds);
// A box every show without one gets (local setups: VITE_DEFAULT_DEVICE in .env.local).
const DEFAULT_DEVICE = (import.meta.env.VITE_DEFAULT_DEVICE as string | undefined)?.trim() || '';

// (ids for new things: app/ids.ts, still here for the modules that import it from the app)
export { newId };

// The show that was open last time. IndexedDB is the real store (see init()); the copy in
// localStorage only gets the screen up straight away, and only when it belongs to the show that
// was open (it carries that show's id). One this version can't read (made by a newer version, or
// damaged) is left exactly where it is, and the app starts a new show next to it instead of
// saving over it.
let loadError = '';
let fromLocal = false;
function loadShow(): Show {
  let text: string | null = null;
  try {
    const cur = CURRENT_SHOW.get(), owner = localStorage.getItem(KEY_ID);
    if (!owner || owner === cur) text = localStorage.getItem(KEY);
  } catch { /* storage blocked */ }
  if (text) {
    try { const s = parseShow(text); fromLocal = true; if (!s.meta.id) s.meta.id = newId('show'); return s; } catch (e) {
      loadError = `The show that was open can't be opened by this version (${(e as Error).message}). It's still saved; this is a new show.`;
      try { localStorage.setItem(`${KEY}.unreadable`, text); } catch { /* keep going */ }
      CURRENT_SHOW.remove();
    }
  }
  return freshShow();
}
const storedId = () => (loadError ? null : CURRENT_SHOW.get() || null);

// May the page listen without asking (the microphone allowed before)? The autopilot switched on
// from a phone mustn't leave a microphone question on the laptop that nobody looks at.
async function micAllowed(): Promise<boolean> {
  try { return (await navigator.permissions?.query({ name: 'microphone' as PermissionName }))?.state === 'granted'; } catch { return false; }
}
class App {
  show = $state<Show>(rawTypes(loadShow()));
  showId = $state(storedId() ?? newId('s'));
  shows = $state<ShowMeta[]>([]);              // everything saved in this browser
  // the browser keeps the shows for good (true), may clear them one day (false), or can't say (null)
  storageKept = $state<boolean | null>(null);
  // when each show was last saved as a file or in a backup (its card says when it changed since)
  fileSaved = $state<Record<string, string>>(FILE_SAVED.get());
  saved = $state(true);                        // the open show is in the browser's storage
  view = $state<'program' | 'live' | 'timeline' | 'console'>('program');
  sideTab = $state<'fixtures' | 'groups' | 'presets' | 'effects'>('fixtures');
  cueSel = $state<string[]>([]);               // selected cues (in the current list)
  // What each fixture is (icon, how the stage draws it).
  kinds = $derived.by(() => {
    const k: Record<string, FixtureKind> = {};
    for (const f of this.show.fixtures) k[f.id] = kindOf(this.modes.get(f.id));
    return k;
  });
  // Every fixture type by id, and every fixture's mode by fixture id (rebuilt when they change).
  types = $derived(typeMap(this.show));
  modes = $derived(new Map(this.show.fixtures.map((f) => [f.id, modeOf(this.types.get(f.typeId), f.mode)])));
  // The selected lights. Any other selection, however it comes (a click, the lasso, Ctrl+A, the
  // list's arrows), drops the cells picked on the one before.
  #selected = $state<string[]>([]);
  get selected(): string[] { return this.#selected; }
  // (untracked: an effect that only sets the selection mustn't come to depend on it)
  set selected(ids: string[]) {
    untrack(() => {
      if (selKey(ids) !== selKey(this.#selected) && Object.keys(this.cellSel).length) this.cellSel = {};
      if (!this.#stepping && this.stepAll) this.stepAll = null;      // (a new selection: no longer stepping through the old one)
    });
    this.#selected = ids;
  }
  // Next / Prev, as on a desk: one light of the selection at a time (with Highlight on, each one
  // lights up in turn to focus it), All brings the whole selection back. With one light or none
  // selected, the next light by number in the patch.
  stepAll = $state<string[] | null>(null);
  #stepping = false;
  stepSel(d: 1 | -1) {
    const sel = this.selected, all = this.stepAll;
    let next: string;
    if (all && sel.length === 1 && all.includes(sel[0])) next = all[(all.indexOf(sel[0]) + d + all.length) % all.length];
    else if (sel.length > 1) { this.stepAll = [...sel]; next = d > 0 ? sel[0] : sel[sel.length - 1]; }
    else {
      numberFixtures(this.show.fixtures);
      const byN = [...this.show.fixtures].sort((a, b) => (a.num ?? 0) - (b.num ?? 0));
      if (!byN.length) return;
      const at = sel.length ? byN.findIndex((f) => f.id === sel[0]) : -1;
      next = at < 0 ? (d > 0 ? byN[0] : byN[byN.length - 1]).id : byN[(at + d + byN.length) % byN.length].id;
    }
    this.#stepping = true;
    try { this.selected = [next]; } finally { this.#stepping = false; }
  }
  stepBack() { const all = this.stepAll; if (!all) return; this.#stepping = true; try { this.selected = all.filter((id) => this.show.fixtures.some((f) => f.id === id)); } finally { this.#stepping = false; } this.stepAll = null; }
  // single cells picked on selected lights (a pixel bar's, a ring's): what the programmer's
  // brightness and colour go to. None for a light: the whole light.
  cellSel = $state<Record<string, number[]>>({});
  programmer = $state<Record<string, Values>>({});
  // (a plain copy for the engine, made when the programmer changes, not every frame: a spread of a
  // thousand cells costs tens of milliseconds to copy)
  private progSnap = $derived.by(() => $state.snapshot(this.programmer) as Record<string, Values>);
  // A look being changed off stage (app/unseen.ts): what Program shows and the programmer changes is
  // that look; the stage goes on with what it plays.
  unseen = $state.raw<Unseen | null>(null);
  get unseenCue(): Cue | undefined { const u = this.unseen; return u && !u.fresh ? this.show.cueLists.find((l) => l.id === u.list)?.cues.find((c) => c.id === u.cue) : undefined; }
  // a new look being built off stage (not a cue yet): the list it goes into when saved
  get unseenFresh(): CueList | null | undefined { const u = this.unseen; return u?.fresh ? this.show.cueLists.find((l) => l.id === u.list) ?? this.list ?? null : undefined; }
  // the engine the panels of Program work on
  get panelEngine(): Engine { return this.unseen?.shown ? this.unseen.engine : this.engine; }
  editUnseen(listId: string, cueId: string) {
    const l = this.show.cueLists.find((x) => x.id === listId), c = l?.cues.find((x) => x.id === cueId);
    if (!l || !c) return;
    this.leaveUnseen();
    this.view = 'program';
    this.currentList = l.id; this.cueSel = [c.id];
    this.unseen = openUnseen(() => this.show, l, c, this.bpm);
    this.swapUnseen(true);
  }
  // A new look off stage: Program starts from dark, the stage goes on as it is. Save (or Record)
  // makes it a new cue of `listId` (the open list, a new "Main" when there is none), not played.
  newUnseen(listId = this.currentList) {
    this.leaveUnseen();
    this.view = 'program';
    const l = this.show.cueLists.find((x) => x.id === listId);
    if (l) this.currentList = l.id;
    this.cueSel = [];
    this.unseen = openFresh(() => this.show, l?.id ?? '', this.bpm);
    this.swapUnseen(true);
  }
  // Back to the stage. Its changes, if there were any (for the way back)
  leaveUnseen(): { list: string; cue: string; fresh?: boolean; values: Record<string, Values>; fx: string[] } | undefined {
    const u = this.unseen;
    if (!u) return undefined;
    this.swapUnseen(true);
    const values = $state.snapshot(this.programmer) as Record<string, Values>, fx = u.engine.liveEffects();
    this.swapUnseen(false);
    this.unseen = null;
    this.liveFx = this.engine.liveEffects();
    return { list: u.list, cue: u.cue, ...(u.fresh ? { fresh: true } : {}), values, fx };
  }
  saveUnseen(opt: { cueOnly?: boolean } = {}): boolean { return this.saveOffStage(opt).ok; }
  // Save of a look changed off stage, and what it did (R30-2). It never changes the stage: when the
  // look reaches the cue on stage (it's that cue, or it tracks on into it), the lights it touches keep
  // what they show until that list's next GO, Back or jump (the blind rule), and the message says so,
  // with Cue only when it tracks on, or the way to fade it in now when it's the cue on stage itself.
  // `cueOnly`: what it changed stays in that cue (the cues after it look as they did).
  saveOffStage(opt: { cueOnly?: boolean } = {}): EditResult {
    const u = this.unseen;
    if (!u) return { ok: false, said: 'Nothing is being changed off stage' };
    this.swapUnseen(true);
    if (u.fresh) return this.freshSaid(this.recordFresh());
    const l = this.show.cueLists.find((x) => x.id === u.list), c = l?.cues.find((x) => x.id === u.cue), name = c?.name ?? '';
    const ids = Object.keys(this.programmer), fx = this.handEffects(), hz = this.hazed();
    const st = this.engine.status(u.list), live = l && st.running && !st.releasing ? l.cues.find((x) => x.id === st.cue) : undefined;
    const before = live ? this.liveOf(u.list, ids) : '';
    // (kept before the cue changes: the output thread gets the same order)
    if (live && (ids.length || fx.length)) this.engine.keepLook(u.list, ids);
    const ok = this.updateCue(u.cue, u.list, opt);
    this.leaveUnseen();
    if (!ok) { if (live) this.engine.letKeptGo(u.list); return { ok: false, said: `"${name}" is as it was: nothing changed` }; }
    const isLive = live?.id === u.cue, reached = !!live && (this.liveOf(u.list, ids) !== before || (isLive && fx.length > 0));
    if (live && !reached) this.engine.letKeptGo(u.list);
    const r = this.edited({ ok: true, said: `"${name}" saved${opt.cueOnly ? ' (cue only)' : ''}`, list: u.list, cue: u.cue }, hz);
    if (!reached) return { ...r, stage: "The stage didn't change", undo: true };
    const listId = u.list;
    return { ...r, undo: true,
      stage: isLive ? `It's the cue on stage: the lights keep their look until the next GO` : `"${live!.name}" is on stage and keeps its look until the next GO`,
      ...(isLive ? { action: { label: `Fade it in (${KEPT_FADE} s)`, run: () => { this.engine.letKeptGo(listId, undefined, KEPT_FADE); ui.toast(`Fading "${name}" in over ${KEPT_FADE} s`, 3000); } } } : {}) };
  }
  // A new look saved off stage: what it's called and where it went, and the way to put it on stage
  freshSaid(ok: boolean): EditResult {
    if (!ok) return { ok: false, said: 'Nothing in the new look yet: pick some lights and set them first' };
    const id = this.recordedUnseen, list = this.show.cueLists.find((l) => l.cues.some((c) => c.id === id)), c = list?.cues.find((x) => x.id === id);
    if (!list || !c) return { ok: true, said: 'Saved as a new look' };
    return { ok: true, said: `"${c.name}" saved as a new look in ${list.name}`, stage: "The stage didn't change", list: list.id, cue: c.id, action: { label: 'Show it now', run: () => {
      const i = list.cues.findIndex((x) => x.id === c.id);
      if (i >= 0) this.jump(list.id, i);
    } } };
  }
  // What the cue on stage of a list plays for these lights (and its effects), as text to compare
  // before and after an edit: '' when the list isn't on stage
  private liveOf(listId: string, fids: string[]): string {
    const l = this.show.cueLists.find((x) => x.id === listId), st = this.engine.status(listId);
    const i = l && st.running && !st.releasing ? l.cues.findIndex((c) => c.id === st.cue) : -1;
    if (!l || i < 0) return '';
    const v = isPlay(l) ? trackedValues(l.cues, i) : l.cues[i].values;
    return JSON.stringify(fids.map((f) => v[f] ?? null)) + JSON.stringify(l.cues[i].effects ?? []);
  }
  // Before Save, for the bar: the cue on stage this edit reaches, if any (it's that cue, or in a play
  // a light it sets isn't set again by any cue up to the one on stage). `same`: it's the cue on stage.
  unseenReaches(): { live: string; same: boolean } | null {
    const u = this.unseen;
    if (!u || u.fresh) return null;
    const l = this.show.cueLists.find((x) => x.id === u.list), st = this.status[u.list];
    if (!l || !st?.running || st.releasing) return null;
    const li = l.cues.findIndex((c) => c.id === st.cue), ei = l.cues.findIndex((c) => c.id === u.cue);
    if (li < 0 || ei < 0) return null;
    const live = l.cues[li], prog = this.unseen?.shown ? this.programmer : u.aside;
    if (!Object.keys(prog).length) return null;
    if (ei === li) return { live: live.name, same: true };
    if (!isPlay(l) || ei > li) return null;
    const between = l.cues.slice(ei + 1, li + 1);
    for (const [fid, v] of Object.entries(prog)) for (const k of Object.keys(v)) {
      if (!between.some((c) => (c.values[fid] as Record<string, unknown> | undefined)?.[k] !== undefined)) return { live: live.name, same: false };
    }
    return null;
  }
  // the programmer puts haze in (what's said about haze in a play only then, not at every update of a hazy cue)
  private hazed() { return Object.values(this.programmer).some((v) => typeof v.haze === 'number' && v.haze > 0); }
  // An edit's result with what it did to the cues after it (tracks on, Cue only) and haze that stops
  // at the next GO (`hazed`: the edit put haze in). Every path's result goes through here (R30-8).
  edited(r: EditResult, hazed = false): EditResult {
    if (!r.ok) return r;
    const tracks = this.trackSaid;
    return { ...r, ...(tracks ? { tracks, ...(this.trackNote?.kind === 'move' ? { move: true } : {}) } : {}),
      ...(hazed && r.list && r.cue && this.hazeStops(r.list, r.cue).length ? { haze: true } : {}) };
  }
  // Where Update goes, the U key and the Update button alike (R30-14): the look being changed off
  // stage; else the card picked in the open list (the last of several: after a GO the selection follows
  // the stage, so that's the cue on stage); else its cue on stage. None: a new look built off stage
  // (Save makes it a cue), or nothing picked and nothing playing.
  updateTarget(): { list: CueList; cue: Cue; offStage?: boolean; live?: Cue } | undefined {
    const u = this.unseen;
    if (u?.fresh) return undefined;
    if (u) { const l = this.show.cueLists.find((x) => x.id === u.list), c = l?.cues.find((x) => x.id === u.cue); return l && c ? { list: l, cue: c, offStage: true } : undefined; }
    const l = this.list;
    if (!l) return undefined;
    const st = this.engine.status(l.id), live = st.running ? l.cues.find((c) => c.id === st.cue) : undefined;
    const c = l.cues.find((x) => x.id === this.cueSel[this.cueSel.length - 1]) ?? live;
    return c ? { list: l, cue: c, ...(live ? { live } : {}) } : undefined;
  }
  // Update (the U key, the Update button, a card's "Update with my changes"): into `on`, else where
  // updateTarget says. While a look is changed off stage that's its Save: never the cue on stage (R30-1).
  update(on?: { list: string; cue: string }): EditResult {
    const u = this.unseen;
    if (u?.fresh && u.shown) return { ok: false, said: 'This is a new look: Save it (or Record) to make it a cue' };
    const t = on ? (() => { const l = this.show.cueLists.find((x) => x.id === on.list), c = l?.cues.find((x) => x.id === on.cue); return l && c ? { list: l, cue: c, offStage: !!u && !u.fresh && u.cue === c.id, live: undefined as Cue | undefined } : undefined; })() : this.updateTarget();
    if (!t) return { ok: false, said: 'Play or select the cue to update first' };
    if (u?.shown && !u.fresh) {
      if (t.cue.id !== u.cue) return { ok: false, said: `Save or leave "${this.unseenCue?.name ?? ''}" first: you're changing it off stage` };
      return this.saveOffStage();
    }
    const hz = this.hazed(), ok = this.updateCue(t.cue.id, t.list.id);
    if (!ok) return { ok: false, said: 'Nothing to update: change some lights first' };
    const elsewhere = t.live && t.live.id !== t.cue.id ? t.live : undefined;
    return this.edited({ ok: true, said: `"${t.cue.name}" updated with your changes${elsewhere ? `. "${elsewhere.name}" is on stage` : ''}`, list: t.list.id, cue: t.cue.id }, hz);
  }
  // (the two programmers change places: Program has the edit's, everything else the stage's)
  swapUnseen(shown: boolean) {
    const u = this.unseen;
    if (!u || u.shown === shown) return;
    const mine = $state.snapshot(this.programmer) as Record<string, Values>;
    u.shown = shown;
    this.programmer = u.aside; u.aside = mine;
    this.liveFx = this.panelEngine.liveEffects();
  }
  // something for the stage, whatever Program shows (a colour tapped on a phone, Release all)
  onStage<T>(f: () => T): T {
    const was = !!this.unseen?.shown;
    if (was) this.swapUnseen(false);
    try { return f(); } finally { if (was) this.swapUnseen(true); }
  }
  currentList = $state<string>('');
  // Replaced every frame: no deep proxies.
  stage = $state.raw<Record<string, Resolved>>({});
  // the same, every frame and not reactive: the 3D stage reads it as it draws (its movers move as
  // smoothly as it draws, whatever the panels' update rate: perf/load.svelte.ts)
  stageNow: Record<string, Resolved> = {};
  // when a 3D stage last drew (it reads every frame's values: the screen's engine then works out every frame)
  drew3d = -1e9;
  // what the stage pictures draw: the stage, with pixel lights shown as their LEDs really light
  // (the box's curve: what it turns off is dark, see ledShown); for the 3D stage as it draws, and as
  // the screen's copy for the 2D one. Worked out when it's first asked for after a frame: a frame
  // nobody draws (the 3D hidden, the panels updated every few frames) doesn't make it.
  private ledFrom: { stage: Record<string, Resolved>; frames: Map<number, Uint8Array> } | null = null;
  private ledMemo: Record<string, Resolved> | null = null;
  get drawnNow(): Record<string, Resolved> { return (this.ledMemo ??= this.ledFrom ? this.ledShown(this.ledFrom.stage, this.ledFrom.frames) : {}); }
  drawn = $state.raw<Record<string, Resolved>>({});
  look = $state.raw<Record<string, Resolved>>({});     // before grand master / blackout
  frames = $state.raw<Map<number, Uint8Array>>(new Map());
  status = $state.raw<Record<string, PlayerStatus>>({});
  bridges = $state.raw<Bridge[]>([]);
  readonly remote: RemoteHost = new RemoteHost(this);     // phones playing this show (/remote on the box)
  readonly timeline: TimelinePlayer = new TimelinePlayer(this);   // the song and what's on it (Timeline)
  bridgeRev = $state(0);
  fx = $state.raw<Record<string, number>>({});        // effect id -> how strongly it runs right now
  liveFx = $state.raw<string[]>([]);                  // effects started by hand
  live = $state<Record<string, Values>>({});          // fog buttons: on top, never recorded
  fogUntil = $state.raw<Record<string, number>>({});  // fog widget id -> when it switches off (ms)
  page = $state('');                                  // live page on screen
  // a MIDI controller's notes and controls (app/midi.svelte.ts)
  readonly midiIn: MidiIn = new MidiIn(this);
  goList = $state('');                                // the list GO (and Space) plays in Live
  highlight = $state(false);                          // selected lights at full white, to find them in the room
  recordedAside = false;                             // the last Record went into a play away from where it is (the programmer kept it)
  lowlight = $state(0.15);                            // stepping with Highlight on: the rest of the selection at this (0: as the cues have them)
  highlightSolo = $state(false);                      // ... and every other light dark (checking the patch)
  // ... in this colour instead of full white (Check the patch walks red, green, blue: a light in
  // another mode shows a wrong one, full white looked right in any mode, R32-9). Lights with cells stay white.
  highlightTint = $state.raw<Values | null>(null);
  autoGo = $state(0);                                 // Live: GO by itself every this many bars (0 = off)
  autoHeld = $state(false);                          // a look picked by hand while Auto GO runs: it waits on it until GO
  private autoSkip = -1;                              // beat count before which Auto GO waits (a GO by hand just happened)
  private autoBar = -1;
  // Following the music: the tempo comes from the microphone instead of the BPM field (it isn't
  // saved into the show) and the beat clock follows the kicks (input/beatTracker.ts).
  music = $state.raw<MusicState & { on: boolean }>({ on: false, bpm: 0, confidence: 0, level: 0, beat: 0, silent: false, holding: false, tapped: 0, section: 'none', energy: 0 });
  hearsBeat(s: 'low' | 'normal' | 'high') { this.listener.setSensitivity(s); }
  private listener = (() => {
    const l = new MusicListener((ago) => { if (this.tempoSource === 'music') this.engine.alignBeat(ago); }, (s) => { this.music = { ...s, on: this.listener.running }; if (this.oneBy === 'music') this.oneSure = this.listener.oneSure; }, () => this.hearLost());
    l.onOne = (ago, g) => this.musicOne(ago, g);
    l.onDrop = (ago) => this.musicDrop(ago);
    return l;
  })();
  // Where the 1 is (engine.downbeat) and who said so last: 'hand' the DJ (the 1 on the top bar, its
  // pad or key), 'clock' a MIDI clock's Start or Song Position, 'music' the music's own guess
  // (input/downbeat.ts: the drop, a breakdown's start, an accent), '' nobody yet (bar one is wherever
  // the beat clock started: Auto GO changed on any beat of the bar, review 26).
  oneBy = $state<'' | 'hand' | 'clock' | 'music'>('');
  oneWhy = $state<OneWhy | ''>('');
  oneSure = $state(0);
  barBeat = $state(0);                                 // 0 the 1 .. 3 the 4, on the screen's 1-2-3-4
  private oneAt = -1e9;                                // the beat count when the DJ set it
  // the downbeat that counts now: a song playing has its own (its beat 0 is its first 1)
  get downbeatNow() { return this.tempoSource === 'song' ? 0 : this.engine.downbeat; }
  /** "This is the 1": the beat pressed on (`at`: when, in s) starts a bar, and a phrase: Auto GO's bars count from it */
  setOne(at = performance.now() / 1000) {
    const src = this.tempoSource;
    if (src === 'song') { ui.toast('The song playing has its own bars', 2000); return; }
    if (src === 'clock' && this.midiClock.started) { ui.toast('The MIDI clock says where the 1 is (its Start)', 2500); return; }
    let ago = Math.max(0, performance.now() / 1000 - at);
    // (a clock with no Start: its tick nearest the press is the 1, every 24th a beat from there, R35-3)
    if (src === 'clock') {
      const t = this.midiClock.phase(at * 1000, true);
      if (t !== undefined) { ago = Math.max(0, (performance.now() - t) / 1000); this.engine.alignBeat(ago); }
    }
    // (the show's own tempo: a press on the 1 is a beat too, as a tap is)
    if (src === 'show') this.engine.alignBeat(ago);
    this.engine.setBeatIs(0, ago);
    this.oneBy = 'hand'; this.oneWhy = ''; this.oneSure = 1; this.oneAt = this.engine.beatTarget;
    this.autoRebar();
    ui.toast('That\'s the 1: bars and Auto GO count from here', 2000);
  }
  // the music's guess (input/downbeat.ts). The DJ's own 1 wins; a drop that agrees with it moves only
  // where the phrases start, one that doesn't is taken only 16 bars after the DJ set it (a new track).
  private musicOne(ago: number, g: OneGuess) {
    if (this.tempoSource !== 'music') return;
    if (this.oneBy === 'hand') {
      if (g.why !== 'drop') return;
      const b = Math.round(this.engine.beatTarget - ago * this.engine.bpm / 60), agrees = ((b - this.engine.downbeat) % 4 + 4) % 4 === 0;
      if (agrees) { if (this.engine.setBeatIs(0, ago)) this.autoRebar(); return; }
      if (this.engine.beatTarget - this.oneAt < 64) return;
    }
    const moved = g.phrase ? this.engine.setBeatIs(0, ago) : this.engine.setBar(ago);
    this.oneBy = 'music'; this.oneWhy = g.why; this.oneSure = Math.max(g.sure, this.listener.oneSure);
    if (moved) this.autoRebar();
  }
  // Auto GO by the energy: the drop gets a big look on the drop (and the Drop's hit, when ticked)
  private musicDrop(_ago: number) {
    if (this.tempoSource !== 'music' || !(this.autoGo > 0) || !this.autoEnergy || this.autoMood || this.autoHeld || this.livePage?.go === false) return;
    const l = this.liveList;
    if (!l || l.cues.length < 2) return;
    this.autoStep(l, 'big');
    this.autoSkip = this.engine.beatCount + 2;
    if (this.autoHit) { this.fireWidget(AUTO_DROP, true); this.hitUntil = this.engine.beatCount + 4; }
  }
  // Auto GO follows the music's energy (♪): faster and bigger looks after the drop, calm ones and
  // slower in a breakdown (cue.energy, or how big each look is). Kept with the playback, not the show.
  autoEnergy = $state(false);
  autoHit = $state(false);                             // ... and on a drop the Drop button's hit for a bar
  setAutoEnergy(on: boolean) {
    this.autoEnergy = on;
    this.autoRebar();
    if (on && !this.music.on) ui.toast('By the energy needs ♪ (follow the music). Until it listens, Auto GO goes as before', 4000);
  }
  private hitUntil = -1;
  private autoSection = 'none';
  private autoSoon = -1;                               // a bar: on the next one, a change for the section heard
  private autoEveryWas = 0;
  /** the energy Auto GO goes by now (none followed: the middle) */
  get energyNow(): Energy { return this.autoMood || (!this.autoEnergy || !this.music.on ? 'medium' : sectionEnergy(this.music.section)); }
  // the energy Auto GO picks its looks by now; none: every ticked look in turn (by the music with ♪
  // off is that too: no section heard, nothing to go by)
  get autoWant(): Energy | undefined { return this.autoMood || (this.autoEnergy && this.music.on ? this.energyNow : undefined); }
  // ---- the Autopilot (R35-4): Auto GO, by the music's energy when ♪ listens, on its own tempo when
  // it can't, in one control. `autoMood`: calm (dinner: the calm looks, slower) or big (party: the
  // big ones, quicker) over whatever the music does; '' follows the music. Kept with the playback.
  autoMood = $state<'' | 'calm' | 'big'>('');
  get autopilot() { return this.autoGo > 0; }
  // the bars between changes it starts with (the Auto GO pick still sets any)
  static AUTOPILOT_BARS = 4;
  /** on or off; what to say (one line). `here`: pressed on this computer (♪ may ask for the microphone) */
  async setAutopilot(on: boolean, here = true): Promise<string> {
    if (!on) {
      if (!this.autopilot) return '';
      this.autoGo = 0; this.autoHeld = false;
      return 'Autopilot off: the look stays, GO is yours again';
    }
    const l = this.liveList;
    if (this.livePage?.go === false) return 'This page is tapped, not stepped: no autopilot here';
    if (!l || l.cues.length < 2) return 'The autopilot needs two looks or more in the list GO plays';
    if (l && isPlay(l)) return `${l.name} runs as a play: GO steps it, no autopilot`;
    if (!this.autopilot) { this.autoGo = App.AUTOPILOT_BARS; this.autoHeld = false; }
    this.autoEnergy = true;
    // one tap starts it: the first look now if nothing plays (lights never start by themselves on open)
    const st = this.engine.status(l.id);
    if (!st.running || st.releasing) this.go(l.id);
    this.autoRebar();
    // ♪: when the browser lets it listen without asking (asked only from this computer's own press)
    let ear = '';
    if (this.tempoSource === 'clock') ear = ', on the MIDI clock';
    else if (this.tempoSource === 'song') ear = ', on the song';
    else if (!this.music.on) {
      const may = here || (await micAllowed());
      if (may) { try { await this.followMusic(true); } catch { /* no microphone: its own tempo */ } }
      ear = this.music.on ? ', following the music (♪)' : `, on its own tempo (${Math.round(this.show.settings.bpm)} BPM; ♪ at the top to follow the music)`;
    } else ear = ', following the music (♪)';
    const mood = this.autoMood === 'calm' ? ' Calm: the calm looks, slower.' : this.autoMood === 'big' ? ' Party: the big looks, quicker.' : '';
    return `Autopilot on: a new look every ${this.autoGo} bar${this.autoGo === 1 ? '' : 's'}${ear}.${mood}${this.blackout ? ' Blackout is still on.' : ''}${this.output !== 'live' ? ' Blind: only this screen shows it.' : ''}`;
  }
  /** the autopilot's energy: by the music ('' with energy), steady (all looks in turn), calm or party */
  setMood(m: 'music' | 'steady' | 'calm' | 'big') {
    this.autoMood = m === 'calm' || m === 'big' ? m : '';
    if (m === 'music') this.autoEnergy = true; else if (m === 'steady') this.autoEnergy = false;
    this.autoRebar();
  }
  get moodNow(): 'music' | 'steady' | 'calm' | 'big' { return this.autoMood || (this.autoEnergy ? 'music' : 'steady'); }
  /** the phone's and a tile's Energy: round by the music, calm, party */
  nextMood(): string {
    const m = this.moodNow, to = m === 'music' || m === 'steady' ? 'calm' : m === 'calm' ? 'big' : 'music';
    this.setMood(to);
    return to === 'calm' ? 'Energy: calm (the calm looks, slower)' : to === 'big' ? 'Energy: party (the big looks, quicker)' : this.music.on ? 'Energy: by the music' : 'Energy: by the music once ♪ listens; until then every look in turn';
  }
  /** bars between Auto GO's changes now: its own, halved after the drop and in a build, doubled in a breakdown */
  get autoEvery() { return this.autoMood ? autoEveryFor(this.autoGo, this.autoMood === 'calm' ? 'breakdown' : 'drop') : this.autoEnergy && this.music.on ? autoEveryFor(this.autoGo, this.music.section) : this.autoGo; }
  // (the bars counted anew: a moved 1, a new pace. No GO for that alone)
  private autoRebar() { const e = this.autoEvery; this.autoEveryWas = e; this.autoBar = e > 0 ? this.autoBarNow(e) : -1; }
  // Auto GO's bar now, `every` bars each. In a build a quarter of a beat late: the drop comes on a
  // 1, and is heard a few ms after it; the change on that 1 waits for it (a medium look flashed for
  // a frame, then the drop's big one).
  private autoBarNow(every: number) {
    const late = !this.autoMood && this.autoEnergy && this.music.on && this.music.section === 'build' ? 0.25 : 0;
    return Math.floor((this.engine.beatCount - this.downbeatNow - late) / (4 * every));
  }
  // one step of Auto GO on `l`: the next look it plays (of the energy wanted, when it follows it)
  private autoStep(l: CueList, want?: Energy) {
    const st = this.engine.status(l.id), at = st.running && !st.releasing ? st.index : -1;
    const i = want ? autoNextBy(l, at, want, this.energyOf(l)) : autoNext(l, at);
    if (i < 0 || i === at) return;
    if (i === st.index + 1) this.engine.go(l.id); else this.engine.jumpTo(l.id, i);
  }
  /** each look's energy for Auto GO: its own (cue.energy), or by how big it is among the list's looks */
  energyOf(l: CueList): (c: Cue) => Energy | undefined {
    const lamps = this.show.fixtures.filter((f) => this.kinds[f.id] !== 'fog' && this.kinds[f.id] !== 'sfx' && this.kinds[f.id] !== 'laser').length;
    const sorted = looksFor(this.show, l, lamps, machines(this.show)).map((c) => c.id);
    return (c) => c.energy ?? bySize(sorted, c.id);
  }
  /** half or twice the music's tempo, while it listens (it read the wrong octave) */
  musicTimes(f: 0.5 | 2) { if (this.music.on && this.music.bpm) this.listener.times(f); }
  editPage = $state(false);
  grandMaster = $state(1);
  // Living room: every light at half at most, strobes slow (kept in this browser; a badge says so)
  livingRoom = $state(LIVING_ROOM.get());
  setLivingRoom(on: boolean) { this.livingRoom = on; LIVING_ROOM.set(on); this.engine.gentle = on ? GENTLE_LEVEL : 0; this.thread.inputsNow(this.engine); }
  groupMasters = $state<Record<string, number>>({});   // the console's group faders (a master per group, 1: full)
  // Fade out (a live button): the grand master ramps to 0, and back to where it was on the next
  // press. Moving the master by hand meanwhile ends the fade. `last`: what the fade itself set.
  gmFade = $state<{ from: number; to: number; start: number; dur: number; last: number } | null>(null);
  fadedOut = $state(false);                           // faded out and not back yet
  private gmBefore = 1;
  // Blackout belongs to the engine (cue actions switch it too); this mirrors it for the UI.
  private bo = $state(false);
  get blackout() { return this.bo; }
  set blackout(v: boolean) { this.engine.blackout = v; this.bo = v; this.thread.inputsNow(this.engine); }
  canUndo = $state(false);
  // The channel wizard drives one fixture's channels directly while you identify them. Applied on
  // top of the rendered output, never stored in the show.
  // what Set up lights has its lights do (ui/SetUpLights.svelte): over cues, effects and the programmer,
  // under the masters, Blackout and Blind; never recorded, gone when it closes
  settingUp = $state.raw<Record<string, Values> | null>(null);
  testOverlay = $state.raw<{ universe: number; address: number; values: number[] } | null>(null);
  canRedo = $state(false);

  readonly engine = (() => {
    const e = new Engine(() => this.show, engineNow);
    // (a play's cue that starts a song: after the GO it came with is done, never from the song's own
    // cues, R22-8)
    e.onSong = (a) => { if (!this.songing) queueMicrotask(() => this.cueSong(a)); };
    e.heldSeed = Object.fromEntries(Object.entries(keptHeld()).map(([k, x]) => [k, x.v]));
    return e;
  })();
  // The winches' held places, kept for a reload: what this tab sent armed, each with when it was
  // sent, merged with what's kept (the newest wins: another tab closing late can't put an old
  // height back). Written when it changes, at most ten times a second.
  private heldMine: Record<string, { v: number; at: number }> = {};
  // Every winch's height as the wire holds it while it's live and not armed (part of its travel;
  // null: nobody knows where it is). Null when nothing's held (blind, or armed: the show's heights);
  // a winch no connected box plays isn't in it (nothing goes out to its motor: the 3D shows the
  // show). Worked out once for a whole frame of the 3D stage.
  winchesHeld(): Map<string, number | null> | null {
    if (this.output !== 'live' || this.sfxArmed) return null;
    const h = { ...this.engine.heldSeed, ...this.heldWire() }, out = new Map<string, number | null>();
    for (const f of this.show.fixtures) {
      if (!isKinetic(this.modeOf(f.id)) || !this.bridges.some((b) => b.state === 'ready' && b.reaches(f.universe))) continue;
      const k = h[`${f.id}:hoist`] !== undefined ? `${f.id}:hoist` : `${f.id}:hoist@0`, fine = h[`${k}:fine`];
      out.set(f.id, h[k] === undefined ? null : fine !== undefined ? ((h[k] << 8) | fine) / 65535 : h[k] / 255);
    }
    return out;
  }
  // one winch's (undefined: it isn't held)
  winchHeldAt(id: string): number | null | undefined { return this.winchesHeld()?.get(id); }
  // (what the wire holds: the output thread's, while it's the one sending; else this page's engine)
  private heldWire(): Record<string, number> { return this.thread.running && this.thread.held ? this.thread.held : this.engine.heldOwn(); }
  private heldAt = 0;
  private keepHeld(force = false) {
    const t = performance.now();
    if (!force && t - this.heldAt < 100) return;
    this.heldAt = t;
    let changed = false;
    for (const [k, v] of Object.entries(this.heldWire())) if (this.heldMine[k]?.v !== v) { this.heldMine[k] = { v, at: Date.now() }; changed = true; }
    if (!changed) return;
    const kept = keptHeld();
    for (const [k, x] of Object.entries(this.heldMine)) if (!kept[k] || kept[k].at <= x.at) kept[k] = x;
    HELD.set(kept);
  }
  // The DMX output on a thread of its own (output/thread.ts): its frames go out on time whatever
  // this page draws. This page's engine is its mirror, for the screen.
  readonly thread = new OutputThread();
  // The undo history (app/history.ts): the show's text now (lastSnap) and patches back and forward
  readonly history = new History(UNDO_DEPTH, UNDO_BYTES);
  // Older copies of the show, kept by themselves (app/versions.svelte.ts, store/versions.ts)
  readonly versions = new Versions(() => this.showId);
  // Undo starts from the show as it is now (another show, a demo that has just set itself up)
  forgetUndo() { this.history.reset(JSON.stringify(this.show)); this.canUndo = false; this.canRedo = false; }
  private recentUnis = new Map<number, number>();   // universe -> last time something was patched/driven there
  // The show's text as of the last step (what the next save compares with). Set from outside a step
  // (a quiet save, a show settled as it opens): the steps next to it are made again against it.
  get lastSnap() { return this.history.top; }
  set lastSnap(v: string) { this.history.retop(v); }
  // A plain copy of the show, refreshed after every burst of edits (each checkpoint). Panels that
  // read the whole show (preset use counts, cue pictures) use it: reading through Svelte's
  // proxies costs ~20x more and would freeze the output with a big show.
  rev = $state(0);
  // the show's revision: goes up with every change (what a cache of things worked out from the show keys on)
  get showRev() { return this.rev; }
  plain = $derived.by(() => { void this.rev; return untrack(() => JSON.parse(this.lastSnap || 'null')) as Show; });
  // The plain copy when it's the show as it is right now (nothing changed since the last save), else
  // null: straight after Record, what's worked out from the whole show reads this, not the proxies
  plainNow(): Show | null { return this.savePending || this.saveDue || !this.lastSnap ? null : this.plain; }
  // How many cues use each preset, from the plain copy (one pass for all of them).
  presetUses = $derived.by(() => {
    const n = new Map<string, number>();
    for (const l of this.plain?.cueLists ?? []) for (const c of l.cues) {
      const seen = new Set<string>();
      for (const v of Object.values(c.values)) for (const ref of refsIn(v)) seen.add(ref);
      for (const r of seen) n.set(r, (n.get(r) ?? 0) + 1);
    }
    return n;
  });
  // What every cue of every list looks like (for pictures), from the plain copy. A list whose cues,
  // the presets and the lights' types are as they were keeps its looks (the same objects: its cards'
  // pictures aren't drawn again; on the festival every edit redrew every card)
  private looksMemo = new Map<string, { key: string; looks: Record<string, Resolved>[] }>();
  cueLooksOf = $derived.by(() => {
    const p = this.plain, m = new Map<string, Record<string, Resolved>[]>();
    if (!p) return m;
    const presets = new Map(p.presets.map((x) => [x.id, x]));
    const types = typeMap(p), capsById = new Map(p.fixtures.map((f) => [f.id, capsOf(modeOf(types.get(f.typeId), f.mode))]));
    const common = JSON.stringify(p.presets) + JSON.stringify(p.fixtures.map((f) => [f.id, f.typeId, f.mode])) + p.fixtureTypes.length;
    const memo = new Map<string, { key: string; looks: Record<string, Resolved>[] }>();
    for (const l of p.cueLists) {
      const key = common + JSON.stringify(l), was = this.looksMemo.get(l.id);
      if (was && was.key === key) { m.set(l.id, was.looks); memo.set(l.id, was); continue; }
      const looks = cueLooks(l, presets, isLooks(l));
      // fitted like the stage: a dimmer in a "Purple" cue looks like a dimmer on its card too
      for (const look of looks) for (const [id, v] of Object.entries(look)) { const c = capsById.get(id); if (c) fitLook(v, c, !!v.color); }
      m.set(l.id, looks); memo.set(l.id, { key, looks });
    }
    untrack(() => { this.looksMemo = memo; });
    return m;
  });
  dirtyTimer: ReturnType<typeof setTimeout> | undefined;
  // a click or a key may have changed the show and its save hasn't run yet (markDirty(…, false))
  savePending = false;
  // a save is booked (the timer above runs): the show may differ from lastSnap. Neither this nor
  // savePending: lastSnap is the show as it is (Record skips turning it into text once more)
  saveDue = false;
  writes = 0;
  channel: BroadcastChannel | null = null;
  readonly tabId = newId('t');
  // ---- the box shared with another computer (R32-1, R32-2)
  // handed over: this tab sends nothing to any box, until it takes it back (kept over a reload)
  handedOver = $state(BOX_HANDED.get());
  // the other windows of this browser that send to a box (app/boxShare.svelte.ts); one that asks
  // this one to let go gets the box handed over
  // guest mode (R32-4): what a guest at this laptop may change, and the house version to go back to
  readonly guest = new Guest(this);
  readonly senders = new Senders(this.tabId, (by) => this.handOver(by ? `Another window here ("${by.show || 'a show'}") took the box` : 'Another window here took the box'));
  loadError = loadError;

  constructor() {
    plainFrom(() => this.plain);       // (the cards' risk marks, all at once from the plain copy)
    listen(() => this.bridges, () => this.started);
    // phones: say when one joins (a guest who scanned the code shows up here), and when one is
    // waiting for a remote that's off (this tab was closed and opened again)
    this.remote.onJoin = (p, n) => ui.toast(`${p.dev} joined the remote${n > 1 ? ` (${n} phones now)` : ''}`, 5000, { label: 'Phones', run: () => (ui.modal = 'remote') });
    this.remote.onWaiting = () => ui.toast('A phone is waiting for the remote. Switch it on?', 10000, { label: 'Switch on', run: () => this.remote.start() });
    // (someone on the box's network trying codes, R32-13: the four digits are all the phone page
    // takes, so a new code and the shut-out are what this side can do)
    this.remote.onGuessing = (g) => ui.warn(`Someone is guessing the phone remote's code: ${g.codes} wrong codes${g.phones > 1 ? ` from ${g.phones} phones` : ''} in the last minutes. ${g.until ? `No new phone gets in for ${Math.round((g.until - performance.now()) / 60000) || 1} min (the ones in stay); ` : 'That phone is ignored now; '}a new code shuts them out for good.`, 30000, { label: 'New code', run: () => this.remote.newCode() });
    if (DEFAULT_DEVICE && !this.show.outputs.devices.length) this.show.outputs.devices.push({ host: DEFAULT_DEVICE });
    this.bridges = this.show.outputs.devices.map((d) => this.makeBridge(d.host));
    this.currentList = this.show.cueLists[0]?.id ?? '';
    this.changedAt = this.show.meta.changed || this.show.meta.modified || this.changedAt;
    delete this.show.meta.changed;
    this.lastSnap = JSON.stringify(this.show);
    CURRENT_SHOW.set(this.showId);
    this.thread.start(this.engine, () => this.show);
    // (the thread's frame failing while this page's doesn't: said, its look went on with the machines off)
    this.thread.onBroken = (why) => ui.warn(`The DMX output hit a problem (${why}): the page sends on its own now, the show goes on. A reload when there's a moment starts it afresh.`, 20000);
    // (a command right after an edit in a form, a GO clicked after changing a cue's action: the
    // save that's due runs first, so the thread has the edit; a GO from the keyboard comes before
    // its key's own "maybe changed" and costs nothing)
    // (not while another show is coming in: that save would be the old show's, taken as the one
    // that's open, and the thread kept playing it, box dark, review 28)
    // (and an engine command, GO, a flash, a fade: the screen shows it on the next frame, not up to
    // n frames later on a busy computer)
    this.thread.beforeCommand = () => { this.uiN = 1e9; if (this.savePending && !this.holdUndo && !this.replacing) this.checkpoint(true); };
    this.startClock();
    onMidi((m) => this.midiIn.take(m));
    onMidiClock((b, at, _dev, pos) => this.clockIn(b, at, pos));
    // A controller unplugged while a pad was down: what it held is let go.
    let inputs = 0, known: string[] = [];
    const everSeen = new Set<string>();
    // (a controller unplugged: what it held lets go, and it's said; and when it's back)
    onMidiInputs((names) => {
      const gone = known.filter((n) => !names.includes(n)), back = names.filter((n) => !known.includes(n) && everSeen.has(n));
      if (gone.length) { this.midiIn.releaseAll(gone); ui.warn(`MIDI: ${gone.join(', ')} unplugged. What it held let go`, 8000); }
      else if (names.length < inputs) this.midiIn.releaseAll();
      if (back.length) ui.toast(`MIDI: ${back.join(', ')} is back`, 4000);
      for (const n of names) everSeen.add(n);
      known = [...names]; inputs = names.length;
    });
    this.refreshMyTypes();
    // (the winches' heights as the wire holds them: kept, at once when they're made safe)
    this.thread.onHeld = () => {
      this.keepHeld(!this.engine.armed);
      // (gone blind before the thread's last word on them came: the frozen look gets it now)
      if (this.output === 'blind' && this.frozen && this.thread.held) { this.engine.putHeld(this.frozen, this.thread.held); this.frozenDark = null; }
    };
    setOnBlocked(() => ui.toast('Another tab with an older version of the app is open: close it, so this one can save.', 10000));
    // Saving and undo: reading the whole show on every change is slow for big shows (it goes
    // through Svelte's proxies), so changes are noticed by what causes them instead: any input,
    // change, click, key or drop marks the show dirty, and a short pause later it's compared,
    // saved, and becomes an undo step. Code that changes the show on its own calls markDirty().
    // (only the save is booked: it compares, and hands a changed show to the output thread as text.
    // Telling the thread here would turn the whole show into text on every click, GO included.)
    // (not for what only plays the show: GO, Blackout, a Live button, Space. Each booked a compare of
    // the whole show a moment later, a tenth of a second on the big demo after every GO)
    const plays = (e: Event) => {
      // (nor a key whose press saved by itself: U and R made their own save, the keyup compared the
      // whole show once more for nothing)
      if (e.type === 'keyup' && this.keySaved && (e as KeyboardEvent).code === this.keySaved) { this.keySaved = ''; return true; }
      const t = e.target as Element | null;
      if (!t?.closest) return false;
      // (and a view's tab: switching views changes nothing in the show)
      // (or saves by itself: Record makes its own undo step, and its own save)
      if (t.closest('[data-plays], [data-saves], button.go, button.bo, button.tile:not(.editing), .top .modes [role="tab"]')) return true;
      return e.type === 'keyup' && (e as KeyboardEvent).code === 'Space' && !t.closest('input, textarea, select, [contenteditable]');
    };
    for (const ev of ['input', 'change', 'pointerup', 'keyup', 'drop'])
      window.addEventListener(ev, (e) => { if (!plays(e)) this.markDirty(350, false); }, { capture: true, passive: true });
    // Closing the tab: save what's pending (the localStorage part is immediate). No "leave the
    // page?" question: a reload picks the show up where it was, the box holds the look meanwhile,
    // and fog goes to 0 first (fogSafe).
    // (and the machines made safe: a page kept in the browser's back/forward cache comes back safe)
    // (what's playing saved once more first: a fader moved a moment before an F5 was lost, the save
    // being at most every 0.4 s)
    window.addEventListener('pagehide', () => { this.pbAt = -1e9; this.pbSaved = ''; this.savePlayback(performance.now()); this.fogSafe(); this.armMachines(false, true); this.keepHeld(true); this.checkpoint(); void this.flushSave(); this.saveUndo(true); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { void this.flushSave(); this.saveUndo(true); } });
    // (the tab frozen: the lid closing, the browser putting it to sleep. The box holds the last frame
    // it got for as long as nothing comes, so fog and machines go to 0 first, and come back on resume
    // where they should be: a 5 s burst went on until the laptop woke, review 16)
    document.addEventListener('freeze', () => { void this.flushSave(); this.freezeSafe(); });
    document.addEventListener('resume', () => this.thawed());
    window.addEventListener('beforeunload', () => { this.checkpoint(); void this.flushSave(); });
    // A file dropped next to a drop target would make the browser open it and leave the show.
    window.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
    // ...and a show file dropped anywhere else opens it (from the other computer, a mail, a stick)
    window.addEventListener('drop', (e) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      const handled = e.defaultPrevented;
      e.preventDefault();
      const f = e.dataTransfer.files[0];
      if (handled || !f || !/\.(json|luxdmx|qxw|zip|mvr|xml)$/i.test(f.name) || this.locked) return;
      const playing = !this.quiet;
      void (async () => {
        if (playing && !(await ui.confirm(`Open "${f.name}"?`, 'The show playing now stops (it stays in Shows).', 'Open it', false))) return;
        this.importShow(f).then((r) => this.sayImported(r, ' (the show you had is still in Shows)'), (x) => sayCantOpen(x));
      })();
    });
    this.senders.start();
    // Two tabs on the same show would overwrite each other's saves: say so.
    try {
      this.channel = new BroadcastChannel('luxdmx-sequencer');
      this.channel.onmessage = (e) => {
        // (newer only when it differs: a tab just opened saves the same show once; and back to not
        // newer when the other tab undid its change. Both sides fingerprint the text as written:
        // the file fixes a few fields the live show doesn't have yet)
        if (e.data?.saved === this.showId && e.data.tab !== this.tabId) {
          this.otherTabs.add(e.data.tab);
          this.otherTab = true; this.otherSaves++; this.keeping = null;
          this.otherNewer = e.data.sum !== textSum(serializeShow(JSON.parse(this.lastSnap), false));
        }
        // a tab starting cold asks whether this show is playing somewhere already
        if (e.data?.playing === this.showId && e.data.tab !== this.tabId && !this.quiet)
          this.channel?.postMessage({ isPlaying: this.showId, tab: this.tabId });
        if (e.data?.isPlaying === this.showId && e.data.tab !== this.tabId) this.othersPlay = true;
        // (another tab wants to put an update in: not while this one plays, src/pwa.ts)
        if (e.data?.anyPlaying && !this.quietForUpdate()) this.channel?.postMessage({ playsFor: e.data.anyPlaying });
        // another tab closed (or went to another show): the warning goes when no other tab on this
        // show is left (it stayed on for good)
        if (e.data?.gone && e.data.tab !== this.tabId && this.otherTabs.delete(e.data.tab) && !this.otherTabs.size) { this.otherTab = false; this.otherNewer = false; }
      };
      addEventListener('pagehide', () => this.sayGone());
    } catch { /* no BroadcastChannel: fine */ }
  }
  otherTab = $state(false);
  otherTabs = new Set<string>();   // (the other tabs heard saving this show)
  // (the channel may be closed by then: going away never throws)
  sayGone() { try { this.channel?.postMessage({ gone: true, tab: this.tabId }); } catch { /* closed */ } }
  // ...and the other tab's save is the newer one: what's in this tab is out of date, and its next
  // save would quietly drop what was done over there. The top bar offers to take that version.
  otherNewer = $state(false);
  otherSaves = 0;          // (saves heard from other tabs: one heard while a write was on its way still counts)
  async takeOtherTab() {
    clearTimeout(this.dirtyTimer);
    this.pendingSave = null; clearTimeout(this.saveSoon); this.saveSoon = undefined;   // (this tab's version is the one let go)
    const seen = this.otherSaves;
    try {
      const text = await readShow(this.showId);
      if (!text) throw new Error('the other tab\'s copy is gone');
      const notes: string[] = [];
      this.replaceShow(parseShow(text, notes));            // (throws for a show from a newer version)
      this.setLocal(text);
      if (this.otherSaves === seen) this.otherNewer = false;
      this.sayRepaired(notes);
    } catch (e) { ui.warn(`Couldn't take the other tab's version: ${(e as Error).message}`, 8000); }
  }
  // Is what you do going to the stage? 'blind': the 2D and 3D stages show it, the boxes get nothing
  // new (they keep the look that was out, frozen, without fog and machines); 'live': everything goes
  // out. Live is kept over a reload of this tab; a new tab or browser starts blind, going live is a
  // deliberate step (the top bar says which). A show locked for the service keeps it in the
  // browser too: after a power cut its page carries on without anyone at the controls.
  // (A tab opened from this one, or duplicated, gets a copy of this tab's session storage: it starts
  // blind all the same, as any new tab. Only a reload of the tab itself keeps live.)
  output = $state<'live' | 'blind'>((() => {
    return (OUTPUT_TAB.get() === 'live' && reloaded()) || OUTPUT_LOCKED_LIVE.get() ? 'live' : 'blind';
  })());
  private frozen: Map<number, Uint8Array> | null = null;
  private frozenDark: Map<number, Uint8Array> | null = null;   // the same with every light off (Blackout)
  private lastSent: Map<number, Uint8Array> | null = null;
  setOutput(o: 'live' | 'blind') {
    if (o === this.output) return;
    // (handed over: nothing goes on stage by itself, a timetable or a restart neither; Take it back)
    if (o === 'live' && this.handedOver) { this.sayHandedOver(); return; }
    if (o === 'blind') {
      // the stage keeps the look it had, but nothing runs on by itself while what you do doesn't
      // go out: fog, haze and the machines stop (a fog burst frozen here would never end), and the
      // machines are made safe (going live again starts safe)
      this.armMachines(false);
      // (the winches where the wire held them)
      const frozen = this.lastSent && this.zeroed(this.lastSent, atmosAndMachines);
      if (frozen) this.engine.putHeld(frozen, this.heldWire());
      this.setFrozen(frozen);
    } else { this.setFrozen(null); ui.untoast(BLIND_TOAST); }
    this.output = o;
    this.keepOutput();
  }
  // On stage is a deliberate step (asked once per switch); blind is one click.
  // (this show playing in another tab: this one doesn't go on stage too, both would drive the box,
  // review 16. Close that one first)
  private otherTabPlays(): boolean {
    if (!this.othersPlay) return false;
    ui.toast('This show is playing in another tab. Close that one first: two tabs would both send to the box', 8000);
    return true;
  }
  goLive(): boolean { if (this.otherTabPlays()) return false; this.setOutput('live'); return this.output === 'live'; }
  async askOnStage(): Promise<boolean> {
    if (this.output === 'live') return true;
    if (this.handedOver) return this.takeBack();
    if (this.otherTabPlays()) return false;
    const n = this.bridges.length;
    const ok = await ui.confirm('Send to the stage?', `From now on what you do here goes out to ${n === 1 ? 'the box' : n ? `${n} boxes` : 'the boxes you connect'} and the lights. Blind takes it back.${this.gatedMachines.length ? ' Confetti, flames, sparks, CO2 and winches stay safe until you arm them.' : ''}${this.otherSendersSaid()}`, 'Go on stage', false);
    if (ok) this.setOutput('live');
    return ok;
  }
  goBlind() {
    if (this.output === 'blind') return;
    const machines = this.show.fixtures.some((f) => this.caps(f.id).fog || this.caps(f.id).sfx || isLaser(this.modeOf(f.id)));
    this.setOutput('blind');
    ui.toast(`Blind: the stage here shows what you do, the lights keep the look they had${machines ? ' (fog, haze and the machines stop)' : ''}. Nothing new goes out.`, 6000);
  }
  private setFrozen(f: Map<number, Uint8Array> | null) { this.frozen = f; this.frozenDark = null; }
  // Hand the box over (R32-2): this laptop stops sending to every box at once, so another computer
  // (a guest's) has the lights alone once the box lets go of this one (after about 4 s without a
  // frame from it). Blind wasn't that: it goes on sending the look it froze, and the house laptop
  // held the box all night. The stage here goes on showing what you do, like Blind.
  handOver(by = '') {
    if (this.handedOver) return;
    this.setOutput('blind');
    this.setFrozen(null);                        // (nothing to send: not the look that was out either)
    this.handedOver = true; BOX_HANDED.set(true);
    const boxes = this.bridges.filter((b) => b.state === 'ready').map((b) => b.name || b.host);
    ui.toast(`${by ? `${by}. ` : ''}Handed over: this laptop sends nothing to ${boxes.length ? boxes.join(', ') : 'the box'} now. The box lets go of it within about 4 seconds, then the other computer has the lights alone. Take it back at the top.`, 9000);
  }
  private sayHandedOver() {
    ui.toast('Handed over: this laptop sends nothing to the box. Take it back first.', 6000, { label: 'Take it back', run: () => void this.takeBack() });
  }
  // Take the box back: asked (the other computer may still be sending), then on stage with the
  // master faded up from dark, never a snap from the guest's look to ours.
  async takeBack(): Promise<boolean> {
    if (!this.handedOver) return true;
    const ok = await ui.confirm('Take the box back?', `What you do here goes out again, faded in from dark over ${TAKE_BACK_S} seconds.${this.otherSendersSaid() || ' If the other computer still sends, the box gets both: ask them to stop (or hand it over) first.'}${this.gatedMachines.length ? ' Confetti, flames, sparks, CO2 and winches stay safe until you arm them.' : ''}`, 'Take it back', false);
    if (!ok || !this.handedOver) return false;
    this.handedOver = false; BOX_HANDED.remove();
    const to = this.gmFade ? this.gmFade.to : this.grandMaster;
    this.grandMaster = 0;
    this.gmFade = { from: 0, to, start: performance.now(), dur: TAKE_BACK_S * 1000, last: 0 };
    this.setOutput('live');
    ui.toast(`Taken back: on stage, fading in over ${TAKE_BACK_S} seconds`, 4000);
    return true;
  }
  // another window here sending to a box of this show, said in a question about going on stage
  otherSendersSaid() {
    const o = this.senders.on(this.bridges.map((b) => b.host));
    if (!o.length) return '';
    return ` Another window in this browser sends to ${o[0].hosts.filter((h) => this.bridges.some((b) => b.host === h)).join(', ')} now${o[0].show ? ` ("${o[0].show}")` : ''}: the box would get both. Hand it over there first.`;
  }
  keepOutput() {
    OUTPUT_TAB.set(this.output);
    if (this.output === 'live' && this.show.pages.some((p) => p.locked)) OUTPUT_LOCKED_LIVE.set(true);
    else OUTPUT_LOCKED_LIVE.remove();
  }
  // What a blind tab sends: the frozen look; with Blackout on, that look with every light off
  // (Blackout always reaches the stage).
  private blindFrames() {
    if (!this.frozen || !this.engine.blackout) return this.frozen;
    return (this.frozenDark ??= this.zeroed(this.frozen, (a) => LIGHT.has(a)));
  }
  // Machines that fire once or are dangerous (confetti, flames, sparks, CO2): 0 on the wire until a
  // person arms them (the stage still shows them). Only while live: blind, nothing would go out
  // anyway, and going live must never fire one. Never kept over a reload, a show change or going
  // blind; one that is already on when they're armed waits until it has been off (engine.ts).
  sfxArmed = $state(false);
  // (`leaving`: the page goes; the note that they were armed stays, for the reload to say so)
  armMachines(on: boolean, leaving = false) {
    if (on && this.output !== 'live') return;
    const was = this.sfxArmed;
    this.sfxArmed = on; this.engine.armed = on;
    this.thread.inputsNow(this.engine);              // (the output thread: at once)
    if (!on) this.keepHeld(true);
    // (only to say so after a reload: arming itself is never kept)
    if (on) WAS_ARMED.set(true); else if (!(leaving && was)) WAS_ARMED.remove();
    // (disarmed while blind: the frozen look loses them too)
    if (!on && this.frozen) this.setFrozen(this.zeroed(this.frozen, machinesSafe));
  }
  // the show's machines that wait for arming
  // (and the winches: they move only while armed)
  get gatedMachines() { return this.show.fixtures.filter((f) => { const m = this.modes.get(f.id); return !!m?.laser || !!m?.channels.some((c) => isGated(c.attr) || isHeld(c.attr)); }); }
  // a copy of these frames with these attributes made safe (output/safe.ts)
  private zeroed(frames: Map<number, Uint8Array>, which: (attr: string) => boolean) {
    return zeroedFrames(frames, this.show.fixtures, (f) => this.modes.get(f.id), which);
  }
  // The page goes (closed, the browser restarted, a reload): the box holds the last frame it got,
  // so the fog machines get a 0 first (a burst mustn't stay stuck on if this page never comes
  // back). A reload puts back whatever should fog.
  private liveBeforeFreeze: Record<string, Values> | null = null;
  private freezeSafe() {
    if (this.liveBeforeFreeze) return;
    this.liveBeforeFreeze = this.engine.live;
    this.fogSafe(false);
  }
  private thawed() {
    if (!this.liveBeforeFreeze) return;
    this.engine.live = this.liveBeforeFreeze;          // (a burst that ended meanwhile goes on the next frame)
    this.liveBeforeFreeze = null;
    this.thread.inputsNow(this.engine);                 // (the output thread too, at once)
  }
  private fogSafe(final = true) {
    // (the output thread stops first: nothing from it may come after the safe look. With the safe
    // look it sends that itself, last on the boxes' channels, then ends: output/host.svelte.ts final)
    const stop = (off?: Map<number, Uint8Array>) => { if (final) this.thread.final(off); };
    if (this.quiet || this.handedOver) { stop(); return; }     // (handed over: the box is the other computer's)
    // (and the winches: their motion enable shut, their height where it is)
    const fog = this.show.fixtures.filter((f) => this.caps(f.id).fog || this.caps(f.id).sfx || isKinetic(this.modeOf(f.id)) || isLaser(this.modeOf(f.id)));
    if (!fog.length) { stop(); return; }
    const t = performance.now();
    // (blind: the frozen look goes out again, its machines off; nothing new)
    if (this.output === 'blind') {
      if (!this.frozen) { stop(); return; }
      const off = this.zeroed(this.frozen, atmosAndMachines);
      stop(off);
      for (const b of this.bridges) { if (b.sendFinal && final) b.sendFinal(off, t); else for (const [uni, data] of off) b.send(uni, data, t); }
      return;
    }
    this.engine.live = { ...this.engine.live, ...Object.fromEntries(fog.map((f) => [f.id, { fog: 0, haze: 0, confetti: 0, bubbles: 0, flame: 0, sparks: 0, co2: 0 }])) };
    // (and their channels at 0 whatever set them: a raw number in "All channels" too)
    const off = this.zeroed(this.engine.tick().frames, atmosAndMachines);
    // (frozen, not going: a plain frame, the box's window keeps its channel from the output thread,
    // and the thread is told too; a 'bye' would have shut that channel for good)
    if (!final) { this.thread.inputsNow(this.engine); for (const b of this.bridges) for (const [uni, data] of off) b.send(uni, data, t); return; }
    stop(off);
    for (const b of this.bridges) { if (b.sendFinal) b.sendFinal(off, t); else for (const [uni, data] of off) b.send(uni, data, t); }
  }

  // The 40 Hz clock of this page's frames. A Worker keeps time: timers in a background tab are slowed
  // to once a second (or once a minute), a Worker's messages are not, so the show keeps running when
  // you switch tabs.
  // One frame at a time: the Worker sends the next tick only once this page says the last frame is
  // done (Svelte's updates of it included), on its 25 ms beat, and after a frame that took longer
  // than ~15 ms not before the page has had a rest of half that frame's time (at most 100 ms):
  // timers, clicks and keys always get their turn, whatever a frame costs. It used to send every
  // 25 ms whatever happened: frames slower than that queued up and ran back to back, and a busy
  // laptop took a click after minutes (GO took 148 s to show at 6x CPU, review 28).
  // A frame that doesn't come in time is skipped, not caught up: everything in the engine goes by
  // the clock, so the next frame shows what that moment shows. (The DMX goes out from the output
  // thread on its own clock; for a box this page sends to, frames come less often, never wrong.)
  private startClock() {
    const frame = (done: (ms: number) => void) => {
      const t0 = performance.now();
      try { this.tick(); } finally {
        // (after the updates Svelte runs for this frame: they're queued before this, in the same task)
        queueMicrotask(() => done(restAfter(performance.now() - t0)));
      }
    };
    try {
            const w = new Worker(URL.createObjectURL(new Blob([clockSource(1000 / FPS)], { type: 'text/javascript' })));
      w.onmessage = () => frame((r) => w.postMessage(r));
      w.onerror = () => { w.terminate(); this.timerClock(frame); };
      return;
    } catch { /* no Workers (very old browser, or blocked): a plain timer */ }
    this.timerClock(frame);
  }
  private timerClock(frame: (done: (ms: number) => void) => void) {
    let due = performance.now();
    const go = () => frame((r) => { const now = performance.now(); due = Math.max(due + 1000 / FPS, now + r); setTimeout(go, Math.max(0, due - now)); });
    setTimeout(go, 0);
  }

  // The list GO plays in Live: the one chosen there, else the first (the main show), never just
  // whatever was opened last in Program (that could be the fog timer).
  // The set list picks the song: GO plays it, and its tempo (when it has one) becomes the show's.
  chooseLiveList(id: string) {
    if (id !== this.goList) this.autoHeld = false;        // (a new GO list starts without a held look)
    this.goList = id;
    const l = this.show.cueLists.find((x) => x.id === id);
    // (a song picked for GO mid-gig: its tempo is live, no undo step, R35-6)
    if (l?.bpm && l.bpm !== this.show.settings.bpm) this.setLiveTempo(l.bpm);
  }
  // A fog timer is never it, not even as the first list (made before any look): GO would start the fog.
  // Worked out once per change of the show (or of the GO list): looking at every cue's values
  // through the show's proxies is ~50 ms on the big demo, and the phone remote asks a few times a tick.
  get liveList(): CueList | undefined {
    const show = this.show, rev = this.rev, go = this.goList;
    const c = this.liveListOf;
    if (c && c.show === show && c.rev === rev && c.go === go) return c.list;
    const list = untrack(() => {
      const ls = show.cueLists;
      // (not a fog timer or the machine shots: GO, Space and Auto GO never step through those)
      const steps = (l: CueList) => !isFogTimer(l) && !isMachineList(l, this.isMachineFx);
      // (none chosen: a list that runs as a play before the looks made for the room; the volunteer
      // pressed Space on show night and got the mood list over cue 5 of the play)
      return ls.find((l) => l.id === go && steps(l)) ?? ls.find((l) => isPlay(l) && steps(l)) ?? ls.find(steps);
    });
    this.liveListOf = { show, rev, go, list };
    return list;
  }
  private liveListOf: { show: Show; rev: number; go: string; list: CueList | undefined } | null = null;
  // Who owns the tempo and the beat right now, in this order: a MIDI clock that's followed (the DAW,
  // a drum machine, the band's sequencer; gone quiet for a second, it's out), the music (♪, once it
  // found a tempo: held from then on, through breakdowns and silence, never back to the show's
  // mid-set), a song playing on the timeline at its own tempo, and the show's own (the BPM field,
  // Tap). Only the owner moves the beat clock: a kick heard with the clock followed, a tap while ♪
  // listens (that goes to the music, see tap()), moved nothing behind the owner's back.
  midiBpm = $state<number | null>(null);
  private midiClock = new MidiClock();
  clockIn(b: number, at: number, pos?: number) {
    if (!MIDI_CLOCK.get()) { if (this.midiBpm !== null) this.midiBpm = null; return; }
    if (b === 0xfa) { this.midiClock.start(); this.songFromClock('start'); return; }
    if (b === 0xfb) { this.midiClock.continue(); this.songFromClock('continue'); return; }
    if (b === 0xfc) { this.midiClock.stop(); this.songFromClock('stop'); return; }
    if (b === 0xf2) { if (pos !== undefined) { this.midiClock.position(pos); this.songFromClock('position', pos); } return; }
    if (b !== 0xf8) return;
    const r = this.midiClock.tick(at);
    if (r.bpm !== undefined && (this.midiBpm === null || Math.abs(r.bpm - this.midiBpm) >= 0.1)) this.midiBpm = r.bpm;
    // (on the tick's own moment, not when the page got to it; the beat's place in the song from
    // Start or Song Position: the DAW's 1 is the 1 here, and its phrases)
    // (no Start, DJ software's clock just running: every 24th tick from its first, or from the tick
    // The 1 or a tap put the beat on, R35-3; the bars from The 1 stay the DJ's)
    if (r.beat && this.tempoSource === 'clock') {
      const ago = Math.max(0, (performance.now() - at) / 1000);
      this.engine.alignBeat(ago);
      if (r.n !== undefined) {
        if (this.engine.setBeatIs(r.n, ago)) this.autoRebar();
        if (!r.free && this.oneBy !== 'clock') { this.oneBy = 'clock'; this.oneWhy = ''; this.oneSure = 1; }
      }
    }
  }
  // The followed clock's transport drives the song on the Timeline too (R33-5: the music played from
  // a DAW or another player, the lights here on its time): Start plays the song from its first
  // downbeat (the DAW's bar 1), Stop pauses it, Song Position goes to that beat (the song's tempo
  // changes counted, R33-7) and Continue plays on from there. Only a song with something on it.
  private songFromClock(what: 'start' | 'continue' | 'stop' | 'position', p16 = 0) {
    const tl = this.show.timeline, P = this.timeline;
    if (!tl || (!tl.items.length && !tl.audio && !tl.demo)) return;
    const at = (beat: number) => timeOfBeat(tl, beat) ?? beat * 60 / (this.midiBpm ?? this.show.settings.bpm);
    if (what === 'stop') P.pause();
    else if (what === 'start') P.playFrom(at(0));
    else if (what === 'continue') { if (!P.playing) void P.play(false); }
    else P.seek(at(p16 / 4));
  }
  get tempoSource(): 'clock' | 'music' | 'song' | 'show' {
    if (this.midiBpm !== null) return 'clock';
    if (this.music.on && this.music.bpm > 0) return 'music';
    const tb = this.show.timeline?.bpm;
    return this.timeline.playing && tb !== undefined && Number.isFinite(tb) && tb >= 20 && tb <= 300 ? 'song' : 'show';
  }
  // The tempo everything runs at right now (the music's to a tenth: 124 read 125 when it was rounded)
  get bpm() {
    switch (this.tempoSource) {
      case 'clock': return this.midiBpm!;
      case 'music': return Math.round(this.music.bpm * 10) / 10;
      // (the part of the song it's in: a song can change tempo at a part, R33-7)
      case 'song': return bpmAt(this.show.timeline, this.timeline.clock) ?? this.show.timeline!.bpm!;
      default: return this.show.settings.bpm;
    }
  }
  private hearLost() {
    this.music = { ...this.listener.state, on: false };
    ui.warn('The music input went away (unplugged?). The show goes on on its own tempo', 15000, { label: 'Listen again', run: () => this.followMusic(true).catch((e) => ui.toast(String((e as Error)?.message ?? e), 6000)) });
  }
  async followMusic(on: boolean) {
    if (on) await this.listener.start(); else this.listener.stop();
    this.music = { ...this.listener.state, on: this.listener.running };
  }

  // Startup, before the screen is drawn: the show from IndexedDB if it has one newer than the quick
  // localStorage copy (or there was no usable copy), so that copy can never overwrite it.
  async init() {
    void this.guest.load();                 // (guest mode after a reload: the house version it guards)
    setOutputs(() => this.show.outputs);   // (what goes out from the page: the show's sACN priority, what's left to a house desk)
    let stored: string | undefined;
    try { stored = await readShow(this.showId); } catch { /* no IndexedDB (private mode): the localStorage copy is all there is */ }
    if (stored && !loadError) {
      try {
        const s = parseShow(stored);
        if (!fromLocal || (s.meta.modified ?? '') > (this.show.meta.modified ?? '')) {
          this.replaceShow(s);
          this.setLocal(stored);
          this.loadUndo();
          this.openWhereLeft();
          this.resumePlayback();
          return;
        }
      } catch (e) {
        // A show this version can't read (a newer version wrote it): leave it, start a new one.
        this.loadError = `The show that was open can't be opened by this version (${(e as Error).message}). It's still saved; this is a new show.`;
        this.setShowId(newId('s'));
      }
    }
    // Nothing better stored: this show goes into the list (a fresh one too). Settled first: that's
    // the show as it opens, not a change to undo.
    if (this.settlePlay()) this.lastSnap = JSON.stringify(this.show);
    await this.persist(this.lastSnap, true);
    if (this.show.pages.some((p) => p.locked)) this.view = 'live';
    this.loadUndo();
    this.openWhereLeft();
    this.resumePlayback();
  }
  // A show last left on Live opens on Live (a reload that picks up the show goes by what it was on)
  private openWhereLeft() {
    if (this.view === 'program' && this.show.fixtures.length && LEFT_IN_LIVE.get().includes(this.showId)) this.view = 'live';
  }
  // (kept as the view changes: the last 30 shows)
  noteView() {
    if (!this.started) return;                                         // (the show isn't read yet)
    const l = LEFT_IN_LIVE.get(), has = l.includes(this.showId);
    if (this.view === 'live' && !has) LEFT_IN_LIVE.set([...l, this.showId].slice(-30));
    else if (this.view !== 'live' && this.view !== 'console' && has) LEFT_IN_LIVE.set(l.filter((x) => x !== this.showId));
  }

  // ---- a reload in the middle of a show picks up where it was
  // What's playing goes into sessionStorage (this tab only) a couple of times a second; a reload,
  // or Chrome bringing the tab back after a crash, starts the same cues again (without their fades
  // and actions, the lights are already there) and the box popups reconnect by themselves.
  private pbSaved = '';
  private pbAt = 0;
  // Held things (a flash, a strobe pad) are never saved: after a reload nobody is holding them.
  // Lists go in the order they were last played, so latest-takes-precedence comes out the same.
  private savePlayback(now: number) {
    if (!this.started || now - this.pbAt < 400) return;
    this.pbAt = now;
    const lists = this.show.cueLists.map((l) => [l.id, this.status[l.id]] as const)
      .filter(([, s]) => s?.running && !s.releasing && !s.flashing).sort(([, a], [, b]) => a!.stamp - b!.stamp)
      .map(([id, s]) => [id, s!.index, s!.master, Math.round(this.engine.startedAgo(id) * 10) / 10, this.engine.history(id), this.engine.exactNow(id) ? 1 : 0, Math.round(this.engine.timedBy(id) * 100) / 100, s!.holding ? 1 : 0]);
    const held = new Set(this.engine.heldEffects());
    // (the level of a list that isn't playing too: pulled down in Program or on a fader, it comes
    // back at that level after the reload; one its fader let go comes back at full on GO, as before)
    const inLists = new Set(lists.map(([id]) => id as string)), lm: Record<string, number> = {}, fo: string[] = [];
    for (const l of this.show.cueLists) {
      if (inLists.has(l.id)) continue;
      const m = this.engine.status(l.id).master;
      if (m < 1) lm[l.id] = Math.round(m * 1000) / 1000;
      if (this.engine.isFaderOut(l.id)) fo.push(l.id);
    }
    const state = JSON.stringify({ id: this.showId, lists, ...(Object.keys(lm).length ? { lm } : {}), ...(fo.length ? { fo } : {}), fx: this.engine.liveEffects().filter((id) => !held.has(id)), gm: this.grandMaster, ...this.gmSaved(), ...(this.fxSpeed !== 1 ? { fs: this.fxSpeed } : {}), ...(this.fxSize !== 1 ? { fz: this.fxSize } : {}), ...(Object.values(this.groupMasters).some((v) => v < 1) ? { gms: this.groupMasters } : {}), bo: this.blackout,
      view: this.view, autoGo: this.autoGo, ...(this.autoHeld ? { autoHeld: true } : {}), ...(this.autoEnergy ? { autoEnergy: true } : {}), ...(this.autoHit ? { autoHit: true } : {}), music: this.music.on, goList: this.goList, quiet: this.quiet, hz: this.hazeStopAt ? this.hazeStopped : undefined, ...(this.hazeOn ? { haze: 1 } : {}), ...(this.autoMood ? { mood: this.autoMood } : {}),
      live: this.output === 'live' ? 1 : undefined, ...this.handMade() });
    if (state === this.pbSaved && now - this.pbStamped < (this.timeline.playing ? 1000 : 5000)) return;
    this.pbSaved = state; this.pbStamped = now;
    // `at`: a reload comes back within seconds; a tab restored the next morning must not
    // start last night's show (and a duplicated tab mustn't either: the key is read once).
    const saved = JSON.stringify({ ...JSON.parse(state), at: Date.now() });
    // (a reload also picks the song up where it was: only this tab's copy says where)
    // (and which song of the set: the show itself may not be saved yet after a Next song)
    const tl = this.timeline.playing || this.timeline.position > 0 ? { pos: Math.round(this.timeline.position * 100) / 100, playing: this.timeline.playing, song: songIndex(this.show) } : undefined;
    PLAYING_TAB.set(tl ? { ...JSON.parse(saved), tl } : JSON.parse(saved));
    // and for a cold start (the tablet switched off and on again): this show's, in localStorage
    if (!this.quiet) LAST_PLAYED.of(this.showId).set(JSON.parse(saved));
  }
  private pbStamped = 0;
  // Fade out on its way (out, or back in): where it's going and in how many ms, so a reload carries
  // it on (or lands there when the time's up); and the level the next press brings back.
  private gmSaved(): { gf?: [number, number]; gb?: number } {
    const f = this.gmFade, now = performance.now(), out: { gf?: [number, number]; gb?: number } = {};
    if (f) out.gf = [Math.round(f.to * 1000) / 1000, Math.max(0, Math.round(f.start + f.dur - now))];
    if (this.gmBefore !== 1 && (f || this.fadedOut)) out.gb = Math.round(this.gmBefore * 1000) / 1000;
    return out;
  }
  // What a hand set and nobody recorded: the colours on stage, and a look being changed off stage.
  // A reload lost them (the stage went back to the cues, the edit was gone).
  private handMade(): { prog?: Record<string, Values>; un?: { list: string; cue: string; fresh?: 1; values: Record<string, Values>; fx: string[] } } {
    const u = this.unseen, stage = u ? (u.shown ? u.aside : this.programmer) : this.programmer, edit = u ? (u.shown ? this.programmer : u.aside) : undefined;
    const out: ReturnType<App['handMade']> = {};
    if (Object.keys(stage).length) out.prog = $state.snapshot(stage) as Record<string, Values>;
    if (u) out.un = { list: u.list, cue: u.cue, ...(u.fresh ? { fresh: 1 as const } : {}), values: $state.snapshot(edit) as Record<string, Values>, fx: u.engine.liveEffects() };
    return out;
  }
  private takeHandMade(p: ReturnType<App['handMade']>, cold: boolean): string {
    const fx = new Set(this.show.fixtures.map((f) => f.id)), mine = (v?: Record<string, Values>) => Object.fromEntries(Object.entries(v ?? {}).filter(([id]) => fx.has(id)));
    if (p.prog) this.onStage(() => { this.programmer = mine(p.prog); });
    // (the edit only on a reload of this tab: the next morning it isn't somebody's work in hand)
    const u = p.un, l = u && this.show.cueLists.find((x) => x.id === u.list), c = l?.cues.find((x) => x.id === u!.cue);
    if (cold || !u || (!c && !u.fresh) || this.show.pages.some((x) => x.locked)) return '';
    if (u.fresh) this.newUnseen(l ? u.list : this.currentList); else this.editUnseen(u.list, u.cue);
    this.programmer = mine(u.values);
    for (const id of u.fx) if (this.show.effects.some((e) => e.id === id)) this.toggleEffect(id);
    return c ? `Still changing "${c.name}" off stage, as before the reload` : 'Still building a new look off stage, as before the reload';
  }
  private started = false;          // the saved state was read (ticks before that mustn't overwrite it)
  quiet = true;                     // fresh start, nothing played yet: nothing goes out (see tick)
  coldStart = $state(false);        // picked up what was playing after a cold start: the lights are expected to be on
  // (read before anything disarms: the start opens the show, and that makes them safe)
  private wasArmed = WAS_ARMED.get() && reloaded();
  private resumePlayback() {
    if (this.wasArmed && this.gatedMachines.length) ui.toast('The reload made the machines safe: confetti, flames, sparks and CO2 send nothing, winches stay where they were, until you hold Arm again.', 8000);
    this.wasArmed = false;
    type Saved = { id: string; lists: [string, number, number, number?, (string | number)[]?, number?, number?, number?][]; fx: string[]; gm: number; gms?: unknown; bo: boolean; at?: number; view?: 'program' | 'live'; autoGo?: number; autoHeld?: boolean; autoEnergy?: boolean; autoHit?: boolean; music?: boolean; goList?: string; quiet?: boolean; hz?: string[]; live?: number; haze?: number; mood?: string };
    let p = PLAYING_TAB.get() as Saved | null;
    PLAYING_TAB.remove();
    this.started = true;
    this.musicReady();
    // A reload of this tab (or a crashed tab coming back). A duplicated tab gets a copy of the
    // session storage too, and must not start a second copy of the show.
    if (!reloaded() || !p || p.id !== this.showId || !(Date.now() - (p.at ?? 0) < RESUME_WITHIN)) p = null;
    // A cold start (the tablet switched off and on, the browser restarted): what was playing when
    // this show was last open comes back silently if that was this evening and no other tab is
    // playing it right now (they're asked). The box has been holding that look,
    // so the same look goes out, and a fog button or the master work on it, not on black.
    if (p) {
      this.applyPlayback(p, false);
      // the song goes on from where it would be by now (silently until the page is touched, if the
      // browser wants a click before it plays sound)
      const tl = (p as { tl?: { pos: number; playing: boolean; song?: number } }).tl;
      if (tl && Number.isInteger(tl.song) && tl.song !== songIndex(this.show) && tl.song! >= 0 && tl.song! < songsOf(this.show).length) { pickSong(this.show, tl.song!); this.markDirty(0); }
      if (tl && Number.isFinite(tl.pos)) this.timeline.resumeAt(tl.pos + (tl.playing ? Math.max(0, Math.min(RESUME_WITHIN, Date.now() - (p.at ?? Date.now()))) / 1000 : 0), tl.playing);
      return;
    }
    const q = LAST_PLAYED.of(this.showId).get() as Saved | null;
    if (!q || q.id !== this.showId || !(Date.now() - (q.at ?? 0) < COLD_WITHIN) || q.quiet || !(q.lists.length || q.fx.length)) return;
    // another tab may be playing this show right now (a second tab): then this one stays quiet. The
    // tab that sends holds the show's output lock; without Web Locks the other tabs are asked.
    this.coldPending = true; this.othersPlay = false;
    const id = this.showId;
    const go = () => { this.coldPending = false; if (!this.othersPlay && this.showId === id && this.quiet) this.applyPlayback(q!, true); };
    if (hasLocks()) this.takeOutput().then((got) => { if (!got) this.othersPlay = true; go(); });
    else { this.channel?.postMessage({ playing: this.showId, tab: this.tabId }); setTimeout(go, 300); }
  }
  // One tab plays a show to the box at a time: the one sending holds a lock named after the show (a
  // closed or crashed tab lets go of it by itself). False: another tab holds it.
  private outLock?: () => void;
  private outLockFor = '';            // (the show it was asked for)
  private takeOutput(): Promise<boolean> {
    if (this.outLock && this.outLockFor === this.showId) return Promise.resolve(true);   // (already ours)
    this.outLock?.(); this.outLock = undefined;
    this.outLockFor = this.showId;
    if (!hasLocks()) return Promise.resolve(true);
    return new Promise((ok) => {
      (navigator as unknown as { locks: LockManager }).locks.request(`luxdmx.out.${this.showId}`, { ifAvailable: true }, (lock) => {
        if (!lock) { ok(false); return; }
        ok(true);
        return new Promise<void>((done) => (this.outLock = done));
      }).catch(() => ok(true));
    });
  }
  private coldPending = false;      // a cold start is asking the other tabs (the timetable waits)
  private schedAsking = false;      // the timetable is asking for the output (see runSchedule)
  fxSpeed = $state(1);               // the FX speed fader (1: as made), the live page's
  fxSize = $state(1);                // the FX size fader
  othersPlay = $state(false);        // another tab plays this show (this one stays quiet)
  private applyPlayback(p: { id: string; lists: [string, number, number, number?, (string | number)[]?, number?, number?, number?][]; fx: string[]; gm: number; gms?: unknown; bo: boolean; at?: number; view?: 'program' | 'live'; autoGo?: number; autoHeld?: boolean; autoEnergy?: boolean; autoHit?: boolean; music?: boolean; goList?: string; quiet?: boolean; hz?: string[]; live?: number; haze?: number; mood?: string }, cold: boolean) {
    // A cold start of a show that was playing on stage carries on on stage (a bar's tablet switched
    // off and on mustn't leave the chase frozen until someone finds the button); the machines stay
    // safe. A tab that was blind, or wasn't playing anything, starts blind.
    if (cold && p.live) this.setOutput('live');
    const gone = Math.max(0, (Date.now() - (p.at ?? Date.now())) / 1000);
    for (const [id, index, master, ago, history, exact, timed, holding] of p.lists) {
      const l = this.show.cueLists.find((x) => x.id === id);
      if (!l || index < 0 || index >= l.cues.length) continue;
      // a list of looks: the looks played before it too, by cue (each set only what it names; a look
      // moved or deleted since is found by its id, or left out)
      for (const h of (history ?? []).slice(0, -1)) {
        const k = typeof h === 'string' ? l.cues.findIndex((c) => c.id === h) : -1;
        if (k >= 0) this.engine.jumpTo(id, k, 0, false);
      }
      // A cue still fading in when the page went (F5 3 s into a 10 s sunrise) fades on from where it
      // would be by now, from the cue played before it (just put back above), as if nothing had
      // happened: it snapped to the end, R22-3. `timed`: how it was timed (-1 its own times, else
      // the fade it was given). A cold start, and a cue that's there already, land at once as before.
      const cue = l.cues[index], since = typeof ago === 'number' && ago > 0 ? ago + gone : 0;
      const total = typeof timed !== 'number' ? 0 : timed < 0 ? (cue.delay ?? 0) + longestFade(cue, this.bpm) : timed;
      const fading = !cold && !exact && total > since;
      this.engine.jumpTo(id, index, fading ? (timed! < 0 ? undefined : timed) : 0, false, !!exact);
      this.engine.setMaster(id, master);
      if (holding) this.engine.holdHere(id);          // (a cue jumped onto in a play still waits for GO)
      // its wait or follow carries on (plus the time the reload took), not from the top
      if (!cold && since > 0) this.engine.backdate(id, since);
    }
    // the levels of the lists that weren't playing (and which of them their fader let go)
    { const q = p as { lm?: unknown; fo?: unknown };
      if (q.lm && typeof q.lm === 'object') for (const [id, v] of Object.entries(q.lm as Record<string, unknown>)) if (typeof v === 'number' && v >= 0 && v <= 1 && this.show.cueLists.some((l) => l.id === id) && !this.engine.isOn(id)) this.engine.setMaster(id, v);
      if (Array.isArray(q.fo)) for (const id of q.fo) if (typeof id === 'string' && this.show.cueLists.some((l) => l.id === id) && !this.engine.isOn(id)) this.engine.faderReleased(id); }
    for (const id of p.fx) if (this.show.effects.some((e) => e.id === id)) this.engine.startEffect(id);
    if (typeof p.gm === 'number') { this.grandMaster = p.gm; this.fadedOut = p.gm < 0.01; }
    // a Fade out (or back in) that was on its way goes on from where it would be by now, or is there
    { const q = p as { gf?: unknown; gb?: unknown };
      if (typeof q.gb === 'number' && q.gb > 0.01 && q.gb <= 1) this.gmBefore = q.gb;
      const gf = Array.isArray(q.gf) && q.gf.length === 2 && q.gf.every((x) => typeof x === 'number' && Number.isFinite(x)) ? q.gf as [number, number] : null;
      if (gf && typeof p.gm === 'number') {
        const to = Math.max(0, Math.min(1, gf[0])), left = Math.max(0, gf[1]), gone = Math.max(0, Date.now() - (p.at ?? Date.now()));
        this.fadedOut = to < 0.01;
        if (gone >= left) { this.grandMaster = to; this.gmFade = null; }
        else {
          const from = p.gm + (to - p.gm) * (gone / Math.max(1, left)), now = performance.now();
          this.grandMaster = from;
          this.gmFade = { from, to, start: now, dur: left - gone, last: from };
        }
      } }
    { const q = p as { fs?: unknown; fz?: unknown }; this.fxSpeed = typeof q.fs === 'number' && q.fs >= 0.25 && q.fs <= 4 ? q.fs : 1; this.fxSize = typeof q.fz === 'number' && q.fz >= 0 && q.fz <= 2 ? q.fz : 1; }
    // (the groups' masters too: a house-lights group pulled down stays down)
    if (p.gms && typeof p.gms === 'object') this.groupMasters = Object.fromEntries(Object.entries(p.gms as Record<string, unknown>).filter(([id, v]) => typeof v === 'number' && v >= 0 && v <= 1 && this.show.groups.some((g) => g.id === id))) as Record<string, number>;
    if (p.bo) this.blackout = true;
    // fog stopped from Live stays stopped (until a cue that fogs those machines, as before)
    const hz = (p.hz ?? []).filter((id) => this.show.fixtures.some((f) => f.id === id));
    if (hz.length) {
      this.holdOn('haze-stop', Object.fromEntries(hz.map((id) => [id, { fog: 0, haze: 0 }])));
      this.hazeStopped = hz;
      this.hazeStopAt = Object.fromEntries(this.show.cueLists.map((l) => [l.id, this.engine.status(l.id).cue]));
    }
    // the hands-off parts too: the page you were on, Auto GO, listening to the music (the browser
    // remembers the microphone permission; if it asks again, the toast says so)
    // (a show locked for the service opens in Live whatever this tab was on)
    if (p.view) this.view = this.show.pages.some((x) => x.locked) ? 'live' : p.view;
    const editing = this.takeHandMade(p as ReturnType<App['handMade']>, cold);
    if (p.goList && this.show.cueLists.some((l) => l.id === p!.goList)) this.goList = p.goList;     // the song Auto GO and GO play
    if (p.autoGo) this.autoGo = p.autoGo;
    if (p.autoGo && p.autoHeld) this.autoHeld = true;          // (the first dance still waits after a reload)
    this.autoEnergy = !!p.autoEnergy; this.autoHit = !!p.autoHit;
    this.autoMood = p.mood === 'calm' || p.mood === 'big' ? p.mood : '';
    // the haze goes on after a reload (the room stays as it was); a cold start leaves it off and
    // says so: nothing starts by itself on open (R35-5)
    if (p.haze && this.hazers.length) { if (cold) ui.toast('The haze was on: tap Haze on Live to start it again', 8000); else this.hazeOn = true; }
    if (p.music && !cold) this.followMusic(true).catch(() => ui.toast('Following the music needs the microphone again: tap ♪ at the top', 6000));
    // the show goes on, so does its output (a tab that hadn't played anything stays quiet)
    if (!p.quiet) this.quiet = false;
    this.coldStart = cold;
    if (p.lists.length || p.fx.length) {
      const l = this.show.cueLists.find((x) => x.id === p!.lists[0]?.[0]);
      // said for the list GO plays (the show, not the house lights that happened to start last)
      const g = this.liveList, gs = g ? p.lists.find(([id]) => id === g.id) : undefined;
      const say = g && gs ? `: ${g.name}, ${cueNumber(g, gs[1])}. ${g.cues[gs[1]]?.name}` : l ? `: ${l.name}, ${l.cues[p!.lists[0][1]]?.name}` : '';
      const at = cold ? new Date(p.at ?? Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      // (a cold start has no box connected yet: says so, the red bar has the button)
      const unsent = cold && !this.bridges.some((b) => b.state === 'ready') ? '. Connect the box to send it' : '';
      // A play that sat on its last cue (last night's bows) isn't picked up silently: the next
      // performance is offered, everything off and the play before cue 1 (R29-10). A reload mid-show
      // still carries on as it was.
      // (on it, not on its way there: a reload during the last cue's fade carries on like any other)
      if (g && gs && isPlay(g) && g.end !== 'loop' && g.cues.length > 1 && gs[1] === g.cues.length - 1) {
        const c = g.cues[gs[1]], ago = gs[3], timed = gs[6];
        const since = typeof ago === 'number' && ago > 0 ? ago + gone : Infinity;
        const total = typeof timed !== 'number' ? 0 : timed < 0 ? (c.delay ?? 0) + longestFade(c, this.bpm) : timed;
        if (cold || since >= total) { queueMicrotask(() => void this.offerNextShow(g, cold, at)); return; }
      }
      queueMicrotask(() => ui.toast(cold ? `Back on as it was at ${at}${say}${unsent}` : `Picked up where it was${say}${editing ? `. ${editing}` : ''}`, 6000));
    } else if (editing) queueMicrotask(() => ui.toast(editing, 5000));
  }

  // ---- the timetable (model/schedule.ts), looked at every few seconds while the app is open.
  // It plays the latest entry whose time came since it last looked. When it last looked is kept per
  // show, so a tablet switched on again plays what came while it was off (and nothing else: a look
  // played by hand stays). Catching up (just started, or the tablet slept) puts the look on at once,
  // without its fade or actions: the box has been holding a look all along.
  private schedAt = -1e9;
  schedLast = 0;            // when it last looked (ms since 1970); 0: not since the app started
  runSchedule(now = new Date()) {
    if (!this.started || this.coldPending) return;
    // One tab runs the timetable: the one holding the show's output. A second tab on the same show
    // only watches, and takes over once the first is closed (its red bar then works again too).
    if (hasLocks() && !(this.outLock && this.outLockFor === this.showId)) {
      if (this.schedAsking) return;
      this.schedAsking = true;
      const was = this.othersPlay;
      void this.takeOutput().then((got) => {
        this.schedAsking = false;
        this.othersPlay = !got;
        // taking over: from where the other tab got to (what it played isn't played again)
        if (got) { if (was) this.schedLast = 0; this.runSchedule(now); }
      });
      return;
    }
    const t = now.getTime();
    let from = this.schedLast;
    if (!from) from = SCHEDULE_LOOKED.of(this.showId).get();
    this.schedLast = t;
    SCHEDULE_LOOKED.of(this.showId).set(t);
    // switched off, or paused (a party tonight): what comes meanwhile is skipped, not caught up later
    const st = this.show.settings;
    if (st.scheduleOff || (st.schedulePause ?? 0) > t) return;
    if (st.schedulePause) { delete st.schedulePause; this.markDirty(0); }
    const entries = (st.schedule ?? []).filter(validEntry);
    if (!entries.length) return;
    // never looked before (a new tablet, a new timetable): what should be on now, if nothing plays
    const idle = !this.show.cueLists.some((l) => this.engine.status(l.id).running);
    const place = this.place;
    const run = from ? passed(entries, new Date(from), now, place) : idle ? current(entries, now, place) : undefined;
    if (run) this.schedFire(run, !from || t - from > 60_000, now);
  }
  // The timetable switched off, or paused until a time (a party tonight in the room the window
  // show lights). `until` null: on again now.
  setScheduleOn(on: boolean) { this.checkpoint(); if (on) delete this.show.settings.scheduleOff; else this.show.settings.scheduleOff = true; delete this.show.settings.schedulePause; this.markDirty(0); }
  pauseSchedule(until: number | null) { this.checkpoint(); if (until === null) delete this.show.settings.schedulePause; else this.show.settings.schedulePause = until; this.markDirty(0); }
  get schedulePausedUntil() { const p = this.show.settings.schedulePause ?? 0; return p > Date.now() ? p : 0; }
  // where the show is, for sunrise and sunset: set in the timetable, or guessed from the time zone
  get place(): Place & { guessed?: boolean } { return this.show.settings.place ?? guessPlace(); }
  private schedFire(run: ScheduleEntry, catchUp: boolean, now: Date) {
    const a = run.do;
    if (a.do === 'goto' || a.do === 'start' || a.do === 'go') this.played(a.list);
    const i = a.do === 'goto' ? this.show.cueLists.find((l) => l.id === a.list)?.cues.findIndex((c) => c.id === a.cue) ?? -1 : -1;
    // nobody may be there: a list the timetable plays never fires confetti, flames, sparks or CO2
    // (armed or not), until a person steps it on (quiet in the same command as the jump)
    if (catchUp && a.do === 'goto' && i >= 0) this.engine.jumpQuiet(a.list, i, 0, false);
    else this.engine.actQuiet(a);
    if (a.do === 'blackout') this.blackout = a.on;          // (the app's own state follows the engine's)
    ui.toast(`${whenSaid(run, now, this.place)}: ${actionText(this.show, a)} (the timetable${catchUp ? ', caught up' : ''})`, 6000);
  }

  // ---- shows in this browser
  // `thread`: the show did change (the output thread gets it with the next frame, and before any
  // command); false: it may have (a click, a key), the save finds out
  // Nothing a reload would cut short (for an update put in by itself, src/pwa.ts): no song playing,
  // no list running, nothing held in the programmer or on the live buttons, the show saved
  quietForUpdate(): boolean {
    if (this.timeline.playing || [...this.engine.players.values()].some((p) => p.running)) return false;
    if (this.unseen || Object.keys(this.programmer).length || this.engine.liveEffects().length || Object.keys(this.live).length) return false;
    return this.saved && !this.savePending && !this.sfxArmed;
  }
  // (saving, the shows in this browser: the bodies are in app/persist.svelte.ts)
  markDirty(delay = 350, thread = true) { return store.markDirty(this, delay, thread); }
  // Writing the show away (made into the file's text, the localStorage copy, the database) comes
  // after the next frame, not in the click that changed it: on a big show that's tens of ms, and
  // Record's card waited for it (R21-10). Saves made meanwhile are one write, of the newest. The top
  // bar says "…" from now until it's written. `now`: written straight away (and awaited).
  // Going away, hidden, frozen, or another show coming in: flushSave() writes what's waiting first.
  pendingSave: string | null = null;
  saveSoon: ReturnType<typeof setTimeout> | undefined;
  persist(json: string, now = false): Promise<void> { return store.persist(this, json, now); }
  flushSave(): Promise<void> { return store.flushSave(this); }
  // The other tab saved this show after this one, and now this one saves over it: what was done there
  // stays, as a show of its own in Shows (one copy, the newest: it was just gone).
  keeping: Promise<void> | null = null;
  otherCopy: { show: string; id: string } | null = null;
  // when the open show last really changed (a save alone isn't a change): written as meta.changed
  changedAt = new Date().toISOString();
  fileText(show: Show = JSON.parse(JSON.stringify(this.show)), pretty = true): string { return store.fileText(this, show, pretty); }
  // What the browser keeps: compact, made from the save's text as it is (only the format fields and
  // the meta put in), not parsed and written out again; the long way when that can't be done.
  pendingHead: { json: string; cells: boolean; head: ShowHead } | null = null;
  saveFailed = $state(false);
  savedAt = 0;                      // when this show was last saved (the save stamps a copy, the show on screen keeps its old meta)
  private forPaper(): Show { return store.forPaper(this); }
  saidSaveFailed = false;
  private setLocal(text: string) { return store.setLocal(this, text); }
  private metaOf(show = this.show, id = this.showId): ShowMeta { return store.metaOf(this, show, id); }
  refreshShows() { return store.refreshShows(this); }
  keepShows() { return store.keepShows(this); }
  isBlank(): boolean { return store.isBlank(this); }
  openShow(id: string) { return store.openShow(this, id); }
  private sayRepaired(notes: string[]) { return store.sayRepaired(this, notes); }
  startShow(s: Show, saveCurrent = true) { return store.startShow(this, s, saveCurrent); }
  private setShowId(id: string) { return store.setShowId(this, id); }
  duplicateShow(id: string) { return store.duplicateShow(this, id); }
  renameShow(id: string, name: string) { return store.renameShow(this, id, name); }
  setClient(id: string, client: string) { return store.setClient(this, id, client); }
  deleteShow(id: string) { return store.deleteShow(this, id); }
  modeOf(fixtureId: string) { return this.modes.get(fixtureId); }
  // where a ring's or a matrix's pixels are: the light's own wiring when it has one, else its type's
  // (by id: a card's picture asks for every light, and a find through the rig for each was a few
  // seconds of Record in a rig of 300 lights with 50 cues)
  private layouts = $derived(new Map(this.show.fixtures.map((f) => [f.id, f.layout])));
  placesOf(fixtureId: string) { return this.layouts.has(fixtureId) ? placesOfLight({ layout: this.layouts.get(fixtureId) }, this.modes.get(fixtureId)) : undefined; }
  caps(fixtureId: string) { return capsOf(this.modes.get(fixtureId)); }

  // One frame. Nothing in a show may stop the output for good: when a frame throws, the look that
  // went out last goes out again with fog and the machines off (their timers can't run meanwhile),
  // and it says so once.
  private tick() {
    if (this.midiBpm !== null && this.midiClock.quiet(performance.now())) this.midiBpm = null;
    const t0 = performance.now();
    try { this.frame(); this.failing = false; } catch (e) {
      if (!this.failing) {
        this.failing = true;
        console.error(e);
        ui.warn(`Something in the show can't run (${(e as Error)?.message ?? e}). The lights keep their look; fog and the machines are off.`, 10000);
      }
      try {
        const last = this.output === 'live' ? this.lastSent : this.frozen;
        if (!last || this.quiet) return;
        const off = this.zeroed(last, atmosAndMachines), t = performance.now();
        for (const b of this.bridges) { if (this.thread.serves(b)) continue; for (const [uni, data] of off) b.send(uni, data, t); }
      } catch { /* nothing more to do: the boxes hold what they had */ }
    }
    load.tick(t0, performance.now() - t0);
  }
  private failing = false;
  private uiN = 0;
  private shownRev = -1;
  // The screen's copy of a frame (the stage pictures, the cards, the lists' state). Its cost (the
  // pictures redrawn right after) is measured: the governor in perf/load.svelte.ts weighs it.
  private publish(stage: Record<string, Resolved>, look: Record<string, Resolved>, frames: Map<number, Uint8Array>) {
    const t0 = performance.now();
    const fx: Record<string, number> = {};
    for (const [id, w] of this.panelEngine.fxWeights) fx[id] = w;
    if (Object.keys(fx).join() !== Object.keys(this.fx).join() || Object.entries(fx).some(([k, v]) => Math.abs(v - (this.fx[k] ?? 0)) > 0.01)) this.fx = fx;
    const lf = this.panelEngine.liveEffects();
    if (lf.join() !== this.liveFx.join()) this.liveFx = lf;
    this.stage = stage;
    this.drawn = this.drawnNow;
    this.look = look;
    this.frames = frames;
    const st: Record<string, PlayerStatus> = {};
    for (const l of this.show.cueLists) st[l.id] = this.engine.status(l.id);
    this.status = st;
    const held = Object.values(st).some((x) => x.paused);
    if (held !== this.fadesHeld) this.fadesHeld = held;
    // (a fog stop lasts until a cue that fogs comes on: looked at against the same copy of where the
    // lists are that it was taken from, so a reload's or a lowered panel rate's older copy can't end it)
    if (this.hazeStopAt) this.hazeNext();
    // the open list's cue on stage changed (GO, an auto-advance, a jump): the selection comes along
    const on = st[this.currentList]?.cue ?? '';
    if (on !== this.followed) { this.followed = on; if (on && this.followSel && !this.unseen) this.cueSel = [on]; }
    // (the pictures update right after this task: timed from here to the next one)
    pingAfter(() => load.did(performance.now() - t0));
  }
  private saidBroken = new Set<string>();
  private beatSyncAt = 0;
  private frame() {
    // (a look changed off stage: only Program shows it, and it ends when the look is gone)
    if (this.unseen && !this.unseen.fresh && !this.unseenCue) this.leaveUnseen();
    this.swapUnseen(this.view === 'program');
    const un = this.unseen?.shown ? this.unseen : null;
    this.engine.programmer = un ? un.aside : this.progSnap;
    this.stepFade();
    this.engine.grandMaster = this.grandMaster;
    this.engine.fxSpeed = this.fxSpeed; this.engine.fxSize = this.fxSize;
    this.engine.gentle = this.livingRoom ? GENTLE_LEVEL : 0;
    this.engine.groupMasters = this.groupMasters;
    this.listener.poll();
    // Loudness for the sound effects: quick up, slower down (like a meter). Not listening: they sit
    // at full (a plain look), not dark. The input silent (between tracks, the booth out turned
    // down, a muted channel): back up to full over about a second, as with ♪ off, until there's
    // sound again (they went dark, and nothing said why, review 26).
    if (this.music.on && this.music.silent) this.engine.sound += (1 - this.engine.sound) * 0.06;
    else {
      const lv = this.music.on ? this.music.level : 1;
      this.engine.sound = lv > this.engine.sound ? lv : this.engine.sound * 0.85 + lv * 0.15;
    }
    this.engine.bpm = this.bpm;
    // a song playing (and nobody before it owns the tempo): the beat clock is the song's
    const tl = this.show.timeline, tb = tl?.bpm;
    // (the clock, not the position: counting in, it runs before the song's start, and the beats with it)
    if (this.tempoSource === 'song' && tl && tb !== undefined)
      this.engine.syncBeats(beatAt(tl, this.timeline.clock) ?? (this.timeline.clock - (tl.offset ?? 0)) * tb / 60);
    // Otherwise the output thread's beat clock is steered onto this page's once a second (glided,
    // either way): they started at different moments, so the effects on the wire ran up to half a
    // beat off Auto GO and the steps the stage here shows.
    else if (performance.now() - this.beatSyncAt > 1000) { this.beatSyncAt = performance.now(); this.engine.steerBeats(this.engine.beatTarget); }
    let live = $state.snapshot(this.live) as Record<string, Values>;
    // the haze for the night (R35-5): under every held button, paused by Blackout
    if (this.hazeOn && !this.blackout) live = this.withHaze(live);
    // (picked cells: just them, the rest of their light dark, so they're easy to find)
    // (Highlight while a look is changed off stage: there too)
    const onStage = live;
    if (un) live = {};
    if (this.highlight) for (const id of this.selected) {
      const cs = this.cellsPicked(id);
      if (!cs.length) { live[id] = { ...live[id], intensity: 1, color: { r: 1, g: 1, b: 1 }, strobe: 0, ...(this.highlightTint ?? {}) }; continue; }
      // (the light dark, just its picked cells on top)
      const cells: Record<string, CellValues> = {};
      for (const k of cs) cells[k] = { intensity: 1, color: { r: 1, g: 1, b: 1 } };
      live[id] = { ...live[id], intensity: 0, strobe: 0, cells };
    }
    if (this.highlight && this.highlightSolo) for (const f of this.show.fixtures) if (!this.selected.includes(f.id)) live[f.id] = { ...live[f.id], intensity: 0, fog: 0, haze: 0 };
    // Lowlight: stepping through a selection with Highlight on, the others of it stay faintly on
    // (where they are is seen, the one being focused stands out), as desks do
    if (this.highlight && this.stepAll && this.lowlight > 0)
      for (const id of this.stepAll) if (!this.selected.includes(id) && !live[id]) live[id] = { intensity: this.lowlight, color: { r: 1, g: 1, b: 1 }, strobe: 0 };
    if (un) { un.engine.live = live; live = onStage; }
    if (this.settingUp) for (const [id, v] of Object.entries(this.settingUp)) live[id] = { ...live[id], ...v };
    this.engine.live = live;
    this.engine.overlay = this.testOverlay;      // (the channel wizard: under the machines' gate)
    // the timeline's curves: its effect bars' knobs where the song is (only while it plays; the same
    // object while nothing changes, so the output thread isn't told again)
    const song = this.show.timeline;
    const inSong = this.timeline.playing || !!this.parked;
    this.engine.fxOver = inSong && song?.items.some((i) => i.curves) ? curvesAt(song.items, this.timeline.position) : NO_OVER;
    let levels = inSong && song?.levels ? levelsAt(song.levels, this.timeline.position) : NO_LEVELS;
    if (!this.timeline.playing && this.parked && levels !== NO_LEVELS) levels = Object.fromEntries(Object.entries(levels).filter(([id]) => this.parked!.stamps.get(id) === this.engine.status(id).stamp));
    this.engine.levelOver = levels;
    this.engine.ghost = this.ghostValues();
    // the output thread gets what changed (its own engine works out the frames that go out)
    // (blind with nothing frozen, a tab that started blind: the thread sends nothing either)
    const blindOut = this.output === 'live' || this.handedOver ? null : this.blindFrames();
    // (handed over, R32-2: nothing at all, to any box)
    const silent = this.quiet || this.handedOver || (this.output !== 'live' && !blindOut);
    this.thread.sync(this.engine, this.show, silent, blindOut, this.bridges,
      this.show.outputs.devices.find((d) => d.host === LINK)?.proto ?? 'artnet');
    // (nothing from this page reaches a box: the thread serves every one that's there, or nothing goes
    // out; and how late the thread itself is)
    const safe = silent || this.bridges.every((b) => b.state !== 'ready' || this.thread.serves(b));
    // (the other windows here hear which boxes this one sends to, R32-1)
    this.senders.tick(performance.now(), silent ? [] : this.bridges.filter((b) => b.state === 'ready').map((b) => b.host), this.show.meta.name);
    load.outputSafe = safe;
    load.threadLate = this.thread.running && !this.thread.stats.quiet ? this.thread.stats.late : 0;
    // The screen's engine works a frame out when something shows it: the panels and the plan (every
    // frame, or every n-th while the computer is busy, perf/load.svelte.ts; a fresh start or a change
    // of look at once), a 3D stage drawing (it reads every frame), or a box this page sends to. On the
    // frames in between only its clocks move on (Auto GO and the beat keep their time); what plays
    // goes by the clock, so the next frame worked out is the same as it would have been. (It worked
    // out all of every frame, 40 a second, while the screen showed every 6th: review 28.)
    const showNow = ++this.uiN >= load.uiEvery || this.shownRev !== this.rev;
    const work = showNow || !safe || !!un || this.engine.armed || performance.now() - this.drew3d < 300;
    const t = performance.now();
    let frames: Map<number, Uint8Array> | null = null, shows: Frame | null = null;
    if (work) {
      // (what Record would store: only for the screen's copy)
      this.engine.wantLook = showNow;
      let f: Frame;
      try { f = this.engine.tick(); } finally { this.engine.wantLook = true; }
      frames = f.frames; shows = f;
      if (un) {
        un.engine.programmer = this.progSnap; un.engine.bpm = this.bpm; un.engine.syncBeats(this.engine.beatCount);
        shows = un.engine.tick();
      }
      this.stageNow = shows.stage;
      // ---- what goes out from this page (a box the thread doesn't serve, older firmware), before the screen
      // A universe nothing drives any more (last fixture removed, wizard closed) gets zeros for a
      // couple of seconds, so the box doesn't keep showing the last value until its source timeout.
      for (const u of frames.keys()) this.recentUnis.set(u, t);
      for (const [u, at] of this.recentUnis) {
        if (frames.has(u)) continue;
        if (t - at > 2000) this.recentUnis.delete(u); else frames.set(u, new Uint8Array(512));
      }
    } else this.engine.advance();
    if (this.engine.blackout !== this.bo) this.bo = this.engine.blackout;   // a cue action changed it (at once: the Blackout key toggles from it)
    if (this.engine.armed) this.keepHeld();
    // Changes go out at once, a static look as a 4 Hz heartbeat (the bridge decides). Not before
    // anything plays after a fresh start: the box keeps holding the look it had (a tablet switched
    // off and on again mustn't black out the bar it was lighting).
    if (this.quiet && ([...this.engine.players.values()].some((p) => p.running) || Object.keys(this.engine.programmer).length || this.engine.liveEffects().length
      || Object.keys(this.live).length || this.hazeOn || this.testOverlay || this.settingUp || (this.highlight && !un) || this.blackout || this.grandMaster < 1)) this.quiet = false;
    if (!this.quiet && this.outLockFor !== this.showId) void this.takeOutput();
    if (frames && shows) {
      // live: this frame; blind: the look that was out when it went blind, nothing new
      const out = this.output === 'live' ? frames : this.blindFrames();
      // (not where the output thread sends: a late frame from here would put an older look back)
      if (!this.quiet && !this.handedOver && out) for (const b of this.bridges) { if (this.thread.serves(b)) continue; for (const [uni, data] of out) b.send(uni, data, t); }
      if (this.output === 'live' && !this.quiet) this.lastSent = frames;
      // (what the pictures draw, after the frame has gone out: nothing the screen does comes before it)
      this.ledFrom = { stage: shows.stage, frames: shows.frames }; this.ledMemo = null;
    }
    for (const b of this.bridges) b.watch?.();      // (a box's window shut: said at once, whoever sends to it)
    // ---- then the rest
    // an effect that can't run is left out (engine.ts): said once, by name
    for (const [id, why] of this.engine.broken) if (!this.saidBroken.has(id)) {
      this.saidBroken.add(id);
      ui.warn(`"${this.show.effects.find((e) => e.id === id)?.name ?? id}" can't run (${why}), so it's left out. Everything else goes on.`, 8000);
    }
    for (const id of this.saidBroken) if (!this.engine.broken.has(id)) this.saidBroken.delete(id);
    // Auto GO: on every n-th bar (4 beats) of the beat clock, GO on the list Live plays. Never on a
    // staff page of looks (no GO there: its looks are tapped, not stepped).
    // Its bars count from the 1 (engine.downbeat: set by the DJ, a MIDI clock or the music), so a
    // change every 8 bars is on the phrase; by the energy, how many bars and which look follow the
    // music (a new pace counts its bars anew, no change for that alone).
    if (this.autoGo > 0 && this.livePage?.go !== false) {
      const every = this.autoEvery, bar = this.autoBarNow(every);
      // Auto GO goes round: at the end of the list it starts over (a party doesn't stop on the last look)
      const l = this.liveList;
      // (not right after a GO by hand: the next one waits for the bar after, staying on the beat)
      // (a breakdown heard: a calm look on the next bar, not after the bars counted so far)
      const sec = this.autoEnergy && !this.autoMood && this.music.on ? this.music.section : 'none', bar1 = Math.floor((this.engine.beatCount - this.downbeatNow) / 4);
      if (sec !== this.autoSection) { if (sec === 'breakdown' && this.autoSection !== 'none') this.autoSoon = bar1; this.autoSection = sec; }
      const ok = !!l && l.cues.length > 1 && this.engine.beatCount >= this.autoSkip && !this.autoHeld;   // (one look has nowhere to go)
      if (this.autoSoon >= 0 && bar1 > this.autoSoon) { this.autoSoon = -1; if (ok) { this.autoStep(l!, this.energyNow); this.autoBar = -1; } }
      else if (this.autoBar >= 0 && every === this.autoEveryWas && bar !== this.autoBar && ok) this.autoStep(l!, this.autoWant);
      this.autoBar = bar; this.autoEveryWas = every;
    } else this.autoBar = -1;
    // (the drop's hit, a bar long)
    if (this.hitUntil >= 0 && this.engine.beatCount >= this.hitUntil) { this.hitUntil = -1; this.fireWidget(AUTO_DROP, false); }
    { const bb = (((Math.floor(this.engine.beatCount + 1e-6) - this.downbeatNow) % 4) + 4) % 4; if (bb !== this.barBeat) this.barBeat = bb; }
    const nowMs = performance.now();
    for (const [w, until] of Object.entries(this.fogUntil)) if (nowMs >= until) this.expire(w);
    // ---- what the screen shows: every frame, or every n-th while the output needs the time
    // (perf/load.svelte.ts); a fresh start or a change of look shows at once
    if (showNow && shows && frames) { this.uiN = 0; this.shownRev = this.rev; this.publish(shows.stage, shows.look, frames); }
    this.remote.tick(t);
    this.timeline.tick();
    if (t - this.schedAt > 5000) { this.schedAt = t; this.runSchedule(); }
    this.savePlayback(t);
  }

  // ---- undo / redo (whole-show snapshots: shows are small, and this can't get out of sync)
  // Close the current undo step: whatever changed since the last one becomes a step of its own.
  // Called before every discrete action, so quick actions in a row stay separate steps.
  // Also saves the show (when it changed).
  // Called before a change (so undo has the state before it), and by the save timer. Before a
  // change it also books a save for the change that follows: the click's own save (booked on
  // pointerup, before the click handler ran) was just cancelled, and a browser killed before the
  // next click lost the change.
  // a key whose press made its own save and undo step (U, R): its keyup books no compare of the show
  keySaved = '';
  holdUndo = false;                 // a drag in progress (the 3D gizmo): one undo step for all of it, at the end
  checkpoint(fromTimer = false) {
    // (a tempo set live a moment ago goes into the step it's in first: never a step of its own)
    if (this.liveBpm !== null || this.liveHaze !== null) this.keepLiveTempo();
    // (before an action: what it changes comes right after this, so the output thread gets the show
    // with the next frame; from the save timer the text made here is the show as it is)
    if (!fromTimer) this.thread.showChanged();
    if (fromTimer && this.holdUndo) return;
    this.savePending = false;
    clearTimeout(this.dirtyTimer);
    if (!fromTimer) this.dirtyTimer = setTimeout(() => this.checkpoint(true), 350);
    this.saveDue = !fromTimer;
    let json = JSON.stringify(this.show);
    // (guest mode: what a guest may not change goes back as the house had it, said, R32-4)
    if (json !== this.lastSnap && this.guest.on) {
      const g = this.guest.guard(json);
      if (g) {
        reconcile(this.show, rawTypes(JSON.parse(g.json) as Show), { moved: false });
        this.pointAtWhatIs(); this.engine.refresh();
        json = JSON.stringify(this.show);
        ui.toast(`Guest mode: ${g.said.join('; ')}. The house operator ends guest mode (the padlock on Live, or the Guest chip at the top).`, 6000);
      }
    }
    if (fromTimer) this.thread.showJsonIs(json, true);
    if (json === this.lastSnap) return;
    if (!fromTimer) this.thread.showJsonIs(json);  // (the text is made anyway: the thread gets it as it is)
    this.changedAt = new Date().toISOString();
    const before = this.lastSnap;
    this.history.push(json);
    if (before) this.versions.stepped(this.showId, before);
    this.progMark = JSON.stringify(this.programmer);
    this.rev++;
    this.canUndo = true; this.canRedo = false;
    this.persist(json);
    this.saveUndo();
  }
  // The last undo steps survive a reload in this tab (sessionStorage: per tab, gone with it).
  // Written when things are quiet (a big show's steps are megabytes, and the write blocks), and
  // right away when the tab is going away or hidden.
  private undoTimer: ReturnType<typeof setTimeout> | undefined;
  private saveUndo(now = false) {
    clearTimeout(this.undoTimer);
    if (!now) { this.undoTimer = setTimeout(() => this.saveUndo(true), 1500); return; }
    // (too big or blocked: undo just doesn't survive a reload. Patches: a few hundred small steps fit)
    const steps = this.history.kept(UNDO_KEPT_BYTES, UNDO_KEPT_STEPS);
    // (the show's meta as it is in that text: a reload stamps a new "modified" into it, see loadUndo)
    let meta: string | undefined;
    try { meta = steps.length ? JSON.stringify((JSON.parse(this.lastSnap) as Show).meta) : undefined; } catch { /* no steps kept then */ }
    UNDO_TAB.set({ id: this.showId, top: this.lastSnap.length, hash: hashText(this.lastSnap), meta, v: 2, steps, fv: FORMAT_VERSION });
  }
  private loadUndo() {
    const u = UNDO_TAB.get();
    // (steps from another version of the show format, before an update: not brought back; patches
    // only onto exactly the text they were made from)
    if (u?.id !== this.showId || u.top !== this.lastSnap.length || u.fv !== FORMAT_VERSION || !Array.isArray(u.steps)) return;
    if (u.v !== 2) {
      if (u.steps.some((x) => typeof x !== 'string')) return;
      this.history.restore(u.steps);
    } else {
      // (the text the steps go back from: this one, or this one with the meta it had then; the
      // show as stored got a newer "modified" when it was written)
      const now = this.lastSnap, meta = JSON.stringify(this.show.meta);
      const then = u.hash === hashText(now) ? now : u.meta && now.includes(meta) ? now.replace(meta, () => u.meta!) : '';
      if (!then || u.hash !== hashText(then)) return;
      this.history.top = then;
      this.history.restore(u.steps);
      this.history.retop(now);
    }
    this.canUndo = this.history.undoDepth > 0;
  }
  // (`undoFloor`: a dialog that counts as one place to be in: Undo inside it goes back to where it
  // opened, not further, or it took the lights away that were being set up)
  undoFloor: string | null = null;
  holdUndoHere() { this.checkpoint(); this.undoFloor = this.lastSnap; }
  // The programmer as it was at the last show change: Ctrl+Z after a tweak takes the tweak back first
  // ("oops, wrong colour"), desk style. It took back the look just recorded and kept the wrong
  // value on stage, review 17.
  private progMark = '{}';
  undo() {
    this.checkpoint();
    const prog = JSON.stringify(this.programmer);
    if (prog !== this.progMark && this.view !== 'live') {
      const was = prog;
      this.programmer = JSON.parse(this.progMark);
      ui.toast('The programmer is back as it was', 4000, { label: 'Redo', run: () => { this.programmer = JSON.parse(was); } });
      return;
    }
    if (this.undoFloor !== null && this.lastSnap === this.undoFloor) return ui.toast('That was everything changed in here. Close it to go back further', 3000);
    const aim = this.aimStep?.snap === this.lastSnap ? this.aimStep : null, pre = this.lastSnap;
    this.step(false);
    if (aim && this.lastSnap !== aim.snap) this.putProgAims(aim.was);
    // (back onto that step, from "Move with it" made after it: its aims in the programmer again)
    else if (!aim && this.aimStep?.with === pre && this.lastSnap === this.aimStep.snap) this.putProgAims(this.aimStep.now);
    this.progMark = JSON.stringify(this.programmer);
  }
  // "Done. [Undo]": the Undo undoes this, and only while nothing else has changed since.
  toastUndo(text: string) {
    this.checkpoint();
    const mark = this.lastSnap;
    ui.toast(text, 6000, { label: 'Undo', run: () => {
      if (JSON.stringify(this.show) === mark && this.lastSnap === mark) this.undo();
      else ui.toast('Something else changed since: Ctrl+Z steps back one change at a time', 4000);
    } });
  }
  redo() {
    this.checkpoint();
    const pre = this.lastSnap;
    this.step(true);
    if (this.aimStep && pre !== this.lastSnap && this.lastSnap === this.aimStep.snap) this.putProgAims(this.aimStep.now);
    // ("Move with it" again: the programmer's aims as they were before the move)
    else if (this.aimStep?.with && pre === this.aimStep.snap && this.lastSnap === this.aimStep.with) this.putProgAims(this.aimStep.was);
    this.progMark = JSON.stringify(this.programmer);
  }
  // Would the next undo (or redo) take cues out of the show? On Live, Ctrl+Z took the last recorded
  // cues out of a play in the middle of it.
  stepRemovesCues(redo = false): boolean {
    const top = this.history.peek(redo);
    if (top === undefined) return false;
    try {
      const then = new Set((JSON.parse(top) as Show).cueLists.flatMap((l) => l.cues.map((c) => c.id)));
      return this.show.cueLists.some((l) => l.cues.some((c) => !then.has(c.id)));
    } catch { return false; }
  }
  private step(redo: boolean) {
    const verb = redo ? 'Redone' : 'Undone';
    const now = this.plain;                  // the version being left, for saying what changed
    // (the history is on that step from here: its text is lastSnap, until the show is made like it)
    const cur = this.lastSnap, prev = this.history.move(redo);
    if (prev === undefined) return;
    const back = JSON.parse(prev) as Show;
    // The boxes are hardware, not part of the show's history: one added since stays (Ctrl+Z after a
    // look took the box away, the lights stood still and nothing said so); one removed comes back,
    // not connected. A step with nothing else in it isn't one: on to the next.
    const boxes = this.show.outputs.devices, stay = [...boxes, ...back.outputs.devices.filter((d) => !boxes.some((x) => x.host === d.host))];
    // (and while a song plays it stays the one that's up: a step that changed another one brought
    // that one up, its music and its lights in the middle of this one)
    const song = this.timeline.playing && keepSongUp(this.show, back);
    // (and its tempo with it: picking a song sets the show's tempo, in the same step)
    if (this.timeline.playing && back.settings.bpm !== this.show.settings.bpm && this.show.timeline?.bpm === this.show.settings.bpm) back.settings.bpm = this.show.settings.bpm;
    const hw = JSON.stringify(stay) !== JSON.stringify(back.outputs.devices) || song;
    if (hw) {
      back.outputs.devices = JSON.parse(JSON.stringify(stay));
      if (JSON.stringify(back) === cur) {
        this.history.unmove(redo); this.canUndo = this.history.undoDepth > 0; this.canRedo = this.history.redoDepth > 0;
        if (redo ? this.history.redoDepth : this.history.undoDepth) this.step(redo); else ui.toast(verb === 'Undone' ? 'Nothing left to undo' : 'Nothing left to redo', 2000);
        return;
      }
    }
    const rec = verb === 'Undone' && this.recUndo?.snap === prev ? this.recUndo : null;
    const lockedNow = this.show.pages.some((p) => p.locked), lockPage = this.show.settings.lockPage;
    const recLive = !!rec && this.engine.status(rec.list).cue === rec.cue;     // (not moved on since)
    let said = '';
    try { said = verb === 'Undone' ? describeChange(back, now) : describeChange(now, back); } catch { /* only the message */ }
    // (only what differs changes: the rest keeps its identity, so only that is drawn again; the whole
    // show replaced took most of a second on a big rig, H8)
    const lockedBack = back.pages.some((p) => p.locked) || !!back.settings.lockPage, note = { moved: false };
    reconcile(this.show, rawTypes(back), note);
    // (the lock as it is now, whatever the step had)
    for (const p of lockedNow ? this.ownPages() : this.show.pages) { if (lockedNow) p.locked = true; else delete p.locked; }
    if (lockedNow && lockPage) this.show.settings.lockPage = lockPage; else delete this.show.settings.lockPage;
    // (the show's text is the step's, unless the lock changed it or a field came back in another
    // place: making it again from the live show is most of the undo's time on a big rig)
    this.lastSnap = lockedNow || lockedBack || note.moved || hw ? JSON.stringify(this.show) : prev;
    this.thread.showJsonIs(this.lastSnap, true);          // (that's the show: not made into text again)
    this.rev++;
    this.changedAt = new Date().toISOString();
    this.canUndo = this.history.undoDepth > 0; this.canRedo = this.history.redoDepth > 0;
    this.pointAtWhatIs();
    // a Record taken back: its programmer, its list where it was, its effects by hand again
    // (only from Program: on Live, the Undo button, its programmer froze the stage over every GO after)
    if (rec && this.view !== 'live' && !this.show.cueLists.some((l) => l.cues.some((c) => c.id === rec.cue))) {
      this.recUndo = null;
      // (what was set since stays: it's newer)
      this.onStage(() => { this.programmer = { ...rec.prog, ...($state.snapshot(this.programmer) as Record<string, Values>) }; });
      const l = this.show.cueLists.find((x) => x.id === rec.list), i = l ? l.cues.findIndex((c) => c.id === rec.was) : -1;
      if (recLive && l && i >= 0) this.engine.jumpTo(l.id, i, 0);
      else if (recLive && l) this.engine.stop(l.id);
      if (rec.fx.length) { this.engine.giveBackEffects(rec.fx); this.liveFx = this.engine.liveEffects(); }
    }
    // (a look on stage whose cue the step changed: the stage follows, as it did when it was changed)
    this.engine.refresh();
    this.syncBridges();
    this.persist(this.lastSnap);
    this.saveUndo();
    if (said) ui.toast(`${verb}: ${said}`, 2500);
    this.stepSaid = said;
  }
  stepSaid = '';                    // what the last undo or redo did (the console's line says it)
  // After the show was swapped for another version of it (undo, redo, a version brought back): a
  // selection can't point at things that are gone now
  private pointAtWhatIs() {
    const fx = new Set(this.show.fixtures.map((f) => f.id));
    if (this.selected.some((id) => !fx.has(id))) this.selected = this.selected.filter((id) => fx.has(id));
    const cues = new Set(this.show.cueLists.flatMap((l) => l.cues.map((c) => c.id)));
    if (this.cueSel.some((id) => !cues.has(id))) this.cueSel = this.cueSel.filter((id) => cues.has(id));
    for (const id of Object.keys(this.programmer)) if (!fx.has(id)) delete this.programmer[id];
    const effects = new Set(this.show.effects.map((e) => e.id));
    if (ui.fxSel.some((id) => !effects.has(id))) ui.fxSel = ui.fxSel.filter((id) => effects.has(id));
    // nor the open cue list, the list GO plays, or the live page
    const lists = this.show.cueLists;
    if (!lists.some((l) => l.id === this.currentList)) this.currentList = lists[0]?.id ?? '';
    if (this.goList && !lists.some((l) => l.id === this.goList)) this.goList = '';
    if (this.page && !this.pages.some((p) => p.id === this.page)) this.page = '';
  }

  // ---- the designer's notes (R30-5, model/notes.ts): their own list in the show, never on Live
  // The cue on stage, for a note: the list Live plays, its cue on stage (nothing playing: none)
  noteCueNow(): { list: string; cue: string; label: string } | null {
    const l = this.liveList, st = l ? this.engine.status(l.id) : undefined;
    const c = l && st?.running ? l.cues[st.at] : undefined;
    return l && c ? { list: l.id, cue: c.id, label: `${cueNumber(l, st!.at)} ${c.name}` } : null;
  }
  // A note taken (at the cue it was opened at): nothing on stage changes, it's one undo step
  addNote(text: string, at: { list: string; cue: string; label: string } | null = this.noteCueNow()): DesignerNote | null {
    const t = text.trim().slice(0, NOTE_MAX);
    if (!t) return null;
    this.checkpoint();
    const run = this.show.settings.notesRun;
    const n: DesignerNote = { id: newId('n'), at: new Date().toISOString(), text: t, ...(at ?? {}), ...(run ? { run } : {}) };
    if (!this.show.notes) this.show.notes = [];
    this.show.notes.push(n);
    this.markDirty(0);
    return n;
  }
  private noteOf(id: string) { return this.show.notes?.find((n) => n.id === id); }
  tickNote(id: string, done: boolean) {
    const n = this.noteOf(id);
    if (!n || !!n.done === done) return;
    this.checkpoint();
    if (done) n.done = true; else delete n.done;
    this.markDirty(0);
  }
  editNote(id: string, text: string) {
    const n = this.noteOf(id), t = text.trim().slice(0, NOTE_MAX);
    if (!n || !t || n.text === t) return;
    this.checkpoint();
    n.text = t;
    this.markDirty(0);
  }
  deleteNote(id: string) {
    const notes = this.show.notes, i = notes?.findIndex((n) => n.id === id) ?? -1;
    if (!notes || i < 0) return;
    this.checkpoint();
    notes.splice(i, 1);
    if (!notes.length) delete this.show.notes;
    this.toastUndo('Note deleted');
  }
  // the run new notes are taken in ("Dress 2"); empty: none
  setNotesRun(name: string) {
    const r = name.trim().slice(0, RUN_MAX);
    if ((this.show.settings.notesRun ?? '') === r) return;
    this.checkpoint();
    if (r) this.show.settings.notesRun = r; else delete this.show.settings.notesRun;
    this.markDirty(0);
  }
  printNotes(list?: DesignerNote[]) { return openPaper(notesHtml(this.show, list), true); }
  exportNotes(kind: 'text' | 'csv', list?: DesignerNote[]) {
    const s = $state.snapshot(this.show) as Show;
    if (kind === 'csv') download(new Blob(['\uFEFF' + notesCsv(s, list)], { type: 'text/csv;charset=utf-8' }), `${fileName(this.show)}-notes.csv`);
    else download(new Blob([notesText(s, list)], { type: 'text/plain;charset=utf-8' }), `${fileName(this.show)}-notes.txt`);
  }

  // An e2e's clock (window.__luxdmxClock.skip in a dev build, app/clock.ts): the cue engine's time, on
  // the page and in the output thread, moved on by `seconds`. Fades, waits and follows finish, effects
  // move on; the page's own timers (holds, toasts, the save) don't. Never called in a show.
  skipClock(seconds: number): number { const s = moveEngineClock(seconds); this.thread.clockMoved(); return s; }

  // ---- versions (R30-3) and what changed (R30-4)
  // Keep the show as it is now as a version (by hand: always, even when it's the same as the last)
  keepVersionNow(label?: string) {
    this.checkpoint();
    // (asked for and not kept, the browser's storage full or blocked: said, not a button that did nothing)
    // (pinned: kept by hand, it never goes for the limits, R35-6; Unpin lets it go like the others)
    return this.versions.keep(this.showId, this.lastSnap, 'hand', label || undefined, true).then((m) => {
      if (!m) ui.warn("Couldn't keep a version: this browser's storage is full or blocked. Save the show as a file to be safe: Shows, Save as file.", 10000);
      return m;
    });
  }
  // A version (or a file's text) against the show as it is now
  compareWith(text: string): Comparison {
    this.checkpoint();
    const older = parseShow(text);              // (an older format: brought up to date, as when opened)
    return compareShows(older, JSON.parse(this.lastSnap) as Show);
  }
  async compareVersion(id: string): Promise<Comparison | null> {
    const text = await readVersion(id);
    return text ? this.compareWith(text) : null;
  }
  // The show goes back to a version: one undo step, and the show as it is now kept as a version
  // first. The boxes, the show's own id and name, and a lock's PIN stay as they are now (they're
  // this computer's and this show's, not its history).
  async restoreVersion(id: string, said?: string, undone?: () => void): Promise<boolean> {
    const v = this.versions.list.find((x) => x.id === id);
    const text = await readVersion(id);
    if (!text) { ui.warn('That version is gone from this browser', 6000); return false; }
    let back: Show;
    try { back = parseShow(text); } catch (e) { ui.warn(`That version can't be opened (${(e as Error).message})`, 8000); return false; }
    this.checkpoint();
    const when = v ? versionWhen(v.at) : 'that version';
    void this.versions.keep(this.showId, this.lastSnap, 'restore', `Before going back to ${when}`);
    back.outputs.devices = $state.snapshot(this.show.outputs.devices) as Show['outputs']['devices'];
    back.meta = { ...($state.snapshot(this.show.meta) as Show['meta']) };
    if (this.show.settings.lockPin) back.settings.lockPin = this.show.settings.lockPin; else delete back.settings.lockPin;
    for (const p of back.pages) delete p.locked;
    delete back.settings.lockPage;
    reconcile(this.show, rawTypes(back), { moved: false });
    this.pointAtWhatIs();
    this.engine.refresh();
    this.checkpoint();
    ui.toast(said ?? `Back to the version of ${when}${v ? ` (${whySaid(v).toLowerCase()})` : ''}. The show as it was is kept as a version, and Undo takes this back`, 8000, { label: 'Undo', run: () => { this.undo(); undone?.(); } });
    return true;
  }
  // One bridge per box in the show; boxes that stay keep their connection.
  private syncBridges() {
    const hosts = this.show.outputs.devices.map((d) => d.host);
    for (const b of this.bridges) if (!hosts.includes(b.host)) b.close();
    this.bridges = hosts.map((h) => this.bridges.find((b) => b.host === h) ?? this.makeBridge(h));
  }

  // ---- patch
  addFixtures(typeId: string, mode: string, count: number, universe: number, name: string, start?: number): string {
    this.checkpoint();
    const t = this.types.get(typeId);
    if (!t) return 'unknown fixture type';
    if (t.source !== 'generic' && !this.show.fixtureTypes.some((x) => x.id === t.id)) this.show.fixtureTypes.push(rawType(JSON.parse(JSON.stringify(t))));
    const m0 = modeOf(t, mode), width = m0?.channels.length ?? 1;
    const need = isWide(m0) ? spansOf({ universe: 0, address: 1 }, m0).length : 0;
    let nextUni = universe;
    // On the stage clear of the lights already there (a row of their own, or the freest spots)
    const spots = placeNew(this.show.fixtures, count);
    // more of a name already there carry on its numbering (Front 7 to 12, not a second Front 1)
    const same = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: (\\d+))?$`);
    const taken = this.show.fixtures.map((f) => same.exec(f.name)).filter((m): m is RegExpExecArray => !!m).map((m) => Number(m[1] ?? 1));
    const first = taken.length ? Math.max(...taken) + 1 : 1;
    // (a start address that runs them past channel 512: said before any goes in, not half a patch)
    if (start && !need && start + count * width - 1 > 512)
      return `${count} × ${width} channels from ${start} would run past channel 512 of universe ${universe}: start at ${Math.max(1, 513 - count * width)} at most, or put them on another universe`;
    const before = this.show.fixtures.length;
    let uni = universe;
    for (let i = 0; i < count; i++) {
      // A given start address puts them back to back from there; otherwise after what's patched,
      // and the ones that don't fit there go on the next universe with room (as the Add dialog
      // says: "the other 2 go on universe 1"; it added half and then said "full", review 21).
      // Too big for one universe: from channel 1 of the first run of free universes.
      if (need) while (nextUni < 32767 && !this.universesFree(nextUni, need)) nextUni++;
      let address = need ? 1 : start ? start + i * width : this.nextFree(uni, width);
      if (!need && !start && address < 1) { const r = this.roomFor(uni + 1, width); if (r) { uni = r.universe; address = r.address; } }
      if (address < 1 || (!need && address + width - 1 > 512) || (need && nextUni >= 32767)) {
        // (all or none: never half a patch and a "full")
        const n = this.show.fixtures.length - before;
        this.show.fixtures.splice(before);
        return `Only ${n} of the ${count} fit from universe ${universe} on: none added`;
      }
      this.show.fixtures.push({
        id: newId('f'), name: count > 1 || taken.length ? `${name} ${first + i}` : name, typeId, mode: modeOf(t, mode)?.name ?? mode,
        universe: need ? nextUni : uni, address, x: spots[i].x, y: spots[i].y,
      });
      if (need) nextUni += need;
    }
    numberFixtures(this.show.fixtures);
    this.aimStandard();
    return '';
  }
  // New lights do in every look what `like` does there: its values in every cue (not its raw
  // channels when the types differ), its groups, its effects, its own preset positions.
  playAlong(ids: string[], like: string) {
    const src = this.show.fixtures.find((f) => f.id === like);
    if (!src || !ids.length) return 0;
    const sameType = (id: string) => this.show.fixtures.find((f) => f.id === id)?.typeId === src.typeId;
    // (cells only to a light of the same cell shape: the same type, mode and wiring)
    const copy = (v: Values, id: string): Values => { const c: Values = JSON.parse(JSON.stringify(v)); if (!sameType(id)) this.fitValues(c, this.caps(id)); if (c.cells && this.cellShape(id) !== this.cellShape(like)) delete c.cells; return c; };
    let cues = 0;
    for (const l of this.show.cueLists) for (const c of l.cues) {
      const v = c.values[like];
      if (!v) continue;
      cues++;
      for (const id of ids) c.values[id] = rawCells(copy(v, id));
    }
    for (const g of this.show.groups) if (g.fixtures.includes(like)) for (const id of ids) if (!g.fixtures.includes(id)) g.fixtures.push(id);
    for (const e of this.show.effects) if (e.fixtures?.includes(like)) for (const id of ids) if (!e.fixtures.includes(id)) e.fixtures.push(id);
    for (const p of this.show.presets) if (p.perFixture?.[like]) for (const id of ids) p.perFixture[id] = copy(p.perFixture[like], id);
    this.engine.refresh();                       // (a running look takes them in at once)
    return cues;
  }
  // Several lights patched in one go (a pixel run, the hall's bars): a universe for all, addresses
  // one after the other from `start` (each after the last one's channels, plus `gap`), names
  // numbered from `name`. Unset parts stay as they are. One undo step.
  repatch(ids: string[], o: { universe?: number; start?: number; gap?: number; name?: string }) {
    const list = this.show.fixtures.filter((f) => ids.includes(f.id));
    if (!list.length) return;
    this.checkpoint();
    let at = o.start;
    list.forEach((f, i) => {
      if (o.universe !== undefined) f.universe = o.universe;
      if (at !== undefined) { f.address = at; at += (this.modeOf(f.id)?.channels.length ?? 1) + (o.gap ?? 0); }
      if (o.name) f.name = `${o.name} ${i + 1}`;
    });
    this.markDirty(0);
  }
  nextFree(universe: number, width: number): number {
    if (width > 512) return this.universesFree(universe, Math.ceil(width / 510)) ? 1 : -1;
    let end = 0;
    for (const f of this.show.fixtures) if (!f.absent) for (const s of spansOf(f, this.modeOf(f.id))) if (s.universe === universe) end = Math.max(end, s.at + s.count);
    return end + width <= 512 ? end + 1 : -1;
  }
  // Universes pixel lights are patched on that no connected box says it plays: a pixel port set to
  // another universe, or a box too old to name its pixel ports.
  // ---- how a pixel light's LEDs really light (app/leds.ts)
  ledOf(id: string) { const f = this.show.fixtures.find((x) => x.id === id); return f ? ledOfLight(this, f) : undefined; }
  ledShown(stage: Record<string, Resolved>, frames: Map<number, Uint8Array>) { return ledShown(this, stage, frames); }
  unservedPixels() { return unservedPixels(this); }
  // nothing patched on these universes
  universesFree(universe: number, n: number): boolean {
    return !this.show.fixtures.some((f) => spansOf(f, this.modeOf(f.id)).some((s) => s.universe >= universe && s.universe < universe + n));
  }
  removeFixture(id: string) {
    this.show.fixtures = this.show.fixtures.filter((f) => f.id !== id);
    this.selected = this.selected.filter((s) => s !== id);
    delete this.programmer[id];
    for (const l of this.show.cueLists) for (const c of l.cues) delete c.values[id];
    for (const g of this.show.groups) g.fixtures = g.fixtures.filter((f) => f !== id);
    for (const e of this.show.effects) if (e.fixtures) e.fixtures = e.fixtures.filter((f) => f !== id);
    for (const p of this.show.presets) if (p.perFixture) delete p.perFixture[id];
  }
  // Another type for a light (a template's PAR swapped for yours): address and place stay; raw
  // channel values go, they were for the old channel layout. A white the new type shows another
  // way comes over: a colour temperature becomes that white as a colour on an RGB PAR (and a
  // whitish colour a temperature on a white-only light), so the looks still light it the same.
  // Another mode for a light (the Patch and Channels tabs): one Undo, its values refitted like a type
  // change, the lights after it moved where asked.
  setMode(id: string, name: string, moves: { id: string; to: number }[] = []) {
    const f = this.show.fixtures.find((x) => x.id === id), t = f && this.types.get(f.typeId);
    if (!f || !t || name === f.mode) return;
    this.checkpoint();
    this.swapType(f, t, name);
    for (const mv of moves) { const g = this.show.fixtures.find((x) => x.id === mv.id); if (g) g.address = mv.to; }
    this.engine.refresh();
    this.markDirty(0);
  }
  changeType(id: string, typeId: string, mode = '') {
    const f = this.show.fixtures.find((x) => x.id === id), t = this.types.get(typeId);
    if (!f || !t) return;
    this.checkpoint();
    this.swapType(f, t, mode);
    this.sayOutOfRange();
    this.engine.refresh();
    this.markDirty(0);
  }
  // (positions a swapped head can't reach: said once, after the swap)
  private sayOutOfRange() {
    const n = this.outOfRange;
    this.outOfRange = 0;
    if (n) ui.toast(`${n} position${n === 1 ? '' : 's'} in the looks ${n === 1 ? 'is' : 'are'} past what the new head can reach: ${n === 1 ? 'it goes' : 'they go'} as far as it can`, 7000);
  }
  // Another type or mode for a light, everywhere its values are. Its looks as they were (and its name
  // and own pan/tilt range) are kept with every venue that has it as it was, and put back when one of
  // them is picked again: each venue keeps its own version of the looks of a light that's another
  // model there, and a venue round trip loses nothing (R27-3, R27-4). `then`: runs after the new type
  // is on (a venue puts back its own version there), before what's kept is worked out.
  private swapType(f: Fixture, t: FixtureType, mode: string, rename = false, then?: () => void) {
    const before = this.lightSnap(f), was = this.kindNow(f), oldType = f.typeId, oldMode = f.mode;
    this.retype(f, t, mode);
    if (rename) this.nameForKind(f, was, t);
    then?.();
    this.keepFor(f, oldType, oldMode, before);
  }
  private lightSnap(f: Fixture): LightSnap {
    const id = f.id, slots = new Map<string, string>();
    for (const l of this.show.cueLists) for (const q of l.cues) if (q.values[id]) slots.set(`c:${q.id}`, JSON.stringify(q.values[id]));
    for (const p of this.show.presets) if (p.perFixture?.[id]) slots.set(`p:${p.id}`, JSON.stringify(p.perFixture[id]));
    return { slots, light: { name: f.name, panDeg: f.panDeg, tiltDeg: f.tiltDeg } };
  }
  // the venues a light is at with this type and mode (whose looks for it these are)
  private venuesWith(id: string, typeId: string, mode: string) {
    const t = this.types.get(typeId), m = modeOf(t, mode)?.name ?? mode;
    return (this.show.venues ?? []).filter((v) => { const p = v.patch[id]; return !!p && p.t === typeId && (p.m === undefined || p.m === mode || (modeOf(t, p.m)?.name ?? p.m) === m); });
  }
  private keepFor(f: Fixture, oldType: string, oldMode: string, before: LightSnap) {
    const vs = this.venuesWith(f.id, oldType, oldMode);
    if (!vs.length) return;
    const after = this.lightSnap(f), out: Record<string, KeptSlot> = {};
    for (const key of new Set([...before.slots.keys(), ...after.slots.keys()])) {
      const a = before.slots.get(key), b = after.slots.get(key);
      if (a !== b) out[key] = { ...(a ? { was: JSON.parse(a) } : {}), ...(b ? { now: JSON.parse(b) } : {}) };
    }
    const lw: Record<string, unknown> = {}, ln: Record<string, unknown> = {};
    for (const k of ['name', 'panDeg', 'tiltDeg'] as const) if (before.light[k] !== after.light[k]) { if (before.light[k] !== undefined) lw[k] = before.light[k]; if (after.light[k] !== undefined) ln[k] = after.light[k]; }
    if (Object.keys(lw).length || Object.keys(ln).length) out.light = { was: lw as Values, now: ln as Values };
    for (const v of vs) {
      if (Object.keys(out).length) { if (!v.kept) v.kept = {}; v.kept[f.id] = JSON.parse(JSON.stringify(out)); }
      else if (v.kept?.[f.id]) { delete v.kept[f.id]; if (!Object.keys(v.kept).length) delete v.kept; }
    }
  }
  // What a venue kept of a light, put back as it was there. (Entries from before format 1.3, only
  // `raw` and `cells`, are put back as they always were.)
  private restoreKept(id: string, kept: Record<string, KeptSlot>) {
    const cues = new Map(this.show.cueLists.flatMap((l) => l.cues.map((q) => [q.id, q] as const)));
    const f = this.show.fixtures.find((x) => x.id === id);
    for (const [key, k] of Object.entries(kept)) {
      if (key === 'light') {
        if (!f) continue;
        const w = (k.was ?? {}) as Record<string, unknown>;
        for (const a of ['name', 'panDeg', 'tiltDeg'] as const) {
          if (!(a in w) && !(a in (k.now ?? {}))) continue;
          if (w[a] === undefined) { if (a !== 'name') delete f[a]; } else (f as unknown as Record<string, unknown>)[a] = w[a];
        }
        continue;
      }
      const cue = key.startsWith('c:') ? cues.get(key.slice(2)) : undefined;
      const pre = key.startsWith('p:') ? this.show.presets.find((p) => p.id === key.slice(2)) : undefined;
      if (!cue && !pre) continue;                    // (deleted since)
      if (!('was' in k) && !('now' in k)) {           // (the old shape: raw and cells)
        const v = cue ? cue.values[id] : pre!.perFixture?.[id];
        if (!v) continue;
        if (k.raw) v.raw = k.raw;
        if (k.cells) v.cells = k.cells;
        continue;
      }
      const v = k.was ? JSON.parse(JSON.stringify(k.was)) as Values : undefined;
      if (cue) { if (v) cue.values[id] = v; else delete cue.values[id]; continue; }
      if (v) { if (!pre!.perFixture) pre!.perFixture = {}; pre!.perFixture[id] = v; }
      else if (pre!.perFixture) { delete pre!.perFixture[id]; if (!Object.keys(pre!.perFixture).length) delete pre!.perFixture; }
    }
  }
  private retype(f: Fixture, t: FixtureType, mode: string) {
    const id = f.id;
    // (another mode of the same type: channels set by number go along to the same channel in the new
    // mode, by name, else by what it does when there's one of those; the rest go. They used to stay
    // as they were and went out on whatever channel had that number now, review 15)
    const from = f.typeId === t.id ? modeOf(t, f.mode) : undefined;
    // (another head with another pan/tilt range: positions go over by their angle, so the beam lands
    // where it did; a range nobody knows keeps the fractions. A head of 540/270 swapped for 630/230
    // was 18 and 8 degrees off, R27-7)
    const oldT = this.types.get(f.typeId), oldPos = capsOf(modeOf(oldT, f.mode)).position;
    const scale = f.typeId === t.id || !oldPos ? undefined : (() => {
      const op = f.panDeg || oldT?.physical?.panDeg, ot = f.tiltDeg || oldT?.physical?.tiltDeg;
      const np = t.physical?.panDeg, nt = t.physical?.tiltDeg;
      const k = { pan: op && np && op !== np ? op / np : 1, tilt: ot && nt && ot !== nt ? ot / nt : 1 };
      // (its own range was the old head's: the new one goes by its type's)
      if (np && f.panDeg) delete f.panDeg;
      if (nt && f.tiltDeg) delete f.tiltDeg;
      return k.pan !== 1 || k.tilt !== 1 ? k : undefined;
    })();
    f.typeId = t.id; f.mode = modeOf(t, mode)?.name ?? t.modes[0]?.name ?? '';
    const to = modeOf(t, f.mode);
    const moved = from && to && from !== to ? channelMap(from, to) : undefined;
    const c = capsOf(to);
    // (cells the new type has too stay: a ring of 24 for another ring of 24)
    const fit = (v: Values | undefined) => { if (!v) return; const cells = v.cells, raw = v.raw; this.fitValues(v, c);
      if (moved && raw) { const r: Record<number, number> = {}; for (const [k, x] of Object.entries(raw)) { const n = moved.get(+k); if (n !== undefined) r[n] = x; } if (Object.keys(r).length) v.raw = r; } if (cells && c.cells > 1) { const kept = Object.fromEntries(Object.entries(cells).filter(([k]) => +k < c.cells)); if (Object.keys(kept).length) v.cells = rawCellMap(kept); } };
    for (const l of this.show.cueLists) for (const q of l.cues) fit(q.values[id]);
    for (const p of this.show.presets) fit(p.perFixture?.[id]);
    fit(this.programmer[id]);
    if (this.cellSel[id]) this.cellSel = {};                 // (its picked cells were the old type's)
    if (scale && capsOf(to).position) this.rescaleAim(id, scale);
  }
  // pan/tilt of one light by k around the middle (another range): cues, presets, the programmer; a
  // position preset shared by every head gets this one's own value. How many fell off the new range
  private outOfRange = 0;
  private rescaleAim(id: string, k: { pan: number; tilt: number }) {
    const conv = (x: number, kk: number) => { const y = 0.5 + (x - 0.5) * kk; if (y < -1e-6 || y > 1 + 1e-6) this.outOfRange++; return +Math.min(1, Math.max(0, y)).toFixed(6); };
    const one = (v: { pan?: unknown; tilt?: unknown } | undefined) => {
      if (!v) return;
      if (typeof v.pan === 'number' && k.pan !== 1) v.pan = conv(v.pan, k.pan);
      if (typeof v.tilt === 'number' && k.tilt !== 1) v.tilt = conv(v.tilt, k.tilt);
    };
    const each = (v: Values | undefined) => { one(v); for (const c of Object.values(v?.cells ?? {})) one(c as { pan?: unknown; tilt?: unknown }); };
    const used = new Set<string>();
    const refs = (v: Values | undefined) => { for (const a of ['pan', 'tilt'] as const) { const r = v?.[a]; if (r && typeof r === 'object' && 'preset' in r) used.add(r.preset); } };
    for (const l of this.show.cueLists) for (const q of l.cues) { each(q.values[id]); refs(q.values[id]); }
    refs(this.programmer[id]);
    for (const p of this.show.presets) {
      const own = p.perFixture?.[id];
      if (own) each(own);
      // (shared values: this head gets its own, the others keep theirs)
      if (!used.has(p.id)) continue;
      const add: Values = {};
      for (const a of ['pan', 'tilt'] as const) if (typeof p.values[a] === 'number' && typeof own?.[a] !== 'number' && k[a] !== 1) add[a] = conv(p.values[a] as number, k[a]);
      if (Object.keys(add).length) { if (!p.perFixture) p.perFixture = {}; p.perFixture[id] = { ...(p.perFixture[id] ?? {}), ...add }; }
    }
    each(this.programmer[id]);
  }
  // Another light in this one's place (ui/ReplaceLight.svelte): its type, mode and address, one step to
  // undo; no other light changes. The same model: only the address, its values stay whole.
  // several at once (the design's profiles for the venue's real lights): one Undo for all of them
  replaceLights(at: Record<string, number>, t: FixtureType, mode: string) {
    const ids = Object.keys(at).filter((id) => at[id] > 0 && this.show.fixtures.some((f) => f.id === id));
    if (!ids.length) return;
    this.checkpoint();
    const typeId = t.source === 'generic' ? t.id : this.addType(t), to = this.types.get(typeId) ?? t;
    for (const id of ids) {
      const f = this.show.fixtures.find((x) => x.id === id)!;
      f.address = at[id];
      if (f.typeId !== typeId || f.mode !== mode) this.swapType(f, to, mode, true);
    }
    this.sayOutOfRange();
    this.engine.refresh();
    this.markDirty(0);
  }
  replaceLight(id: string, t: FixtureType, mode: string, address: number) {
    const f = this.show.fixtures.find((x) => x.id === id);
    if (!f) return;
    this.checkpoint();
    f.address = address;
    const typeId = t.source === 'generic' ? t.id : this.addType(t);
    const to = this.types.get(typeId) ?? t;
    if (f.typeId !== typeId || f.mode !== mode) this.swapType(f, to, mode, true);
    this.sayOutOfRange();
    this.engine.refresh();
    this.markDirty(0);
  }
  private kindNow(f: Fixture): FixtureKind { return kindOf(modeOf(this.types.get(f.typeId), f.mode)); }
  // A guest's show on the house rig (R32-5, model/fitRig.ts; ui/FitRig.svelte): each of the open show's
  // lights mapped to one of the house show's takes its type, mode, universe, address and how it hangs
  // (the looks carried over as a type change carries them: colours refitted, positions by their angle,
  // R27-7); the lights mapped to none go, with what they did; the house's lights no guest light plays
  // come in too (dark in the guest's looks), so the patch is the house's. The house's room comes along
  // (the plan's places mean the same). One Undo. What a house light can't do is said.
  fitToRig(house: Show, map: Record<string, string>, addRest = true): { carried: number; left: string[]; lost: string[]; added: number } {
    this.checkpoint();
    const hf = new Map(house.fixtures.map((f) => [f.id, f]));
    const typeOfHouse = (id: string) => house.fixtureTypes.find((t) => t.id === id) ?? this.types.get(id);
    const lost: string[] = [], left: string[] = [];
    const typeIds = new Map<string, string>();
    const typeHere = (id: string) => {
      if (!typeIds.has(id)) { const t = typeOfHouse(id); typeIds.set(id, !t ? '' : t.source === 'generic' ? t.id : this.addType(t, false)); }
      return typeIds.get(id)!;
    };
    let carried = 0;
    const mapped = new Set<string>();
    for (const f of [...this.show.fixtures]) {
      const h = map[f.id] ? hf.get(map[f.id]) : undefined;
      if (!h) continue;
      const tid = typeHere(h.typeId), to = tid ? this.types.get(tid) : undefined;
      if (!to) continue;
      const miss = fitLosses(this.show, f, h, to);
      if (miss.length) lost.push(`${f.name}: ${miss.join(', ')}`);
      // (positions by their angle: the guest's head's range against the house light's own, or its
      // type's; the type change scales by the types' ranges, what's left over is done here)
      const oldT = this.types.get(f.typeId), hadPos = capsOf(modeOf(oldT, f.mode)).position, sameT = f.typeId === tid;
      const range = (a: 'panDeg' | 'tiltDeg') => {
        const was = f[a] || oldT?.physical?.[a], ofType = to.physical?.[a], now = h[a] || ofType;
        const applied = !sameT && hadPos && was && ofType && was !== ofType ? was / ofType : 1;
        return was && now ? was / now / applied : 1;
      };
      const k = { pan: range('panDeg'), tilt: range('tiltDeg') };
      if (f.typeId !== tid || f.mode !== h.mode) this.swapType(f, to, h.mode, false);
      if (hadPos && capsOf(modeOf(to, f.mode)).position && (Math.abs(k.pan - 1) > 1e-9 || Math.abs(k.tilt - 1) > 1e-9)) this.rescaleAim(f.id, k);
      f.universe = h.universe; f.address = h.address;
      putHang(f, hangOf(h));
      for (const a of ['panDeg', 'tiltDeg'] as const) { if (h[a]) f[a] = h[a]; else delete f[a]; }
      mapped.add(h.id); carried++;
    }
    const out = this.show.fixtures.filter((f) => !map[f.id] || !hf.has(map[f.id]));
    for (const f of out) left.push(f.name);
    if (out.length) {
      const gone = new Set(out.map((f) => f.id));
      for (const id of gone) this.removeFixture(id);
    }
    let added = 0;
    if (addRest) for (const h of house.fixtures) {
      if (mapped.has(h.id)) continue;
      const tid = typeHere(h.typeId);
      if (!tid) continue;
      const c = JSON.parse(JSON.stringify(h)) as Fixture;
      c.id = newId('f'); c.typeId = tid;
      this.show.fixtures.push(c); added++;
    }
    const room = roomOf(house);
    if (room) putRoom(this.show, room);
    numberFixtures(this.show.fixtures);
    this.prune();
    this.pointAtWhatIs();
    this.sayOutOfRange();
    this.engine.refresh();
    this.markDirty(0);
    return { carried, left, lost, added };
  }
  // A light that becomes another kind (a PAR replaced by a flame projector) gets that kind's name, so
  // "Armed: PAR 4 can fire now" doesn't name a PAR. Another PAR for a PAR keeps its name.
  private nameForKind(f: Fixture, was: FixtureKind, t: FixtureType) {
    const now = kindOf(modeOf(t, f.mode));
    if (now === was) return;
    const base = lightName(t), same = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: (\\d+))?$`);
    const taken = new Set(this.show.fixtures.filter((x) => x.id !== f.id).map((x) => same.exec(x.name)).filter((m): m is RegExpExecArray => !!m).map((m) => Number(m[1] ?? 1)));
    let n = 1; while (taken.has(n)) n++;
    f.name = `${base} ${n}`;
  }
  // Values made for another kind of light, for this one: raw channels go (another layout), and a
  // white comes over the way this one makes it (a colour temperature as that white on an RGB PAR, a
  // whitish colour as a temperature on a white-only light).
  private fitValues(v: Values, c: { color: boolean; cct: boolean }) {
    delete v.raw; delete v.cells;
    if (c.color && !c.cct && typeof v.cct === 'number') { if (!v.color) v.color = cctColor(v.cct); delete v.cct; }
    else if (c.cct && !c.color && v.cct === undefined && v.color && 'r' in v.color) { const w = whiteTemperature(v.color); if (w !== undefined) v.cct = w; delete v.color; }
  }
  // (a light with its own place in 3D moves there too, by as much as on the plan, at the same height
  // and turned the same: the plan is that place seen from above; a template's lights all have one)
  moveFixture(id: string, x: number, y: number) {
    const f = this.show.fixtures.find((g) => g.id === id);
    if (!f) return;
    const nx = Math.max(0.02, Math.min(0.98, x)), ny = Math.max(0.04, Math.min(0.96, y));
    if (f.p3 && (nx !== f.x || ny !== f.y)) {
      const r = roomFor(this.show.settings.stage3d), a = planToWorld(f.x, f.y, r), b = planToWorld(nx, ny, r);
      f.p3 = { ...f.p3, x: +(f.p3.x + b.x - a.x).toFixed(3), z: +(f.p3.z + b.z - a.z).toFixed(3) };
    }
    f.x = nx; f.y = ny;
  }

  // ---- fixture order, copy / paste
  moveFixtures(ids: string[], to: number) {
    this.checkpoint();
    const moving = this.show.fixtures.filter((f) => ids.includes(f.id));
    const rest = this.show.fixtures.filter((f) => !ids.includes(f.id));
    const at = Math.max(0, Math.min(rest.length, to - this.show.fixtures.slice(0, to).filter((f) => ids.includes(f.id)).length));
    this.show.fixtures = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
  }
  async copyFixtures(ids = this.selected) {
    const items = this.show.fixtures.filter((f) => ids.includes(f.id));
    if (!items.length) return 0;
    const types = this.show.fixtureTypes.filter((t) => items.some((f) => f.typeId === t.id));
    await copyClip('fixtures', items, types);
    return items.length;
  }
  // Copy, then Remove: what goes with the lights on Remove (a group of only them, a list only for them) goes on Cut too
  async cutFixtures() { const ids = [...this.selected], n = await this.copyFixtures(ids); if (n) this.removeFixtures(ids); return n; }
  // The first place a light fits: on this universe, or the next one with room (a ring or a long strip
  // can fill one; another of them would otherwise have nowhere to go).
  private roomFor(universe: number, width: number): { universe: number; address: number } | null {
    for (let u = universe; u <= 32767; u++) {
      const address = this.nextFree(u, width);
      if (address > 0) return { universe: u, address };
    }
    return null;
  }
  // What the last paste has to say about where the lights went (their universe changed: a box's
  // pixel port has to listen there too).
  pasteNote = '';
  // Paste: new fixtures at the next free addresses from the same universes up, a bit lower on the stage.
  // (what each light just pasted was a copy of, while that light is still in the show: the toast
  // offers that they do what it does in the looks; a copy was dark in every one, review 15)
  pastedFrom: Record<string, string> = {};
  pasteAlong(): number {
    const pairs = Object.entries(this.pastedFrom);
    if (!pairs.length) return 0;
    this.checkpoint();
    let cues = 0;
    for (const [id, like] of pairs) cues = Math.max(cues, this.playAlong([id], like));
    this.pastedFrom = {};
    this.markDirty();
    return cues;
  }
  async pasteFixtures(): Promise<number> {
    this.checkpoint();
    this.pastedFrom = {};
    const clip = await readClip('fixtures');
    if (!clip) return 0;
    const typeIds = new Map((clip.types ?? []).map((t) => [t.id, this.addType(t)]));
    const added: string[] = [], moved = new Set<number>();
    for (const raw of clip.items as Fixture[]) {
      const f = { ...raw, typeId: typeIds.get(raw.typeId) ?? raw.typeId };
      const width = modeOf(this.types.get(f.typeId), f.mode)?.channels.length ?? 1;
      const room = this.roomFor(f.universe, width);
      if (!room) continue;
      if (room.universe !== f.universe) moved.add(room.universe);
      const id = newId('f');
      // (its own number when it's free: cut and paste keeps it, a copy next to it gets a new one)
      const num = f.num && !this.show.fixtures.some((x) => x.num === f.num) ? f.num : undefined;
      // (the real light it's linked to over RDM likewise: a copy is another light, it would claim
      // the original's and offer to readdress it)
      const { uid, ...rest } = f;
      const own = uid && !this.show.fixtures.some((x) => x.uid === uid) ? { uid } : {};
      this.show.fixtures.push({ ...rest, ...own, id, name: this.uniqueName(f.name), num, universe: room.universe, address: room.address, y: Math.min(0.96, f.y + 0.08) });
      added.push(id);
      if (this.show.fixtures.some((x) => x.id === raw.id)) this.pastedFrom[id] = raw.id;
    }
    numberFixtures(this.show.fixtures);
    this.pasteNote = moved.size ? ` on universe ${[...moved].join(', ')}: no room left on the one it came from` : '';
    this.selected = added;
    this.markDirty();
    return added.length;
  }
  // Removes the lights; groups that only had them go too (and their live buttons). Says how many
  // cues lose them, so a template's lights don't vanish from its looks without a word.
  // what points at something deleted goes too (model/prune.ts): said in the delete's toast
  prune(): string {
    const can = (attr: string) => this.show.fixtures.some((f) => this.modeOf(f.id)?.channels.some((c) => c.attr === attr));
    const p = prune(this.show, can);
    for (const id of this.engine.liveEffects()) if (!this.show.effects.some((e) => e.id === id)) this.engine.stopEffect(id, 0);
    this.liveFx = this.engine.liveEffects();
    return prunedText(p);
  }
  removeFixtures(ids = this.selected): { cues: number; groups: number; lists: string[]; also: string } {
    this.checkpoint();
    const gone = new Set(ids);
    const cues = this.show.cueLists.flatMap((l) => l.cues).filter((c) => Object.keys(c.values).some((id) => gone.has(id))).length;
    const emptied = new Set(this.show.groups.filter((g) => g.fixtures.length && g.fixtures.every((f) => gone.has(f))).map((g) => g.id));
    // (a list that only ever set the lights going, a machine's shot: it goes with them, and with it
    // what started it, a cue's "start Confetti" and its button. A list that does anything else stays)
    const deadLists = this.show.cueLists.filter((l) => l.cues.length && l.cues.every((c) => !c.effects?.length && !c.actions?.length && Object.keys(c.values).length > 0 && Object.keys(c.values).every((id) => gone.has(id))));
    for (const id of [...ids]) this.removeFixture(id);
    if (deadLists.length) {
      for (const l of deadLists) { this.engine.stop(l.id); this.engine.forget(l.id); }
      const dead = new Set(deadLists.map((l) => l.id));
      this.show.cueLists = this.show.cueLists.filter((l) => !dead.has(l.id));
      if (dead.has(this.currentList)) this.currentList = this.show.cueLists[0]?.id ?? '';
    }
    if (emptied.size) {
      for (const e of this.show.effects) if (e.group && emptied.has(e.group)) { delete e.group; e.fixtures = []; }
      freezeGroupNumbers(this.show.groups);
      this.show.groups = this.show.groups.filter((g) => !emptied.has(g.id));
      for (const p of this.show.pages) p.widgets = p.widgets.filter((w) => !(w.type === 'group' && emptied.has(w.group)));
    }
    return { cues, groups: emptied.size, lists: deadLists.map((l) => l.name), also: this.prune() };
  }
  private uniqueName(name: string) {
    const names = new Set(this.show.fixtures.map((f) => f.name));
    if (!names.has(name)) return name;
    const m = /^(.*?)(\d+)$/.exec(name);
    let base = m ? m[1] : name + ' ', n = m ? +m[2] : 1;
    while (names.has(`${base}${n}`)) n++;
    return `${base}${n}`;
  }

  // A fog timer: a looping list that fogs for `seconds` every `minutes`. Returns its id.
  makeFogTimer(minutes: number, seconds: number, fixtures = this.show.fixtures.filter((f) => this.caps(f.id).fog).map((f) => f.id)): string | undefined {
    if (!fixtures.length) return undefined;
    this.checkpoint();
    const on = Object.fromEntries(fixtures.map((id) => [id, { fog: 1, haze: 1 }])), off = Object.fromEntries(fixtures.map((id) => [id, { fog: 0, haze: 0 }]));
    seconds = Math.max(0.5, Math.min(MAX_FOG, seconds));
    const pause = fogPause(minutes, seconds);
    const l: CueList = { id: newId('l'), name: `Fog every ${minutes} min`, end: 'loop', color: '#8a94a3', play: false, cues: [
      { id: newId('c'), name: `Fog ${seconds} s`, values: on, fade: 0, advance: { mode: 'wait', time: seconds } },
      { id: newId('c'), name: 'Pause', values: off, fade: 0, advance: { mode: 'wait', time: pause } },
    ] };
    this.show.cueLists.push(l);
    this.markDirty(0);
    return l.id;
  }

  // ---- the stage: arrange the selection, a picture of the venue underneath
  arrange(how: 'row' | 'arc' | 'circle' | 'grid') {
    const fs = this.show.fixtures.filter((f) => this.selected.includes(f.id));
    if (fs.length < 2) return;
    this.checkpoint();
    const xs = fs.map((f) => f.x), ys = fs.map((f) => f.y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), cy = ys.reduce((a, b) => a + b, 0) / fs.length;
    const span = Math.max(0.3, x1 - x0), cx = (x0 + x1) / 2, n = fs.length;
    fs.forEach((f, i) => {
      const u = n > 1 ? i / (n - 1) : 0.5;
      if (how === 'row') { f.x = cx - span / 2 + span * u; f.y = cy; }
      else if (how === 'arc') { const a = Math.PI * (0.15 + 0.7 * u); f.x = cx - Math.cos(a) * span / 2; f.y = cy + Math.sin(a) * 0.18 - 0.09; }
      else if (how === 'circle') { const a = (2 * Math.PI * i) / n - Math.PI / 2; f.x = cx + Math.cos(a) * Math.min(0.35, span / 2); f.y = cy + Math.sin(a) * 0.3; }
      else { const cols = Math.ceil(Math.sqrt(n)), r = Math.floor(i / cols), c = i % cols; f.x = cx - span / 2 + (cols > 1 ? (span * c) / (cols - 1) : span / 2); f.y = cy - 0.1 + r * 0.14; }
      f.x = Math.max(0.03, Math.min(0.97, f.x)); f.y = Math.max(0.05, Math.min(0.95, f.y));
    });
    this.markDirty(0);
  }
  // A picture under the stage (a plan or a photo of the room), shrunk to a sensible size.
  async setStageImage(file: File | null) {
    this.checkpoint();
    if (!file) { if (this.show.settings.stage) delete this.show.settings.stage.image; this.markDirty(0); return; }
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    this.show.settings.stage = { opacity: 0.45, ...this.show.settings.stage, image: c.toDataURL('image/jpeg', 0.82) };
    this.markDirty(0);
  }

  // ---- groups
  // The lights that have just these cells picked (an effect or a group of cells takes the same
  // cells on each of its lights); ones picked differently ("1.1 + 2.9" typed) are left out, said.
  private samePicks(ids: string[], cells: number[], what: string): string[] {
    const same = (id: string) => { const cs = this.cellsPicked(id); return cs.length === cells.length && cs.every((k, i) => k === cells[i]); };
    const on = ids.filter(same), other = ids.filter((id) => !same(id) && this.cellsPicked(id).length);
    if (other.length) ui.toast(`${what} takes the same cells on each light: ${other.length} light${other.length > 1 ? 's' : ''} with other cells picked ${other.length > 1 ? 'are' : 'is'} left out`, 6000);
    return on;
  }
  // (cells picked on the selection: a group of those cells, "Rim")
  groupFromSelection(name: string, ids = this.selected) {
    this.checkpoint();
    const cells = this.picking ? Object.values(this.cellSel)[0] : undefined;
    // (a group of cells: of the lights they're picked on)
    const inOrder = this.show.fixtures.map((f) => f.id).filter((id) => ids.includes(id));
    const g: Group = { id: newId('g'), name, fixtures: cells?.length ? this.samePicks(inOrder, cells, 'A group') : inOrder, ...(cells?.length ? { cells: [...cells] } : {}) };
    freezeGroupNumbers(this.show.groups);
    g.num = nextGroupNumber(this.show.groups);
    this.show.groups.push(g);
    return g.id;
  }
  selectGroup(id: string, add = false) {
    const g = this.show.groups.find((x) => x.id === id);
    if (!g) return;
    this.selected = add ? [...new Set([...this.selected, ...g.fixtures])] : [...g.fixtures];
    this.cellSel = {};
    if (g.cells?.length && !add) this.selectCells(g.cells);   // (a group of cells picks them)
  }
  // Effects on the group keep running on its fixtures; flash buttons for it go.
  removeGroup(id: string): string {
    this.checkpoint();
    const g = this.show.groups.find((x) => x.id === id);
    if (!g) return '';
    for (const e of this.show.effects) if (e.group === id) { delete e.group; e.fixtures = [...g.fixtures]; }
    for (const p of this.show.pages) p.widgets = p.widgets.filter((w) => !(w.type === 'group' && w.group === id));
    freezeGroupNumbers(this.show.groups);          // (the others keep theirs)
    this.show.groups = this.show.groups.filter((x) => x.id !== id);
    return this.prune();
  }
  groupUse(id: string) {
    return this.show.effects.filter((e) => e.group === id).length + this.show.pages.reduce((n, p) => n + p.widgets.filter((w) => w.type === 'group' && w.group === id).length, 0);
  }
  moveGroup(id: string, to: number) {
    this.checkpoint();
    const g = this.show.groups.find((x) => x.id === id);
    if (!g) return;
    freezeGroupNumbers(this.show.groups);          // (moved, each keeps its number)
    const rest = this.show.groups.filter((x) => x.id !== id);
    rest.splice(Math.max(0, Math.min(rest.length, to)), 0, g);
    this.show.groups = rest;
  }

  // ---- selection + programmer
  // (a click on the light that's already the only one selected keeps its picked cells)
  select(id: string, add: boolean) {
    if (!add) { if (this.selected.length !== 1 || this.selected[0] !== id) this.selected = [id]; }
    else this.selected = this.selected.includes(id) ? this.selected.filter((s) => s !== id) : [...this.selected, id];
  }
  selectAll() { this.selected = this.show.fixtures.map((f) => f.id); this.cellSel = {}; }
  selectNone() { this.selected = []; this.cellSel = {}; }
  // Pick single cells (numbers from 0; null or none: the whole lights again) on the selected lights
  // shaped like the first one with cells (same type, mode and wiring): cell 3 is the same LED on
  // each. Lights of another shape are left out, and while cells are picked the brightness and
  // colour don't reach them either.
  selectCells(cells: number[] | null) {
    const out: Record<string, number[]> = {};
    const ref = this.show.fixtures.find((f) => this.selected.includes(f.id) && this.caps(f.id).cells > 1);
    if (cells?.length && ref) {
      const sig = this.cellShape(ref.id), n = this.caps(ref.id).cells;
      // (in the order given: a rainbow runs that way)
      const mine = [...new Set(cells)].filter((k) => Number.isInteger(k) && k >= 0 && k < n);
      if (mine.length) for (const id of this.selected) if (this.cellShape(id) === sig) out[id] = mine;
    }
    this.cellSel = out;
  }
  // a light's cells as a shape: lights with the same one have the same LED at each cell number
  cellShape(id: string): string {
    const f = this.show.fixtures.find((x) => x.id === id), m = this.modeOf(id);
    return f && m ? `${f.typeId}|${f.mode}|${this.caps(id).cells}|${JSON.stringify(layoutOfLight(f, m) ?? null)}` : '';
  }
  // the cells picked on this light (none: the whole light)
  cellsPicked(id: string): number[] { return this.cellSel[id] ?? []; }
  // ---- the console (ConsoleView): what a desk's command line, encoders and faders do
  // A command typed on the command line (app/command.ts). Says what it did, or what's wrong.
  runCommand(text: string) { return runCommand(this, text); }
  // Update the cue on stage in the list Live plays (not whatever is picked in Program).
  // a fixture that's a machine (its own programs fire it): for telling machine lists from looks
  readonly isMachineFx = (fid: string) => isMachine(this.modeOf(fid));
  // (a list that fires machines, played while they aren't armed: said, so nothing firing isn't a surprise)
  // (about the cue it went to: every GO in a list with a confetti cue somewhere said "nothing fires",
  // a verse with no machine in it too)
  safeNote(listId: string) {
    if (this.sfxArmed) return '';
    const l = this.show.cueLists.find((x) => x.id === listId), id = this.engine.status(listId).cue, c = l?.cues.find((x) => x.id === id);
    const r = c ? cueRisk(this.show, c, undefined, machines(this.show)) : listRisk(this.show, listId, machines(this.show));
    return r === 'hazard' || r === 'once' ? ' (safe, nothing fires: not armed)' : '';
  }
  // (the cue on stage in the list Live plays, or in `in`)
  // (the Console's Update and its command line: the programmer the stage has. While a look is changed
  // off stage and Program shows it, the programmer is that edit's: never into the cue on stage, R30-1)
  updateOnStage(inList?: CueList, opt: { cueOnly?: boolean } = {}): EditResult {
    if (this.unseen?.shown && !this.unseen.fresh) return { ok: false, said: `Save or leave "${this.unseenCue?.name ?? ''}" first: you're changing it off stage` };
    const l = inList ?? this.liveList, st = l ? this.engine.status(l.id) : undefined;
    const cue = l && st?.running ? l.cues[st.at] : undefined;
    if (!l || !cue) return { ok: false, said: l && inList ? `${l.name} isn't playing: GO it first, or update cue 5 in it` : 'No cue on stage to update: GO first' };
    const hz = this.hazed();
    return this.updateCue(cue.id, l.id, opt) ? this.edited({ ok: true, said: `Updated ${cue.name} in ${l.name}${opt.cueOnly ? ' (cue only)' : ''}`, list: l.id, cue: cue.id }, hz) : { ok: false, said: 'Nothing changed to update' };
  }
  // An encoder turned: each selected light (its picked cells) from where it is now, so a fan or a
  // spread stays a fan or a spread. `hue` and `sat` turn the colour round the wheel / towards white.
  nudge(attr: NumAttr | 'hue' | 'sat', delta: number) {
    if ((attr === 'fog' || attr === 'haze') && delta > 0) this.letHazeGo();   // (fog asked for by hand, as in set())
    const picking = this.picking, presets = new Map(this.show.presets.map((p) => [p.id, p]));
    for (const id of this.selected) {
      // (from the programmer when it has the value: a fast turn between two frames isn't lost)
      const cs = this.cellsPicked(id), n = this.caps(id).cells, prog = this.programmer[id];
      const l = prog ? { ...this.look[id], ...resolveValues({ ...prog, cells: undefined }, id, presets) } : this.look[id];
      const move = (CELL_MOVES as string[]).includes(attr) && this.caps(id).cellMoves.includes(attr as CellMove);
      const cellish = attr === 'intensity' || attr === 'hue' || attr === 'sat' || CELL_ATTRS.includes(attr as never) || move;
      if (picking && !cs.length && cellish) continue;
      const step = (cur: Resolved | undefined): Values => {
        if (attr === 'hue' || attr === 'sat') {
          const c = cur?.color ?? { r: 1, g: 1, b: 1 }, [h, sv, v] = toHsv(c);
          // (turning the hue of a white light gives it full colour: there's no hue to turn in white)
          return { color: attr === 'hue' ? hsv((((h + delta) % 1) + 1) % 1, sv < 0.05 ? 1 : sv, v || 1) : hsv(h, Math.max(0, Math.min(1, sv + delta)), v || 1) };
        }
        const x = (cur?.[attr as NumAttr] as number | undefined) ?? (attr === 'pan' || attr === 'tilt' || attr === 'cct' ? 0.5 : 0);
        return { [attr]: Math.max(0, Math.min(1, x + delta)) } as Values;
      };
      // (nothing picked on a moving bar whose heads point their own ways: each head from where it is,
      // so a fan stays a fan)
      const heads = !cs.length && move ? (() => {
        const m = this.modeOf(id), hs = m ? headCellsOf(m) : [];
        const own = (k: number) => this.look[id]?.cellVals?.[k]?.[attr as CellMove] !== undefined || prog?.cells?.[k]?.[attr as CellMove] !== undefined;
        return hs.some(own) ? hs : [];
      })() : [];
      const at = cs.length ? cs : heads;
      if (at.length && cellish) {
        const own = prog?.cells ? resolveValues({ cells: prog.cells }, id, presets).cellVals : undefined;
        this.setCells(id, at, (i) => step({ ...cellLookAt(this.look[id], at[i], n), ...own?.[at[i]] }) as CellValues);
      }
      else this.programmer[id] = { ...this.programmer[id], ...step(l) };
    }
  }
  // "Cue 47, 10 % warmer" (R22-12): each selected light from where it is, warmer (`amount` > 0, 0.1 is
  // 10 %) or cooler (< 0). A colour-mixing light (RGB, RGBW, a 6-in-1) through a warm or cool filter,
  // a light with a colour temperature (or warm and cool white) along it, and on a light with white
  // and amber some of the white handed to the amber (and back, cooler). How many lights could; the
  // others (a dimmer, a colour wheel without mixing) are left as they are.
  warmer(amount: number): number {
    const presets = new Map(this.show.presets.map((p) => [p.id, p]));
    let n = 0;
    for (const id of this.selected) {
      const c = this.caps(id), m = this.modeOf(id), prog = this.programmer[id];
      const mixes = !!m?.channels.some((ch) => ch.attr === 'red' || ch.attr === 'cyan');
      const l = prog ? { ...this.look[id], ...resolveValues({ ...prog, cells: undefined }, id, presets) } : this.look[id];
      const v: Values = {};
      if (mixes) v.color = tintColor(l?.color ?? { r: 1, g: 1, b: 1 }, amount);
      if (c.cct) v.cct = Math.max(0, Math.min(1, (l?.cct ?? 0.5) - amount * 0.5));
      if (c.white && c.amber) {
        const w = l?.white ?? 0, a = l?.amber ?? 0, move = amount > 0 ? Math.min(w, w * amount * 0.5) : -Math.min(a, a * -amount);
        if (move) { v.white = Math.round((w - move) * 1000) / 1000; v.amber = Math.round(Math.min(1, a + move) * 1000) / 1000; }
      }
      if (!Object.keys(v).length) continue;
      this.programmer[id] = { ...this.programmer[id], ...v };
      n++;
    }
    return n;
  }
  // Brighter or dimmer by a share of where each light is (1.1: 10 % brighter), not by points like "@ +10".
  scaleLevel(factor: number): number {
    const presets = new Map(this.show.presets.map((p) => [p.id, p]));
    let n = 0;
    for (const id of this.selected) {
      if (!this.caps(id).intensity && !this.caps(id).color) continue;
      const prog = this.programmer[id], l = prog ? { ...this.look[id], ...resolveValues({ ...prog, cells: undefined }, id, presets) } : this.look[id];
      const now = l?.intensity ?? 0;
      this.programmer[id] = { ...this.programmer[id], intensity: Math.round(Math.max(0, Math.min(1, now * factor)) * 1000) / 1000 };
      n++;
    }
    return n;
  }
  // A light's (or a group's) own fader: its level in the programmer, whatever is selected.
  setLevelOf(ids: string[], v: number) { for (const id of ids) this.programmer[id] = { ...this.programmer[id], intensity: Math.max(0, Math.min(1, v)) }; }
  // Flash buttons: full while held (lights), the list's first cue while held (a list); let go by
  // themselves after the longest a flash may be held.
  // (`group`: a group of cells flashes just its cells)
  flashLights(key: string, ids: string[], down: boolean, group?: Group) {
    const k = `console:${key}`;
    if (down) { this.holdOn(k, Object.fromEntries(ids.map((id) => [id, group ? groupFlash(group, id, this.caps(id).cells, { intensity: 1 }) : { intensity: 1 }]))); this.capHold(k, true, () => this.holdOff(k)); }
    else { this.holdOff(k); this.capHold(k, false, () => {}); }
  }
  // the console's held buttons, all let go (the view changed while one was held)
  releaseConsoleHolds() {
    for (const k of [...this.holds.keys()]) if (k.startsWith('console:')) { this.holdOff(k); this.capHold(k, false, () => {}); }
    for (const k of [...this.capped.keys()]) if (k.startsWith('console:list:')) this.expire(k);
  }
  flashList(id: string, down: boolean) { if (down) this.engine.wake(id); this.engine.flash(id, down); this.capHold(`console:list:${id}`, down, () => this.engine.flash(id, false)); }
  // A playback fader: its level; up from 0 starts the list, down to 0 lets it go (fader start),
  // with a little room between the two so a finger resting at the bottom doesn't start it again
  // and again. A list let go this way comes back at full when GO plays it.
  playbackFader(id: string, v: number) {
    v = Math.max(0, Math.min(1, v));
    const was = this.engine.status(id);
    this.setMaster(id, v);
    // (a list still fading out from the fader going down comes back up)
    if (v > 0.03 && (!was.running || was.releasing)) { this.played(id); this.engine.start(id); }
    else if (v <= 0.004 && was.running && !was.releasing) { this.engine.release(id); this.engine.faderReleased(id); }
  }
  // a list that isn't playing and whose level was left at 0 (by its fader) plays at full again
  // A gobo, a built-in effect or a colour program, picked by its name: each selected light that has
  // one by that name gets its own (the same gobo sits at different places on different heads); one
  // without it is left as it is (one light alone takes the one at that place).
  setSlot(attr: 'gobo' | 'gobo2' | 'effectMacro' | 'colorMacro', label: string, index: number) {
    const want = label.trim().toLowerCase();
    for (const id of this.selected) {
      const c = this.modeOf(id)?.channels.find((x) => x.attr === attr && !x.fine);
      if (!c) continue;
      const slots = slotsOf(c);
      if (!slots.length) continue;
      // (a light without one by that name is left as it is: the same place may be another program)
      const at = slots.findIndex((r) => r.label.trim().toLowerCase() === want);
      if (at < 0 && this.selected.length > 1) continue;
      const i = at >= 0 ? at : Math.min(slots.length - 1, index);
      this.programmer[id] = { ...this.programmer[id], [attr]: slots.length > 1 ? i / (slots.length - 1) : 0 };
    }
  }
  // Let go of what the programmer holds for the picked cells (they show the light again).
  releaseCells() {
    for (const id of this.selected) {
      const cs = this.cellsPicked(id), was = this.programmer[id]?.cells;
      if (!cs.length || !was) continue;
      const left = { ...was };
      for (const k of cs) delete left[k];
      const v: Values = { ...this.programmer[id] };
      if (Object.keys(left).length) v.cells = left; else delete v.cells;
      if (Object.keys(v).length) this.programmer[id] = v; else delete this.programmer[id];
    }
  }
  // A light's look as the controls show it: its own, with its first picked cell's brightness and
  // colour on top (position, beam and the rest stay the light's).
  lookFor(id: string): Resolved | undefined {
    const l = this.look[id], k = this.cellsPicked(id)[0];
    if (!l || k === undefined) return l;
    const c = cellLookAt(l, k, this.caps(id).cells);
    if (!c || c === l) return l;
    const out: Resolved = { ...l };
    for (const a of ['intensity', 'white', 'amber', 'uv', 'color'] as const) if (c[a] !== undefined) (out as Record<string, unknown>)[a] = c[a];
    return out;
  }
  // Every selected light uses this preset by reference (with cells picked, a colour or brightness
  // preset: every picked cell).
  usesPreset(pid: string): boolean {
    const kind = this.show.presets.find((p) => p.id === pid)?.kind;
    if (kind !== 'color' && kind !== 'intensity') {
      return this.selected.length > 0 && this.selected.every((id) => Object.values(this.programmer[id] ?? {}).some((x) => !!x && typeof x === 'object' && (x as { preset?: string }).preset === pid));
    }
    const picking = this.picking;
    const vals: object[] = this.selected.flatMap((id) => {
      const cs = this.cellsPicked(id);
      if (picking && !cs.length) return [];
      return cs.length ? cs.map((k) => this.programmer[id]?.cells?.[k] ?? {}) : [this.programmer[id] ?? {}];
    });
    return vals.length > 0 && vals.every((v) => Object.values(v).some((x) => !!x && typeof x === 'object' && (x as { preset?: string }).preset === pid));
  }
  // cells are picked on some selected light (the others are left alone meanwhile)
  get picking(): boolean { return Object.keys(this.cellSel).length > 0; }
  // Pan and tilt in degrees from the middle (the console's "pan 30 tilt -45"), each head by its own
  // range (its setup's, its type's, or 540 / 270); how many could move
  aimDeg(aim: { pan?: number; tilt?: number }): number {
    let n = 0;
    for (const id of this.selected) {
      const c = this.caps(id), f = this.show.fixtures.find((x) => x.id === id);
      if (!f || !(c.position)) continue;
      const o = opticsOf(f, this.types.get(f.typeId));
      const v: Values = {};
      if (aim.pan !== undefined) v.pan = Math.min(1, Math.max(0, 0.5 + aim.pan / o.panDeg));
      if (aim.tilt !== undefined) v.tilt = Math.min(1, Math.max(0, 0.5 + aim.tilt / o.tiltDeg));
      this.putValues([id], v);
      n++;
    }
    return n;
  }
  set(partial: Values) {
    this.putValues(this.selected, partial);
    if ([partial.fog, partial.haze].some((v) => typeof v === 'number' && v > 0)) this.letHazeGo();   // fog asked for by hand: a Live "Stop" doesn't sit on it
  }
  // Values into the programmer (set by hand, a preset): on the picked cells just there (while
  // picking, a light with none picked gets only what isn't per cell); else the whole light, its
  // cells' own values for the same things dropped (all blue means every cell blue)
  private putValues(ids: string[], partial: Values) {
    const picking = this.picking;
    for (const id of ids) {
      // (on a moving bar, where picked heads point is theirs too)
      const { cell, rest } = splitCell(partial, this.caps(id).cellMoves);
      const cs = this.cellsPicked(id);
      // (every cell picked, one value for all: that's the whole light, kept as such, not 4096 entries)
      const every = cs.length > 0 && cs.length >= this.caps(id).cells;
      if ((cs.length || picking) && cell && !every) {
        if (Object.keys(rest).length) this.programmer[id] = { ...this.programmer[id], ...rest };
        if (cs.length) this.setCells(id, cs, cell);
        continue;
      }
      const was = this.programmer[id];
      const v: Values = { ...was, ...partial };
      if (was?.cells && cell) v.cells = dropCellKeys(was.cells, Object.keys(cell) as (keyof CellValues)[]);
      if (v.cells && !Object.keys(v.cells).length) delete v.cells;
      this.programmer[id] = v;
    }
  }
  // Cells of one light in the programmer: the same values for all, or each its own (by its place
  // in `cells`).
  setCells(id: string, cells: number[], v: CellValues | ((i: number) => CellValues)) {
    const out = { ...(this.programmer[id]?.cells ?? {}) };
    cells.forEach((k, i) => { out[k] = { ...(out[k] ?? {}), ...(typeof v === 'function' ? v(i) : v) }; });
    this.programmer[id] = { ...this.programmer[id], cells: out };
  }
  // Off (the button, the 0 key) means off: a fog or haze machine in the selection stops making fog
  // too. (Not the intensity slider passing 0 on its way somewhere.) Picked cells: just them.
  off() {
    const picking = this.picking;
    for (const id of this.selected) {
      const cs = this.cellsPicked(id);
      if (cs.length) { this.setCells(id, cs, { intensity: 0 }); continue; }
      if (picking) continue;
      const was = this.programmer[id];
      this.programmer[id] = { ...was, intensity: 0, ...(this.caps(id).fog ? { fog: 0, haze: 0 } : {}), ...(was?.cells ? { cells: dropCellKeys(was.cells, ['intensity']) } : {}) };
      if (this.programmer[id].cells && !Object.keys(this.programmer[id].cells!).length) delete this.programmer[id].cells;
    }
  }
  // Fog and haze machines making fog right now that no held fog button is behind (a cue left them
  // on): Live says so, with a way to stop them.
  get hazing(): string[] {
    return this.fogIds.filter((id) => !this.live[id] && !(this.hazeOn && this.hazerIds.includes(id)) && ((this.stage[id]?.fog ?? 0) > 0.01 || (this.stage[id]?.haze ?? 0) > 0.01));
  }
  // ---- Haze for the night (R35-5, model/haze.ts): the hazers at the show's level while it's on,
  // as long as nobody switches it off. Not the fog limit's (that's for fog bursts): its own, how thick.
  // Off with Release all, Ready for the next performance, another show; paused by Blackout; nothing
  // goes out blind; the page closing puts the hazers to 0 with the machines (fogSafe).
  hazeOn = $state(false);
  private hazerIds = $derived(this.show.fixtures.filter((f) => this.caps(f.id).hazer).map((f) => f.id));
  get hazers(): string[] { return this.hazerIds; }
  get hazeLevel(): number { return hazeLevelOf(this.show.settings.haze); }
  get hazeMax(): number { return hazeMaxOf(this.show.settings.haze); }
  private withHaze(live: Record<string, Values>): Record<string, Values> {
    const v = this.hazeLevel;
    for (const id of this.hazerIds) live[id] = { haze: v, fan: HAZE_FAN, ...live[id] };
    return live;
  }
  /** the haze on or off; what to say about it ('' when there's nothing to say) */
  setHaze(on: boolean): string {
    if (on && !this.hazers.length) return 'No hazer in this show (a fog machine fogs from its Fog button)';
    if (on === this.hazeOn) return '';
    this.hazeOn = on;
    if (!on) return 'Haze off';
    const pct = Math.round(this.hazeLevel * 100);
    return this.output !== 'live' ? `Haze at ${pct} %: blind, so nothing goes out yet (the stage here shows it)`
      : this.blackout ? `Haze at ${pct} %, once Blackout is off` : `Haze at ${pct} %, all night until you switch it off`;
  }
  /** the level for the night (kept with the show, no undo step: a fader's drag, as the tempo), within the limit */
  setHazeLevel(v: number) {
    const lv = Math.round(Math.max(0, Math.min(this.hazeMax, v)) * 100) / 100;
    if (lv === this.hazeLevel) return;
    this.show.settings.haze = { ...this.show.settings.haze, level: lv };
    this.thread.showChanged();
    this.liveHaze = lv;
    clearTimeout(this.liveBpmTimer);
    this.liveBpmTimer = setTimeout(() => this.keepLiveTempo(), 350);
  }
  // (the fog and haze machines: worked out when the lights change, not on every frame: going
  // through all of the festival's 233 lights for them was 13 ms a read)
  private fogIds = $derived(this.show.fixtures.filter((f) => this.caps(f.id).fog).map((f) => f.id));
  // Held off on the live layer until a cue that fogs one of them comes on (not in the programmer: a
  // later haze cue still hazes, and a Record doesn't write "hazer off" into whatever cue it makes).
  stopHaze() {
    const ids = this.hazing;
    this.holdOn('haze-stop', Object.fromEntries(ids.map((id) => [id, { fog: 0, haze: 0 }])));
    this.hazeStopped = ids;
    this.hazeStopAt = Object.fromEntries(this.show.cueLists.map((l) => [l.id, this.engine.status(l.id).cue]));
  }
  private letHazeGo() { this.holdOff('haze-stop'); this.hazeStopAt = null; }
  // the cue on stage of each list when fog was stopped, and which machines: the stop lasts until a
  // cue that fogs one of them comes on (by GO or by itself; a chase stepping or a release doesn't)
  private hazeStopAt: Record<string, string> | null = null;
  private hazeStopped: string[] = [];
  private hazeNext() {
    for (const l of this.show.cueLists) {
      const cue = this.status[l.id]?.cue ?? '';
      if (!this.hazeStopAt || cue === this.hazeStopAt[l.id]) continue;
      this.hazeStopAt[l.id] = cue;
      const c = cue ? l.cues.find((x) => x.id === cue) : undefined;
      if (c && this.hazeStopped.some((id) => [c.values[id]?.fog, c.values[id]?.haze].some((v) => typeof v === 'number' && v > 0))) { this.letHazeGo(); return; }
    }
  }
  clearProgrammer() { if (!this.unseen?.shown) this.keepMoment(); this.programmer = {}; }
  // Picking a colour for lights that are off would show nothing: switch them on too (picked cells:
  // the ones of them that are dark, unless the light's own level is set here; every cell picked is
  // the whole light).
  // (returns how many it lit, to say so; `level`: how bright, full unless asked)
  lightUpIfDark(ids = this.selected, level = 1): number {
    let lit = 0;
    for (const id of ids) {
      const c = this.caps(id);
      if (!(c.intensity || c.color || c.white)) continue;
      const cs = this.cellsPicked(id), l = this.look[id], n = c.cells, every = cs.length > 0 && cs.length >= n;
      if (cs.length && !every) {
        if (this.programmer[id]?.intensity !== undefined) continue;
        const dark = cs.filter((k) => this.programmer[id]?.cells?.[k]?.intensity === undefined && (cellLookAt(l, k, n)?.intensity ?? 0) <= 0);
        if (dark.length) { this.setCells(id, dark, { intensity: level }); lit++; }
        continue;
      }
      if (this.picking && !every) continue;
      if (this.programmer[id]?.intensity !== undefined || (l?.intensity ?? 0) > 0) continue;
      this.programmer[id] = { ...this.programmer[id], intensity: level };
      lit++;
    }
    return lit;
  }
  // Spread over the selection, in fixture order: pan around the middle (a fan), or colours.
  // Left to right on the stage (then front to back; unplaced ones as patched): a fan or a rainbow
  // went by patch order, and heads patched right to left fanned crossed over, review 17.
  private byStage(ids: string[]): string[] {
    const at = new Map(this.show.fixtures.map((f, i) => [f.id, { x: f.x ?? 0, y: f.y ?? 0, i }]));
    return [...ids].sort((a, b) => { const p = at.get(a)!, q = at.get(b)!; return p.x - q.x || p.y - q.y || p.i - q.i; });
  }
  // Every other one / every Nth of the selection, in the order it was picked (odd red, even blue;
  // whole lights had none of it, only cells, review 17)
  thinSelection(step: number, offset = 0) {
    if (this.selected.length < 2) return;
    this.selected = this.selected.filter((_, k) => k % step === offset);
    for (const id of Object.keys(this.cellSel)) if (!this.selected.includes(id)) delete this.cellSel[id];
  }
  fan(amount: number) {
    // (lights not here tonight left out: the fan spaces over the heads that are there, R27-8)
    const ids = this.byStage(this.show.fixtures.filter((f) => !f.absent).map((f) => f.id).filter((id) => this.selected.includes(id) && this.caps(id).position));
    if (ids.length < 2) return;
    const mid = ids.reduce((a, id) => a + (this.look[id]?.pan ?? 0.5), 0) / ids.length;
    ids.forEach((id, i) => { this.programmer[id] = { ...this.programmer[id], pan: Math.max(0, Math.min(1, mid + (i / (ids.length - 1) - 0.5) * amount)) }; });
  }
  // Picked cells count one by one (a rainbow round a ring's rim), the other lights as one each.
  spreadColors(from: Color | 'rainbow', to?: Color) {
    const picking = this.picking;
    // (while cells are picked, only the lights they're picked on)
    const ids = this.byStage(this.show.fixtures.filter((f) => !f.absent).map((f) => f.id).filter((id) => this.selected.includes(id) && this.caps(id).color && (!picking || this.cellsPicked(id).length)));
    const total = ids.reduce((n, id) => n + Math.max(1, this.cellsPicked(id).length), 0);
    const colorAt = (i: number): Color => {
      const u = total > 1 ? i / (total - 1) : 0;
      return from === 'rainbow' ? hsv(u * 0.85, 1, 1) : { r: from.r + (to!.r - from.r) * u, g: from.g + (to!.g - from.g) * u, b: from.b + (to!.b - from.b) * u };
    };
    let at = 0;
    for (const id of ids) {
      const cs = this.cellsPicked(id), first = at;
      if (cs.length) { this.setCells(id, cs, (i) => ({ color: colorAt(first + i) })); at += cs.length; }   // (one write per light)
      else this.programmer[id] = { ...this.programmer[id], color: colorAt(at++) };
    }
    this.lightUpIfDark(ids);
  }
  // One raw channel (by its index in the mode) on the selected fixtures; undefined lets go of it.
  setRaw(index: number, value: number | undefined) {
    for (const id of this.selected) this.setRawOf(id, [[index, value]]);
  }
  // Channels of one light by hand (its Channels tab): [channel index, DMX value or undefined to let go]
  // (a winch's height channel takes its height instead: a raw number would fade in from 0, its top,
  // and isn't sent anyway, engine/render.ts)
  setRawOf(id: string, values: [number, number | undefined][]) {
    const raw = { ...(this.programmer[id]?.raw ?? {}) }, m = this.modeOf(id);
    for (const [index, value] of values) {
      const c = m?.channels[index];
      if (c && isHeld(c.attr)) { this.setHoistByte(id, c, value); continue; }
      if (value === undefined) delete raw[String(index)]; else raw[String(index)] = Math.max(0, Math.min(255, Math.round(value)));
    }
    if (Object.keys(raw).length || this.programmer[id]?.raw) this.programmer[id] = { ...this.programmer[id], raw };
  }
  // one byte of a winch's height (its coarse or fine channel, of the light or of one cell) as a height
  private setHoistByte(id: string, c: Channel, value: number | undefined) {
    const prog = { ...(this.programmer[id] ?? {}) };
    const fine = !!this.modeOf(id)?.channels.some((x) => isHeld(x.attr) && x.fine && x.cell === c.cell);
    const cur = (c.cell === undefined ? prog.hoist : prog.cells?.[c.cell]?.hoist) ?? (c.cell === undefined ? this.look[id]?.hoist : cellLookAt(this.look[id], c.cell, this.caps(id).cells)?.hoist) ?? 0;
    const w = Math.round(Math.max(0, Math.min(1, typeof cur === 'number' ? cur : 0)) * 65535);
    const b = value === undefined ? undefined : Math.max(0, Math.min(255, Math.round(value)));
    const x = b === undefined ? undefined : c.fine ? ((w & 0xff00) | b) / 65535 : fine ? ((b << 8) | (w & 0xff)) / 65535 : b / 255;
    if (c.cell === undefined) { if (x === undefined) delete prog.hoist; else prog.hoist = x; }
    else {
      const cells = { ...(prog.cells ?? {}) }, cv = { ...(cells[c.cell] ?? {}) };
      if (x === undefined) delete cv.hoist; else cv.hoist = x;
      if (Object.keys(cv).length) cells[c.cell] = cv; else delete cells[c.cell];
      if (Object.keys(cells).length) prog.cells = cells; else delete prog.cells;
    }
    this.programmer[id] = prog;
  }

  // A light's channels changed (what they do, names, defaults, ranges; `physical`: its pan and tilt
  // range): for this light only (always its own copy of the type) or for every light of its type (a
  // type of your own changes in place, any other becomes a copy they all use). Says what it did.
  changeChannels(id: string, channels: Channel[], only: boolean, physical?: FixtureType['physical']): string {
    const f = this.show.fixtures.find((x) => x.id === id), t = f ? this.types.get(f.typeId) : undefined, m = this.modeOf(id);
    if (!f || !t || !m) return '';
    const plural = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'}`;
    const same = this.show.fixtures.filter((x) => x.typeId === f.typeId).map((x) => x.id);
    const copy: FixtureType = JSON.parse(JSON.stringify(t));
    copy.modes = copy.modes.map((x) => (x.name === m.name ? { ...x, channels: JSON.parse(JSON.stringify(channels)) } : x));
    if (physical) copy.physical = { ...(copy.physical ?? {}), ...physical };
    const inPlace = !only && t.source === 'user';
    if (!inPlace) {
      copy.id = newId('user:'); copy.source = 'user';
      copy.model = `${t.model} (${only ? f.name : 'changed'})`;
      // (one light's own copy isn't what every light of that model is: RDM doesn't patch others with it)
      if (only) delete copy.rdm;
    }
    this.saveType(copy);
    if (!inPlace) for (const x of only ? [id] : same) { const g = this.show.fixtures.find((y) => y.id === x); if (g) g.typeId = copy.id; }
    this.settleCells(only ? [id] : same);
    this.markDirty(0);
    return only ? `${f.name} has its own channels now` : inPlace ? `Saved for all ${plural(same.length, 'light')} of this type` : `${plural(same.length, 'light')} use the changed type now`;
  }

  // ---- fixture types
  // Add a type to the show (library, file, editor). Returns its id; a type already there is kept.
  // Add a type to the show. The same type again is reused; a changed one (an edited file imported
  // again) is added next to it, so fixtures already patched keep theirs.
  addType(t: FixtureType, step = true): string {
    if (step) this.checkpoint();
    this.remember(t);
    const same = this.show.fixtureTypes.find((x) => x.id === t.id);
    if (!same) { this.show.fixtureTypes.push(rawType(withSpans(JSON.parse(JSON.stringify(t))))); return t.id; }
    if (JSON.stringify(same.modes) === JSON.stringify(t.modes)) return same.id;
    let n = 2;
    while (this.show.fixtureTypes.some((x) => x.id === `${t.id}#${n}`)) n++;
    this.show.fixtureTypes.push(rawType({ ...JSON.parse(JSON.stringify(t)), id: `${t.id}#${n}`, model: `${t.model} (${n})` }));
    return `${t.id}#${n}`;
  }
  // My fixtures: types from outside the built-in set are kept in the browser for other shows.
  myTypes = $state.raw<FixtureType[]>([]);
  // Each one mended as it's read (R34-3): one put right is kept that way (written back, said once);
  // one that can't be used (a backup's `modes: "nope"` stopped Add fixtures for good) is left out of
  // the list and kept in `brokenTypes`, where Add fixtures offers to forget it.
  brokenTypes = $state.raw<{ id: string; name: string }[]>([]);
  async refreshMyTypes() {
    let raw: unknown[] = [];
    try { raw = await listMyTypes(); } catch { this.myTypes = []; return; }
    const ok: FixtureType[] = [], broken: { id: string; name: string }[] = [], notes: string[] = [];
    for (const x of raw) {
      const before = notes.length, t = mendFixtureType(x, notes), o = (x ?? {}) as Record<string, unknown>;
      if (!t) { if (typeof o.id === 'string') broken.push({ id: o.id, name: String(o.model ?? o.id) }); continue; }
      ok.push(t);
      if (notes.length > before) saveMyType(t).catch(() => { /* it's mended again next time */ });
    }
    this.myTypes = ok;
    this.brokenTypes = broken;
    if (notes.length) ui.warn(`My fixtures: ${notes.slice(0, 3).join('; ')}${notes.length > 3 ? '; …' : ''}`, 12000);
  }
  // (said when it can't be kept: a full or blocked store kept nothing and said nothing, R30-13)
  remember(t: FixtureType) { if (t.source !== 'generic') saveMyType(t).then(() => this.refreshMyTypes(), () => ui.warn(`"${t.model}" couldn't go into My fixtures (this browser's storage is full or blocked). It's still in this show`, 10000)); }
  // Fixture types into My fixtures, each tried (one that won't go doesn't stop the rest): how many went in.
  // The ones that didn't are said once (R30-13).
  private async rememberAll(types: FixtureType[]): Promise<number> {
    let ok = 0;
    for (const t of types) { try { await saveMyType(t); ok++; } catch { /* counted below */ } }
    if (types.length) await this.refreshMyTypes();
    const lost = types.length - ok;
    if (lost) ui.warn(`${lost === 1 ? `"${types.find((t) => !this.myTypes.some((m) => m.id === t.id))?.model ?? 'A fixture type'}"` : `${lost} fixture types`} couldn't go into My fixtures here (this browser's storage is full or blocked). ${lost === 1 ? "It's" : "They're"} still in the show`, 12000);
    return ok;
  }
  // ---- My looks (R34-9, model/lookLib.ts): looks kept across shows in this browser (localStorage),
  // put into another show on its lights
  myLooks = $state.raw<MyLook[]>(readMyLooks());
  private putLooks(l: MyLook[]): boolean {
    if (!MY_LOOKS.set(l)) { ui.warn("My looks couldn't be kept: this browser's storage is full or blocked. Save them as a file (My looks, Save all as a file)", 12000); return false; }
    this.myLooks = l;
    return true;
  }
  keepLook(values: Record<string, Values>, name: string, fade = 0): MyLook | undefined {
    const look = lookFrom($state.snapshot(this.show) as Show, $state.snapshot(values) as Record<string, Values>, (id) => this.types.get(id), { id: newId('look'), name, fade });
    if (!look.lights.length) { ui.toast('Nothing to keep: no light in it shows anything a look can carry (fog and machines stay out)', 5000); return undefined; }
    if (!this.putLooks([...this.myLooks, look])) return undefined;
    ui.toast(`"${look.name}" is in My looks: ${look.lights.length} light${look.lights.length === 1 ? '' : 's'}. Any show here can put it on its own lights (My looks)`, 6000);
    return look;
  }
  keepCueLook(listId: string, cueId: string) {
    const c = this.show.cueLists.find((l) => l.id === listId)?.cues.find((x) => x.id === cueId);
    return c ? this.keepLook(c.values, c.name, c.fade) : undefined;
  }
  renameLook(id: string, name: string) { if (name.trim()) this.putLooks(this.myLooks.map((l) => (l.id === id ? { ...l, name: name.trim().slice(0, 80) } : l))); }
  forgetLook(id: string) { this.putLooks(this.myLooks.filter((l) => l.id !== id)); }
  // looks from a file (or a backup): one with the id of one here takes its place
  addLooks(looks: MyLook[]): number {
    const ids = new Set(looks.map((l) => l.id));
    return this.putLooks([...this.myLooks.filter((l) => !ids.has(l.id)), ...looks]) ? looks.length : 0;
  }
  exportLooks(ids: string[]) {
    const looks = this.myLooks.filter((l) => ids.includes(l.id));
    if (!looks.length) return;
    download(new Blob([looksFileText(looks)], { type: 'application/json' }), `${looks.length === 1 ? looks[0].name.replace(/[^\p{L}\p{N}_-]+/gu, '_') : `my-looks-${looks.length}`}.luxdmx-looks.json`);
  }
  // a kept look on this show's lights: each light's values from the look light it plays (fitted to
  // what it can show), and the lights it has nothing for
  lookHere(id: string): { values: Record<string, Values>; none: string[] } | undefined {
    const look = this.myLooks.find((l) => l.id === id);
    if (!look) return undefined;
    const { map, none } = fitMyLook(look, $state.snapshot(this.show) as Show, (t) => this.types.get(t));
    const values: Record<string, Values> = {};
    for (const [fid, i] of Object.entries(map)) {
      const src = look.lights[i], v: Values = JSON.parse(JSON.stringify(src.values)), cells = v.cells, c = this.caps(fid);
      this.fitValues(v, c);
      // (only what this light can show: a cue that names a colour for a dimmer reads as if it had one)
      const can: Record<string, boolean> = { color: c.color, white: c.white, amber: c.amber, uv: c.uv, cct: c.cct, pan: c.position, tilt: c.position, strobe: c.strobe, zoom: c.beam, focus: c.beam, iris: c.beam, frost: c.beam, intensity: true };
      for (const k of Object.keys(v)) if (can[k] === false) delete (v as Record<string, unknown>)[k];
      if (cells && src.cells > 1 && c.cells === src.cells) v.cells = cells;
      if (Object.keys(v).length) values[fid] = v;
    }
    return { values, none };
  }
  // ...as a new cue at the end of a list (the one open in Program, else the one GO plays; none: a
  // new list "My looks"); one undo step
  insertLook(id: string, listId?: string): { list: string; cue: string; lights: number; none: string[] } | undefined {
    const look = this.myLooks.find((l) => l.id === id), here = this.lookHere(id);
    if (!look || !here || this.guest.refuse('record')) return undefined;
    if (!Object.keys(here.values).length) { ui.toast(`None of this show's lights can play "${look.name}"`, 5000); return undefined; }
    this.checkpoint();
    let l = this.show.cueLists.find((x) => x.id === (listId ?? this.currentList)) ?? this.liveList ?? this.show.cueLists.find((x) => !isFogTimer(x));
    if (!l) { this.show.cueLists.push({ id: newId('l'), name: 'My looks', cues: [], end: 'stop', play: false }); l = this.show.cueLists[this.show.cueLists.length - 1]; }
    const cue = { id: newId('c'), name: look.name, values: here.values, fade: look.fade, advance: { mode: 'manual' as const } };
    l.cues.push(cue);
    this.currentList = l.id;
    this.markDirty(0);
    return { list: l.id, cue: cue.id, lights: Object.keys(here.values).length, none: here.none };
  }
  // ...into the programmer, to look at it (and record or update from there)
  lookToProgrammer(id: string): number {
    const here = this.lookHere(id);
    if (!here) return 0;
    this.programmer = here.values;
    this.selected = Object.keys(here.values);
    return this.selected.length;
  }
  // A show file's own types that My fixtures doesn't have (R34-8): in that show only, offered once in a
  // warning that stays a while (Keep in My fixtures). The manager (ui/MyFixtures.svelte) has them too.
  typesOffer = $state.raw<{ show: string; types: FixtureType[] }>({ show: '', types: [] });
  offerFileTypes(s: Show) {
    const known = new Set(this.myTypes.map((t) => t.id));
    const theirs = (s.fixtureTypes ?? []).filter((t) => t.source !== 'generic' && !known.has(t.id));
    this.typesOffer = { show: s.meta.name, types: theirs.map((t) => JSON.parse(JSON.stringify(t))) };
    if (!theirs.length) return;
    const names = theirs.slice(0, 3).map((t) => t.model).join(', ') + (theirs.length > 3 ? ', …' : '');
    ui.warn(`"${s.meta.name}" brings ${theirs.length === 1 ? 'a fixture type' : `${theirs.length} fixture types`} of its own (${names}): in this show only, My fixtures stays as it was`, 20000, { label: 'Keep in My fixtures', run: () => void this.keepFileTypes() });
  }
  async keepFileTypes(): Promise<number> {
    const { types } = this.typesOffer;
    this.typesOffer = { show: '', types: [] };
    const known = new Set(this.myTypes.map((t) => t.id)), n = await this.rememberAll(types.filter((t) => !known.has(t.id)));
    if (n) ui.toast(`${n === 1 ? `"${types[0].model}" is` : `${n} fixture types are`} in My fixtures now: Add fixtures offers ${n === 1 ? 'it' : 'them'} in every show here`, 5000);
    return n;
  }
  // My fixtures kept by hand (ui/MyFixtures.svelte): renamed, imported. A rename is My fixtures' copy
  // only: the shows that use the type keep theirs (a show file is whole by itself).
  async renameMyType(id: string, model: string, manufacturer?: string) {
    const t = this.myTypes.find((x) => x.id === id);
    if (!t || !model.trim()) return;
    await saveMyType({ ...t, model: model.trim().slice(0, 120), ...(manufacturer !== undefined ? { manufacturer: manufacturer.trim().slice(0, 120) } : {}) });
    await this.refreshMyTypes();
  }
  async addMyTypes(types: FixtureType[]): Promise<number> { return this.rememberAll(types); }
  // one or several of My fixtures as a file (store/typesFile.ts): a single one named after it
  exportMyTypes(ids: string[]) {
    const types = this.myTypes.filter((t) => ids.includes(t.id));
    if (!types.length) return;
    const one = types.length === 1 ? `${types[0].manufacturer} ${types[0].model}`.trim().replace(/[^\p{L}\p{N}_-]+/gu, '_') : `my-fixtures-${types.length}`;
    download(new Blob([typesFileText(types)], { type: 'application/json' }), `${one}.luxdmx-types.json`);
  }
  // which shows here use each of My fixtures (by its id, among the show's own types and its lights)
  async typeUse(): Promise<Map<string, { shows: string[]; lights: number }>> {
    await this.refreshShows();
    const out = new Map<string, { shows: string[]; lights: number }>();
    const count = (name: string, show: { fixtureTypes?: { id: string }[]; fixtures?: { typeId: string }[] }) => {
      for (const t of this.myTypes) {
        const lights = (show.fixtures ?? []).filter((f) => f.typeId === t.id || f.typeId.startsWith(`${t.id}#`)).length;
        if (!lights && !(show.fixtureTypes ?? []).some((x) => x.id === t.id)) continue;
        const u = out.get(t.id) ?? { shows: [], lights: 0 };
        u.shows.push(name); u.lights += lights; out.set(t.id, u);
      }
    };
    count(this.show.meta.name || 'Untitled', this.show);
    for (const m of this.shows) {
      if (m.id === this.showId) continue;
      const txt = await readShow(m.id).catch(() => undefined);
      if (!txt) continue;
      try { count(m.name, JSON.parse(txt)); } catch { /* unreadable: not counted */ }
    }
    return out;
  }
  async forgetMyType(id: string) { await deleteMyType(id); await this.refreshMyTypes(); }
  async forgetBrokenTypes() { for (const b of this.brokenTypes) await deleteMyType(b.id).catch(() => { /* tried */ }); await this.refreshMyTypes(); }
  // `cellMaps`: per mode, where each old cell went (a run of cells taken out of the editor moves the
  // ones after it down): the looks of its lights follow, so a recorded rim stays on the rim.
  saveType(t: FixtureType, cellMaps?: CellMaps, edits?: TypeEdits) {
    const old = this.types.get(t.id);
    this.remember(t);
    this.checkpoint();
    const i = this.show.fixtureTypes.findIndex((x) => x.id === t.id);
    const raw = rawType(withSpans(JSON.parse(JSON.stringify(t))));
    if (i >= 0) this.show.fixtureTypes[i] = raw; else this.show.fixtureTypes.push(raw);
    // (its lights stay in their mode when it's renamed, and the channels set by number in their cues go
    // with their channel when channels were added, moved or deleted. A typo fixed in a mode's name put
    // every light of it in mode 1, and an inserted channel moved "program speed" onto "auto program",
    // review 15. A mode that's gone: the one most like it, and it's said)
    const gone: string[] = [];
    const renamed = new Map<string, string>();
    for (const f of this.show.fixtures) {
      if (f.typeId !== t.id) continue;
      const was = old && modeOf(old, f.mode);
      const name = edits?.names?.[f.mode] ?? (t.modes.some((m) => m.name === f.mode) ? f.mode : undefined);
      let to = name !== undefined ? t.modes.find((m) => m.name === name) : undefined;
      if (!to && t.modes.length) {
        to = was ? t.modes.reduce((a, b) => (channelMap(was, b).size > channelMap(was, a).size ? b : a)) : t.modes[0];
        gone.push(f.name);
      }
      if (!to) continue;
      const given = edits?.channels?.[f.mode];
      const map = given ? new Map(Object.entries(given).filter(([, n]) => n !== null).map(([o, n]) => [+o, n as number]))
        : was && JSON.stringify(was.channels) !== JSON.stringify(to.channels) ? channelMap(was, to) : undefined;
      if (f.mode !== to.name) renamed.set(f.mode, to.name);
      f.mode = to.name;
      if (map) this.moveRaw(f.id, map);
    }
    // (a venue remembers the mode by name too)
    if (edits?.names) for (const v of this.show.venues ?? []) for (const [fid, p] of Object.entries(v.patch)) {
      if (p.m !== undefined && (p.t ?? this.show.fixtures.find((x) => x.id === fid)?.typeId) === t.id && edits.names[p.m]) p.m = edits.names[p.m];
    }
    if (gone.length) ui.toast(`${gone.length === 1 ? gone[0] : `${gone.length} lights`}: ${gone.length === 1 ? 'its' : 'their'} mode is gone, now in the one most like it`);
    const ids = this.show.fixtures.filter((f) => f.typeId === t.id).map((f) => f.id);
    if (cellMaps) this.remapCells(ids, cellMaps);
    this.settleCells(ids);
  }
  // A light's channels set by number, moved to where `map` says in every cue, preset and the
  // programmer (a channel not in it goes)
  moveRawOf(id: string, map: Map<number, number>) { this.moveRaw(id, map); }
  private moveRaw(id: string, map: Map<number, number>) {
    const move = (v: Values | undefined) => {
      if (!v?.raw) return;
      const r: Record<number, number> = {};
      for (const [k, x] of Object.entries(v.raw)) { const n = map.get(+k); if (n !== undefined) r[n] = x; }
      if (Object.keys(r).length) v.raw = r; else delete v.raw;
    };
    for (const l of this.show.cueLists) for (const q of l.cues) move(q.values[id]);
    for (const p of this.show.presets) move(p.perFixture?.[id]);
    move(this.programmer[id]);
  }
  // Cells of these lights moved (a type's cells renumbered): every look, preset, group and effect
  // follows; a cell that's gone goes from them.
  remapCells(ids: string[], cellMaps: CellMaps) {
    const mapOf = (id: string) => { const f = this.show.fixtures.find((x) => x.id === id); return f ? cellMaps[f.mode] : undefined; };
    const move = (v: Values | undefined, map: Record<string, number | null>) => {
      if (!v?.cells) return;
      const out: Record<string, CellValues> = {};
      for (const [k, c] of Object.entries(v.cells)) { const to = map[k]; if (to === undefined) out[k] = c; else if (to !== null) out[to] = c; }
      if (Object.keys(out).length) v.cells = rawCellMap(out); else delete v.cells;
    };
    const moveList = (cs: number[] | undefined, map: Record<string, number | null>) => cs?.flatMap((k) => { const to = map[k]; return to === undefined ? [k] : to === null ? [] : [to]; });
    for (const id of ids) {
      const map = mapOf(id);
      if (!map) continue;
      for (const l of this.show.cueLists) for (const q of l.cues) move(q.values[id], map);
      for (const p of this.show.presets) move(p.perFixture?.[id], map);
      move(this.programmer[id], map);
    }
    // (a group or an effect of cells: when all its lights moved the same way)
    const sameMap = (fs: string[]) => { const ms = fs.map(mapOf); return ms.length && ms.every((m) => m && JSON.stringify(m) === JSON.stringify(ms[0])) ? ms[0] : undefined; };
    for (const g of this.show.groups) if (g.cells?.length && g.fixtures.some((x) => ids.includes(x))) { const m = sameMap(g.fixtures); if (m) { const c = moveList(g.cells, m)!; if (c.length) g.cells = c; else delete g.cells; } }
    for (const e of this.show.effects) if (e.cells?.length && e.fixtures?.some((x) => ids.includes(x))) { const m = sameMap(e.fixtures); if (m) { const c = moveList(e.cells, m)!; if (c.length) e.cells = c; else delete e.cells; } }
    this.cellSel = {};
  }
  // Cells past what these lights have now go from their looks, presets and the programmer (a
  // type with fewer cells, a mode without them), and the picked cells start again.
  settleCells(ids: string[]) {
    for (const id of ids) {
      const n = this.caps(id).cells;
      for (const l of this.show.cueLists) for (const q of l.cues) trimCells(q.values[id], n);
      for (const p of this.show.presets) trimCells(p.perFixture?.[id], n);
      trimCells(this.programmer[id], n);
    }
    if (ids.some((id) => this.cellSel[id])) this.cellSel = {};
    this.engine.refresh();
  }

  // ---- cue lists
  // Lights that share a DMX channel with another one (on the wire they are one light): the list and
  // the plan mark them (each in its own $derived, so a changed address shows at once)
  // ---- venues: the same show on another rig (where each light is, or that it isn't there), one pick
  saveVenue(name: string, id?: string): string {
    this.checkpoint();
    const patch: Venue['patch'] = {};
    for (const f of this.show.fixtures) patch[f.id] = { u: f.universe, a: f.address, t: f.typeId, m: f.mode, ...(f.absent ? { absent: true as const } : {}), h: hangOf(f) };
    if (!this.show.venues) this.show.venues = [];
    const vs = this.show.venues;          // (not ??=: that hands back the plain array, not the state's)
    let v = id ? vs.find((x) => x.id === id) : undefined;
    // (saved again with another model for a light: what it kept for the old one isn't for this one)
    if (v?.kept) { for (const fid of Object.keys(v.kept)) if (v.patch[fid]?.t !== patch[fid]?.t || v.patch[fid]?.m !== patch[fid]?.m) delete v.kept[fid]; if (!Object.keys(v.kept).length) delete v.kept; }
    if (v) { v.patch = patch; v.name = name; } else { v = { id: newId('ven'), name, patch }; vs.push(v); }
    // (the room and the focus there too, R27-5, R27-1)
    const room = roomOf(this.show);
    if (room) v.room = room; else delete v.room;
    const focus = focusOf(this.show);
    if (focus) v.focus = focus; else delete v.focus;
    this.show.venue = v.id;
    this.markDirty(0);
    return v.id;
  }
  // (a light the venue doesn't know, added since, stays as it is: said, so nobody's surprised)
  // venueMissing: the lights whose type there isn't in this show (a hand edit, a type deleted): not
  // here tonight at that venue, said by the caller (R27-12)
  venueMissing: string[] = [];
  useVenue(id: string): number {
    const v = this.show.venues?.find((x) => x.id === id);
    if (!v) return 0;
    this.checkpoint();
    let unknown = 0;
    this.venueMissing = [];
    for (const f of this.show.fixtures) {
      const p = v.patch[f.id];
      // (a light the venue never saw wasn't there: the house PARs added at the town hall aren't at Club Rex)
      if (!p) { unknown++; f.absent = true; continue; }
      f.universe = p.u; f.address = p.a;
      // (its model there too: back at the club the band's own 8-channel heads got the hall's 11-channel layout)
      const t = p.t ? this.types.get(p.t) : undefined;
      // (a type this show doesn't have: its layout would go out on a light that has another one)
      if (p.t && !t) { this.venueMissing.push(f.name); f.absent = true; continue; }
      if (t && (f.typeId !== t.id || (p.m !== undefined && f.mode !== p.m))) {
        // (and reversibly: what the other model can't take or shows another way is kept with the
        // venue it was made at (swapType), and comes back with it)
        const back = v.kept?.[f.id];
        this.swapType(f, t, p.m ?? '', false, () => { if (back) this.restoreKept(f.id, back); });
        // (put back: the copies of it in every venue with this model are spent)
        for (const w of this.venuesWith(f.id, f.typeId, f.mode)) if (w.kept?.[f.id]) { delete w.kept[f.id]; if (!Object.keys(w.kept).length) delete w.kept; }
      }
      if (p.absent) f.absent = true; else delete f.absent;
      // (how it hangs there: a venue saved before 1.4 doesn't say, the light stays as it hangs, R27-5)
      if (p.h) putHang(f, p.h);
    }
    if (v.room) putRoom(this.show, v.room);
    // (the venue's own focus: its position presets as they were there; a preset made since stays, R27-1)
    if (v.focus) for (const pr of this.show.presets) { const k = v.focus[pr.id]; if (k && pr.kind === 'position') putFocus(pr, k); }
    this.outOfRange = 0;              // (the way back puts each venue's own positions back)
    this.show.venue = v.id;
    this.engine.refresh();
    this.markDirty(0);
    return unknown;
  }
  // the patch now isn't the venue's as saved (readdressed since, a light added or not here; a light
  // whose type there isn't in the show counts as not here)
  venueChanged(id = this.show.venue): boolean {
    const v = this.show.venues?.find((x) => x.id === id);
    if (!v) return false;
    return this.show.fixtures.some((f) => { const p = v.patch[f.id]; if (p?.t && !this.types.get(p.t)) return !f.absent; return !p ? !f.absent : p.u !== f.universe || p.a !== f.address || !!p.absent !== !!f.absent || (!!p.t && (p.t !== f.typeId || (p.m !== undefined && p.m !== f.mode))) || (!!p.h && !sameHang(p.h, hangOf(f))); })
      // (the room moved on, a position preset refocused here: R27-5, R27-1)
      || (!!v.room && JSON.stringify(v.room) !== JSON.stringify(roomOf(this.show) ?? {}))
      || (!!v.focus && this.show.presets.some((pr) => pr.kind === 'position' && !!v.focus![pr.id] && JSON.stringify(v.focus![pr.id]) !== JSON.stringify(focusEntry(pr))));
  }
  // ---- next to a house desk (R27-6, output/wire.ts): the show's sACN priority per universe and the
  // channels it leaves to the house desk. One Undo each; the box and Link get it from the next frame.
  get universesUsed(): number[] {
    const set = new Set<number>([...Object.keys(this.show.outputs.priority ?? {}), ...Object.keys(this.show.outputs.yield ?? {})].map(Number));
    for (const f of this.show.fixtures) if (!f.absent) for (const sp of spansOf(f, this.modeOf(f.id))) set.add(sp.universe);
    return [...set].sort((a, b) => a - b);
  }
  setPriority(uni: number, prio: number | undefined) {
    const v = prio === undefined || !Number.isFinite(prio) || Math.round(prio) === DEFAULT_PRIO ? undefined : Math.max(1, Math.min(200, Math.round(prio)));
    if ((this.show.outputs.priority?.[uni]) === v) return;
    this.checkpoint();
    const o = { ...(this.show.outputs.priority ?? {}) };
    if (v === undefined) delete o[uni]; else o[uni] = v;
    if (Object.keys(o).length) this.show.outputs.priority = o; else delete this.show.outputs.priority;
    this.markDirty(0);
  }
  // `from`: the first channel the house desk keeps on that universe (1: all of it), undefined: none
  setYield(uni: number, from: number | undefined) {
    const v = from === undefined || !Number.isFinite(from) || from > 512 ? undefined : Math.max(1, Math.round(from));
    if ((this.show.outputs.yield?.[uni]) === v) return;
    this.checkpoint();
    const o = { ...(this.show.outputs.yield ?? {}) };
    if (v === undefined) delete o[uni]; else o[uni] = v;
    if (Object.keys(o).length) this.show.outputs.yield = o; else delete this.show.outputs.yield;
    this.markDirty(0);
  }
  // lights of ours on channels left to the house desk (they don't go out): said in the dialog
  get onDeskChannels(): { name: string; uni: number }[] {
    const y = this.show.outputs.yield;
    if (!y) return [];
    const out: { name: string; uni: number }[] = [];
    for (const f of this.show.fixtures) {
      if (f.absent) continue;
      const hit = spansOf(f, this.modeOf(f.id)).find((sp) => y[sp.universe] !== undefined && sp.at + sp.count >= y[sp.universe]);
      if (hit) out.push({ name: f.name, uni: hit.universe });
    }
    return out;
  }
  forgetVenue(id: string) {
    const vs = this.show.venues;
    if (!vs?.some((x) => x.id === id)) return;
    this.checkpoint();
    this.show.venues = vs.filter((x) => x.id !== id);
    if (!this.show.venues.length) delete this.show.venues;
    if (this.show.venue === id) delete this.show.venue;
    this.markDirty(0);
  }
  // Not here tonight (the DJ's own PARs at a venue with house PARs) or back again: one Undo. Kept in
  // every look and effect; nothing goes out to them and their addresses are free.
  setAbsent(ids: string[], on: boolean) {
    const fs = this.show.fixtures.filter((f) => ids.includes(f.id) && !!f.absent !== on);
    if (!fs.length) return;
    this.checkpoint();
    for (const f of fs) { if (on) f.absent = true; else delete f.absent; }
    this.engine.refresh();
    this.markDirty(0);
  }
  clashing(): Set<string> {
    const used = new Map<string, string>(), bad = new Set<string>();
    for (const f of this.show.fixtures) {
      if (f.absent) continue;
      // (where its channels really are: a big matrix goes on over universes with whole pixels on each,
      // the list marked the wrong lights, review 15)
      for (const s of spansOf(f, this.modeOf(f.id))) for (let c = 0; c < s.count; c++) {
        const k = `${s.universe}.${s.at + c}`, o = used.get(k);
        if (o && o !== f.id) { bad.add(f.id); bad.add(o); } else used.set(k, f.id);
      }
    }
    return bad;
  }
  // Lights whose last channels run past 512 (cut off on the wire): marked like an overlap
  pastEnd(): Set<string> {
    const out = new Set<string>();
    for (const f of this.show.fixtures) if (!f.absent && spansOf(f, this.modeOf(f.id)).some((s) => s.at + s.count > 512)) out.add(f.id);
    return out;
  }
  get list(): CueList | undefined { return this.show.cueLists.find((l) => l.id === this.currentList); }
  newList(name = `List ${this.show.cueLists.length + 1}`): CueList {
    this.checkpoint();
    const l: CueList = { id: newId('l'), name, cues: [], end: 'stop', play: false };
    this.show.cueLists.push(l);
    this.currentList = l.id;
    return this.show.cueLists[this.show.cueLists.length - 1];
  }
  // Haze recorded into a cue of a play runs only in that cue (it stops at the next GO: haze one cue
  // started mustn't drift on through the whole play unasked). Its hazers, when it's that (Record and
  // U say it, with the way to keep it running, R22-10).
  hazeStops(listId: string, cueId: string): string[] {
    const l = this.show.cueLists.find((x) => x.id === listId), c = l?.cues.find((x) => x.id === cueId);
    if (!l || !c || !isPlay(l)) return [];
    return Object.entries(c.values).filter(([, v]) => typeof v.haze === 'number' && v.haze > 0).map(([id]) => id);
  }
  // ...and kept running: the haze (and its fan) out of the cue into a list of its own, "Haze", started
  // at that level (across lists haze goes by the highest, so the play's cues don't stop it; its fader
  // turns it down, its Release stops it). One that's there already takes these hazers in.
  keepHaze(listId: string, cueId: string): CueList | undefined {
    const ids = this.hazeStops(listId, cueId), l = this.show.cueLists.find((x) => x.id === listId), c = l?.cues.find((x) => x.id === cueId);
    if (!ids.length || !l || !c) return undefined;
    this.checkpoint();
    const moved: Record<string, Values> = {};
    for (const id of ids) {
      const { haze, fan, ...rest } = c.values[id];
      moved[id] = { haze, ...(fan !== undefined ? { fan } : {}) };
      if (Object.keys(rest).length) c.values[id] = rest; else delete c.values[id];
    }
    let h = this.show.cueLists.find((x) => x.name === 'Haze' && x.cues.length && isFogTimer(x));
    if (h) Object.assign(h.cues[0].values, moved);
    else {
      this.show.cueLists.push({ id: newId('l'), name: 'Haze', color: '#8a94a3', cues: [{ id: newId('c'), name: 'Haze on', values: moved, fade: 0, advance: { mode: 'manual' } }], end: 'stop', play: false });
      h = this.show.cueLists[this.show.cueLists.length - 1];
    }
    this.thread.showChanged();
    if (this.engine.isOn(h.id)) this.engine.refresh(h.id); else this.engine.start(h.id);
    this.engine.refresh(l.id);
    this.markDirty(0);
    return h;
  }
  removeList(id: string): string {
    // (a guest can't delete the house's lists: refused here, not put back a moment later, R32-4)
    if (this.guest.state?.lists.includes(id) && this.showId === this.guest.state.house && (this.guest.refuse('lists') || this.guest.refuse('record'))) return '';
    this.checkpoint();
    this.engine.stop(id); this.engine.forget(id);
    this.show.cueLists = this.show.cueLists.filter((l) => l.id !== id);
    if (this.currentList === id) this.currentList = this.show.cueLists[0]?.id ?? '';
    return this.prune();
  }

  // Store the programmer's fixtures, each with its full current look, as a new cue.
  // `into`: a list other than the one open in Program (Live records into the list GO plays).
  // `opt.num`: the new cue's number (it goes where that number belongs; the caller makes sure no
  // other cue has it), `opt.fade`: its fade (2 s otherwise)
  // What a Record changed besides the show (the programmer it emptied, where its list was, the
  // effects the cue took over): Undo puts those back as well, so after Ctrl+Z the stage and the
  // cards say the same thing (it said the cue before was LIVE while the new one's look stayed up)
  recUndo: { snap: string; list: string; cue: string; prog: Record<string, Values>; was: string; fx: string[] } | null = null;
  // The effects running by hand: not the ones the song on the Timeline has running where it is (they
  // are the song's; a look changed on the way through it took them in and ran them ever after)
  // (nor the ones a Live page's tile switched on: the busk layer thrown over any look, not part of
  // the next look recorded; it took them in and they came with that look ever after, review 17)
  fromTile = new Set<string>();
  // (Record, Update and how far an edit tracks: the bodies are in app/recording.svelte.ts)
  private handEffects(): string[] { return rec.handEffects(this); }
  // Move in black for a play (R22-6), and how long after a light went out it moves: the cue on stage
  // takes it in at once (a head dark in it moves now, one fading out once it's out)
  setMarkMoves(list: CueList, on: boolean, delay?: number) {
    if (on) list.markMoves = true; else delete list.markMoves;
    if (delay !== undefined && Number.isFinite(delay)) { const d = Math.max(0, Math.min(60, delay)); if (d === DEFAULT_MARK_DELAY) delete list.markDelay; else list.markDelay = d; }
    this.markDirty(0);
    this.engine.refresh(list.id);
    if (delay === undefined) ui.toast(on ? `"${list.name}" moves its heads in black now: the M on a card says which lights it moves for which cue` : `"${list.name}" doesn't move in black any more`, 4000);
  }
  record(into?: string, opt: { num?: number; fade?: number; name?: string; cueOnly?: boolean } = {}): boolean { return rec.record(this, into, opt); }
  private recordFresh(name?: string): boolean { return rec.recordFresh(this, name); }
  // the last Record (or Save) put a new look in off stage: its cue (what recorded.ts says differs)
  recordedUnseen = '';
  suggestName(values: Record<string, Values>, effects: string[] = []): string { return rec.suggestName(this, values, effects); }
  makePart(listId: string, cueId: string, fade: number, delay = 0): EditResult { return rec.makePart(this, listId, cueId, fade, delay); }
  // the cues moved last (the numbers that don't fit any more are theirs to change first)
  lastMoved: { list: string; ids: string[] } | null = null;
  // Numbers that go up again after a move, as few changed as can be (3 moved before 2 becomes 1.5,
  // every other cue keeps its number). What changed; one step to undo.
  fitCueNumbers(listId: string): { id: string; from: number; to: number }[] {
    const l = this.show.cueLists.find((x) => x.id === listId);
    if (!l || !outOfOrder(l)) return [];
    this.checkpoint();
    const moved = new Set(this.lastMoved?.list === listId ? this.lastMoved.ids : []);
    const out = fitNumbers(l, moved);
    this.markDirty(0);
    return out;
  }
  // The list numbered 1, 2, 3 again (after cues went in between: 20.5...).
  renumberCues(listId: string) {
    const l = this.show.cueLists.find((x) => x.id === listId);
    if (!l) return;
    this.checkpoint();
    void this.versions.keep(this.showId, this.lastSnap, 'renumber', `Before renumbering ${l.name}`);
    renumber(l);
  }

  // ---- cue selection, order, clipboard (all on the current list)
  selectCue(id: string, how: 'only' | 'toggle' | 'range') {
    const l = this.list;
    if (!l) return;
    this.followSel = false;
    if (how === 'only') this.cueSel = [id];
    else if (how === 'toggle') this.cueSel = this.cueSel.includes(id) ? this.cueSel.filter((x) => x !== id) : [...this.cueSel, id];
    else {
      const ids = l.cues.map((c) => c.id), last = this.cueSel[this.cueSel.length - 1];
      const a = ids.indexOf(last), b = ids.indexOf(id);
      if (a < 0) { this.cueSel = [id]; return; }
      this.cueSel = [...new Set([...this.cueSel, ...ids.slice(Math.min(a, b), Math.max(a, b) + 1)])];
    }
  }
  moveCues(ids: string[], to: number) {
    this.checkpoint();
    const l = this.list;
    this.trackNote = null;
    if (!l) return;
    const before = this.trackFrom(l);
    const moving = l.cues.filter((c) => ids.includes(c.id)), rest = l.cues.filter((c) => !ids.includes(c.id));
    const at = Math.max(0, Math.min(rest.length, to - l.cues.slice(0, to).filter((c) => ids.includes(c.id)).length));
    const order = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
    // (every cue keeps its number, as `move` and `delete cue 30` on the command line do: the SM's
    // "GO 47" stays cue 47 after a cut at the tech. Only Renumber renumbers, R22-2)
    if (order.some((c, i) => c !== l.cues[i])) freezeNumbers(l);
    l.cues = order;
    this.lastMoved = { list: l.id, ids: moving.map((c) => c.id) };
    // (in a play the moved cues and the one after the gap can look different now: said, with the way
    // to keep their looks, R22-5)
    if (before) this.noteReach(l, 'move', before, [], null, false);
  }
  // Cues to another list, at its end: the same cues (their ids, everything in them, a number of
  // their own there), and what played them follows (a Live button, a moment on the timeline...).
  // One step to undo; the clipboard isn't touched.
  moveCuesToList(ids: string[], to: string): number {
    const from = this.show.cueLists.find((l) => l.cues.some((c) => ids.includes(c.id)));
    const dest = this.show.cueLists.find((l) => l.id === to);
    if (!from || !dest || from === dest) return 0;
    this.checkpoint();
    const moving = from.cues.filter((c) => ids.includes(c.id));
    // (what stays behind keeps its numbers, as a delete does)
    const first = from.cues.findIndex((c) => ids.includes(c.id));
    if (first >= 0 && from.cues.slice(first).some((c) => !ids.includes(c.id))) freezeNumbers(from);
    from.cues = from.cues.filter((c) => !ids.includes(c.id));
    for (const c of moving) delete c.num;
    numbersFor(dest, dest.cues.length, moving);
    dest.cues = [...dest.cues, ...moving];
    moveCueRefs(this.show, new Set(moving.map((c) => c.id)), from.id, dest.id);
    this.currentList = dest.id;
    this.cueSel = moving.map((c) => c.id);
    this.markDirty(0);
    return moving.length;
  }
  async copyCues(ids = this.cueSel) {
    const l = this.list, items = l?.cues.filter((c) => ids.includes(c.id)) ?? [];
    const names = Object.fromEntries(this.show.fixtures.map((f) => [f.id, f.name]));
    // (from a play: each cue's look as it plays there too, for a paste "as it played", R22-5)
    const status = l && isPlay(l) ? items.map((c) => trackedValues(l.cues, l.cues.indexOf(c))) : undefined;
    if (items.length) await copyClip('cues', items, undefined, { show: this.showId, names, ...(status ? { status } : {}) });
    return items.length;
  }
  async cutCues() { const n = await this.copyCues(); this.deleteCues(); return n; }
  // What a paste into a play brought that plays differently there than where it was copied (it brings
  // only its own values): the pasted cues, what they looked like, and how many lights differ.
  playedNote: { list: string; cues: string[]; status: Record<string, Values>[]; differ: number; rev: number } | null = null;
  // Paste after the last selected cue (or at the end). Cues pasted from another show keep values
  // only for fixtures that exist here.
  async pasteCues(): Promise<number> {
    this.checkpoint();
    const clip = await readClip('cues');
    if (!clip) return 0;
    const l = this.list ?? this.newList('Main');
    const sel = l.cues.map((c) => c.id).filter((id) => this.cueSel.includes(id));
    let at = sel.length ? l.cues.findIndex((c) => c.id === sel[sel.length - 1]) + 1 : l.cues.length;
    // From another show: find the lights by name (ids mean nothing there); drop references to
    // effects and lists this show doesn't have.
    const foreign = clip.show !== undefined && clip.show !== this.showId;
    const byName = new Map(this.show.fixtures.map((f) => [f.name, f.id]));
    const known = new Set(this.show.fixtures.map((f) => f.id));
    const target = (id: string) => (foreign ? byName.get(clip.names?.[id] ?? '\u0000') : known.has(id) ? id : undefined);
    const fxIds = new Set(this.show.effects.map((e) => e.id)), listIds = new Set(this.show.cueLists.map((x) => x.id));
    const added: string[] = [], made: Cue[] = [];
    const lost = new Set<string>(); let lostFx = 0;
    // (mended like a file's: any tab or app can write the clipboard, and a cue without what comes
    // after it threw on every frame while it was on stage)
    for (const c of (clip.items as unknown[]).map(mendPastedCue).filter((x): x is Cue => !!x)) {
      const values: Record<string, Values> = {};
      for (const [id, v] of Object.entries(c.values)) { const t = target(id); if (t) values[t] = rawCells(v); else lost.add(clip.names?.[id] ?? id); }
      const { num: _n, ...rest } = c;                                    // a number of its own, here
      const cue: Cue = { ...rest, id: newId('c'), values };
      if (cue.effects) { const n = cue.effects.length; cue.effects = cue.effects.filter((x) => fxIds.has(x)); lostFx += n - cue.effects.length; if (!cue.effects.length) delete cue.effects; }
      if (cue.actions) { cue.actions = cue.actions.filter((a) => !('list' in a) || listIds.has(a.list)); if (!cue.actions.length) delete cue.actions; }
      made.push(cue);
      added.push(cue.id);
    }
    numbersFor(l, at, made);
    const before = this.trackFrom(l);
    this.trackNote = null; this.playedNote = null;
    l.cues.splice(at, 0, ...made);
    this.cueSel = added;
    this.markDirty();
    if (before) {
      // (the look it had in the play it came from, for the lights there are here)
      const status = clip.status?.map((st) => Object.fromEntries(Object.entries(st).flatMap(([id, v]) => { const t = target(id); return t ? [[t, rawCells(v)]] : []; })) as Record<string, Values>);
      let differ = 0;
      if (status?.length === made.length) made.forEach((c, k) => {
        const now = trackedValues(l.cues, l.cues.indexOf(c));
        for (const id in status[k]) if (JSON.stringify(now[id] ?? {}) !== JSON.stringify(status[k][id])) differ++;
      });
      if (differ) { this.checkpoint(); this.playedNote = { list: l.id, cues: added, status: status!, differ, rev: this.rev }; }
      else this.noteReach(l, 'paste', before, added, [...new Set(made.flatMap((c) => Object.keys(c.values)))], false);
    }
    // (said, not dropped quietly: a cue from another show that came over with half its lights looked
    // like a different cue)
    const names = [...lost];
    this.cuePasteNote = [
      names.length ? `${names.length} of its light${names.length > 1 ? 's' : ''} ${names.length > 1 ? "aren't" : "isn't"} in this show (${names.slice(0, 3).join(', ')}${names.length > 3 ? ', …' : ''}), so ${names.length > 1 ? 'they were' : 'it was'} left out` : '',
      lostFx ? `${lostFx === 1 ? 'an effect' : `${lostFx} effects`} of the other show too` : '',
    ].filter(Boolean).join('; ');
    return added.length;
  }
  cuePasteNote = '';
  // The pasted cues as they played where they were copied ("with status"): every light the look had
  // there. Then they may track on into the cues after them: said like a paste (trackSaid, Cue only).
  pasteAsPlayed(): boolean {
    const n = this.playedNote, l = n && this.show.cueLists.find((x) => x.id === n.list);
    this.playedNote = null;
    if (!n || !l) return false;
    this.checkpoint();
    if (this.rev !== n.rev) return false;
    const before = this.trackFrom(l)!;
    n.cues.forEach((id, k) => { const c = l.cues.find((x) => x.id === id); if (c) c.values = JSON.parse(JSON.stringify(n.status[k])); });
    this.thread.showChanged();
    this.noteReach(l, 'paste', before, n.cues, null, false);
    if (!this.trackNote) this.checkpoint();
    this.engine.refresh(l.id);
    return true;
  }
  async duplicateCues() { if (await this.copyCues()) await this.pasteCues(); }
  // Whether deleting these asks first: many at once (Ctrl+A, Delete took a church's 15 looks in one
  // go), or the whole of a list that's playing. One or a few go at once, as they always did; Ctrl+Z
  // brings any of them back (review 28)
  deleteAsk(ids = this.cueSel): { title: string; body: string } | null {
    const l = this.list;
    if (!l) return null;
    const n = l.cues.filter((c) => ids.includes(c.id)).length, st = this.engine.status(l.id), playing = st.running && !st.releasing;
    if (n && n === l.cues.length && playing) return { title: n === 1 ? `Delete the only cue of ${l.name}?` : `Delete all ${n} cues of ${l.name}?`, body: `${l.name} is playing right now. The stage keeps what's on. Ctrl+Z brings ${n === 1 ? 'it' : 'them'} back.` };
    if (n >= DELETE_ASKS) return { title: `Delete ${n} cues?`, body: `${n === l.cues.length ? `That's all of ${l.name}` : `From ${l.name}`}. Ctrl+Z brings them back.` };
    return null;
  }
  // `opt.cueOnly`: in a play, the cue after it keeps its look (what the deleted cue tracked into it
  // is written into it, R22-5)
  deleteCues(ids = this.cueSel, opt: { cueOnly?: boolean } = {}) {
    this.checkpoint();
    const l = this.list;
    this.trackNote = null;
    if (!l) return;
    const before = this.trackFrom(l), fids = [...new Set(l.cues.filter((c) => ids.includes(c.id)).flatMap((c) => Object.keys(c.values)))];
    const first = l.cues.findIndex((c) => ids.includes(c.id));
    // (the numbers stay, as `delete cue 30` keeps them: cue 31 is still 31. Only the last cues going
    // changes no number, R22-2)
    if (first >= 0 && l.cues.slice(first).some((c) => !ids.includes(c.id))) freezeNumbers(l);
    l.cues = l.cues.filter((c) => !ids.includes(c.id));
    // Like a file manager: the selection moves on to what's now in that place.
    const next = l.cues[Math.min(first, l.cues.length - 1)];
    this.cueSel = first >= 0 && next ? [next.id] : [];
    // (what played them goes too, and is said: the Live buttons for them stayed as "(missing)")
    const also = this.prune();
    if (before) { this.noteReach(l, 'delete', before, [], fids, !!opt.cueOnly); if (opt.cueOnly) { this.markDirty(0); this.engine.refresh(l.id); } }
    return also;
  }
  updateCue(id: string, listId = this.currentList, opt: { cueOnly?: boolean } = {}): boolean { return rec.updateCue(this, id, listId, opt); }

  // ---- tracking in a play (R22-4, R22-5): what Record keeps, how far an edit reaches, Cue only
  recordsChanges(list?: CueList): boolean { return rec.recordsChanges(this, list); }
  setRecordChanges(list: CueList, on: boolean) { return rec.setRecordChanges(this, list, on); }
  // The last edit to a play that changed other cues than the one it was on: which, and what they had
  // (so Cue only can put them back while nothing else changed since: `rev`).
  trackNote: { list: string; kind: 'update' | 'record' | 'delete' | 'move' | 'paste'; changed: string[]; before: Pick<Cue, 'id' | 'values'>[]; skip: string[]; fids: string[] | null; rev: number; block?: string } | null = null;
  private trackFrom(list: CueList, changing?: string, fids?: string[]): Pick<Cue, 'id' | 'values'>[] | null { return rec.trackFrom(this, list, changing, fids); }
  private noteReach(list: CueList, kind: NonNullable<typeof this.trackNote>['kind'], before: Pick<Cue, 'id' | 'values'>[], skip: string[], fids: string[] | null, cueOnly: boolean, save = true) { return rec.noteReach(this, list, kind, before, skip, fids, cueOnly, save); }
  noteTracked(list: CueList, kind: NonNullable<typeof this.trackNote>['kind'], before: Pick<Cue, 'id' | 'values'>[], skip: string[], fids: string[] | null, cueOnly: boolean) { return rec.noteTracked(this, list, kind, before, skip, fids, cueOnly); }
  get trackSaid(): string { return rec.trackSaid(this); }
  cueOnly(): number { return rec.cueOnly(this); }

  // ---- effects
  // A new effect on the selection (or a group), started at once so you see it.
  // (`extra`: an add-on's params and its name)
  addEffect(kind: string, target: { group?: string; fixtures?: string[] } = { fixtures: [...this.selected] }, extra: { params?: Record<string, unknown>; name?: string } = {}): Effect | undefined {
    this.checkpoint();
    const def = EFFECT_MAP.get(kind);
    if (!def) return undefined;
    const fixtures = target.group ? undefined : this.show.fixtures.map((f) => f.id).filter((id) => target.fixtures?.includes(id));
    // Named after what it runs on (two chases on the live page shouldn't both say "Chase"): the
    // group, a group with exactly those lights, or what their names share ("Strip A 1".."Strip A
    // 50": Strip A); and numbered if that name is taken.
    const ids = fixtures ?? [], names = this.show.fixtures.filter((f) => ids.includes(f.id)).map((f) => f.name);
    const same = this.show.groups.find((g) => g.fixtures.length === ids.length && g.fixtures.every((id) => ids.includes(id)))?.name;
    let pre = names[0] ?? '';
    for (const n of names) while (pre && !n.startsWith(pre)) pre = pre.slice(0, -1);
    pre = names.length > 1 ? pre.replace(/[\s\d#.\-_]+$/, '') : pre;
    const where = target.group ? this.show.groups.find((g) => g.id === target.group)?.name : same ?? (pre.length >= 2 ? (names.length > 1 && !/s$/i.test(pre) ? `${pre}s` : pre) : undefined);
    const called = extra.name ?? def.name;
    let name = where ? `${called} on ${where}` : called;
    for (let k = 2, base = name; this.show.effects.some((x) => x.name === name); k++) name = `${base} ${k}`;
    // (cells picked on the selection: the effect runs on just those, "Chase on the rim", and only on
    // the lights they're picked on: one of another shape or a PAR next to them isn't touched)
    const picked = !target.group && this.picking ? Object.values(this.cellSel)[0] : undefined;
    if (picked?.length) name = `${name} (${picked.length} cell${picked.length > 1 ? 's' : ''})`;
    const on = picked?.length ? this.samePicks(fixtures ?? [], picked, 'An effect') : fixtures;
    const e: Effect = { id: newId('e'), name, kind, ...(target.group ? { group: target.group } : { fixtures: on }), ...(picked?.length ? { cells: [...picked] } : {}), params: extra.params ? JSON.parse(JSON.stringify(extra.params)) : {} };
    this.show.effects.push(e);
    this.panelEngine.startEffect(e.id);
    return this.show.effects[this.show.effects.length - 1];
  }
  // A cue list of moods made for this rig (warm, cool, sunset, ocean... and a party look), as a
  // start to change from. Returns how many looks.
  makeStarterLooks(): number {
    // (not strobes, not the machines: a strobe at 85 % in "Warm wash" could flash at the room;
    // they're for their own buttons)
    const aims = aimsOf(this.show);
    const caps = (id: string) => { const c = this.caps(id), k = this.kinds[id]; return { color: c.color, position: c.position, cct: c.cct, aim: aims(id), light: !c.fog && k !== 'strobe' && k !== 'sfx' && k !== 'laser' && !this.isMachineFx(id) && (c.intensity || c.color || c.white || c.cct) }; };
    if (!this.show.fixtures.some((f) => caps(f.id).light)) return 0;
    this.checkpoint();
    this.aimStandard();        // (Stage and Audience on where the heads hang now: the looks go by them, R27-1)
    const { list, effects } = starterLooks($state.snapshot(this.show) as Show, caps, newId);
    this.show.effects.push(...effects);
    // into the open list when it's still empty, else a list of their own
    const open = this.list;
    if (open && !open.cues.length) open.cues.push(...list.cues);
    else { list.play ??= false; this.show.cueLists.push(list); this.currentList = list.id; }
    this.cueSel = [];
    this.markDirty(0);
    return list.cues.length;
  }
  // Make positions into presets (R27-1): plain pan/tilt numbers in the looks go by position presets
  // (existing ones where they fit exactly, new "<cue> focus" ones for a spot two cues or more share),
  // so refocusing at a venue is a few presets, not every cue. Plays exactly as before; one Undo.
  positionsIntoPresets(): PositionPass {
    const would = positionsToPresets($state.snapshot(this.show) as Show, () => 'x');
    if (!would.refs) { ui.toast('No head positions in the looks to make into presets: they all go by presets already, or each spot is used once', 6000); return would; }
    this.checkpoint();
    const done = positionsToPresets(this.show, newId, true);
    this.engine.refresh();
    this.markDirty(0);
    const n = done.presets.length;
    ui.toast(`${done.refs} head position${done.refs === 1 ? '' : 's'} in ${done.cues} cue${done.cues === 1 ? '' : 's'} now go by presets${n ? ` (${n} new: ${done.presets.slice(0, 3).map((p) => p.name).join(', ')}${n > 3 ? '…' : ''})` : ''}. Ctrl+Z takes it back`, 9000);
    return done;
  }
  // The main colours of a picture (a poster, an album cover) as colour presets. Returns them.
  async colorsFromPicture(file: Blob, name = 'Picture'): Promise<Color[]> {
    const bmp = await createImageBitmap(file);
    const c = document.createElement('canvas');
    c.width = 72; c.height = Math.max(1, Math.round(72 * bmp.height / Math.max(1, bmp.width)));
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    const cols = pictureColors(ctx.getImageData(0, 0, c.width, c.height).data, 5);
    if (!cols.length) return cols;
    this.checkpoint();
    const base = name.replace(/\.[^.]+$/, '').slice(0, 18) || 'Picture';
    cols.forEach((color, i) => this.show.presets.push({ id: newId('p'), name: `${base} ${i + 1}`, kind: 'color', values: { color } }));
    this.markDirty(0);
    return cols;
  }
  // A slow colour fade through some colours on the selected lights (a picture's, say).
  colorFadeWith(colors: Color[], name: string) {
    const e = this.addEffect('colorFade');
    if (e) { e.name = name; e.params = { colors, speed: 16 }; this.markDirty(0); }
    return e;
  }
  // An effect dropped on a cue: it runs with that cue from now on.
  addEffectToCue(effect: string, cue: string) {
    const c = this.show.cueLists.flatMap((l) => l.cues).find((x) => x.id === cue);
    if (!c || c.effects?.includes(effect)) return false;
    this.checkpoint();
    c.effects = [...(c.effects ?? []), effect];
    this.engine.refresh();
    this.markDirty(0);
    return true;
  }
  toggleEffect(id: string) { if (!this.unseen?.shown) this.keepMoment(); this.panelEngine.toggleEffect(id); this.liveFx = this.panelEngine.liveEffects(); }
  flashEffect(id: string, down: boolean) { this.engine.flashEffect(id, down); }
  stopAllEffects() { if (this.engine.liveEffects().length) this.keepMoment(); this.engine.stopAllEffects(); this.liveFx = []; }
  removeEffects(ids: string[]) {
    this.checkpoint();
    for (const id of ids) { this.engine.stopEffect(id, 0); this.unseen?.engine.stopEffect(id, 0); }
    this.show.effects = this.show.effects.filter((e) => !ids.includes(e.id));
    for (const l of this.show.cueLists) for (const c of l.cues) if (c.effects) { c.effects = c.effects.filter((x) => !ids.includes(x)); if (!c.effects.length) delete c.effects; }
    for (const p of this.show.pages) p.widgets = p.widgets.filter((w) => !(w.type === 'effect' && ids.includes(w.effect)) && !(w.type === 'fader' && w.target === 'effect' && ids.includes(w.ref ?? '')));
    return this.prune();
  }
  moveEffects(ids: string[], to: number) {
    this.checkpoint();
    const moving = this.show.effects.filter((e) => ids.includes(e.id)), rest = this.show.effects.filter((e) => !ids.includes(e.id));
    const at = Math.max(0, Math.min(rest.length, to - this.show.effects.slice(0, to).filter((e) => ids.includes(e.id)).length));
    this.show.effects = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
  }
  async copyEffects(ids: string[]) { const items = this.show.effects.filter((e) => ids.includes(e.id)); if (items.length) await copyClip('effects', items); return items.length; }
  // Pasted effects keep their knobs; targets that don't exist here fall back to the selection.
  async pasteEffects(): Promise<string[]> {
    this.checkpoint();
    const clip = await readClip('effects');
    if (!clip) return [];
    const added: string[] = [];
    // (next to the effect selected, the one copied say, not at the end of a long list)
    const sel = ui.fxSel.map((id) => this.show.effects.findIndex((x) => x.id === id)).filter((i) => i >= 0);
    let at = sel.length ? Math.max(...sel) + 1 : this.show.effects.length;
    for (const e of clip.items as Effect[]) {
      const ok = e.group ? this.show.groups.some((g) => g.id === e.group) : (e.fixtures ?? []).some((id) => this.show.fixtures.some((f) => f.id === id));
      const n: Effect = { ...e, id: newId('e'), name: this.show.effects.some((x) => x.name === e.name) ? `${e.name} (copy)` : e.name,
        ...(ok ? {} : { group: undefined, fixtures: [...this.selected] }) };
      this.show.effects.splice(at++, 0, n);
      added.push(n.id);
    }
    this.markDirty();
    return added;
  }
  effectParams(e: Effect) { return paramsOf(e.kind, e.params); }
  // Effects running right now on any of these fixtures.
  effectsOn(ids: string[]): Effect[] {
    return this.show.effects.filter((e) => (this.fx[e.id] ?? 0) > 0 &&
      (e.group ? this.show.groups.find((g) => g.id === e.group)?.fixtures ?? [] : e.fixtures ?? []).some((f) => ids.includes(f)));
  }

  // ---- presets (cues keep references, so changing one changes every cue that uses it)
  applyPreset(id: string, to = this.selected) {
    const p = this.show.presets.find((x) => x.id === id);
    if (!p || !to.length) return false;
    this.aimPreset(p, to);
    const keys = new Set([...Object.keys(p.values), ...Object.values(p.perFixture ?? {}).flatMap((v) => Object.keys(v))]);
    const v: Values = {};
    for (const k of keys) if (k !== 'raw' && k !== 'cells') (v as Record<string, unknown>)[k] = { preset: id };
    this.putValues(to, v);
    if (p.kind === 'color') this.lightUpIfDark(to);
    return true;
  }
  // The standard Stage and Audience positions, worked out for each head from where it hangs: one pan
  // and tilt for every rig pointed them past the band. (Only while nobody changed the preset: then
  // it's theirs.)
  // Where every head's Stage and Audience aim is now. A head set up anew (it hangs the other way
  // round, it's lined up) keeps its looks: `reaim` gives each value that was one of these aims the
  // new one, in the looks too; what was set by hand stays.
  // Lights moved by hand (dragged in 3D or on the plan, a truss shifted): their beams stay on the
  // spots they hit (every pan/tilt worked out again from the new place), unless the show says they
  // move with the light (settings.moveAim 'with'). `before`: the lights as they were. A toast says
  // which it was, with the other one a click away (one Undo step either way).
  // `piecesBefore`: your own rig pieces as they were before (a deck dragged or raised: the old spots
  // land on the deck where it was); left out, as they are now.
  // Staying on the spots changes the programmer's pan/tilt for them too, and that isn't in the
  // show's undo steps: "Move with it" and Ctrl+Z on that step put those back as well (aimStep).
  lightsMoved(before: Fixture[], piecesBefore?: RigPiece[]) {
    const moved = before.filter((b) => { const f = this.show.fixtures.find((x) => x.id === b.id); return f && (this.kinds[f.id] === 'mover' || turnsToAim(this.kinds[f.id] ?? 'other')) && JSON.stringify([f.x, f.y, f.p3, f.rot]) !== JSON.stringify([b.x, b.y, b.p3, b.rot]); });
    if (!moved.length) return;
    const room = roomFor(this.show.settings.stage3d), marks = this.show.settings.marks?.length ? this.show.settings.marks : calMarks(room);
    const pieces = this.show.settings.stage3d?.rig;
    const rig = (fixtures: Fixture[], at = pieces): Rig => ({ fixtures, typeOf: (id) => this.types.get(fixtures.find((f) => f.id === id)?.typeId ?? ''), kindOf: (id) => this.kinds[id] ?? 'other', room, marks, pieces: at });
    const was = rig(this.show.fixtures.map((f) => moved.find((b) => b.id === f.id) ?? f), piecesBefore ?? pieces);
    // (the heads' looks worked out again; the fixed lights turned: lights without a spot to keep,
    // machines, turned by hand, leave nothing to say)
    const heads = moved.filter((b) => this.kinds[b.id] === 'mover'), one = (heads.length || moved.length) === 1, n1 = one ? 'Its beam' : 'Their beams';
    const keep = () => { const k = keepAims(this.show, this.programmer, moved, rig(this.show.fixtures), was); if (k.changed || k.turned) { this.engine.refresh(); this.markDirty(0); } return k; };
    const said = (k: KeptAims, note: string) => [k.changed ? `${n1} ${one ? 'stays' : 'stay'} on the same spots${note ? ` (${note})` : ''}` : '', turnedNote(k.turned)].filter(Boolean).join('; ');
    const progNow = () => this.progAimsOf(moved.map((b) => b.id));
    if (this.show.settings.moveAim === 'with') {
      // (only a fixed light with a spot to keep, or a head, gets the offer)
      const dry = (): boolean => { const c = JSON.parse(JSON.stringify(this.show.fixtures)) as Fixture[]; return Object.keys(keepFixedAims(c, moved, rig(c), was)).length > 0; };
      const offer = heads.length > 0 || dry();
      if (!offer) return;
      ui.toast(`${n1} moved with ${one ? 'it' : 'them'}`, 10000, { label: 'Keep on the spots', run: () => {
        this.checkpoint();
        const k = keep(), note = keptNote(k);
        if (k.turned || (note && k.changed)) ui.toast(said(k, note) || note, 6000);
        else if (note) ui.toast(`${n1} couldn't stay on ${one ? 'its spot' : 'their spots'}: ${note}`, 6000);
      } });
      return;
    }
    // (one step with the move: Ctrl+Z puts the lights back where they were, aims and all. The
    // toast's button keeps the move and takes the aims back. Two steps made "a drag is one undo"
    // two Ctrl+Z, round 20)
    const moveJson = JSON.stringify(this.show);
    const progWas = progNow(), k = keep(), note = keptNote(k);
    if (!k.changed && !k.turned) {
      if (note && heads.length) ui.toast(`${n1} couldn't stay on ${one ? 'its spot' : 'their spots'}: ${note}`, 8000);
      return;
    }
    // (the step now, not on the save timer: the toast's button checks it's still the last one. Only
    // the programmer changed (no cue or preset held an aim of theirs): no step, Ctrl+Z takes the
    // programmer back as it does after any tweak)
    this.checkpoint();
    const mark = this.lastSnap, stepped = mark !== moveJson, prog = { was: progWas, now: progNow() };
    // (the move made a step of its own already (drag end, a typed value, a save timer): folded
    // into this one)
    if (stepped && this.history.peek() === moveJson) this.history.foldTo(this.history.undoDepth - 1);
    if (stepped) this.aimStep = { snap: mark, ...prog };
    const msg = k.changed ? said(k, note) : [turnedNote(k.turned), note].filter(Boolean).join('; ');
    ui.toast(msg, 10000, { label: 'Move with it', run: () => {
      if (this.lastSnap !== mark || JSON.stringify(this.show) !== mark) return ui.toast('Something else changed since: Ctrl+Z steps back one change at a time', 4000);
      if (!stepped) { this.putProgAims(prog.was); return; }
      // (the show as it was right after the move, as a step of its own: Ctrl+Z then brings the
      // kept aims back, once more the move)
      reconcile(this.show, rawTypes(JSON.parse(moveJson) as Show), { moved: false });
      this.putProgAims(prog.was);
      this.engine.refresh();
      this.checkpoint();
      if (this.aimStep?.snap === mark) this.aimStep.with = this.lastSnap;
    } });
  }
  // the step lightsMoved made (the show as it was after it), with the programmer's pan/tilt for the
  // moved heads before and after: undoing that step puts the old ones back, redoing it the new ones
  // (`with`: the step "Move with it" made on top of it, the move kept and the aims as they were)
  private aimStep: { snap: string; was: Record<string, PanTilt>; now: Record<string, PanTilt>; with?: string } | null = null;
  private progAimsOf(ids: string[]): Record<string, PanTilt> {
    const out: Record<string, PanTilt> = {};
    for (const id of ids) { const v = this.programmer[id]; if (v && typeof v.pan === 'number' && typeof v.tilt === 'number') out[id] = { pan: v.pan, tilt: v.tilt }; }
    return out;
  }
  private putProgAims(a: Record<string, PanTilt>) {
    let n = 0;
    for (const id in a) { const v = this.programmer[id]; if (v) { v.pan = a[id].pan; v.tilt = a[id].tilt; n++; } }
    if (n) this.engine.refresh();
  }
  aimsNow(): Record<string, { pan: number; tilt: number }[]> {
    const at = aimsOf(this.show), out: Record<string, { pan: number; tilt: number }[]> = {};
    for (const f of this.show.fixtures) { const a = at(f.id); if (a) out[f.id] = [a.stage, a.crowd].map((x) => x ?? { pan: -1, tilt: -1 }); }
    return out;
  }
  reaim(seen: Record<string, { pan: number; tilt: number }[]>[]): number {
    const now = this.aimsNow(), near = (a: unknown, b: number) => typeof a === 'number' && Math.abs(a - b) < 0.0015;
    let n = 0;
    for (const l of this.show.cueLists) for (const c of l.cues) for (const id in now) {
      const v = c.values[id];
      if (!v) continue;
      for (const old of seen) {
        const k = old[id]?.findIndex((a) => near(v.pan, a.pan) && near(v.tilt, a.tilt)) ?? -1;
        if (k < 0) continue;
        const a = now[id][k];
        if (a.pan >= 0 && (v.pan !== a.pan || v.tilt !== a.tilt)) { v.pan = a.pan; v.tilt = a.tilt; n++; }
        break;
      }
    }
    this.aimStandard();
    if (n) this.engine.refresh();
    return n;
  }
  private aimStandard() { const ids = this.show.fixtures.map((f) => f.id); for (const p of this.show.presets) this.aimPreset(p, ids); }
  private aimPreset(p: Preset, ids: string[]) {
    const k = p.id === 'pp-stage' ? 'stage' : p.id === 'pp-audience' ? 'crowd' : undefined;
    if (!k || !p.auto) return;
    const aims = aimsOf(this.show);
    for (const id of ids) {
      const a = aims(id)?.[k], was = p.perFixture?.[id];
      if (a && (was?.pan !== a.pan || was?.tilt !== a.tilt)) p.perFixture = { ...p.perFixture, [id]: a };
    }
  }
  // What a preset sets, and the lights of a group (or of the rig) that can do it
  private presetKeys(p: Preset) { return [...new Set([...Object.keys(p.values), ...Object.values(p.perFixture ?? {}).flatMap((v) => Object.keys(v))])].filter((k) => k !== 'raw' && k !== 'cells') as (keyof Values)[]; }
  private presetLights(p: Preset, group?: string): string[] {
    const ids = group ? this.show.groups.find((g) => g.id === group)?.fixtures ?? [] : this.show.fixtures.map((f) => f.id);
    return ids.filter((id) => { const k = this.kinds[id], c = this.caps(id); return k !== 'fog' && k !== 'sfx' && k !== 'laser' && (p.kind === 'color' ? c.color || c.white || c.cct : p.kind === 'position' ? c.position : p.kind === 'intensity' ? c.intensity : true); });
  }
  presetIsOn(id: string, group?: string): boolean {
    const p = this.show.presets.find((x) => x.id === id), ids = p ? this.presetLights(p, group) : [];
    const keys = p ? this.presetKeys(p) : [];
    return ids.length > 0 && keys.length > 0 && ids.every((f) => keys.every((k) => (this.programmer[f]?.[k] as PresetRef | undefined)?.preset === id));
  }
  tapPreset(id: string, group?: string) {
    const p = this.show.presets.find((x) => x.id === id);
    if (!p) return;
    const ids = this.presetLights(p, group);
    this.aimPreset(p, ids);
    const keys = this.presetKeys(p);
    if (!ids.length) { ui.toast(`${p.name}: none of these lights can do that`, 3000); return; }
    const on = this.presetIsOn(id, group);
    this.keepMoment();
    for (const f of ids) {
      const v: Values = { ...this.programmer[f] };
      // (one of its kind before goes whole: Warm white's white with it)
      for (const k of Object.keys(v) as (keyof Values)[]) { const was = (v[k] as PresetRef | undefined)?.preset; if (was && this.show.presets.find((x) => x.id === was)?.kind === p.kind) delete v[k]; }
      if (!on) for (const k of keys) (v as Record<string, unknown>)[k] = { preset: id };
      if (Object.keys(v).length) this.programmer[f] = v; else delete this.programmer[f];
    }
  }
  // everything set by hand now came from such buttons (the Live bar says it in those words)
  get onlyTapped() { const all = Object.values(this.programmer); return all.length > 0 && all.every((v) => Object.values(v).every((x) => !!x && typeof x === 'object' && 'preset' in x)); }
  // A preset from what the selected lights show now: one value for all, and per fixture where
  // they differ (each head's own position).
  presetFromSelection(kind: PresetKind, name: string): Preset | undefined {
    this.checkpoint();
    const ids = this.selected.filter((id) => this.look[id]);
    if (!ids.length) return undefined;
    const p: Preset = { id: newId('p'), name, kind, values: {} };
    this.fillPreset(p, ids);
    this.show.presets.push(p);
    return p;
  }
  // A colour preset's colour by itself, from the wheel: every cue with it follows. (its white goes
  // with the old colour, and a light's own version of it)
  recolorPreset(id: string, c: Color) {
    const p = this.show.presets.find((x) => x.id === id);
    if (!p || p.kind !== 'color') return;
    p.values.color = { ...c };
    for (const k of ['white', 'amber', 'uv'] as const) if (p.values[k] !== undefined) p.values[k] = 0;
    delete p.perFixture;
    this.engine.refresh();                     // (the cue on stage shows it right away)
    this.markDirty(0);
  }
  // Update a preset from the selected lights (R30-6). Values are per light (each head its own, round
  // 27): when the selection is only some of the lights that use it, the selected ones get their own
  // value and the others keep theirs (the shared value stays). All of them (or nobody uses it yet): the
  // first one's becomes the shared value, the others their own where they differ. What it did: how many
  // lights it changed, in how many cues, and how many that use it kept theirs.
  updatePreset(id: string): { ok: boolean; lights: number; cues: number; kept: number } {
    this.checkpoint();
    const p = this.show.presets.find((x) => x.id === id);
    const ids = this.selected.filter((x) => this.look[x]);
    if (!p || !ids.length) return { ok: false, lights: 0, cues: 0, kept: 0 };
    const uses = this.presetUsers(id), others = [...uses.keys()].filter((f) => !ids.includes(f));
    const all = [...new Set([...ids, ...uses.keys()])];
    const now = (f: string) => JSON.stringify({ ...p.values, ...(p.perFixture?.[f] ?? {}) });
    const before = new Map(all.map((f) => [f, now(f)]));
    if (others.length) this.fillPresetFor(p, ids);
    else this.fillPreset(p, ids);
    const changed = all.filter((f) => now(f) !== before.get(f)), cues = new Set(changed.flatMap((f) => [...(uses.get(f) ?? [])]));
    // The selection now shows the preset, by reference.
    this.applyPreset(id);
    return { ok: true, lights: changed.length, cues: cues.size, kept: others.filter((f) => !changed.includes(f)).length };
  }
  // What Update preset did, said like every edit (R30-8): the lights that changed and the cues they're in
  presetSaid(name: string, r: { lights: number; cues: number; kept: number }): EditResult {
    const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
    if (!r.lights) return { ok: true, said: `"${name}" updated: the lights had it like that already` };
    return { ok: true, undo: true, said: `"${name}" updated: ${n(r.lights, 'light')} changed${r.cues ? ` in ${n(r.cues, 'cue')}` : ''}${r.kept ? `. ${n(r.kept, 'other light')} using it ${r.kept === 1 ? 'stays as it was' : 'stay as they were'}` : ''}` };
  }
  // the lights a preset is used for (in cues, their cells too, and in the programmer), and in which cues
  private presetUsers(pid: string): Map<string, Set<string>> {
    const out = new Map<string, Set<string>>();
    const uses = (v: Values) => refsIn(v).includes(pid);
    for (const l of this.show.cueLists) for (const c of l.cues) for (const [f, v] of Object.entries(c.values)) if (uses(v)) { if (!out.has(f)) out.set(f, new Set()); out.get(f)!.add(c.id); }
    for (const [f, v] of Object.entries(this.programmer)) if (uses(v) && !out.has(f)) out.set(f, new Set());
    return out;
  }
  // (only these lights: each its own value where it differs from the shared one, the shared one stays)
  private fillPresetFor(p: Preset, ids: string[]) {
    const tmp: Preset = { ...p, values: {}, perFixture: undefined };
    this.fillPreset(tmp, ids, false);
    const own = { ...(p.perFixture ?? {}) };
    for (const f of ids) {
      const v = { ...tmp.values, ...(tmp.perFixture?.[f] ?? {}) };
      if (JSON.stringify(v) === JSON.stringify(p.values)) delete own[f]; else own[f] = v;
    }
    if (Object.keys(own).length) p.perFixture = own; else delete p.perFixture;
    delete p.auto;
    this.engine.refresh();
  }
  private fillPreset(p: Preset, ids: string[], refresh = true) {
    const pick = (l: Resolved): Values => {
      if (p.kind === 'color') return { ...(l.color ? { color: { ...l.color } } : {}), ...(l.white !== undefined ? { white: l.white } : {}) };
      if (p.kind === 'position') {
        // (a moving bar: each head pointing its own way too)
        const v: Values = { pan: l.pan ?? 0.5, tilt: l.tilt ?? 0.5 }, cells: Record<string, CellValues> = {};
        for (const [k, c] of Object.entries(l.cellVals ?? {})) {
          const o: CellValues = {};
          for (const a of ['pan', 'tilt'] as const) if (c[a] !== undefined && Math.abs(c[a]! - (v[a] as number)) > 0.002) o[a] = c[a];
          if (Object.keys(o).length) cells[k] = o;
        }
        if (Object.keys(cells).length) v.cells = cells;
        return v;
      }
      if (p.kind === 'intensity') return { intensity: l.intensity ?? 0 };
      const v: Values = {};
      for (const k of BEAM_ATTRS) if (l[k] !== undefined) v[k] = l[k];
      return v;
    };
    // (a light with cells picked: a colour or brightness preset takes its first picked cell's)
    const per = ids.map((id) => [id, pick((p.kind === 'color' || p.kind === 'intensity' ? this.lookFor(id) : this.look[id]) as Resolved)] as const);
    // Fixtures that had their own value and aren't selected keep it (updating one head of a fan
    // mustn't fold the others onto it).
    const kept: Record<string, Values> = {};
    for (const [fid, v] of Object.entries(p.perFixture ?? {})) if (!ids.includes(fid)) kept[fid] = v;
    p.values = per[0][1];
    const own = Object.fromEntries(per.filter(([, v]) => JSON.stringify(v) !== JSON.stringify(p.values)));
    const all = { ...kept, ...own };
    if (Object.keys(all).length) p.perFixture = all; else delete p.perFixture;
    delete p.auto;
    if (refresh) this.engine.refresh();
  }
  // Deleting a preset: cues that used it keep the look, as plain values.
  removePresets(ids: string[]) {
    this.checkpoint();
    const presets = new Map(this.show.presets.map((p) => [p.id, p]));
    // (the light's own values and each of its cells')
    const plainOf = (fid: string, v: Record<string, unknown>) => {
      for (const [k, x] of Object.entries(v)) {
        const ref = x && typeof x === 'object' ? (x as { preset?: string }).preset : undefined;
        if (!ref || !ids.includes(ref)) continue;
        const p = presets.get(ref)!;
        const val = (p.perFixture?.[fid] as Record<string, unknown> | undefined)?.[k] ?? (p.values as Record<string, unknown>)[k];
        if (val === undefined) delete v[k]; else v[k] = JSON.parse(JSON.stringify(val));
      }
    };
    for (const l of this.show.cueLists) for (const c of l.cues) for (const [fid, v] of Object.entries(c.values)) {
      plainOf(fid, v as Record<string, unknown>);
      for (const cv of Object.values(v.cells ?? {})) plainOf(fid, cv as Record<string, unknown>);
    }
    // the programmer too: its lights keep the colour the preset gave them (they went white, and
    // an Undo brought the preset back but not their colour)
    for (const [fid, prog] of Object.entries(this.programmer)) { plainOf(fid, prog as Record<string, unknown>); for (const cv of Object.values(prog.cells ?? {})) plainOf(fid, cv as Record<string, unknown>); }
    this.show.presets = this.show.presets.filter((p) => !ids.includes(p.id));
    this.prune();                              // (its buttons on Live)
  }
  movePreset(id: string, before: string | null) {
    this.checkpoint();
    const p = this.show.presets.find((x) => x.id === id);
    if (!p) return;
    const rest = this.show.presets.filter((x) => x.id !== id);
    const at = before ? rest.findIndex((x) => x.id === before) : rest.length;
    rest.splice(at < 0 ? rest.length : at, 0, p);
    this.show.presets = rest;
  }
  duplicatePreset(id: string) {
    this.checkpoint();
    const p = this.show.presets.find((x) => x.id === id);
    if (!p) return;
    const copy: Preset = { ...JSON.parse(JSON.stringify(p)), id: newId('p'), name: `${p.name} (copy)` };
    delete copy.auto;
    this.show.presets.splice(this.show.presets.indexOf(p) + 1, 0, copy);
  }
  addStandardPresets() { return addStandardPresets(this.show); }

  // ---- live pages
  // (the Live pages, their buttons, holds and fog: the bodies are in app/livePages.svelte.ts)
  get pages(): Page[] { return live.pages(this); }
  generated: { show: Show; rev: number; go: string; pages: Page[] } | null = null;
  get locked() { return live.locked(this); }
  lockShow(on: boolean) { return live.lockShow(this, on); }
  unlockByLink() { return live.unlockByLink(this); }
  pinLock(): Promise<boolean> { return live.pinLock(this); }
  // A box the red bar speaks for: it was live and dropped, or it isn't connected while the lights
  // are expected on (the show locked for the service, not in a second tab; or picked up after a
  // restart and playing). The box's pill then leaves the button to the bar.
  // The same box back at another address (the DJ's box gets a new IP from every venue's router): it
  // answers there by the same name. The old entry isn't an alarm then, it's a leftover to forget.
  movedTo(b: Bridge): Bridge | undefined {
    if (b.state === 'ready' || !b.name) return undefined;
    // (by its name and what it plays: two boxes of the same make on different universes are two boxes)
    const unis = (x: Bridge) => [...new Set([...x.outputs.filter((o) => o.en).map((o) => o.uni), ...x.pixels])].sort((p, q) => p - q).join();
    return this.bridges.find((x) => x !== b && x.state === 'ready' && x.name === b.name && unis(x) === unis(b));
  }
  alarmed(b: Bridge): boolean {
    if (b.state === 'ready') return false;
    // (a red bar that stays on while every light works teaches you to ignore the red bar)
    if (this.movedTo(b)) return false;
    const unis = [...b.outputs.filter((o) => o.en).map((o) => o.uni), ...b.pixels];
    if (unis.length && unis.every((u) => this.bridges.some((x) => x !== b && x.state === 'ready' && x.wants(u)))) return false;
    if (b.lostAt > 0) return true;
    const playing = Object.values(this.status).some((s) => s?.running);
    return ((this.locked && !this.othersPlay) || (playing && this.coldStart)) && b.state !== 'opening' && b.state !== 'asking';
  }
  get livePage(): Page | undefined { return live.livePage(this); }
  stepPage(by: 1 | -1): boolean { return live.stepPage(this, by); }
  ownPages() { return live.ownPages(this); }
  lockedOut(w: Widget) { return live.lockedOut(this, w); }
  // counts up at each look or list button pressed by hand (Live's bar about Blind calls on it)
  handPress = $state(0);
  // A button set to "hold to fire": it goes only once it's held HOLD_MS (a tile, its key, a pad), so
  // a foot brushing the pedal or a stray tap doesn't put the blinders on; let go sooner: nothing, said
  holding = new Map<string, ReturnType<typeof setTimeout> | 'fired'>();
  fireWidget(w: Widget, down: boolean, instant = false, at?: number) { return live.fireWidget(this, w, down, instant, at); }
  consoleLevel(to: string): number { return live.consoleLevel(this, to); }
  consoleFader(to: string, v: number) { return live.consoleFader(this, to, v); }
  pickupAt = $state<{ id: string; v: number } | null>(null);     // a MIDI fader on the live page not caught up yet
  setFader(w: Widget, v: number) { return live.setFader(this, w, v); }

  // Held buttons (flash, fog) put values on the live layer: on top of everything, never recorded,
  // gone when let go. Several can hold the same fixture; the last one pressed wins until released.
  holds = new Map<string, Record<string, Values>>();
  holdOn(widget: string, values: Record<string, Values>) { return live.holdOn(this, widget, values); }
  holdOff(widget: string) { return live.holdOff(this, widget); }
  // Anything held lets go by itself after GROUP_FLASH_MAX, however it's held (a finger, a stuck
  // MIDI pad, a phone): fogUntil carries the deadline, expire() lets go of what the widget pressed.
  // What to let go of is taken when it's pressed: the button edited or removed meanwhile still lets go.
  capped = new Map<string, () => void>();
  capHold(id: string, down: boolean, letGo: () => void) { return live.capHold(this, id, down, letGo); }
  private expire(id: string) { return live.expire(this, id); }
  fogOn(widget: string, fixtures: string[], level: number, maxSeconds: number) { return live.fogOn(this, widget, fixtures, level, maxSeconds); }
  // the fog machines' time (fogOn), what each press fogged, when a held-back button can again
  fogDuty = new FogDuty();
  fogBy = new Map<string, string[]>();
  fogSaid = -1e9;
  fogRest = $state.raw<Record<string, number>>({});
  fogBurst(w: Widget & { type: 'fog' }) { return live.fogBurst(this, w); }
  fogOff(widget: string) { return live.fogOff(this, widget); }

  // GO, Back and a jump make the selection follow playback again (like a playhead); picking a
  // card yourself stops that until the next one.
  followSel = true;
  private followed = '';
  // A second GO within GO_GUARD_MS on the same list is a nervous double press, not a wish for two
  // cues (Auto GO and follow cues don't come through here).
  private lastGo = { id: '', at: -1e9 };
  go(id = this.currentList) {
    this.autoHeld = false;
    this.engine.wake(id);
    const now = performance.now();
    if (id === this.lastGo.id && now - this.lastGo.at < GO_GUARD_MS) return;
    this.lastGo = { id, at: now };
    this.unhold();
    this.keepMoment();
    this.played(id);
    this.followSel = true;
    // (a list fading out on its last cue: GO brings it back from the top, it doesn't just finish going)
    const st = this.engine.status(id), l = this.show.cueLists.find((x) => x.id === id);
    if (st.releasing && !st.loaded && l && l.end !== 'loop' && st.index >= l.cues.length - 1) { this.engine.start(id); return; }
    // (at the end of a list that stops there GO does nothing, on purpose: said, it was silent; a cue
    // loaded for the next GO plays)
    if (st.running && !st.loaded && l && l.end === 'stop' && l.cues.length && st.index >= l.cues.length - 1) {
      ui.toast(`That was the last cue of ${l.name}. From the top (on the GO bar) goes to cue 1 with its fade; Release lets it go.`, 4500);
      return;
    }
    this.engine.go(id);
    const now2 = this.engine.status(id).cue;
    if (now2) this.pressToSong(`list:${id}`, { do: 'goto', list: id, cue: now2 }, now);
  }
  // A look goes up by hand or by the clock: a blackout ends (the look you asked for shows), a
  // faded-out master comes back, and fog stopped by hand comes again if that look fogs (looked at
  // on the next tick, also when it's the cue that was on: haze from another list stays stopped).
  // a list put on its new cue by Record, not by GO (a play wasn't running): the GO bar offers From the
  // top, the dress rehearsal's first GO played 13 after the missed 12.5 went in
  parkedBy = $state<string | null>(null);
  played(list?: string) {
    this.parkedBy = null;
    if (this.blackout) this.blackout = false;
    if (this.autoGo > 0) this.autoSkip = this.engine.beatCount + 2 * this.autoGo;   // Auto GO: not half a beat later
    if (list && this.hazeStopAt) this.hazeStopAt[list] = '\u0000';
    if (this.fadedOut && !(this.gmFade && this.gmFade.to !== 0)) this.fadeOut(2);
  }
  back(id = this.currentList) { this.unhold(); this.keepMoment(); this.played(id); this.followSel = true; this.engine.back(id, this.backTime()); }
  // How long Back and "As it was" take (R36-2): the show's back time, 1 s unless set; 'cue' gives
  // Back the earlier cue's own fade (undefined), "As it was" then the 1 s (it puts back several lists)
  backTime(forPutBack = false): number | undefined {
    const b = this.show.settings.backTime;
    return b === 'cue' ? (forPutBack ? BACK_TIME : undefined) : typeof b === 'number' ? b : BACK_TIME;
  }
  // "back time 2", "back time cue", empty for the default: what it says, or null when it can't be read
  setBackTime(v: string): string | null {
    const t = v.trim().toLowerCase().replace(/\s*s(ec(onds?)?)?$/, '');
    const s = this.show.settings;
    if (t === 'cue' || t === 'fade') { this.checkpoint(); s.backTime = 'cue'; this.markDirty(0); return `Back takes the earlier cue's own fade again ("As it was": ${BACK_TIME} s)`; }
    const n = t === '' ? BACK_TIME : Number(t.replace(',', '.'));
    if (!Number.isFinite(n) || n < 0 || n > 60) return null;
    this.checkpoint();
    if (n === BACK_TIME) delete s.backTime; else s.backTime = Math.round(n * 10) / 10;
    this.markDirty(0);
    return `Back and "As it was" take ${backTimeSaid(s.backTime)}`;
  }
  // A look pressed by hand while a song plays on the same list: the song's next look there takes it
  // back by its clock (the show stays the same at every moment). Said, with the way to keep it: the
  // press was gone two seconds later and nothing said why. (Once in a while, not at every tap.)
  private songSaidAt = -Infinity;
  songTakesOver(list: string) {
    const T = this.timeline;
    if (!T.playing || this.recPresses || performance.now() - this.songSaidAt < 15000) return;
    const next = (this.show.timeline?.items ?? []).filter((x) => x.lane === `list:${list}` && x.at > T.position).sort((a, b) => a.at - b.at)[0];
    if (!next) return;
    this.songSaidAt = performance.now();
    const s = Math.max(1, Math.round(next.at - T.position));
    ui.toast(`The song plays on: its next look on this list comes in ${s} s and takes over. Pause the song to keep this one.`, 6000, { label: 'Pause the song', run: () => T.pause() });
  }
  // ---- presses recorded onto the song (the Timeline's Record presses). While it plays, a look pressed
  // (a Live tile, its key, a pad, GO) goes on the song where it was pressed, a Blinder or Drop held as
  // a moment as long as it was held, an effect flashed or switched on as a bar, Blackout as itself.
  // A take (from the first press until the song stops or it's switched off) is one undo step. Not
  // kept with the show: off after a reload or another show.
  recPresses = $state(false);
  private recTake = -1;                // the play of the song (its runs) the take is of
  private recDepth = -1;               // the undo stack's depth after the take's last press, and the show then
  private recSnap = '';
  private recOpen = new Map<string, { id: string; t: number; runs: number }>();     // a bar or a moment held: its item, its start
  setRecPresses(on: boolean) { this.recPresses = on; this.recTake = -1; this.recOpen.clear(); }
  private songTimeAt(at?: number): number | undefined {
    const T = this.timeline;
    if (!this.recPresses || !T.playing || !this.show.timeline) return undefined;
    return Math.round(T.timeAt(at ?? performance.now()) * 1000) / 1000;
  }
  // a change of the take: an undo step of its own for the first press of a play of the song, the ones
  // after it folded into that one (unless something else was changed in between: then a new step)
  private takeStep(change: () => void) {
    // (anything else changed before this press: its own step. Nothing waiting: the show is lastSnap,
    // no need to make it into text once more, a press mid-song on a big show)
    if (this.savePending || this.saveDue || this.holdUndo) this.checkpoint(); else this.thread.showChanged();
    const goOn = this.recTake === this.timeline.runs && this.history.undoDepth === this.recDepth && this.lastSnap === this.recSnap;
    change();
    this.checkpoint();
    if (goOn) { this.history.foldTo(this.recDepth); this.canUndo = this.history.undoDepth > 0; this.saveUndo(); }
    else this.recTake = this.timeline.runs;
    this.recDepth = this.history.undoDepth; this.recSnap = this.lastSnap;
  }
  private onSong(lane: string, a: TimelineAction, t: number, len?: number): string {
    const tl = this.show.timeline!;
    // (the same thing twice at the same moment, a key's echo: once)
    const same = tl.items.find((x) => x.lane === lane && Math.abs(x.at - t) < 0.05 && JSON.stringify(x.do) === JSON.stringify(a));
    if (same) return same.id;
    const it: TimelineItem = { id: newId('t'), at: t, lane, do: a, ...(len !== undefined ? { len } : {}) };
    this.takeStep(() => { tl.items = [...tl.items, it]; });
    return it.id;
  }
  // a press that is one thing at one moment (a look, Blackout)
  pressToSong(lane: string, a: TimelineAction, at?: number) { const t = this.songTimeAt(at); if (t !== undefined) this.onSong(lane, a, t); }
  // something held (a flash, a Blinder, an effect switched on): its bar starts at the press and ends
  // where it's let go (until then it runs to the end of the show). Let go after the song stopped: it
  // ends where the song stopped.
  holdToSong(key: string, down: boolean, lane: string, a: TimelineAction, at?: number) {
    const T = this.timeline, tl = this.show.timeline;
    if (down) {
      const t = this.songTimeAt(at);
      if (t === undefined || !tl || this.recOpen.has(key)) return;
      const id = this.onSong(lane, a, t, a.do === 'burst' ? undefined : Math.max(0.5, spanOf(tl).to - t));
      this.recOpen.set(key, { id, t, runs: T.runs });
      return;
    }
    const o = this.recOpen.get(key);
    this.recOpen.delete(key);
    if (!o || !tl) return;
    const t = T.playing && T.runs === o.runs ? T.timeAt(at ?? performance.now()) : T.position;
    const it = tl.items.find((x) => x.id === o.id), held = Math.max(0.1, Math.round((t - o.t) * 1000) / 1000);
    if (!it) return;
    this.takeStep(() => {
      if (it.do.do === 'burst') it.do = { ...it.do, seconds: burstSecs(held) }; else it.len = Math.max(0.5, held);
      tl.items = [...tl.items];
    });
  }
  // Hold (R36-11): every running fade, release and wait stands still where it is; Hold again and they
  // go on from there. GO, Back or a jump end it (that list moves on from the look it stood at, the
  // others go on). Effects keep running. What it said.
  fadesHeld = $state(false);
  holdFades(): { ok: boolean; said: string } {
    if (this.fadesHeld) { this.engine.holdFades(false); this.fadesHeld = false; return { ok: true, said: 'The fades go on from where they stopped' }; }
    const on = this.show.cueLists.filter((l) => { const x = this.engine.status(l.id); return x.running; });
    if (!on.length) return { ok: false, said: 'Nothing is playing to hold' };
    this.engine.holdFades(true); this.fadesHeld = true;
    const mid = on.filter((l) => { const x = this.engine.status(l.id); return x.releasing || x.progress < 1; });
    return { ok: true, said: `Hold: ${mid.length ? 'the fades stop where they are' : 'nothing is fading, the waits stop'}. Hold again and they go on; GO goes to the next cue from here` };
  }
  // (GO, Back or a jump while held: every list goes on, that one with its new cue)
  private unhold() { if (this.fadesHeld) { this.engine.holdFades(false); this.fadesHeld = false; } }
  // The cue GO plays next, without touching the stage (R36-6: "15 to 17 are cut tonight"): picking the
  // one that's loaded again, or the one that's next anyway, goes back to the one after. What it said.
  loadNext(id: string, i: number): { ok: boolean; said: string } {
    const l = this.show.cueLists.find((x) => x.id === id), c = l?.cues[i];
    if (!l || !c) return { ok: false, said: l ? `${l.name} has no such cue` : 'No cue list to play yet' };
    const st = this.engine.status(id), on = st.running && !st.releasing ? st.index : -1;
    const after = on >= 0 ? (on + 1 < l.cues.length ? on + 1 : l.end === 'loop' ? 0 : -1) : 0, afterSaid = after >= 0 ? `${cueNumber(l, after)}. ${l.cues[after].name}` : 'the end of the list';
    if (st.loaded === c.id || (!st.loaded && i === after)) {
      const was = !!st.loaded;
      this.engine.loadNext(id, '');
      return { ok: true, said: was ? `Next is ${afterSaid} again, the cue after the one on stage` : `${cueNumber(l, i)}. ${c.name} is next anyway` };
    }
    if (i === after) { this.engine.loadNext(id, ''); return { ok: true, said: `Next is ${afterSaid} again, the cue after the one on stage` }; }
    this.engine.loadNext(id, c.id);
    const skip = on >= 0 && i > on + 1 ? l.cues.slice(on + 1, i).map((_, k) => on + 1 + k) : [];
    const how = skip.length ? `, it skips ${cuesSaid(skip.map((k) => cueNumber(l, k)), skip)}` : on >= 0 && i <= on ? ', back in the list' : '';
    return { ok: true, said: `Next: ${cueNumber(l, i)}. ${c.name}, loaded${how}. The stage stays as it is; GO plays it` };
  }
  // (a jump by hand is for getting there: the cue's states, no confetti or sparks from it)
  jump(id: string, i: number) {
    this.unhold();
    this.keepMoment(); this.played(id); this.followSel = true; this.engine.jumpTo(id, i, undefined, 'safe'); this.engine.holdHere(id);
    this.holdAuto(id);
  }
  // (the first dance pressed while Auto GO runs: it stays until GO, it was gone after a bar or two)
  holdAuto(id: string) {
    if (this.autoGo > 0 && id === this.liveList?.id && !this.autoHeld) { this.autoHeld = true; ui.toast('Auto GO waits on this look. GO goes on, and Auto GO with it.', 4500); }
  }
  // ---- how it was before the last press (app/moments.ts)
  private moments = new Moments();
  canPutBack = $state(false);
  private moment(): Moment {
    const held = new Set(this.engine.heldEffects()), u = this.unseen;
    const lists = this.show.cueLists.map((l) => ({ l, s: this.engine.status(l.id) })).filter(({ s }) => s.running && !s.releasing && !s.flashing && s.cue)
      .sort((a, b) => a.s.stamp - b.s.stamp).map(({ l, s }) => ({ list: l.id, cue: s.cue, exact: this.engine.exactNow(l.id), history: this.engine.history(l.id) }));
    return { lists, fx: this.engine.liveEffects().filter((id) => !held.has(id)), programmer: JSON.parse(JSON.stringify(u?.shown ? u.aside : $state.snapshot(this.programmer))),
      gm: this.gmFade ? this.gmFade.to : this.grandMaster, autoGo: this.autoGo, blackout: this.blackout };
  }
  // before a press that changes the stage (the song's clock plays its looks: not while it runs)
  private pressed: Moment | null = null;       // (how it was right after that press)
  // (how it was, in a few words: a staff page says "Before: Welcome" under Now, review 28)
  beforeSaid = $state('');
  // every press that changes the stage counts up (R36-4: a cue that comes after a press is said in
  // full on Live, one that follows by itself briefly)
  pressSeq = $state(0);
  keepMoment() {
    untrack(() => this.pressSeq++);   // (not a dependency of whoever presses)
    if (this.timeline.playing) return;
    const m = this.moment();
    this.moments.push(m); this.canPutBack = true;
    queueMicrotask(() => { this.pressed = this.moment(); this.saidBefore(); });
  }
  private saidBefore() { const b = this.moments.peek(this.moment()); this.beforeSaid = b ? momentSaid(this.show, b) : ''; }
  putBack() {
    if (this.timeline.playing) { ui.toast('While a song plays, its looks come by its clock: pause it first', 3000); return; }
    this.unhold();
    const now = this.moment(), p = this.pressed;
    // (only the master moved since the last press: that comes back, the look stays)
    if (p && Math.abs(p.gm - now.gm) > 0.005 && sameBut(p, now)) { this.toMoment({ ...now, gm: p.gm }, this.backTime(true)); ui.toast(`The master is back at ${Math.round(p.gm * 100)} %`, 3000); return; }
    const m = this.moments.pop(now);
    if (!m) { this.canPutBack = false; this.beforeSaid = ''; ui.toast('Nothing to put back: this is how it was', 2500); return; }
    const t = this.backTime(true);
    this.toMoment(m, t);
    this.pressed = this.moment();
    this.saidBefore();
    ui.toast(`Back as it was: ${momentSaid(this.show, m)}`, 5000, { label: 'No, the other way', run: () => { this.moments.push(this.moment()); this.canPutBack = true; this.toMoment(now, t); this.saidBefore(); } });
  }
  private firesMachines(e: Effect) { return ((e.group ? this.show.groups.find((g) => g.id === e.group)?.fixtures : e.fixtures) ?? []).some((f) => this.isMachineFx(f)); }
  private toMoment(m: Moment, fade = 0.5) {
    const want = new Map(m.lists.map((l) => [l.list, l]));
    this.followSel = true;
    for (const l of this.show.cueLists) { const s = this.engine.status(l.id); if (s.running && !s.releasing && !s.flashing && !want.has(l.id)) this.engine.release(l.id, fade); }
    for (const { list, cue, exact, history } of m.lists) {
      const s = this.engine.status(list), i = this.show.cueLists.find((l) => l.id === list)?.cues.findIndex((c) => c.id === cue) ?? -1;
      // (what the cue does as it starts, other lists and blackout, is in the moment already; a machine never fires from this)
      if (i >= 0 && !(s.running && !s.releasing && s.cue === cue && this.engine.history(list).join() === history.join())) this.engine.restore(list, i, fade, history, exact);
    }
    const on = new Set(this.engine.liveEffects());
    for (const id of on) if (!m.fx.includes(id)) this.engine.stopEffect(id, fade);
    // (an effect of flames or confetti doesn't start again from this)
    for (const id of m.fx) if (!on.has(id) && this.show.effects.some((e) => e.id === id && !this.firesMachines(e))) this.engine.startEffect(id, fade);
    this.onStage(() => { this.programmer = JSON.parse(JSON.stringify(m.programmer)); });
    this.blackout = m.blackout;
    this.autoGo = m.autoGo;
    if (m.autoGo > 0) this.autoSkip = this.engine.beatCount + 2 * m.autoGo;
    const g = this.gmFade ? this.gmFade.to : this.grandMaster;
    if (Math.abs(g - m.gm) > 0.005) { this.fadedOut = m.gm < 0.01; this.gmFade = { from: this.grandMaster, to: m.gm, start: performance.now(), dur: fade * 1000, last: this.grandMaster }; }
  }
  release(id = this.currentList) {
    this.keepMoment();
    const was = this.engine.status(id), list = this.show.cueLists.find((l) => l.id === id), cue = was.running && !was.releasing ? list?.cues[was.at] : undefined;
    // (Auto GO would have the lights back up a bar or two later, by itself)
    const auto = this.autoGo > 0 && id === this.liveList?.id;
    if (auto) this.autoGo = 0;
    this.engine.release(id);
    // effects started on their own (on Live, by the timeline) aren't the list's and go on lighting
    // what they run on: said, with the way to stop them
    const on = this.engine.liveEffects().map((e) => this.show.effects.find((x) => x.id === e)?.name).filter(Boolean);
    if (on.length) ui.toast(`${on.join(', ')} ${on.length > 1 ? 'keep' : 'keeps'} running: ${on.length > 1 ? 'they were' : 'it was'} started on ${this.timeline.playing || this.show.timeline ? 'the timeline or Live' : 'Live'}, not by this list`, 6000,
      { label: on.length > 1 ? 'Stop them' : 'Stop it', run: () => this.stopAllEffects() });
    // (pressed by mistake: the way back while the lights are still going out, and for a moment after)
    else if (cue) ui.toast(`${list!.name} let go: its lights fade out.${auto ? ' Auto GO is off.' : ''}`, 5000, { label: `Back to ${cue.name}`, run: () => {
      const i = this.show.cueLists.find((l) => l.id === id)?.cues.findIndex((c) => c.id === cue.id) ?? -1;
      if (i >= 0) { this.played(id); this.engine.jumpTo(id, i, 0.5); }
    } });
  }
  // Blackout and Fade out pressed by hand (a tile, its key, B, a button): a second press within
  // GO_GUARD_MS is a double tap on a touch screen, not a wish to undo the first, as with GO.
  private lastPress: Record<'blackout' | 'fadeOut', number> = { blackout: -1e9, fadeOut: -1e9 };
  private doubled(what: 'blackout' | 'fadeOut', at = performance.now()) {
    if (Math.abs(at - this.lastPress[what]) < GO_GUARD_MS) return true;
    this.lastPress[what] = at;
    return false;
  }
  pressBlackout(at?: number): boolean {
    if (this.doubled('blackout', at)) return false;
    this.keepMoment();
    this.blackout = !this.blackout;
    return true;
  }
  // Blackout set from anywhere else (Ctrl+K, the command line, a phone, a held key on a locked page):
  // the moment before it is kept as every Blackout button keeps it, so Put back works after any of them
  setBlackout(on: boolean) { if (on === this.blackout) return; this.keepMoment(); this.blackout = on; }
  pressFadeOut(seconds = 5, at?: number) {
    if (this.doubled('fadeOut', at)) return;
    this.fadeOut(seconds);
  }
  // Fade everything out over `seconds` (the end of a song), or back in if it's out or on its way.
  fadeOut(seconds = 5) {
    if (!this.fadedOut) this.keepMoment();
    const now = performance.now(), dur = Math.max(0.1, Math.min(60, seconds)) * 1000;
    // out or back is decided by the master itself (a hand on it in between counts), or by where a
    // running fade is going; the level to come back to is only taken when nothing is fading
    const out = this.gmFade ? this.gmFade.to !== 0 : this.grandMaster > 0.01;
    if (out && !this.gmFade && this.grandMaster > 0.01) this.gmBefore = this.grandMaster;
    this.fadedOut = out;
    const to = out ? 0 : this.gmBefore || 1;
    this.gmFade = { from: this.grandMaster, to, start: now, dur: dur * Math.abs(to - this.grandMaster) / Math.max(0.01, out ? this.gmBefore : to), last: this.grandMaster };
  }
  private stepFade() {
    const f = this.gmFade;
    if (!f) { if (this.fadedOut && this.grandMaster > 0.01) this.fadedOut = false; return; }   // brought up by hand
    if (Math.abs(this.grandMaster - f.last) > 1e-6) { this.gmFade = null; this.fadedOut = this.grandMaster < 0.01; return; }   // moved by hand
    const t = Math.min(1, (performance.now() - f.start) / Math.max(1, f.dur));
    const v = f.from + (f.to - f.from) * t;
    this.grandMaster = v; f.last = v;
    if (t >= 1) this.gmFade = null;
  }
  releaseAll() {
    this.keepMoment();
    this.engine.releaseAll(); this.onStage(() => { this.programmer = {}; this.stopAllEffects(); }); this.highlight = false;
    this.autoGo = 0;                  // or it starts the list again on the next bar
    this.hazeOn = false;              // (the haze too: everything stops, as a Haze list did)
    this.releaseHolds();
  }
  // The lists playing besides `except` (the play GO steps), by name: From the top and Ready for the
  // next performance say them (a bubble machine's list ran on after From the top, review 29).
  othersOn(except?: string): CueList[] {
    return this.show.cueLists.filter((l) => l.id !== except && this.engine.isOn(l.id));
  }
  // Those lists let go with their release time (From the top's "Stop them").
  releaseOthers(except?: string): number {
    const ls = this.othersOn(except);
    if (ls.length) this.keepMoment();
    for (const l of ls) this.engine.release(l.id);
    return ls.length;
  }
  // Ready for the next performance (R29-10): the same known state every time, whatever last night
  // left. Every list stopped at once (the play too, so GO starts it at its first cue), effects and
  // held buttons let go, fog stopped from Live forgotten, the programmer empty, blackout off, the
  // grand, list and group masters full, Auto GO off, the song paused at its top. The stage is dark
  // and the play GO steps waits before cue 1. Backspace on Live puts back what was on. What it did,
  // in words; '' when there's no show to get ready.
  readyForShow(): string {
    const l = this.liveList;
    this.keepMoment();
    for (const x of this.show.cueLists) { this.engine.stop(x.id); this.engine.setMaster(x.id, 1); }
    this.onStage(() => { this.programmer = {}; });
    this.engine.stopAllEffects(); this.liveFx = [];
    this.releaseHolds();
    this.holds.clear(); this.live = {}; this.hazeStopped = []; this.hazeStopAt = null;
    this.highlight = false;
    this.autoGo = 0; this.autoHeld = false; this.hazeOn = false;
    this.blackout = false;
    this.gmFade = null; this.grandMaster = 1; this.fadedOut = false;
    this.groupMasters = {};
    if (this.show.timeline) this.timeline.reset();
    if (l) { this.currentList = l.id; this.cueSel = []; }
    if (!l || !l.cues.length) return 'Everything is off: the stage is dark, nothing plays';
    return `Ready for the next performance: everything off and dark, ${l.name} waits before ${cueNumber(l, 0)}. ${l.cues[0].name}. GO starts it`;
  }
  // (after a reload or a cold start on the play's last cue: the next performance, or as it was)
  private async offerNextShow(g: CueList, cold: boolean, at: string) {
    const last = g.cues.length - 1, others = this.othersOn(g.id).map((l) => l.name);
    const still = others.length ? ` ${others.join(', ')} ${others.length > 1 ? 'are' : 'is'} still on too.` : '';
    const how = await ui.choose(cold ? `Back on as it was at ${at}` : 'The show ended here', `${g.name} is on its last cue, ${cueNumber(g, last)}. ${g.cues[last].name}.${still} Get ready for the next performance: everything off and dark, ${g.name} waits before ${cueNumber(g, 0)}. ${g.cues[0].name}, GO starts it.`, 'Ready for the next performance', 'Leave it as it is');
    if (how === 'ok') ui.toast(this.readyForShow(), 6000);
  }
  // Let go of every held button (flash, fog), e.g. when the live page goes away.
  releaseHolds() {
    // (a hold-to-fire button still being held fires no more: Release all or leaving Live let it go)
    for (const t of this.holding.values()) if (t !== 'fired') clearTimeout(t);
    this.holding.clear();
    for (const w of Object.keys(this.fogUntil)) this.fogOff(w);
    // fog stopped from Live ("Fog on · Stop") stays stopped until the next cue, not until you leave Live
    const hazeStop = this.holds.get('haze-stop');
    this.holds.clear(); this.live = {};
    if (hazeStop) this.holdOn('haze-stop', hazeStop);
    this.midiIn.releaseAll();
    this.engine.releaseFlashes();
  }
  setMaster(id: string, v: number) { this.engine.setMaster(id, v); }

  tapTimes: number[] = [];
  // Every Tap (the top bar's, the GO bar's, a Live button, N, a MIDI pad, the phone) comes here and
  // does what makes sense for whoever owns the tempo (tempoSource), the same from everywhere:
  // - the show's own: the tempo of the taps becomes the show's, and the beat moves onto them;
  // - ♪ listening: the taps correct the music (two put the beat on them, four the tempo too), the
  //   follower goes on from there; the show's saved tempo stays as it is (a tap from Live wrote it
  //   behind the DJ's back, review 26);
  // - a MIDI clock or a song playing: it says so, and nothing changes.
  // `at`: when the finger came down (the event's own time, in s): a page busy drawing the 3D stage
  // handled one tap 3 s late, and the average of the gaps made 128 into 40. The steady pulse of the
  // last few (input/tempo.ts): a tap far off the rest is left out; a pause of 2 s starts a new run.
  tap(at = performance.now() / 1000) {
    const src = this.tempoSource;
    if (src === 'clock') { this.clockTap(at); return; }
    if (src === 'song') { ui.toast('The song playing sets the tempo now', 2000); return; }
    const now = at, last = this.tapTimes[this.tapTimes.length - 1];
    if (last !== undefined && (now - last > 2 || now < last)) this.tapTimes = [];
    this.tapTimes = [...this.tapTimes, now].slice(-8);
    const p = steadyPulse(this.tapTimes);
    if (!p) return;
    this.tapped(p.period, p.last, this.tapTimes.length);
  }
  // The phone's Tap (R35-2): the phone times its taps itself and sends their tempo (from the third
  // tap on, remote/host.svelte.ts); `at`: when its last tap was (s, here: when it came, less the
  // way over the box). The same rules as every Tap here: it went straight into the saved tempo
  // while ♪ or a clock had it, and made an undo step each run.
  tapTempo(bpm: number, at: number) {
    const src = this.tempoSource;
    if (src === 'clock') { this.clockTap(at); return; }
    if (src === 'song') { ui.toast('The song playing sets the tempo now', 2000); return; }
    this.tapped(60 / bpm, at, 4);
  }
  // a run of taps, `period` s apart, the last at `last` (s), `n` of them
  private tapped(period: number, last: number, n: number) {
    if (this.music.on) {
      // (four taps or more say a tempo; two or three only where the beat is)
      const p = n >= 4 ? period : undefined;
      this.listener.tap(last, p);
      if (this.music.bpm) ui.toast(p ? `Tapped ${Math.round(60 / p)} BPM: the music goes on from there` : 'The beat is on your taps now', 2000);
      return;
    }
    this.setLiveTempo(60 / period);
    // (and where the beat falls: on the taps, as with the microphone; it set only the speed, the
    // chases' steps landed anywhere between the taps)
    this.engine.alignBeat(Math.max(0, performance.now() / 1000 - last));
  }
  // A tap while a MIDI clock has the tempo (R35-3): a clock with a Start (a DAW) says where the beat
  // is, so nothing changes; one without (DJ software's clock just running) gets the beat on its
  // tick nearest the tap, every 24th from there
  private clockTap(at: number) {
    const t = this.midiClock.started ? undefined : this.midiClock.phase(at * 1000, false);
    if (t === undefined) { ui.toast('The tempo comes from the MIDI clock now', 2000); return; }
    this.engine.alignBeat(Math.max(0, (performance.now() - t) / 1000));
    ui.toast('The tempo comes from the MIDI clock: the beat is on your tap now', 2000);
  }
  // A tempo set live (Tap here or on the phone, the Tempo fader on Live, a song's tempo picked for
  // GO): the show keeps it (saved, the output thread has it), but it's no undo step and makes no
  // version (R35-6: one gig of taps was 164 undo steps and 27 of the 40 versions, the hand-kept
  // ones pushed out). The undo step it would have been in gets the new tempo instead, so Undo of
  // the next edit doesn't take the tempo back with it. Written a moment later (a fader's drag is
  // one write), and before any step is made.
  private liveBpm: number | null = null;
  private liveBpmTimer: ReturnType<typeof setTimeout> | undefined;
  setLiveTempo(bpm: number, thread = true) {
    bpm = Math.round(Math.max(20, Math.min(300, bpm)));
    if (thread) this.thread.showChanged();
    if (bpm === this.show.settings.bpm && this.liveBpm === null) return;
    this.show.settings.bpm = bpm;
    this.liveBpm = bpm;
    clearTimeout(this.liveBpmTimer);
    this.liveBpmTimer = setTimeout(() => this.keepLiveTempo(), 350);
  }
  // (the haze's level set on its fader is the same kind of thing: kept, no step, R35-5)
  private liveHaze: number | null = null;
  private keepLiveTempo() {
    clearTimeout(this.liveBpmTimer);
    const bpm = this.liveBpm, hz = this.liveHaze;
    this.liveBpm = null; this.liveHaze = null;
    if ((bpm === null && hz === null) || !this.lastSnap) return;
    let top: Show;
    try { top = JSON.parse(this.lastSnap) as Show; } catch { return; }
    if ((bpm === null || top.settings?.bpm === bpm) && (hz === null || top.settings?.haze?.level === hz)) return;
    if (bpm !== null) top.settings.bpm = bpm;
    if (hz !== null) top.settings.haze = { ...top.settings.haze, level: hz };
    const json = JSON.stringify(top);
    this.lastSnap = json;                     // (the step it's in, made again with it: history.retop)
    this.persist(json);
    this.saveUndo();
  }

  // ---- devices
  private makeBridge(host: string) {
    // (the first box that connects while blind says why the lights don't follow)
    let b: Bridge | LinkOutput | undefined;
    const changed = () => {
      this.bridgeRev++;
      if (b?.state === 'ready' && this.output === 'blind' && !this.toldBlind && !this.locked && !this.handedOver) {
        this.toldBlind = true;
        // (on a phone the button is a dot with no word on it: "Blind" named a button nobody could find)
        const narrow = typeof window !== 'undefined' && window.innerWidth < 880;
        ui.toast(`${BLIND_TOAST}: the lights don't follow yet. ${narrow ? 'Tap the dot at the top (Blind)' : 'Press Blind at the top'} to send what you do to the stage.`, 8000);
      }
    };
    // LuxDMX Link on this computer: Art-Net / sACN to any node (output/link.ts)
    const out = host === LINK ? new LinkOutput(changed, () => this.show.outputs.devices.find((d) => d.host === LINK)?.proto) : new Bridge(host, changed);
    b = out;
    out.onRelay = (d) => this.remote.handle(out, d);
    return out;
  }
  private toldBlind = false;
  // (what's wrong with the address, when something is: nothing is added then)
  addDevice(host: string): string | undefined {
    if (this.guest.refuse('boxes')) return 'Guest mode: the boxes stay as the house set them';
    const bad = host === LINK ? undefined : hostProblem(host);
    if (bad) return bad;
    host = cleanHost(host);
    if (!host || this.show.outputs.devices.some((d) => d.host === host)) return;
    this.checkpoint();
    this.show.outputs.devices.push({ host });
    this.bridges = [...this.bridges, this.makeBridge(host)];
  }
  // what LuxDMX Link sends: Art-Net, sACN or both (kept with the show)
  setLinkProto(p: 'artnet' | 'sacn' | 'both') {
    if (this.guest.refuse('boxes')) return;
    const d = this.show.outputs.devices.find((x) => x.host === LINK);
    if (d) { this.checkpoint(); d.proto = p; this.markDirty(0); }      // (Link's routes follow on the next frame)
  }
  removeDevice(host: string) {
    if (this.guest.refuse('boxes')) return;
    this.checkpoint();
    this.bridges.find((b) => b.host === host)?.close();
    this.bridges = this.bridges.filter((b) => b.host !== host);
    this.show.outputs.devices = this.show.outputs.devices.filter((d) => d.host !== host);
  }

  // ---- files
  exportShow() {
    // (its songs stay in this browser: said, with the way to take them along)
    const n = storedOf(this.show).songs.length, name = `${datedName(this.show)}.luxdmx.json`;
    ui.toast(`Saved ${name} in your downloads. On a tablet or another computer: open the app, "Open a show file" (or drop the file on it).${n ? ` Its song${n === 1 ? '' : 's'} (the audio) stay${n === 1 ? 's' : ''} in this browser: "Save with its songs" takes ${n === 1 ? 'it' : 'them'} along.` : ''}`, n ? 10000 : 6000);
    download(new Blob([this.fileText()], { type: 'application/json' }), name);
    this.markFileSaved([this.showId]);
  }
  // The show and its songs (and its own 3D venue) in one .zip, for another computer (store/bundle.ts)
  async exportShowWithSongs() {
    const json = this.fileText();
    // (the songs are gone through once for their checksums, never all held at once: R33-10; a
    // gigabyte of WAVs takes a while, so how far it is is said)
    let said = -1;
    const progress = (done: number, total: number) => { const p = total ? Math.floor((done / total) * 100) : 100; if (p !== said && (p - said >= 5 || p === 100)) { said = p; ui.toast(`Packing the songs: ${p}% of ${(total / 1e6).toFixed(0)} MB`, 60000); } };
    let b: Awaited<ReturnType<typeof bundle>>;
    try { b = await bundle(json, this.show, { song: getSong, model: getModel }, progress); } catch (e) { ui.warn(`Couldn't save it with its songs: ${(e as Error).message}`, 10000); return; }
    const name = `${datedName(this.show)}.luxdmx.zip`;
    download(b.blob, name);
    this.markFileSaved([this.showId]);
    const mb = (b.blob.size / 1e6).toFixed(1);
    ui.toast(`Saved ${name} (${mb} MB) with ${b.songs} song${b.songs === 1 ? '' : 's'} in it. On another computer: "Open a show file" and pick it.${b.missing.length ? ` Not in this browser, so not in it: ${b.missing.join(', ')}.` : ''}`, 9000);
  }
  // The songs kept in this browser (R33-10): how much they take, and freeing the ones nothing names
  // any more (no show here, no version, not the open show or its Undo steps: store/songSweep.ts)
  private inUseTexts(): string[] { return [JSON.stringify(this.show), this.history.top, ...this.history.texts()]; }
  songSpace() { return songSpace(this.inUseTexts()); }
  async freeSongSpace(quiet = false): Promise<{ removed: number; bytes: number } | undefined> {
    let r: { removed: number; bytes: number };
    try { r = await sweepSongs(this.inUseTexts()); } catch (e) { if (!quiet) ui.warn(`Nothing was freed: a show or a version here couldn't be read (${(e as Error).message})`, 8000); return undefined; }
    if (r.removed || !quiet) ui.toast(r.removed ? `Freed ${(r.bytes / 1e6).toFixed(1)} MB: ${r.removed} song file${r.removed === 1 ? '' : 's'} no show here uses any more` : 'Every song kept here is used by a show (or a version of one)', 5000);
    return r;
  }
  // To the tablet (or anyone): the device's share sheet with the show file (Nearby Share, AirDrop,
  // mail, a messenger); where there's none (most desktop browsers), the download.
  async shareShow() {
    const file = new File([this.fileText()], `${datedName(this.show)}.luxdmx.json`, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: this.show.meta.name }); this.markFileSaved([this.showId]); return; }
    } catch (e) { if ((e as Error).name === 'AbortError') return; }     // (closed the sheet: nothing else)
    this.exportShow();
  }
  // ---- backups: every show of this browser in one .zip, and back (store/backup.ts)
  markFileSaved(ids: string[]) {
    const at = new Date().toISOString(), m = { ...FILE_SAVED.get() };
    for (const id of ids) m[id] = at;
    // (shows that are gone from here drop out of the list)
    for (const id of Object.keys(m)) if (!ids.includes(id) && id !== this.showId && !this.shows.some((x) => x.id === id)) delete m[id];
    FILE_SAVED.set(m); this.fileSaved = m;
  }
  async backupAll() {
    clearTimeout(this.dirtyTimer); this.checkpoint();
    await this.refreshShows();
    const metas = [...this.shows];
    if (!metas.some((m) => m.id === this.showId)) metas.unshift(this.metaOf());
    const shows = [];
    for (const m of metas) {
      const json = m.id === this.showId ? this.fileText(undefined, false) : await readShow(m.id).catch(() => undefined);
      if (json) shows.push({ id: m.id, name: m.id === this.showId ? this.show.meta.name || 'Untitled' : m.name, json });
    }
    let types: FixtureType[] = [];
    try { types = await listMyTypes(); } catch { /* none kept here */ }
    const name = `luxdmx-backup-${new Date().toISOString().slice(0, 10)}.zip`;
    download(new Blob([makeBackup({ shows, types, looks: this.myLooks }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), name);
    this.markFileSaved(shows.map((x) => x.id));
    ui.toast(`Saved ${name}: ${shows.length} show${shows.length === 1 ? '' : 's'}${types.length ? `, ${types.length} of My fixtures` : ''}${this.myLooks.length ? `, ${this.myLooks.length} of My looks` : ''}. Shows, "Open a backup" brings them back, here or on another computer.`, 8000);
    return { shows: shows.length, types: types.length, name };
  }
  // A backup put back. A show that's here already is asked about (Replace it, Keep both, or left as
  // it is): never written over without a yes. My fixtures it has that aren't here come in.
  async restoreBackup(file: File | Uint8Array): Promise<Restored> {
    if (!(file instanceof Uint8Array) && file.size > FILE_LIMITS.zip) throw new Error(tooBig(file.size, FILE_LIMITS.zip, 'a backup'));
    const bytes = file instanceof Uint8Array ? file : new Uint8Array(await file.arrayBuffer());
    const b = readBackup(bytes);                                    // (throws, saying why, for anything else)
    clearTimeout(this.dirtyTimer); this.checkpoint();
    await this.refreshShows();
    const have = this.shows.map((m) => ({ id: m.id, name: m.name, modified: m.modified }));
    if (!have.some((h) => h.id === this.showId)) have.unshift({ id: this.showId, name: this.show.meta.name, modified: new Date().toISOString() });
    // (the same show, both read as a show is (put right where needed): not counting when it was saved, or the boxes, which are this computer's hardware)
    const plain = (t: string) => { try { const j = JSON.parse(serializeShow(parseShow(t), false)); delete j.outputs; if (j.meta) delete j.meta.modified; return textSum(JSON.stringify(j)); } catch { return t; } };
    const when = (iso?: string) => (iso ? new Date(iso).toLocaleString() : 'an unknown day');
    const r = await restoreShows(b.shows, {
      have,
      same: async (id, json) => { const here = id === this.showId ? this.fileText(undefined, false) : await readShow(id).catch(() => undefined); return !!here && plain(here) === plain(json); },
      ask: async (s, here) => {
        const c = await ui.choose(`"${s.name}" is here already`,
          `The backup has a show ${here.id === s.id ? 'that is this one' : 'of the same name'}, as it was on ${when(b.made)}; the one here last changed ${when(have.find((h) => h.id === here.id)?.modified)}. Replace it puts the backup's in its place (the one here is kept in its Versions). Keep both adds the backup's as "${s.name} (from the backup)". Cancel leaves this one out.`,
          'Keep both', 'Replace it');
        return c === 'ok' ? 'both' : c === 'other' ? 'replace' : 'skip';
      },
      write: async (id, s) => {
        const show = parseShow(s.json);
        show.meta.name = s.name;
        for (const pg of show.pages) pg.locked = false;
        delete show.settings.lockPage;
        // (the one here that the backup's goes over: kept as a version of it first)
        const was = id === this.showId ? (this.checkpoint(), this.lastSnap) : await readShow(id).catch(() => undefined);
        if (was) await this.versions.keep(id, was, 'replace', 'Before a backup replaced it');
        if (id === this.showId) { this.replaceShow(show); this.lastSnap = JSON.stringify(this.show); await this.persist(this.lastSnap, true); return; }
        await writeShow(this.metaOf(show, id), serializeShow(show, false));
      },
      newId: () => newId('s'),
    });
    const known = new Set(this.myTypes.map((t) => t.id)), theirs = b.types.filter((t) => !known.has(t.id));
    const typesIn = await this.rememberAll(theirs);
    // (My looks that aren't here come in; one of the same id here stays as it is)
    const looksIn = (b.looks ?? []).filter((l) => !this.myLooks.some((m) => m.id === l.id));
    if (looksIn.length) this.addLooks(looksIn);
    await this.refreshShows();
    const n = (a: string[]) => a.length, parts = [
      n(r.added) && `${n(r.added)} added`, n(r.replaced) && `${n(r.replaced)} replaced`, n(r.copies) && `${n(r.copies)} kept as a copy`,
      n(r.same) && `${n(r.same)} already here as they are`, n(r.skipped) && `${n(r.skipped)} left out`, typesIn && `${typesIn} of My fixtures added`, looksIn.length && `${looksIn.length} of My looks added`,
    ].filter(Boolean);
    ui.toast(`Backup opened: ${parts.join(', ') || 'nothing in it'}.`, 7000);
    if (b.notes?.length) ui.warn(`From the backup's My fixtures: ${b.notes.slice(0, 3).join('; ')}${b.notes.length > 3 ? '; …' : ''}`, 12000);
    return r;
  }
  // The cue sheet, in a new tab ready to print (or save as PDF from the print dialog).
  // (`only`: one list's sheet, from its own menu: the show's other lists left out)
  printCueSheet(only?: string) { return openPaper(cueSheetHtml(this.forPaper(), only)); }
  // For whoever takes over: what's on, what's next, the keys, the looks (ui/HandOver.svelte)
  handover(): Handover {
    const l = this.liveList, s = l ? this.engine.status(l.id) : undefined, at = s?.running ? s.index : -1;
    const keyOf = (cue: string) => this.livePage?.widgets.find((w) => w.type === 'cue' && w.cue === cue)?.key;
    const name = (i: number) => (l && l.cues[i] ? `${cueNumber(l, i)}. ${l.cues[i].name}` : '');
    const next = !l ? -1 : this.autoGo > 0 ? autoNext(l, at) : at + 1 < l.cues.length ? at + 1 : l.end === 'loop' ? 0 : -1;
    // (every other list that plays, so nobody is told "nothing" while the play is on cue 5)
    const also = this.show.cueLists.filter((x) => x.id !== l?.id && !isFogTimer(x) && !isMachineList(x, this.isMachineFx)).flatMap((x) => {
      const st = this.engine.status(x.id); return st?.running && st.at >= 0 && x.cues[st.at] ? [`${x.name}: ${cueNumber(x, st.at)}. ${x.cues[st.at].name}`] : []; });
    return { now: s?.running && s.at >= 0 ? name(s.at) : '', next: name(next), list: l?.name, also, keys: keysFor(this.livePage), songs: songsOf(this.show).map((t, i) => ({ name: songName(t, i), secs: t.duration, up: i === songIndex(this.show) })), looks: looksOf(this.show, l?.id, keyOf), pin: !!this.show.settings.lockPin, autoGo: this.autoGo,
      boxes: this.bridges.map((b) => ({ name: b.name ? `${b.name} (${b.host})` : b.host, ok: b.state === 'ready' })) };
  }
  printHandover() { return openPaper(handoverHtml(this.forPaper(), this.handover())); }
  // For the client of an installation (R34-7, export/installSheet.ts): their buttons, the timetable,
  // a power cut, where the app and the box are, the lock, who to call (settings.contact)
  installSheet(): InstallSheet {
    const what = (w: Widget): string => w.type === 'cue' ? 'puts this look on' : w.type === 'list' ? (w.action === 'toggle' ? 'on, and tap again for off' : w.action === 'go' ? 'the next look' : w.action === 'flash' ? 'while held' : w.action === 'release' ? 'fades it out' : 'starts it')
      : w.type === 'cuelist' ? 'the looks one after the other (GO)' : w.type === 'preset' ? 'this colour or position, tap again to take it off' : w.type === 'effect' ? 'a moving effect, on and off'
      : w.type === 'fog' ? 'fog while held (it stops by itself)' : w.type === 'group' ? 'flashes while held' : w.type === 'fader' ? 'a slider: drag it up and down'
      : w.type === 'song' ? 'the music' : w.type === 'special' ? ({ blackout: 'everything dark, tap again to come back', releaseAll: 'lets every look go', fadeOut: 'fades everything out', blinder: 'very bright while held', drop: 'a big moment while held', stopEffects: 'stops the moving effects', tap: 'the tempo: tap along', one: 'one look at a time', nextPage: 'the next page of buttons', prevPage: 'the page before' } as Record<string, string>)[w.do] ?? '' : '';
    const pages = this.show.pages.map((p) => ({ name: p.name, buttons: p.widgets.filter((w) => w.type !== 'label').map((w) => ({ label: widgetFace(this, w).label, key: w.key ?? '', what: what(w) })).filter((b) => b.label && b.label !== '(missing)') }));
    const l = this.liveList, keyOf = (cue: string) => this.livePage?.widgets.find((w) => w.type === 'cue' && w.cue === cue)?.key;
    const boxes = this.show.outputs.devices.map((d) => { if (d.host === 'link') return 'LuxDMX Link on this computer'; const b = this.bridges.find((x) => x.host === d.host); return b?.name ? `${b.name} (${d.host})` : d.host; });
    const address = typeof location === 'undefined' ? '' : `${location.origin}${location.pathname}`;
    return { pages, looks: looksOf(this.show, l?.id, keyOf).map((x) => ({ key: x.key, name: x.name })), schedule: this.show.settings.schedule ?? [], scheduleOff: !!this.show.settings.scheduleOff, place: this.place,
      address, boxes, pin: !!this.show.settings.lockPin, contact: this.show.settings.contact ?? '', client: this.show.meta.client ?? '' };
  }
  printInstallSheet() { return openPaper(installSheetHtml(this.forPaper(), this.installSheet())); }
  // who to call, printed on that sheet (an undo step; empty: none)
  setContact(text: string) {
    const c = text.trim().slice(0, 500);
    if ((this.show.settings.contact ?? '') === c) return;
    this.checkpoint();
    if (c) this.show.settings.contact = c; else delete this.show.settings.contact;
    this.markDirty(0);
  }
  printPatch() { return openPaper(patchSheetHtml(this.forPaper())); }
  // The theatre paperwork (R36-9, export/hookup.ts): the channel hookup and the magic sheet
  printHookup(by: HookupBy = 'number') { return openPaper(hookupHtml(this.forPaper(), by)); }
  printMagicSheet() { return openPaper(magicSheetHtml(this.forPaper())); }
  // The patch as a spreadsheet and back (model/patchCsv.ts, R34-11): out as CSV the way this browser
  // writes numbers (a German one gets ';'); in: read, shown row by row (ui/PatchCsv.svelte), applied as
  // one undo step
  exportPatchCsv() {
    const decimal = (1.5).toLocaleString().includes(',') ? ',' : '.';
    download(new Blob(['\uFEFF' + patchCsv($state.snapshot(this.show) as Show, (id) => this.types.get(id), decimal)], { type: 'text/csv;charset=utf-8' }), `${fileName(this.show)}-patch.csv`);
  }
  patchPlan(text: string): { items: PlanItem[]; problem: string } {
    const r = readPatchCsv(text);
    if (r.problem) return { items: [], problem: r.problem };
    const known = [...this.types.values(), ...this.myTypes.filter((t) => !this.types.has(t.id))];
    return { items: planPatch(r.rows, $state.snapshot(this.show) as Show, known), problem: '' };
  }
  applyPatchPlan(items: PlanItem[]): { added: number; changed: number } {
    const todo = items.filter((it) => it.kind === 'new' || it.kind === 'change');
    if (!todo.length || this.guest.refuse('patch')) return { added: 0, changed: 0 };
    this.checkpoint();
    const typeHere = (id: string) => {
      const t = this.types.get(id) ?? this.myTypes.find((x) => x.id === id);
      return !t ? undefined : t.source === 'generic' || this.types.has(t.id) ? t : this.types.get(this.addType(t, false));
    };
    const fresh = todo.filter((it) => it.kind === 'new');
    const spots = placeNew(this.show.fixtures, fresh.length);
    let added = 0, changed = 0;
    const touched: { id: string; groups?: string[] }[] = [];
    for (const it of todo) {
      const t = typeHere(it.typeId!);
      if (!t) continue;
      if (it.kind === 'new') {
        const id = newId('f'), at = spots[added];
        this.show.fixtures.push({ id, name: it.name, typeId: t.id, mode: modeOf(t, it.mode ?? '')?.name ?? '', universe: it.universe!, address: it.address!, x: at.x, y: at.y, ...Object.fromEntries(Object.entries(it.paper ?? {}).filter(([, v]) => v)) });
        touched.push({ id, groups: it.groups }); added++;
        continue;
      }
      const f = this.show.fixtures.find((x) => x.id === it.fixture);
      if (!f) continue;
      if (f.typeId !== t.id || (modeOf(t, f.mode)?.name ?? '') !== (it.mode ?? modeOf(t, f.mode)?.name ?? '')) this.swapType(f, t, it.mode ?? '');
      f.universe = it.universe!; f.address = it.address!;
      if (f.absent) delete f.absent;
      if (it.rename) f.name = it.rename;
      for (const [k, v] of Object.entries(it.paper ?? {}) as [PaperField, string][]) { if (v) f[k] = v; else delete f[k]; }
      touched.push({ id: f.id, groups: it.groups }); changed++;
    }
    // the groups the file names: each light in exactly those of the groups made by hand (new ones made)
    const norm = (n: string) => n.trim().toLowerCase();
    for (const { id, groups } of touched) {
      if (!groups) continue;
      for (const g of this.show.groups) if (!g.auto && g.fixtures.includes(id) && !groups.some((n) => norm(n) === norm(g.name))) g.fixtures = g.fixtures.filter((x) => x !== id);
      for (const n of groups) {
        let g = this.show.groups.find((x) => !x.auto && norm(x.name) === norm(n));
        if (!g) { g = { id: newId('g'), name: n, fixtures: [] }; this.show.groups.push(g); g = this.show.groups[this.show.groups.length - 1]; }
        if (!g.fixtures.includes(id)) g.fixtures.push(id);
      }
    }
    numberFixtures(this.show.fixtures);
    if (added) this.aimStandard();
    this.engine.refresh();
    this.markDirty(0);
    return { added, changed };
  }
  // (as this browser writes numbers: a German one gets ';' and 2,5; with the byte-order mark a
  // spreadsheet reads it as UTF-8, umlauts and all)
  exportCsv() {
    const decimal = (1.5).toLocaleString().includes(',') ? ',' : '.';
    download(new Blob(['\uFEFF' + cueSheetCsv($state.snapshot(this.show) as Show, decimal)], { type: 'text/csv;charset=utf-8' }), `${fileName(this.show)}-cues.csv`);
  }
  // The show as a QLC+ workspace. Returns what couldn't go over.
  exportQxw(): string[] {
    const { xml, skipped } = toQxw($state.snapshot(this.show) as Show);
    download(new Blob([xml], { type: 'application/xml' }), `${fileName(this.show)}.qxw`);
    return skipped;
  }
  // The rig for CAD and the big desks: an MVR file (export/mvr.ts). Says how many went in.
  exportMvr() {
    const { bytes, lights, trusses, decks, absent } = mvrArchive($state.snapshot(this.show) as Show);
    download(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/octet-stream' }), `${fileName(this.show)}.mvr`);
    return { lights, trusses, decks, absent };
  }
  // The plan from above as a DXF drawing (export/dxf.ts), metres
  exportDxf() {
    download(new Blob([toDxf($state.snapshot(this.show) as Show)], { type: 'application/dxf' }), `${fileName(this.show)}-plan.dxf`);
  }
  // What opening a file did, said: a QLC+ workspace's or an MVR rig's report, else "Opened ..."
  sayImported(r: QxwReport | MvrReport | { backup: true } | undefined, more = '') {
    if (!r) { this.sayOpened(more); return; }
    if ('backup' in r) return;                                     // (the backup said what it did)
    if ('kind' in r) { ui.toast(mvrSaid(r), 10000); return; }
    const skipped = Object.entries(r.skipped).map(([k, n]) => `${n} ${k}`).join(', ');
    ui.toast(`QLC+ workspace: ${r.fixtures} fixtures (${r.fromLibrary} from the library${r.unknown.length ? `, ${r.unknown.length} as raw channels` : ''}), ${r.scenes} scenes, ${r.lists} chasers, ${r.effects} EFX${skipped ? `. Not imported: ${skipped}` : ''}`, 9000);
  }
  // A show file, a QLC+ workspace or an MVR rig (converted; the report says what came over).
  async importShow(file: File): Promise<QxwReport | MvrReport | { backup: true } | undefined> {
    // (a show with its songs: they go into this browser's store, the show opens as from its file;
    // an MVR is a zip too, with its scene description at the top)
    if (isZip(new Uint8Array(await file.slice(0, 4).arrayBuffer()))) {
      // (its directory first, from the end of the file: a show with 25 WAVs is never read in
      // whole, R33-10; an MVR or a backup is, they're small)
      const names = await zipList(file).then((l) => new Set(l.keys()), () => new Set<string>());
      const mvr = /\.mvr$/i.test(file.name) || names.has('GeneralSceneDescription.xml');
      // (an MVR or a backup is read whole: within a limit; a show with its songs in slices, any size)
      if ((mvr || names.has('backup.json')) && file.size > FILE_LIMITS.zip) throw new Error(tooBig(file.size, FILE_LIMITS.zip, mvr ? 'an MVR file' : 'a backup'));
      if (mvr) return this.openMvr(new Uint8Array(await file.arrayBuffer()), file.name);
      if (names.has('backup.json')) { const bytes = new Uint8Array(await file.arrayBuffer()); if (isBackup(bytes)) { await this.restoreBackup(bytes); return { backup: true }; } }      // (every show: put back, asking about each one here already)
      const b = await unbundle(file);
      // (each tried; what didn't fit is said once, after the show is open: a song that isn't here is a
      // cue that plays nothing on the night, R30-13. Each kept under what it is, never over another
      // show's song or venue, R34-4: the show then names them as they're kept)
      const k = await keepBundled(b, { contentKey, isContentKey, getSong, putSong, getModel, putModel,
        step: (i, of) => { if (of > 1) ui.toast(`Putting the songs into this browser: ${i + 1} of ${of}`, 60000); } });
      if (b.songs.length > 1) ui.untoast('Putting the songs');
      if (k.lost || k.model) { this.storeLost = { songs: k.lost, model: k.model }; this.sayStoreLost(); }
      if (k.wrong) ui.warn(`${k.wrong === 1 ? 'A song' : `${k.wrong} songs`} in the file named another recording than the one in it: kept as ${k.wrong === 1 ? 'the music it is' : 'the music they are'}, nothing kept here was replaced`, 12000);
      b.json = remapStore(b.json, k.remap);
      file = new File([b.json], file.name.replace(/\.zip$/i, '.json'), { type: 'application/json' });
    }
    if (file.size > FILE_LIMITS.show) throw new Error(tooBig(file.size, FILE_LIMITS.show, 'a show file'));
    const text = await file.text();
    if (/<GeneralSceneDescription[\s>]/.test(text.slice(0, 2000))) return this.openMvr(text, file.name);
    if (/\.qxw$/i.test(file.name) || /<Workspace[\s>]/.test(text.slice(0, 500))) {
      const { show: raw, report } = await fromQxw(text, findQlc, file.name.replace(/\.qxw$/i, ''));
      // (read as a show file is: everything mended, its types' defaults safe, R34-1 / R34-3)
      const notes: string[] = [], show = parseShow(serializeShow(raw, false), notes);
      addStandardPresets(show);
      await this.startShow(show);
      if (notes.length) ui.warn(`From the QLC+ workspace, put right: ${notes.slice(0, 3).join('; ')}${notes.length > 3 ? '; …' : ''}`, 12000);
      return report;
    }
    let s: Show;
    const notes: string[] = [];
    try { s = parseShow(text, notes); } catch (e) { throw e instanceof FormatError ? (e.needs ? new FormatError(newerText(file.name, e.needs), e.needs) : e) : new Error('could not read the file'); }
    // a show someone locked opens unlocked here (its PIN stays with it for locking again)
    for (const pg of s.pages) pg.locked = false;
    delete s.settings.lockPage;
    // (the same show already here (its id; a file from before ids by its name): the same as it is
    // opens that one; else asked, as a backup does: Keep both, Replace it, or nothing. "Bar (2)",
    // "Bar (3)" and a week-old copy as the newest show, without a word, R27-2)
    await this.refreshShows();
    const here = await this.sameShowHere(s);
    if (here) {
      const r = await this.askSameShow(s, here, notes);
      if (r !== 'both') return undefined;            // (said what it did)
      s.meta.id = newId('show');
    }
    // (one of that name already in Shows, the file opened again say: "Test truss (2)", so the two
    // can be told apart)
    const taken = new Set(this.shows.map((m) => m.name));
    if (taken.has(s.meta.name)) { let k = 2; while (taken.has(`${s.meta.name} (${k})`)) k++; s.meta.name = `${s.meta.name} (${k})`; }
    await this.keepMyBoxes(s);
    // (a show with lights over one with lights, another rig: offered to fit it onto the rig here, R32-5)
    const was = { id: this.guest.state?.house ?? this.showId, rig: this.show.fixtures.map((f) => `${f.typeId}@${f.universe}.${f.address}`).join() };
    if (this.guest.state && this.guest.state.house !== this.showId) was.rig = 'house';
    if (was.id === DEMO_SHOW.get()) was.rig = '';           // (the demo isn't a rig anybody has)
    await this.startShow(s);          // a show of its own in the browser, next to the one that was open
    this.fitOffer = was.rig && s.fixtures.length && was.rig !== s.fixtures.map((f) => `${f.typeId}@${f.universe}.${f.address}`).join() && this.shows.some((m) => m.id === was.id && m.id !== this.showId) ? was.id : '';
    this.openedFrom.set(this.showId, { sum: this.plainOf(text), changed: this.changedAt });
    // its own types (made by hand on another laptop, a colleague's, a client's) stay in the show; My
    // fixtures takes them only when asked (R34-8: forty types from one file went in without a word)
    this.offerFileTypes(s);
    // (with no song on it the Timeline is empty: its looks are on Live)
    if (this.view === 'timeline' && !s.timeline?.items.length) this.view = s.cueLists.some((l) => l.cues.length) ? 'live' : 'program';
    // (what was put right in it is said with the "Opened" message, not instead of it: a toast of its
    // own swallowed that the stage had just lost its box, R32-3)
    this.openNotes = notes;
    return undefined;
  }
  // The boxes this laptop is using are this room's hardware: a show file names the boxes of the
  // laptop it was made on (a guest's own box at home), and opening it closed the house box, the
  // stage went dark while the top bar said On stage (R32-3). Asked when the file would let go of a
  // box connected here: Keep my boxes (also what closing the question does) plays the file's show on
  // the boxes here; Use the file's goes to the file's boxes, as before.
  private openNotes: string[] = [];
  private boxNote = '';
  fitOffer = '';                    // the show whose rig the file just opened could go onto (said with "Opened", R32-5)
  takeBoxNote() { const n = this.boxNote; this.boxNote = ''; return n; }
  async keepMyBoxes(s: Show): Promise<'mine' | 'theirs' | ''> {
    const named = new Set(s.outputs.devices.map((d) => d.host));
    if (!named.size) return '';                      // (no boxes in it: the ones here stay anyway)
    const here = this.bridges.filter((b) => b.state === 'ready' || b.state === 'reconnecting');
    const lost = here.filter((b) => !named.has(b.host));
    if (!lost.length) return '';
    const nameOf = (b: Bridge) => (b.name ? `${b.name} (${b.host})` : b.host);
    const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0]);
    const theirs = [...named].filter((h) => !here.some((b) => b.host === h));
    // (a guest can't let go of the house's boxes: the file's show plays on them, said, R32-4)
    const c = !this.guest.may('boxes') ? 'ok' : await ui.choose('The file names other boxes',
      `This laptop plays on ${list(here.map(nameOf))}. The file was made for ${list(theirs.length ? theirs : [...named])}. Keep my boxes plays the file's show on the boxes here. Use the file's lets go of ${list(lost.map(nameOf))}: the lights on ${lost.length > 1 ? 'them' : 'it'} stop getting anything.`,
      'Keep my boxes', "Use the file's");
    if (c === 'other') return 'theirs';
    s.outputs.devices = JSON.parse(JSON.stringify(this.show.outputs.devices));
    this.boxNote = ` on ${list(here.map(nameOf))}${theirs.length ? ` (the file's ${theirs.length > 1 ? 'boxes' : 'box'} ${list(theirs)} left out)` : ''}`;
    return 'mine';
  }
  // What of a show's bundle didn't fit in this browser's store (its songs, its 3D venue): said at once,
  // as a warning that stays next to the "Opened" message that follows
  private storeLost: { songs: number; model: boolean } | null = null;
  private sayStoreLost() {
    const l = this.storeLost;
    this.storeLost = null;
    if (!l) return;
    const parts = [l.songs ? `${l.songs === 1 ? '1 song' : `${l.songs} songs`} didn't fit in this browser: the cues and the timeline that play ${l.songs === 1 ? 'it' : 'them'} will be silent` : '',
      l.model ? `the 3D venue didn't fit: the stage shows without it` : ''].filter(Boolean);
    ui.warn(`${parts.join('; ').replace(/^./, (c) => c.toUpperCase())}. Free some space (Shows: delete old ones, or the songs of shows you don't need) and open the file again`, 15000);
  }
  // the file each show here was opened from in this tab (its text as plainOf has it) and its last change then
  private openedFrom = new Map<string, { sum: string; changed: string }>();
  // A show in this browser that is the one in a file: by its id, or (a file from before ids) by its name
  private async sameShowHere(s: Show): Promise<{ id: string; name: string; changed: string; sid?: string } | undefined> {
    const cur = { id: this.showId, name: this.show.meta.name, changed: this.changedAt, sid: this.show.meta.id };
    // (a blank show nothing was done in isn't one: a new file takes its place anyway)
    const all = [...(this.isBlank() ? [] : [cur]), ...this.shows.filter((m) => m.id !== this.showId).map((m) => ({ id: m.id, name: m.name, changed: m.modified, sid: m.sid }))];
    if (s.meta.id) {
      const byId = all.find((m) => m.sid === s.meta.id);
      if (byId) return byId;
      // (stored before shows had ids: their text says which they are)
      for (const m of all) if (!m.sid && m.id !== this.showId) { const t = await readShow(m.id).catch(() => undefined); if (t && JSON.parse(t)?.meta?.id === s.meta.id) return m; }
      return undefined;
    }
    return all.find((m) => m.name === s.meta.name);
  }
  // the show as a show is, not counting when it was saved or changed, its name, or the boxes (this computer's)
  private plainOf(t: string) { try { const j = JSON.parse(serializeShow(parseShow(t), false)); delete j.outputs; if (j.meta) { delete j.meta.modified; delete j.meta.changed; delete j.meta.name; delete j.meta.id; } return textSum(JSON.stringify(j)); } catch { return t; } }
  // The file's show is here already: the same as it is opens that one; else Keep both / Replace it /
  // nothing, with both days said and which is newer. 'both': the caller opens it as a show of its own.
  private async askSameShow(s: Show, here: { id: string; name: string; changed: string; sid?: string }, notes: string[]): Promise<'both' | 'replace' | 'same' | 'skip'> {
    const text = serializeShow(JSON.parse(JSON.stringify(s)), false);
    const mine = here.id === this.showId ? this.fileText(undefined, false) : await readShow(here.id).catch(() => undefined);
    const open = async () => { if (here.id !== this.showId) await this.openShow(here.id); };
    // (the same: as text, or the very file this show was opened from, nothing changed since; opening
    // a show puts small things right in it, so the text alone missed a file opened twice)
    const sum = this.plainOf(text), from = this.openedFrom.get(here.id);
    if (mine && (this.plainOf(mine) === sum || (from?.sum === sum && from.changed === here.changed))) {
      await open();
      ui.toast(`"${here.name}" is here already, just as in the file: that one is open`, 6000);
      this.repaired = true;                      // (said: no "Opened" over it)
      return 'same';
    }
    const when = (iso?: string) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(iso).toLocaleString([], { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'an unknown day');
    const theirs = s.meta.changed || s.meta.modified, older = !!theirs && !!here.changed && Date.parse(theirs) < Date.parse(here.changed);
    const c = await ui.choose(`"${here.name}" is here already`,
      `The file is ${s.meta.id ? 'this show' : 'a show of the same name'}, last changed ${when(theirs)}. The one here last changed ${when(here.changed)}${older ? ': the file is older than the one here' : theirs && here.changed && Date.parse(theirs) > Date.parse(here.changed) ? ': the file is newer' : ''}. Replace it puts the file's in its place (the one here is kept in its Versions). Keep both adds the file's as a show of its own. Cancel opens nothing.`,
      'Keep both', 'Replace it');
    if (c === 'ok') return 'both';
    if (c !== 'other') { ui.toast('Nothing opened: the show here is as it was', 4000); this.repaired = true; return 'skip'; }
    s.meta.name = here.name;
    if (!s.meta.id && here.sid) s.meta.id = here.sid;          // (a file from before ids: the one here keeps its id)
    if (here.id === this.showId) await this.keepMyBoxes(s);
    // (the one here, kept as a version of it first: Versions brings it back)
    if (mine) await this.versions.keep(here.id, here.id === this.showId ? (this.checkpoint(), this.lastSnap) : mine, 'replace', 'Before a file replaced it');
    if (here.id === this.showId) { this.replaceShow(s); this.lastSnap = JSON.stringify(this.show); await this.persist(this.lastSnap, true); }
    else { await writeShow(this.metaOf(s, here.id), serializeShow(JSON.parse(JSON.stringify(s)), false)); await this.openShow(here.id); }
    await this.refreshShows();
    this.sayRepaired(notes);
    if (!notes.length) ui.toast(`"${here.name}" replaced by the file's (last changed ${when(theirs)})${this.boxNote}`, 6000);
    this.boxNote = '';
    this.repaired = true;
    return 'replace';
  }
  private async openMvr(src: Uint8Array | string, name: string): Promise<MvrReport> {
    const { show: raw, report } = await fromMvrFile(src, findFixture, name.replace(/\.(mvr|xml)$/i, '') || 'MVR rig');
    // (read as a show file is: everything mended, its types' defaults safe, R34-1 / R34-3)
    const show = parseShow(serializeShow(raw, false), report.notes);
    addStandardPresets(show);
    await this.startShow(show);
    if (this.view === 'timeline') this.view = 'program';
    return report;
  }
  private repaired = false;                 // (what was put right in the file is said: nothing over it)
  // A show file opened: on another laptop its box was one more grey dot at the top, and nothing lit
  sayOpened(more = '') {
    const notes = this.openNotes, box = this.boxNote;
    this.openNotes = []; this.boxNote = '';
    // (nothing connected: a warning of its own, in its row, whatever else is said: the stage losing
    // its source was swallowed by a note about what was put right in the file, R32-3)
    const off = this.bridges.filter((b) => b.state === 'closed');
    if (off.length && !this.bridges.some((b) => b.state === 'ready'))
      ui.warn(`The lights don't get "${this.show.meta.name}" yet: ${off.length > 1 ? `its ${off.length} boxes aren't` : `its box (${off[0].host}) isn't`} connected${this.output === 'live' ? ', so nothing goes out' : ''}`, 15000, { label: 'Connect', run: () => off[0].open() });
    if (this.repaired) { this.repaired = false; return; }
    const fixed = notes.length ? `, with ${notes.length === 1 ? 'one thing' : `${notes.length} things`} put right: ${notes.slice(0, 3).join('; ')}${notes.length > 3 ? '; …' : ''}` : '';
    const fit = this.fitOffer;
    this.fitOffer = '';
    const fitName = fit ? this.shows.find((m) => m.id === fit)?.name : '';
    ui.toast(`Opened "${this.show.meta.name}"${more}${box}${fixed}${fit ? `. Its lights aren't the ones of "${fitName}": play it on that rig?` : ''}`, fit ? 15000 : notes.length || box ? 10000 : 5000,
      fit ? { label: 'Fit it to the rig here…', run: () => { ui.fitFrom = fit; ui.modal = 'fitRig'; } } : undefined);
  }
  newShow() { return this.startShow(freshShow()); }
  // A play or a list of looks: settled when a show comes in (older files: guessed once, from notes
  // and follow-ons), so a note typed later doesn't turn looks into a play.
  // (what a show gets as it opens: its lists' play flag, its lights' numbers)
  private settlePlay(s = this.show) {
    let changed = false;
    for (const l of s.cueLists) if (l.play === undefined) { l.play = isPlay(l); changed = true; }
    if (numberFixtures(s.fixtures)) changed = true;
    return changed;
  }
  // ---- the timeline (timeline/player.svelte.ts plays the song and calls these on its clock)
  doTimeline(a: TimelineAction, _catchUp: boolean) {
    // (on the song's beat: at once, not faded in over 0.4 s as by hand, its first beat came in soft and late)
    if (a.do === 'effect') { if (a.on) this.engine.startEffect(a.effect, 0); else this.engine.stopEffect(a.effect, 0.1); this.liveFx = this.engine.liveEffects(); return; }
    if (a.do === 'burst') { this.burst(a.attr, a.seconds); return; }
    if (a.do === 'goto' || a.do === 'start' || a.do === 'go') this.played(a.list);
    this.songing = true;
    try { this.engine.act(a); } finally { this.songing = false; }
    if (a.do === 'blackout') this.blackout = a.on;
  }
  // The stage as the timeline has it at a point: the same whichever way the playhead came there (a
  // jump, a drag back or forth, playing from the middle). Each list on its cue, as far into its fade
  // and its follow-ons as it would be; each effect at its step; the blackout; and the moment going on
  // there: a strobe or a blinder on the lights, a flame, confetti or fog in the pictures only (a
  // jump never fires a machine). `soft` (a song played from its top): a list without a cue yet keeps
  // what it has, and a blackout is only ended, so the look that's up stays up until the song's first
  // cue comes.
  // `playing`: the song goes on from there at once (else it stands there).
  putTimelineState(t: number, soft = false, playing = false) {
    const tl = this.show.timeline;
    if (!tl?.items.length) return;
    // (the tempo of the part t is in, and the beats counted through the song's tempo changes, R33-7)
    const bpm = bpmAt(tl, t);
    // (listening to the music: the beat is the room's, not the file's)
    const beat = this.tempoSource === 'music' || this.tempoSource === 'clock' ? undefined : bpm !== undefined ? beatAt(tl, t)! : (t - (tl.offset ?? 0)) * this.show.settings.bpm / 60;
    if (beat !== undefined) this.engine.bpm = bpm ?? this.show.settings.bpm;
    // (a cue that fades in counts on the song: its seconds at the tempo where it's placed, R33-8)
    this.engine.locate(t, { soft, beat, items: playedItems(tl) });
    this.liveFx = this.engine.liveEffects();
    if (this.engine.blackout !== this.bo) this.blackout = this.engine.blackout;
    for (const id of [...this.holds.keys()]) if (id.startsWith('tl:')) this.fogOff(id);
    this.ghosts = [];
    for (const { attr, left } of burstsAt(tl.items, t)) {
      if (isLightBurst(attr)) this.hold(attr, playing ? left : GROUP_FLASH_MAX); else this.ghosts = [...this.ghosts, { values: this.burstValues(attr), until: performance.now() + left * 1000 }];
    }
    this.parkLevels();
  }
  private songBpm(b: number) { return Number.isFinite(b) && b >= 20 && b <= 300; }
  // The machines' moments the playhead was put into, for the pictures. While it stands there they
  // stay on (a flame burns on in the 3D view until the playhead moves), like the effects do.
  private ghosts: { values: Record<string, Values>; until: number }[] = [];
  private ghostValues(): Record<string, Values> {
    if (!this.ghosts.length) return NO_GHOST;
    const now = performance.now();
    if (this.timeline.playing) this.ghosts = this.ghosts.filter((g) => g.until > now);
    const out: Record<string, Values> = {};
    for (const g of this.ghosts) for (const [id, v] of Object.entries(g.values)) out[id] = { ...out[id], ...v };
    return out;
  }
  // The levels and knobs the song has where it's stopped stay (the stage is the song's there, not a
  // step brighter for being paused), each list's until it's moved by hand.
  parked: { at: number; stamps: Map<string, number> } | null = null;
  // Paused: the same, and a strobe or blinder that was going on goes on (never longer than a held flash)
  timelinePaused() {
    this.parkLevels();
    for (const id of this.holds.keys()) if (id === 'tl:strobe' || id === 'tl:blinder') this.fogUntil = { ...this.fogUntil, [id]: performance.now() + GROUP_FLASH_MAX * 1000 };
  }
  parkLevels() { this.parked = { at: this.timeline.position, stamps: new Map(this.show.cueLists.map((l) => [l.id, this.engine.status(l.id).stamp])) }; }
  // The song that's up looked for at once when a show opens (not only when the Timeline is shown):
  // Live says before Play when its music isn't here, and the decode is done before the tap
  private musicReady() { setTimeout(() => { if (this.show.timeline) void this.timeline.prepare(); }, 0); }
  // Play on a song whose music isn't on this device (R33-2): said, and asked, wherever Play was
  // pressed (Live, a pedal, a play's cue). Find the music picks the file (it becomes the song's
  // music, ui/findMusic.ts); Play without music runs the lights on the song's clock.
  musicMissing(fresh: boolean) {
    const tl = this.show.timeline;
    if (!tl?.audio) return;
    const name = songName(tl, songIndex(this.show));
    void ui.choose(`No music for "${name}"`, `${missingText(name, this.timeline.missingWhy, tl.audio.duration)} Without it the lights still run on the song's clock, in silence.`, 'Find the music…', 'Play without music')
      .then((r) => {
        if (r === 'ok') void import('./ui/findMusic').then((m) => m.pickMusic());
        else if (r === 'other' && this.show.timeline === tl) this.timeline.playSilent(fresh);
      });
  }
  timelineOver() { this.parked = null; this.ghosts = []; for (const id of ['tl:strobe', 'tl:blinder']) if (this.holds.has(id)) this.fogOff(id); }

  // ---- the set list (model/timeline.ts): the songs of a gig in one show. Going to another song is
  // not another show: the patch, the cues, haze, the lists running, Blind or On stage and whether the
  // machines are armed all stay as they are, and nothing goes dark.
  private songAt = -1e9;                       // when Next song was last pressed (a double tap is one)
  // Song i of the set up next: stopped at its start, the stage on its first look (each list it
  // plays on the first cue placed for it, with that cue's fade, quiet like any jump); effects the
  // song before put on that this one doesn't start with fade out. Lists it doesn't play, haze,
  // fog and the blackout are left alone.
  pickSong(i: number) {
    const songs = songsOf(this.show);
    if (i < 0 || i >= songs.length) return;
    const was = this.show.timeline;
    this.timeline.reset();
    // its tempo becomes the show's, file or not (a cover band without backing tracks stepped every
    // song's chase at 120), as picking a cue list with a tempo does; one step with the pick
    const tempo = () => { const b = this.show.timeline?.bpm; if (b !== undefined && this.songBpm(b) && b !== this.show.settings.bpm) { this.show.settings.bpm = b; return true; } return false; };
    if (i !== songIndex(this.show)) { this.checkpoint(); pickSong(this.show, i); tempo(); this.markDirty(0); }
    else if (tempo()) this.markDirty(0);
    const tl = this.show.timeline!;
    for (const [id, it] of firstLook(tl.items)) {
      const a = it.do, l = this.show.cueLists.find((x) => x.id === id), k = a.do === 'goto' ? l?.cues.findIndex((c) => c.id === a.cue) ?? -1 : -1;
      if (k < 0) continue;
      this.engine.jumpQuiet(id, k, undefined, false);
    }
    const start = stateAt(tl.items, 0).fx, theirs = new Set((was?.items ?? []).flatMap((x) => (x.do.do === 'effect' ? [x.do.effect] : [])));
    for (const id of theirs) if (!start.includes(id)) this.engine.stopEffect(id);
    for (const id of start) this.engine.startEffect(id);
    this.liveFx = this.engine.liveEffects();
    void this.timeline.prepare();
  }
  // Next song (a live button, a key, a pedal): the next one up and ready, or says it was the last
  nextSong() {
    const now = performance.now();
    if (now - this.songAt < 800) return;              // (a nervous double tap mustn't skip a song)
    this.songAt = now;
    const songs = songsOf(this.show), i = songIndex(this.show), k = nextPlayed(this.show, i);
    // (a song that's not tonight is passed over, R27-9)
    if (k < 0) { ui.toast(songs.length > 1 ? (i + 1 < songs.length ? 'That was the last song tonight (the rest are not tonight)' : 'That was the last song of the set') : 'There is one song: add more on the Timeline (Set list)', 3500); return; }
    const skipped = k - i - 1;
    this.pickSong(k);
    ui.toast(`Up next: ${songName(this.show.timeline, k)}${skipped ? ` (${skipped} not tonight passed over)` : ''}. Its first look is on; Play starts it.`, 3000);
  }
  // A play's cue starting a song of the set (R22-8): that song up, from its start or from a part, and
  // playing; its timed cues and effects run over the play. The play goes on with GO as ever (when the
  // song ends, its last look stays, or the set's look between songs comes up).
  private songing = false;            // (the song's own moments acting: a cue of it never starts the song again)
  cueSong(a: { song?: number; part?: string }) {
    const songs = songsOf(this.show), i = a.song ?? songIndex(this.show);
    if (!songs.length || i < 0 || i >= songs.length) {
      ui.toast(songs.length ? `The cue plays song ${(a.song ?? 0) + 1}, the set has ${songs.length}: nothing started` : 'The cue plays a song, but there is none on the Timeline yet', 5000);
      return;
    }
    this.pickSong(i);
    const tl = this.show.timeline!, want = a.part?.trim().toLowerCase();
    const at = want ? tl.sections?.find((s) => s.name.trim().toLowerCase() === want)?.at : undefined;
    if (want && at === undefined) ui.toast(`${songName(tl, i)} has no part "${a.part}": it plays from its start`, 4000);
    else ui.toast(`Song: ${songName(tl, i)}${at !== undefined ? ` from ${a.part}` : ''}`, 3000);
    if (at !== undefined && at > 0) { this.timeline.seek(at); void this.timeline.play(false); }
    else void this.timeline.play(true);
  }
  // Play / pause the song that's up (a live button)
  private playAt = -1e9;
  songPlay() {
    const now = performance.now();
    if (now - this.playAt < GO_GUARD_MS) return;      // (a double press is one, like GO)
    this.playAt = now;
    const tl = this.show.timeline;
    if (!tl) { ui.toast('No song yet: put one on the Timeline', 3000); return; }
    // (a song that's only a name in the set: nothing to play, its first look is what it has)
    if (!tl.items.length && !tl.audio && !tl.demo) { ui.toast(`${songName(tl, songIndex(this.show))} has no file and no cues to play: its look is on, Next song goes on with the set`, 3500); return; }
    this.timeline.toggle();
  }
  // Next part: on the next beat, a jump to the next part of the song (a longer solo, a chorus
  // left out). Nothing it jumps over fires.
  nextPart() {
    const tl = this.show.timeline;
    if (!tl) { ui.toast('No song yet: put one on the Timeline', 3000); return; }
    const to = this.timeline.nextPart((it) => (it.do.do === 'goto' ? this.cueLabel(it.do.list, it.do.cue) : ''));
    if (!to) ui.toast('That is the last part of this song', 2500);
  }
  private cueLabel(list: string, cue: string) {
    const l = this.show.cueLists.find((x) => x.id === list), k = l?.cues.findIndex((c) => c.id === cue) ?? -1;
    return l && k >= 0 ? l.cues[k].name : '';
  }
  // A song that played to its end stays on its last look; the set's look between songs (when it
  // has one) fades in, quiet like a jump (it never fires a machine).
  songEnded() {
    const b = this.show.setlist?.between, l = b && this.show.cueLists.find((x) => x.id === b.list), k = l ? l.cues.findIndex((c) => c.id === b!.cue) : -1;
    if (!l || k < 0) return;
    this.engine.jumpQuiet(l.id, k, undefined, false);
  }
  // A moment of the effect machines (or every light) for so many seconds: confetti, flames, sparks,
  // CO2, bubbles, fog, a strobe or a blinder hit. Gone by itself (never longer than 30 s).
  burst(attr: BurstAttr, seconds: number) { this.hold(attr, burstSecs(seconds)); }
  private hold(attr: BurstAttr, secs: number) {
    const values = this.burstValues(attr);
    if (!Object.keys(values).length) return;
    const id = `tl:${attr}`;
    this.holdOn(id, values);
    this.fogUntil = { ...this.fogUntil, [id]: performance.now() + secs * 1000 };
  }

  // what a burst on the timeline holds on, light by light (also a render's, render/showAt.ts)
  burstValues(attr: BurstAttr): Record<string, Values> {
    const lights = this.show.fixtures.filter((f) => { const c = this.caps(f.id); return !c.fog && !c.sfx && (c.intensity || c.color || c.white || c.cct); });
    const has = (id: string, a: string) => !!this.modeOf(id)?.channels.some((c) => c.attr === a);
    return attr === 'blinder' ? Object.fromEntries(lights.map((f) => [f.id, { intensity: 1, color: { r: 1, g: 1, b: 1 }, strobe: 0 }]))
      : attr === 'strobe' ? Object.fromEntries(lights.map((f) => [f.id, { intensity: 1, color: { r: 1, g: 1, b: 1 }, strobe: 0.85 }]))
      : attr === 'fog' ? Object.fromEntries(this.show.fixtures.filter((f) => this.caps(f.id).fog).map((f) => [f.id, { fog: 1, haze: 1 }]))
      : Object.fromEntries(this.show.fixtures.filter((f) => has(f.id, attr)).map((f) => [f.id, { [attr]: 1 }]));
  }
  // The look as it is, for a render to start from (render/showAt.ts): the lists playing (in the
  // order they were started), the effects on, the masters; the programmer only when asked for.
  // Held things (a flash, a strobe pad) aren't: a render is the show, not a hand on a button.
  renderStart(withProgrammer = false) {
    const lists = this.show.cueLists.map((l) => [l.id, this.engine.status(l.id)] as const)
      .filter(([, s]) => s.running && !s.releasing && !s.flashing).sort(([, a], [, b]) => a.stamp - b.stamp)
      .map(([id, s]) => ({ id, index: s.index }));
    const held = new Set(this.engine.heldEffects());
    return {
      lists, fx: this.engine.liveEffects().filter((id) => !held.has(id)), blackout: this.blackout, grandMaster: this.grandMaster,
      groupMasters: { ...this.groupMasters }, ...(withProgrammer ? { programmer: $state.snapshot(this.unseen?.shown ? this.unseen.aside : this.progSnap) as Record<string, Values> } : {}),
    };
  }

  // Another show is coming in (replaceShow): the engine's commands that stop the old one's lists
  // go to the output thread as they are, without the show (it's the old one still) and without a save.
  private replacing = false;
  replaceShow(s: Show) {
    this.replacing = true; this.thread.holdShow = true;
    try { this.replaceShowNow(s); } finally { this.replacing = false; this.thread.holdShow = false; }
    // the output thread gets the show that's open now, at once (its text was just made for undo).
    // (It got it with the next frame, unless a save of the old show came in between: then it kept
    // the old one until the next edit, the box dark and the screen saying Sending, review 28.)
    this.thread.showJsonIs(this.lastSnap, true);
  }
  private replaceShowNow(s: Show) {
    void this.flushSave();                     // the show going: its last save written first, as it is
    this.changedAt = s.meta.changed || s.meta.modified || new Date().toISOString();
    delete s.meta.changed;                     // (kept in changedAt, written with every save: the undo steps and the show as text don't carry it)
    if (!s.meta.id) s.meta.id = newId('show');      // (a show from before ids gets its own now)
    this.moments.clear(); this.canPutBack = false; this.pressed = null; this.beforeSaid = '';
    ui.intro = false;                                              // (the demo's: it went on talking over a show of one's own)
    this.leaveUnseen();
    this.thread.showChanged();
    // another show starts safe (said, when they were armed: a confetti cue later mustn't surprise)
    if (this.sfxArmed) ui.toast('Another show: the machines are safe again. Hold Arm to arm them for this one.', 7000);
    this.armMachines(false);
    this.timeline.stop(); this.timeline.position = 0;
    this.settlePlay(s);
    this.cueSel = [];
    this.engine.stopAllEffects(); this.engine.takeLiveEffects(); this.liveFx = [];
    for (const w of Object.keys(this.fogUntil)) this.fogOff(w);
    this.holds.clear(); this.live = {}; this.groupMasters = {};   // (another show's groups: their masters at full)
    this.hazeStopAt = null;                                         // (another show's lists: its fog stop is gone with its holds)
    this.hazeOn = false; this.autoMood = '';                         // (another show's haze and autopilot energy: off, R35-5)
    this.page = ''; this.editPage = false; this.highlight = false;
    // The boxes are your hardware, not part of a look: a show without any keeps the ones you have,
    // and a box that stays connected isn't asked again.
    if (!s.outputs.devices.length) s.outputs.devices = this.show.outputs.devices.length ? JSON.parse(JSON.stringify(this.show.outputs.devices)) : DEFAULT_DEVICE ? [{ host: DEFAULT_DEVICE }] : [];
    const keep = new Set(s.outputs.devices.map((d) => d.host));
    for (const b of this.bridges) if (!keep.has(b.host)) b.close();
    this.engine.forget();
    this.show = rawTypes(s);
    this.bridges = s.outputs.devices.map((d) => this.bridges.find((b) => b.host === d.host) ?? this.makeBridge(d.host));
    this.currentList = s.cueLists[0]?.id ?? '';
    this.selected = []; this.programmer = {};
    this.forgetUndo();
    this.rev++;
    if (s.pages.some((p) => p.locked)) this.view = 'live';     // a show locked for the service opens on its page
    this.keepOutput();
    this.musicReady();
    // pictures of Picture effects unpacked now, in the background (not on the frame they first run:
    // a big one takes tens of milliseconds, a DMX frame or two)
    setTimeout(() => { for (const e of s.effects) if (e.kind === 'picture' && typeof e.params.picture === 'string' && e.params.picture) pictureOf(paramsOf('picture', e.params)); }, 0);
  }
}

// (letters of any language stay: "Bühnenshow Größe" was saved as B_hnenshow_Gr_e)
// My looks as kept, each mended (one that can't be used is left out, the rest stay)
function readMyLooks(): MyLook[] { return MY_LOOKS.get().map(mendLook).filter((l): l is MyLook => !!l); }
const fileName = (s: Show) => (s.meta.name || 'show').replace(/[^\p{L}\p{N}_-]+/gu, '_');
// a show file's name with when it was saved ("Tour 2026-12-23 18.40"): two laptops' copies tell apart
const p2 = (n: number) => String(n).padStart(2, '0');
const datedName = (s: Show, when = new Date()) => `${fileName(s)} ${when.getFullYear()}-${p2(when.getMonth() + 1)}-${p2(when.getDate())} ${p2(when.getHours())}.${p2(when.getMinutes())}`;
function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}


export const app = new App();
