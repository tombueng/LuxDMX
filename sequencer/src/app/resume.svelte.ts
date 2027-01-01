// A reload in the middle of a show picks up where it was (moved out of app.svelte.ts, R37-11): what
// plays is kept every few seconds (the lists, the song, the grand master, a look being changed by
// hand), read back after a reload or a cold start, with the other tabs asked first who has the box.
// The app keeps its state and a one-line method for each.
import { isPlay } from '../model/library';
import { type Values } from '../model/types';
import { cueNumber } from '../model/cuenum';
import { ui } from '../ui/ui.svelte';
import { LAST_PLAYED, PLAYING_TAB } from '../store/kept';
import { placeKept, readPlace, writePlace } from '../store/playPlace';
import { cuesStillThere, pickPlace, placeKey, type Kept } from './placePick';
import { longestFade } from '../engine/player';
import { clockOf, pickSong, songIndex, songName, songsOf } from '../model/timeline';
import type { app as theApp } from '../app.svelte';
import type { Bridge } from '../output/bridge';

// R50-1: a box the show was on stage with, as kept for a cold start: its address, its id (newer
// firmware), its name and what it plays (LuxDMX Link: the nodes it found). The show only goes back
// on stage by itself on a box that is that one.
export type PlayedBox = { h: string; id?: string; n?: string; u?: string };
const unisOf = (b: Bridge) => {
  const nodes = (b as Bridge & { nodes?: { ip: string }[] }).nodes;
  if (Array.isArray(nodes)) return nodes.map((x) => x.ip).sort().join();
  return [...new Set([...(b.outputs ?? []).filter((o) => o.en).map((o) => o.uni), ...(b.pixels ?? [])])].sort((x, y) => x - y).join();
};
export function playedBox(b: Bridge): PlayedBox {
  return { h: b.host, ...(b.boxId ? { id: b.boxId } : {}), ...(b.name ? { n: b.name } : {}), u: unisOf(b) };
}
// R54-5: the boxes the show is on stage with, as kept. None connected right now (the browser closing
// its windows: the box's went first, then this page's last write; a cable pulled): the ones it was
// on stage with last, so a cold start still carries on on them. Kept a moment with none, the cold
// start found an empty list and stayed blind on its own box (song-resume.spec R40-5, R53-3).
export function boxesOnStage(app: App): PlayedBox[] {
  const up = app.bridges.filter((b) => b.state === 'ready');
  const mine = up.filter((b) => b.held !== 'handed').map(playedBox);
  if (mine.length) app.boxesOnStage = mine;
  return mine.length || up.length ? mine : app.boxesOnStage;
}
// The same box: the same id when both say one (whatever the address); when one of them doesn't
// (older firmware), the same address, name and universes. Another id at the same address is
// another box (a friend's box on the same IP).
export function sameBox(s: PlayedBox, b: Bridge): boolean {
  if (s.id && b.boxId) return s.id === b.boxId;
  if (b.idWas) return false;
  return s.h === b.host && (s.n ?? '') === (b.name ?? '') && (s.u ?? '') === unisOf(b);
}

type App = typeof theApp;

// ms: a reload, not a tab restored hours later (a few minutes: a tab that crashed after hours and was
// reloaded 90 s later came back with its cues but the song stopped at 0, review 16)
const RESUME_WITHIN = 10 * 60_000;
// Is this page a reload of its tab? (Not a new tab opened from another, nor a duplicated one: those
// get a copy of the tab's session storage, and must start afresh. Unknown: as a reload.)
export function reloaded() {
  try { const nav = (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type; return !nav || nav === 'reload'; } catch { return true; }
}
export const hasLocks = () => typeof navigator !== 'undefined' && !!(navigator as unknown as { locks?: LockManager }).locks?.request;
const COLD_WITHIN = 3 * 3600_000;   // ms: a tablet restarted during the evening, not the next morning (the box may have been off)


// Held things (a flash, a strobe pad) are never saved: after a reload nobody is holding them.
// Lists go in the order they were last played, so latest-takes-precedence comes out the same.
export function savePlayback(app: App, now: number) {
  // (not while a start is still reading what was kept: that would be written over with nothing)
  if (!app.started || app.resuming) return;
  // (from the engine, not the last published status: right after a GO that one is a frame behind)
  const on = app.show.cueLists.map((l) => [l.id, app.engine.status(l.id)] as const)
    .filter(([, s]) => s.running && !s.releasing && !s.flashing).sort(([, a], [, b]) => a.stamp - b.stamp);
  // where the lists are: a change (GO, Back, a jump, a release, a follow) is kept at once, not after
  // the 0.4 s the rest waits, and durably (R51-1)
  const key = placeKey(on.map(([id, s]) => [id, s.index] as const));
  if (key === app.placeKey && now - app.pbAt < 400) return;
  app.pbAt = now;
  const lists = on.map(([id, s]) => [id, s.index, s.master, Math.round(app.engine.startedAgo(id) * 10) / 10, app.engine.history(id), app.engine.exactNow(id) ? 1 : 0, Math.round(app.engine.timedBy(id) * 100) / 100, s.holding ? 1 : 0]);
  // (each list's cue by its id too: a cold start whose show is older than the record finds it, or knows it can't)
  const pc = on.map(([, s]) => s.cue);
  const held = new Set(app.engine.heldEffects());
  // (the level of a list that isn't playing too: pulled down in Program or on a fader, it comes
  // back at that level after the reload; one its fader let go comes back at full on GO, as before)
  const inLists = new Set(lists.map(([id]) => id as string)), lm: Record<string, number> = {}, fo: string[] = [];
  for (const l of app.show.cueLists) {
    if (inLists.has(l.id)) continue;
    const m = app.engine.status(l.id).master;
    if (m < 1) lm[l.id] = Math.round(m * 1000) / 1000;
    if (app.engine.isFaderOut(l.id)) fo.push(l.id);
  }
  const state = JSON.stringify({ id: app.showId, lists, pc, ...(Object.keys(lm).length ? { lm } : {}), ...(fo.length ? { fo } : {}), fx: app.engine.liveEffects().filter((id) => !held.has(id)), gm: app.grandMaster, ...app.gmSaved(), ...(app.fxSpeed !== 1 ? { fs: app.fxSpeed } : {}), ...(app.fxSize !== 1 ? { fz: app.fxSize } : {}), ...(Object.values(app.groupMasters).some((v) => v < 1) ? { gms: app.groupMasters } : {}), bo: app.blackout,
    view: app.view, autoGo: app.autoGo, ...(app.autoHeld ? { autoHeld: true } : {}), ...(app.autoEnergy ? { autoEnergy: true } : {}), ...(app.autoHit ? { autoHit: true } : {}), music: app.music.on, goList: app.goList, quiet: app.quiet, hz: app.hazeStopAt ? app.hazeStopped : undefined, ...(app.hazeOn ? { haze: 1 } : {}), ...(app.autoMood ? { mood: app.autoMood } : {}), ...(app.autoYield ? { ay: app.autoYield } : {}), ...(app.countdown ? { cd: [app.countdown.id, app.countdown.at] } : {}),
    live: app.output === 'live' ? 1 : undefined, ...(app.output === 'live' ? { boxes: boxesOnStage(app) } : {}), ...app.handMade() });
  if (state === app.pbSaved && now - app.pbStamped < (app.timeline.playing ? 1000 : 5000) && key === app.placeKey) return;
  app.pbSaved = state; app.pbStamped = now;
  // `at`: a reload comes back within seconds; a tab restored the next morning must not
  // start last night's show (and a duplicated tab mustn't either: the key is read once).
  const saved = JSON.stringify({ ...JSON.parse(state), at: Date.now() });
  // (a reload also picks the song up where it was: only this tab's copy says where)
  // (and which song of the set: the show itself may not be saved yet after a Next song)
  // (by its place in the set and its name: a set reordered since finds it by name)
  const k = songIndex(app.show);
  const tl = app.timeline.playing || app.timeline.position > 0 ? { pos: Math.round(app.timeline.position * 100) / 100, playing: app.timeline.playing, song: k, name: songName(app.show.timeline, k) } : undefined;
  PLAYING_TAB.set(tl ? { ...JSON.parse(saved), tl } : JSON.parse(saved));
  // and for a cold start (the tablet switched off and on again, the browser restarted): this show's,
  // in localStorage, the song too (R40-5: the cues came back, the song sat at 0:00)
  // and the same into IndexedDB whenever the place changed: localStorage reaches the disk late
  // (R51-1, store/playPlace.ts)
  if (!app.quiet) {
    const rec = tl ? { ...JSON.parse(saved), tl } : JSON.parse(saved);
    LAST_PLAYED.of(app.showId).set(rec);
    if (key !== app.placeKey) { writePlace(app.showId, rec); app.placeKey = key; }
  }
}

// Fade out on its way (out, or back in): where it's going and in how many ms, so a reload carries
// it on (or lands there when the time's up); and the level the next press brings back.
export function gmSaved(app: App): { gf?: [number, number]; gb?: number } {
  const f = app.gmFade, now = performance.now(), out: { gf?: [number, number]; gb?: number } = {};
  if (f) out.gf = [Math.round(f.to * 1000) / 1000, Math.max(0, Math.round(f.start + f.dur - now))];
  if (app.gmBefore !== 1 && (f || app.fadedOut)) out.gb = Math.round(app.gmBefore * 1000) / 1000;
  return out;
}

// What a hand set and nobody recorded: the colours on stage, and a look being changed off stage.
// A reload lost them (the stage went back to the cues, the edit was gone).
export function handMade(app: App): { prog?: Record<string, Values>; un?: { list: string; cue: string; fresh?: 1; values: Record<string, Values>; fx: string[] } } {
  const u = app.unseen, stage = u ? (u.shown ? u.aside : app.programmer) : app.programmer, edit = u ? (u.shown ? app.programmer : u.aside) : undefined;
  const out: ReturnType<App['handMade']> = {};
  if (Object.keys(stage).length) out.prog = $state.snapshot(stage) as Record<string, Values>;
  if (u) out.un = { list: u.list, cue: u.cue, ...(u.fresh ? { fresh: 1 as const } : {}), values: $state.snapshot(edit) as Record<string, Values>, fx: u.engine.liveEffects() };
  return out;
}

export function takeHandMade(app: App, p: ReturnType<App['handMade']>, cold: boolean): string {
  const fx = new Set(app.show.fixtures.map((f) => f.id)), mine = (v?: Record<string, Values>) => Object.fromEntries(Object.entries(v ?? {}).filter(([id]) => fx.has(id)));
  if (p.prog) app.onStage(() => { app.programmer = mine(p.prog); });
  // (the edit only on a reload of this tab: the next morning it isn't somebody's work in hand)
  const u = p.un, l = u && app.show.cueLists.find((x) => x.id === u.list), c = l?.cues.find((x) => x.id === u!.cue);
  if (cold || !u || (!c && !u.fresh) || app.show.pages.some((x) => x.locked)) return '';
  if (u.fresh) app.newUnseen(l ? u.list : app.currentList); else app.editUnseen(u.list, u.cue);
  app.programmer = mine(u.values);
  for (const id of u.fx) if (app.show.effects.some((e) => e.id === id)) app.toggleEffect(id);
  return c ? `Still changing "${c.name}" off stage, as before the reload` : 'Still building a new look off stage, as before the reload';
}

// R54-1: how long a start waits for the durable record before it goes on without it. Read under
// load in 0.4 to 0.8 s; one that never answers (a store wedged by another tab's upgrade, a browser
// that hangs the open) is taken as a read that failed: nothing durable known for sure, so a tab's
// own copy still goes back and a cold start comes back blind and asks.
export const READ_WAIT = 2500;
const within = <T,>(p: Promise<T>, ms: number, late: T): Promise<T> => new Promise((ok) => {
  const t = setTimeout(() => ok(late), ms);
  p.then((v) => { clearTimeout(t); ok(v); }, () => { clearTimeout(t); ok(late); });
});

// Settled once what was kept is back (or known not to be): the screen is drawn after that (main.ts),
// so nothing can be pressed on the empty state a start has meanwhile (R54-1).
export function resumePlayback(app: App): Promise<void> {
  // (a warning, in its own row: the toast that says where the song was picked up comes right after
  // and has the one ordinary slot; this one mustn't go under it, S-1)
  if (app.wasArmed && app.gatedMachines.length) ui.warn('The reload made the machines safe: confetti, flames, sparks and CO2 send nothing, winches stay where they were, until you hold Arm again.', 10000);
  app.wasArmed = false;
  let p = PLAYING_TAB.get() as Saved | null;
  PLAYING_TAB.remove();
  app.started = true;
  app.musicReady();
  // A reload of this tab (or a crashed tab coming back). A duplicated tab gets a copy of the
  // session storage too, and must not start a second copy of the show.
  if (!reloaded() || !p || p.id !== app.showId || !(Date.now() - (p.at ?? 0) < RESUME_WITHIN)) p = null;
  // R53-1: a reload whose tab copy the page before wrote as it went (its pagehide) goes back at
  // once, as before R51-1. Nothing durable can be newer than that copy (the durable record is only
  // written together with it, and the pagehide write is the old page's last), so the read below
  // could only pick it anyway. Waiting for the read left a window (ms, 0.4 to 0.8 s on a loaded
  // machine) where Live was up with nothing playing and the grand master at full: a Fade out
  // halfway down read 1 after a reload, and a press in that window acted on the empty state.
  if (p && freshTabCopy(p)) { app.applyPlayback(p, false); return Promise.resolve(); }
  // A cold start (the tablet switched off and on, the browser restarted): what was playing when
  // this show was last open comes back if that was this evening and no other tab is playing it right
  // now (they're asked). The box has been holding that look, so the same look goes out, and a fog
  // button or the master work on it, not on black. (the song goes on from where it would be by now,
  // in applyPlayback)
  const recent = (r: Saved | null | undefined) => !!r && r.id === app.showId && Date.now() - (r.at ?? 0) < COLD_WITHIN;
  const q = LAST_PLAYED.of(app.showId).get() as Saved | null;
  // (a browser without IndexedDB: localStorage is all there is, taken as it is)
  if (!placeKept()) {
    if (p) { app.applyPlayback(p, false); return Promise.resolve(); }
    return recent(q) ? cold(app, q!, true) : Promise.resolve();
  }
  // R51-1: the durable record first (a few ms), then the newest of the three
  const id = app.showId;
  app.resuming = true; app.coldPending = true;
  app.pickingUpSay = !!p || recent(q);
  return within(readPlace(id), READ_WAIT, 'failed' as const).then((d) => {
    app.resuming = false; app.coldPending = false; app.pickingUpSay = false;
    if (app.showId !== id) return;                       // (another show opened meanwhile)
    const idb = d === 'failed' ? 'failed' : recent(d as unknown as Saved) ? d as unknown as Saved : null;
    const pick = pickPlace({ tab: p as unknown as Kept, local: recent(q) ? q as unknown as Kept : null, idb: idb as unknown as Kept, durable: true });
    if (!pick) return;
    const r = pick.rec as unknown as Saved;
    if (!pick.cold) { app.applyPlayback(r, false); return; }
    // (a show older than the record, or changed since: a cue it names that's gone, not sure)
    const there = cuesStillThere(pick.rec, (l) => app.show.cueLists.find((x) => x.id === l)?.cues.map((c) => c.id));
    return cold(app, r, pick.sure && there);
  });
}

// The tab's copy was written as the page before went: at or after the moment this page's load began
// (the navigation starts before the old page's pagehide), with the 1.5 s slack pickPlace gives the
// tab copy. One older than that (a tab that crashed and was reloaded, a copy brought back from an
// old session) may have missed writes the durable record has, so that one waits for the read.
export function freshTabCopy(p: { at?: number }, origin = typeof performance !== 'undefined' ? performance.timeOrigin : NaN): boolean {
  return typeof p.at === 'number' && Number.isFinite(origin) && p.at >= origin - 1500;
}

type Saved = { id: string; lists: [string, number, number, number?, (string | number)[]?, number?, number?, number?][]; pc?: string[]; fx: string[]; gm: number; gms?: unknown; bo: boolean; at?: number; view?: 'program' | 'live'; autoGo?: number; autoHeld?: boolean; autoEnergy?: boolean; autoHit?: boolean; music?: boolean; goList?: string; quiet?: boolean; hz?: string[]; live?: number; haze?: number; mood?: string; ay?: string; cd?: [string, number] };
// A cold start with what was kept (once the other tabs are asked). `sure`: the place is the newest
// one known for certain; not sure, it comes back blind whatever it was, and asks (R51-1).
function cold(app: App, q: Saved, sure: boolean): Promise<void> {
  if (q.quiet || !(q.lists.length || q.fx.length || songWas(q)?.playing)) return Promise.resolve();
  // another tab may be playing this show right now (a second tab): then this one stays quiet. The
  // tab that sends holds the show's output lock; without Web Locks the other tabs are asked.
  app.coldPending = true; app.othersPlay = false;
  const id = app.showId;
  const go = () => { app.coldPending = false; if (!app.othersPlay && app.showId === id && app.quiet) app.applyPlayback(q, true, !sure); };
  if (hasLocks()) return app.takeOutput().then((got) => { if (!got) app.othersPlay = true; go(); });
  app.channel?.postMessage({ playing: app.showId, tab: app.tabId });
  return new Promise((ok) => setTimeout(() => { go(); ok(); }, 300));
}

// R51-1: back blind on the last place kept, said with its age and the way on stage (the usual question)
function sayUnsure(app: App, p: { lists: [string, number, ...unknown[]][]; at?: number }, song: string) {
  const at = new Date(p.at ?? Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const g = app.liveList, gs = g ? p.lists.find(([id]) => id === g.id) : undefined;
  const l = g && gs ? g : app.show.cueLists.find((x) => x.id === p.lists[0]?.[0]), i = g && gs ? gs[1] : p.lists[0]?.[1];
  const num = l && i !== undefined && l.cues[i] ? cueNumber(l, i) : '';
  const where = l && num ? `${num}. ${l.cues[i!].name}${l === g ? '' : ` in ${l.name}`}` : song;
  ui.warn(`Back blind: the last ${num ? 'cue' : 'thing'} kept is ${where} (at ${at}), but this browser can't be sure that's where the show was. Check the stage before you GO.`, 30000,
    { label: num && l === g ? `Carry on at cue ${num}` : 'Carry on on stage', run: () => void app.askOnStage() });
}

// The song as it was saved (what was up, where, playing or not; R40-5)
type SongWas = { pos: number; playing: boolean; song?: number; name?: string };
const songWas = (p: unknown): SongWas | undefined => {
  const t = (p as { tl?: unknown })?.tl as SongWas | undefined;
  return t && typeof t === 'object' && Number.isFinite(t.pos) && typeof t.playing === 'boolean' ? t : undefined;
};
// The song that was up, where it is by now: playing, it played on while the page was gone, so it's
// that much further (a reload, a crash, the browser restarted mid-song); stopped, where it stood.
// The stage is the song's for that moment before the next frame (resumeAt, R40-9), so the look from
// before the page went never goes out again after the tap that connects the box. Past the song's
// end: its end, and the look between songs if the set has one. Says what it did ('' nothing).
function resumeSong(app: App, t: SongWas | undefined, at: number | undefined, cold: boolean): string {
  if (!t) return '';
  const songs = songsOf(app.show);
  let i = Number.isInteger(t.song) && t.song! >= 0 && t.song! < songs.length ? t.song! : -1;
  // (the set reordered since, or the song renamed: by its name, then its place)
  if (t.name && (i < 0 || songName(songs[i], i) !== t.name)) { const k = songs.findIndex((x, n) => songName(x, n) === t.name); if (k >= 0) i = k; }
  if (i < 0) return '';
  if (i !== songIndex(app.show)) { pickSong(app.show, i); app.markDirty(0); }
  const P = app.timeline, name = songName(app.show.timeline, i);
  const gone = t.playing ? Math.max(0, Math.min(cold ? COLD_WITHIN : RESUME_WITHIN, Date.now() - (at ?? Date.now()))) / 1000 : 0;
  const pos = t.pos + gone;
  if (t.playing && pos >= P.end - 0.05) { P.resumeAt(P.end, false); app.songEnded(); return `"${name}" played to its end meanwhile`; }
  P.resumeAt(pos, t.playing);
  return t.playing ? `"${name}" playing on at ${clockOf(Math.max(0, pos), false)}, where it is by now` : `"${name}" stopped at ${clockOf(Math.max(0, pos), false)}`;
}

export function takeOutput(app: App): Promise<boolean> {
  if (app.outLock && app.outLockFor === app.showId) return Promise.resolve(true);   // (already ours)
  app.outLock?.(); app.outLock = undefined;
  app.outLockFor = app.showId;
  if (!hasLocks()) return Promise.resolve(true);
  return new Promise((ok) => {
    (navigator as unknown as { locks: LockManager }).locks.request(`luxdmx.out.${app.showId}`, { ifAvailable: true }, (lock) => {
      if (!lock) { ok(false); return; }
      ok(true);
      return new Promise<void>((done) => (app.outLock = done));
    }).catch(() => ok(true));
  });
}

export function applyPlayback(app: App, p: { id: string; lists: [string, number, number, number?, (string | number)[]?, number?, number?, number?][]; fx: string[]; gm: number; gms?: unknown; bo: boolean; at?: number; view?: 'program' | 'live'; autoGo?: number; autoHeld?: boolean; autoEnergy?: boolean; autoHit?: boolean; music?: boolean; goList?: string; quiet?: boolean; hz?: string[]; live?: number; boxes?: unknown[]; haze?: number; mood?: string; ay?: string; cd?: [string, number] }, cold: boolean, unsure = false) {
  // A cold start of a show that was playing on stage carries on on stage (a bar's tablet switched
  // off and on mustn't leave the chase frozen until someone finds the button); the machines stay
  // safe. A tab that was blind, or wasn't playing anything, starts blind.
  // R50-1: only on the box it was on stage with. It waits blind for a box to connect (app.boxUp):
  // that box, it goes on stage; another (a friend's box at the same address, another address, a
  // record from before boxes were kept), it stays blind and says so, with "Carry on on stage".
  // R51-1: a cold start that can't be sure this is where the show was (no durable record, or the
  // records disagree) comes back blind, whatever it was, and asks: never the wrong cue on stage.
  if (unsure) app.holdBlind();
  else if (cold && p.live) app.awaitCarryOn(Array.isArray(p.boxes) ? p.boxes.filter((x): x is PlayedBox => !!x && typeof x === 'object' && typeof (x as PlayedBox).h === 'string') : []);
  const gone = Math.max(0, (Date.now() - (p.at ?? Date.now())) / 1000);
  for (const [id, index, master, ago, history, exact, timed, holding] of p.lists) {
    const l = app.show.cueLists.find((x) => x.id === id);
    if (!l || index < 0 || index >= l.cues.length) continue;
    // a list of looks: the looks played before it too, by cue (each set only what it names; a look
    // moved or deleted since is found by its id, or left out)
    for (const h of (history ?? []).slice(0, -1)) {
      const k = typeof h === 'string' ? l.cues.findIndex((c) => c.id === h) : -1;
      if (k >= 0) app.engine.jumpTo(id, k, 0, false);
    }
    // A cue still fading in when the page went (F5 3 s into a 10 s sunrise) fades on from where it
    // would be by now, from the cue played before it (just put back above), as if nothing had
    // happened: it snapped to the end, R22-3. `timed`: how it was timed (-1 its own times, else
    // the fade it was given). A cold start, and a cue that's there already, land at once as before.
    const cue = l.cues[index], since = typeof ago === 'number' && ago > 0 ? ago + gone : 0;
    const total = typeof timed !== 'number' ? 0 : timed < 0 ? (cue.delay ?? 0) + longestFade(cue, app.bpm) : timed;
    const fading = !cold && !exact && total > since;
    app.engine.jumpTo(id, index, fading ? (timed! < 0 ? undefined : timed) : 0, false, !!exact);
    app.engine.setMaster(id, master);
    if (holding) app.engine.holdHere(id);          // (a cue jumped onto in a play still waits for GO)
    // its wait or follow carries on (plus the time the reload took), not from the top
    if (!cold && since > 0) app.engine.backdate(id, since);
  }
  // the levels of the lists that weren't playing (and which of them their fader let go)
  { const q = p as { lm?: unknown; fo?: unknown };
    if (q.lm && typeof q.lm === 'object') for (const [id, v] of Object.entries(q.lm as Record<string, unknown>)) if (typeof v === 'number' && v >= 0 && v <= 1 && app.show.cueLists.some((l) => l.id === id) && !app.engine.isOn(id)) app.engine.setMaster(id, v);
    if (Array.isArray(q.fo)) for (const id of q.fo) if (typeof id === 'string' && app.show.cueLists.some((l) => l.id === id) && !app.engine.isOn(id)) app.engine.faderReleased(id); }
  for (const id of p.fx) if (app.show.effects.some((e) => e.id === id)) app.engine.startEffect(id);
  if (typeof p.gm === 'number') { app.grandMaster = p.gm; app.fadedOut = p.gm < 0.01; }
  // a Fade out (or back in) that was on its way goes on from where it would be by now, or is there
  { const q = p as { gf?: unknown; gb?: unknown };
    if (typeof q.gb === 'number' && q.gb > 0.01 && q.gb <= 1) app.gmBefore = q.gb;
    const gf = Array.isArray(q.gf) && q.gf.length === 2 && q.gf.every((x) => typeof x === 'number' && Number.isFinite(x)) ? q.gf as [number, number] : null;
    if (gf && typeof p.gm === 'number') {
      const to = Math.max(0, Math.min(1, gf[0])), left = Math.max(0, gf[1]), gone = Math.max(0, Date.now() - (p.at ?? Date.now()));
      app.fadedOut = to < 0.01;
      if (gone >= left) { app.grandMaster = to; app.gmFade = null; }
      else {
        const from = p.gm + (to - p.gm) * (gone / Math.max(1, left)), now = performance.now();
        app.grandMaster = from;
        app.gmFade = { from, to, start: now, dur: left - gone, last: from };
      }
    } }
  { const q = p as { fs?: unknown; fz?: unknown }; app.fxSpeed = typeof q.fs === 'number' && q.fs >= 0.25 && q.fs <= 4 ? q.fs : 1; app.fxSize = typeof q.fz === 'number' && q.fz >= 0 && q.fz <= 2 ? q.fz : 1; }
  // (the groups' masters too: a house-lights group pulled down stays down)
  if (p.gms && typeof p.gms === 'object') app.groupMasters = Object.fromEntries(Object.entries(p.gms as Record<string, unknown>).filter(([id, v]) => typeof v === 'number' && v >= 0 && v <= 1 && app.show.groups.some((g) => g.id === id))) as Record<string, number>;
  if (p.bo) app.blackout = true;
  // fog stopped from Live stays stopped (until a cue that fogs those machines, as before)
  const hz = (p.hz ?? []).filter((id) => app.show.fixtures.some((f) => f.id === id));
  if (hz.length) {
    app.holdOn('haze-stop', Object.fromEntries(hz.map((id) => [id, { fog: 0, haze: 0 }])));
    app.hazeStopped = hz;
    app.hazeStopAt = Object.fromEntries(app.show.cueLists.map((l) => [l.id, app.engine.status(l.id).cue]));
  }
  // the hands-off parts too: the page you were on, Auto GO, listening to the music (the browser
  // remembers the microphone permission; if it asks again, the toast says so)
  // (a show locked for the service opens in Live whatever this tab was on)
  if (p.view) app.view = app.show.pages.some((x) => x.locked) ? 'live' : p.view;
  const editing = app.takeHandMade(p as ReturnType<App['handMade']>, cold);
  if (p.goList && app.show.cueLists.some((l) => l.id === p!.goList)) app.goList = p.goList;     // the song Auto GO and GO play
  if (p.autoGo) app.autoGo = p.autoGo;
  if (p.autoGo && p.autoHeld) app.autoHeld = true;          // (the first dance still waits after a reload)
  app.autoEnergy = !!p.autoEnergy; app.autoHit = !!p.autoHit;
  app.autoMood = p.mood === 'calm' || p.mood === 'big' ? p.mood : '';
  // (a list the timetable started while the Autopilot waits, R61-2; a countdown by hand still to
  // come, R61-10: a reload keeps both, a cold start neither)
  if (!cold && p.autoGo && typeof p.ay === 'string' && app.show.cueLists.some((l) => l.id === p.ay)) app.autoYield = p.ay;
  if (!cold && Array.isArray(p.cd) && typeof p.cd[0] === 'string' && Number.isFinite(p.cd[1]) && p.cd[1] > Date.now()) app.countFor(p.cd[0], p.cd[1]);
  // the haze goes on after a reload (the room stays as it was); a cold start leaves it off and
  // says so: nothing starts by itself on open (R35-5)
  if (p.haze && app.hazers.length) { if (cold) ui.toast('The haze was on: tap Haze on Live to start it again', 8000); else app.hazeOn = true; }
  // the song, where it is by now (after the lists: it puts the lists it plays where it has them)
  const song = resumeSong(app, songWas(p), p.at, cold);
  // (a set recorded on the app's clock doesn't play on: it was a recording, not a song)
  if (app.pauseAfterResume) { app.pauseAfterResume = false; if (app.timeline.playing) app.timeline.pause(); }
  // The output thread knows where the song is from this moment, not from the page's next frame: that
  // frame comes late (the app is drawn after this, R54-1: 1.9 s once on a loaded machine), and it lets
  // the output go before its song plays what it passed meanwhile. The thread had the look from before
  // and a frame of the cue before went out, up to 0.46 s into the next one (R55-F2a). Told now, it
  // plays what the song passes in that while itself, at its moments (R40-8), the page's own late
  // commands for them skipped.
  if (song) app.songToThread();
  if (p.music && !cold) app.followMusic(true).catch(() => ui.toast('Following the music needs the microphone again: tap ♪ at the top', 6000));
  // the show goes on, so does its output (a tab that hadn't played anything stays quiet)
  if (!p.quiet) app.quiet = false;
  app.coldStart = cold;
  if (unsure) { queueMicrotask(() => sayUnsure(app, p, song)); return; }
  if (song) {
    const at = cold ? new Date(p.at ?? Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    const unsent = cold && !app.bridges.some((b) => b.state === 'ready') ? '. Connect the box to send it' : '';
    queueMicrotask(() => ui.toast(cold ? `Back on as it was at ${at}: ${song}${unsent}` : `Picked up where it was: ${song}${editing ? `. ${editing}` : ''}`, 6000));
  } else if (p.lists.length || p.fx.length) {
    const l = app.show.cueLists.find((x) => x.id === p!.lists[0]?.[0]);
    // said for the list GO plays (the show, not the house lights that happened to start last)
    const g = app.liveList, gs = g ? p.lists.find(([id]) => id === g.id) : undefined;
    const say = g && gs ? `: ${g.name}, ${cueNumber(g, gs[1])}. ${g.cues[gs[1]]?.name}` : l ? `: ${l.name}, ${l.cues[p!.lists[0][1]]?.name}` : '';
    const at = cold ? new Date(p.at ?? Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    // (a cold start has no box connected yet: says so, the red bar has the button)
    const unsent = cold && !app.bridges.some((b) => b.state === 'ready') ? '. Connect the box to send it' : '';
    // A play that sat on its last cue (last night's bows) isn't picked up silently: the next
    // performance is offered, everything off and the play before cue 1 (R29-10). A reload mid-show
    // still carries on as it was.
    // (on it, not on its way there: a reload during the last cue's fade carries on like any other)
    if (g && gs && isPlay(g) && g.end !== 'loop' && g.cues.length > 1 && gs[1] === g.cues.length - 1) {
      const c = g.cues[gs[1]], ago = gs[3], timed = gs[6];
      const since = typeof ago === 'number' && ago > 0 ? ago + gone : Infinity;
      const total = typeof timed !== 'number' ? 0 : timed < 0 ? (c.delay ?? 0) + longestFade(c, app.bpm) : timed;
      if (cold || since >= total) { queueMicrotask(() => void app.offerNextShow(g, cold, at)); return; }
    }
    queueMicrotask(() => ui.toast(cold ? `Back on as it was at ${at}${say}${unsent}` : `Picked up where it was${say}${editing ? `. ${editing}` : ''}`, 6000));
  } else if (editing) queueMicrotask(() => ui.toast(editing, 5000));
}
