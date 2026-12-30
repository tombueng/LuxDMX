import { isPyro } from '../model/pyro';
import { isPlay } from '../model/library';
import type { Cue, CueList, Resolved, Values } from '../model/types';
import { EFFECT_MAP, paramsOf } from '../engine/effects';
import type { EditResult } from './edit';
import { cueNum, cueNumber, freezeNumbers, numbersFor } from '../model/cuenum';
import { cuesSaid, reach } from '../model/tracking';
import { rawCells } from '../model/raw';
import { keepLinks, refsIn, keepUnknown, stripResolved, trimCells, withProgrammer } from '../model/values';
import { resolveValues } from '../engine/resolve';
import type { Engine } from '../engine/engine';
import { newId } from './ids';
import { stateAt } from '../model/timeline';
import type { app as theApp } from '../app.svelte';

type App = typeof theApp;

export function handEffects(app: App): string[] {
  if (app.unseen?.shown) return app.unseen.engine.liveEffects();
  const tl = app.show.timeline, songs = tl?.items.length && (app.timeline.playing || app.parked) ? new Set(stateAt(tl.items, app.timeline.position).fx) : undefined;
  const live = app.engine.liveEffects();
  for (const id of app.fromTile) if (!live.includes(id)) app.fromTile.delete(id);
  return live.filter((id) => !songs?.has(id) && !app.fromTile.has(id));
}

// What Record stores for these lights (and the lights of these effects) from the look `eng` makes
// now. `links`: preset links taken over from the cues on stage too (not for a new look off stage:
// nothing plays in its engine)
export function recordValues(app: App, ids: string[], byHand: string[], eng: Engine, links: boolean, list?: CueList): Record<string, Values> {
  const values: Record<string, Values> = {};
  // ("Only changes", as desks record: just what the programmer holds, so in a play what earlier
  // cues set keeps tracking through; otherwise each touched light's whole look, so the cue looks
  // the same whatever played before it. The list's own choice, R22-4)
  const onlyChanges = recordsChanges(app, list);
  const look = lookToRecord(app, eng);
  for (const id of ids) {
    const s = look(id);
    // Store references the programmer used (presets), plain values for everything else. (no
    // look yet, straight after a change: the programmer's own values)
    values[id] = s && !onlyChanges ? withProgrammer(stripResolved(s, app.caps(id)), app.programmer[id]) : JSON.parse(JSON.stringify(app.programmer[id]));
    if (s && !onlyChanges && links) relink(app, id, values[id]);
    trimCells(values[id], app.caps(id).cells);          // (never a cell the light doesn't have)
    rawCells(values[id]);
  }
  // A cue that runs effects keeps the look of their lights too, so it looks the same whatever
  // played before it.
  if (!onlyChanges) for (const eid of byHand) {
    const e = app.show.effects.find((x) => x.id === eid);
    // (a colour or move effect that switches its lights on: one only it switched on keeps the
    // level it showed. Its look's 0 was stored and held it dark when the cue played: a rainbow
    // cue came out black. An effect on the level itself, a pulse, makes the level: not this.)
    const lifts = !!e && paramsOf(e.kind, e.params).lightUp && EFFECT_MAP.get(e.kind)?.category !== 'intensity';
    for (const fid of e ? (e.group ? app.show.groups.find((g) => g.id === e.group)?.fixtures ?? [] : e.fixtures ?? []) : [])
      if (!values[fid] && look(fid)) {
        values[fid] = stripResolved(look(fid)!, app.caps(fid));
        if (links) relink(app, fid, values[fid]);
        if (lifts && (eng.lastHeld.get(fid) ?? 0) < 0.5) values[fid].intensity = Math.round((app.stage[fid]?.intensity ?? 0) * 1000) / 1000;
      }
  }
  return values;
}

// The look a Record or Update takes a light from: where its fade is going when one is still under
// way (a light 3 s into a 10 s sunrise is stored at the sunrise's full, not the 30 % it happens to
// be at, R22-1), else the look as it is
export function lookToRecord(app: App, eng: Engine): (id: string) => Resolved | undefined {
  const settled = eng.settled(app.show.fixtures.map((f) => f.id));
  return (id) => settled[id] ?? app.look[id];
}

export function record(app: App, into?: string, opt: { num?: number; fade?: number; name?: string; cueOnly?: boolean } = {}): boolean {
  // (Record takes over what's on stage: Save or Leave first, recorded.ts says it. A new look built off
  // stage is what Record is for there: it goes in as a new cue, the stage stays as it is)
  if (app.unseen?.shown) return app.unseen.fresh ? recordFresh(app, opt.name) : false;
  // (nothing changed since the last save: the show is lastSnap, no need to make it into text to
  // find out. On a big show that's a tenth of a second, and Record made it twice, R21-10. The
  // Record buttons don't book a save of their own: data-saves)
  if (app.savePending || app.saveDue || app.holdUndo) app.checkpoint();
  else app.thread.showChanged();
  const before = app.lastSnap;
  // (the show is that very text right now: the thread has it, no need to make it again for the
  // next command. On a big rig it's a tenth of a second each time, and Record made it four times)
  app.thread.showJsonIs(before, true);
  app.recordedUnseen = '';
  const ids = Object.keys(app.programmer), byHand = handEffects(app);
  // (only pyro nodes selected: their channels are the app's own, nothing to set, and the cue's jacks
  // are ticked in its Pyro section afterwards. A cue with nothing but pyro is fine, R47-8)
  const forPyro = !ids.length && !byHand.length && app.selected.length > 0 && app.selected.every((id) => isPyro(app.modeOf(id)));
  if (!ids.length && !byHand.length && !forPyro) return false;
  const list = (into ? app.show.cueLists.find((l) => l.id === into) : undefined) ?? app.list ?? app.newList('Main');
  const values = recordValues(app, ids, byHand, app.engine, true, list);
  const st = app.engine.status(list.id);
  // (by what was set by hand: the effects' own lights are said by the effects' names)
  const named = suggestName(app, Object.fromEntries(ids.map((id) => [id, values[id]])), byHand);
  const was = st.running && !st.releasing ? st.cue : '', prog = $state.snapshot(app.programmer) as Record<string, Values>;
  // Effects running by hand go into the cue too, and the cue takes them over. (Before the
  // show changes: a command takes the changed show to the output thread with it.)
  const fx = app.engine.takeLiveEffects(byHand);
  // In a list that's playing, the new cue goes right after the one on stage (a cue between 20 and
  // 21 at the tech, a fix mid-show): GO carries on with what was next. Otherwise at the end.
  // (only in a play: in a list of moods a new look goes at the end, the keys of the others stay)
  let at = isPlay(list) && st.running && st.index >= 0 && st.index < list.cues.length - 1 ? st.index + 1 : list.cues.length;
  if (opt.num !== undefined) { freezeNumbers(list); const k = list.cues.findIndex((_, i) => cueNum(list, i) > opt.num!); at = k < 0 ? list.cues.length : k; }
  // (a card picked in a play that isn't the one on stage: after that card. Card 12 picked, cue 3 on
  // stage from recording: the new cue went in as 3.5, the tech wanted 12.5)
  const picked = app.cueSel.length === 1 ? list.cues.findIndex((c) => c.id === app.cueSel[0]) : -1;
  const afterPick = opt.num === undefined && isPlay(list) && picked >= 0 && picked !== (st.running ? st.index : -1);
  if (afterPick) at = picked + 1;
  const cue: Cue = { id: newId('c'), name: '', values, fade: opt.fade ?? 2, advance: { mode: 'manual' } };
  if (fx.length) cue.effects = fx;
  app.liveFx = app.engine.liveEffects();
  if (opt.num !== undefined) cue.num = opt.num; else numbersFor(list, at, [cue]);   // 20.5 when it goes between 20 and 21
  // (put in between in a play: it tracks into the cues after it, said with Cue only, R22-5)
  const tracked = at < list.cues.length ? trackFrom(app, list) : null;
  app.trackNote = null;
  list.cues.splice(at, 0, cue);
  if (tracked) noteReach(app, list, 'record', tracked, [cue.id], Object.keys(values), !!opt.cueOnly, false);
  cue.name = opt.name || named || (forPyro ? 'Pyro' : `Cue ${cueNumber(list, at)}`);
  // A page of your own with buttons for this list's looks gets one for the new look too, next
  // to the others (the generated page follows the list by itself).
  for (const pg of app.show.pages) {
    const last = pg.widgets.reduce((at, w, i) => (w.type === 'cue' && w.list === list.id ? i : at), -1);
    if (last >= 0) pg.widgets.splice(last + 1, 0, { id: newId('w'), type: 'cue', list: list.id, cue: cue.id });
  }
  // A cue numbered somewhere else in a play that's running (record cue 40 while on cue 3): it's
  // stored, the play stays where it is, and the programmer keeps what it holds (nothing changes
  // on stage; Clear lets go), as on a desk.
  if ((opt.num !== undefined || afterPick) && isPlay(list) && st.running && at !== st.index + 1) {
    app.recUndo = null;
    app.cueSel = [cue.id];
    app.markDirty(30);
    if (app.trackNote) { app.checkpoint(); stampNote(app); }
    app.recordedAside = true;
    return true;
  }
  app.recordedAside = false;
  app.recUndo = { snap: before, list: list.id, cue: cue.id, prog, was, fx };
  // The new cue takes over what's on stage, then the programmer lets go: nothing changes on
  // stage, but the cue list owns it now.
  app.engine.programmer = {};
  app.programmer = {};
  // (saved now, its picture right away: the jump needs the show on the output thread anyway, and
  // so its text is made once)
  app.thread.showChanged();
  app.checkpoint(true);
  stampNote(app);
  // a list that was playing shows the new cue as it plays (its look is what's on stage); one that
  // wasn't takes just this cue's own values: nothing changes on stage either way
  app.engine.jumpTo(list.id, at, 0, 'safe', !st.running);
  app.parkedBy = st.running || at === 0 ? null : list.id;
  app.recordedOn = list.id;
  app.cueSel = [cue.id];                    // its settings are the ones on the right now
  return true;
}

// A name from what's in a cue: the presets it uses most, the effects it runs, the machines it
// fires ("Warm white + Rainbow + Flames"), or "Off" for a blackout. Empty when there's nothing to say.
// The new look built off stage goes in as a cue of its own: where Record would put it (after the one
// on stage in a play that runs, else at the end), named from what's in it. Nothing changes on stage:
// nothing is fired, the stage's programmer stays as it was. Program is back on the stage then, with
// the new card picked (fire it from there, or from Live).
export function recordFresh(app: App, name?: string): boolean {
  const u = app.unseen;
  if (!u?.fresh) return false;
  app.swapUnseen(true);
  const ids = Object.keys(app.programmer), byHand = u.engine.liveEffects();
  if (!ids.length && !byHand.length) return false;
  app.checkpoint();
  const list = app.show.cueLists.find((l) => l.id === u.list) ?? app.list ?? app.newList('Main');
  const values = recordValues(app, ids, byHand, u.engine, false, list);
  const named = suggestName(app, Object.fromEntries(ids.map((id) => [id, values[id]])), byHand);
  const fx = u.engine.takeLiveEffects(byHand);
  const st = app.engine.status(list.id);
  const at = isPlay(list) && st.running && st.index >= 0 && st.index < list.cues.length - 1 ? st.index + 1 : list.cues.length;
  const cue: Cue = { id: newId('c'), name: '', values, fade: 2, advance: { mode: 'manual' } };
  if (fx.length) cue.effects = fx;
  numbersFor(list, at, [cue]);
  list.cues.splice(at, 0, cue);
  cue.name = name || named || `Cue ${cueNumber(list, at)}`;
  for (const pg of app.show.pages) {
    const last = pg.widgets.reduce((k, w, i) => (w.type === 'cue' && w.list === list.id ? i : k), -1);
    if (last >= 0) pg.widgets.splice(last + 1, 0, { id: newId('w'), type: 'cue', list: list.id, cue: cue.id });
  }
  app.programmer = {};
  app.leaveUnseen();
  app.recUndo = null;
  app.recordedAside = false;
  app.recordedUnseen = cue.id;
  app.currentList = list.id;
  app.cueSel = [cue.id];
  app.markDirty(30);
  return true;
}

export function suggestName(app: App, values: Record<string, Values>, effects: string[] = []): string {
  const count = new Map<string, number>();
  let lit = 0, off = 0;
  for (const v of Object.values(values)) {
    for (const ref of refsIn(v)) count.set(ref, (count.get(ref) ?? 0) + 1);
    // (a light lit only by some of its cells is lit)
    const cellLit = Object.values(v.cells ?? {}).some((c) => typeof c.intensity === 'number' && c.intensity > 0);
    if (typeof v.intensity === 'number' || cellLit) { if ((typeof v.intensity === 'number' && v.intensity > 0) || cellLit) lit++; else off++; }
  }
  // Fog or Haze, by the machines that make it (a fog machine on next to a hazer switched off is fog)
  const making = Object.entries(values).filter(([, v]) => [v.fog, v.haze].some((x) => typeof x === 'number' && x > 0)).map(([id]) => id);
  const hazer = (id: string) => !!app.modeOf(id)?.channels.some((c) => c.attr === 'haze') && !app.modeOf(id)?.channels.some((c) => c.attr === 'fog');
  const smoke = !making.length ? '' : making.every(hazer) ? 'Haze' : 'Fog';
  const parts = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id]) => app.show.presets.find((p) => p.id === id)?.name).filter(Boolean) as string[];
  const fxNames = effects.map((id) => app.show.effects.find((x) => x.id === id)?.name).filter((n): n is string => !!n);
  const nPreset = parts.length;
  // Lights set by hand while effects run: the lights first ("Fresnels 60 % + Spots: circles"), not
  // just the effect that happened to be running (a Fresnel look named "Spots: circles")
  if (!parts.length && fxNames.length) {
    const litIds = Object.entries(values).filter(([, v]) => typeof v.intensity === 'number' && v.intensity > 0).map(([id]) => id);
    if (litIds.length) {
      const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
      const who = app.show.groups.find((g) => same(g.fixtures, litIds))?.name
        ?? (litIds.length === 1 ? app.show.fixtures.find((f) => f.id === litIds[0])?.name : undefined) ?? `${litIds.length} lights`;
      const pcts = new Set(litIds.map((id) => Math.round((values[id].intensity as number) * 100)));
      const pct = pcts.size === 1 ? [...pcts][0] : undefined;
      parts.push(pct !== undefined && pct < 100 ? `${who} ${pct} %` : who);
    }
  }
  parts.push(...fxNames.slice(0, 2));
  if (fxNames.length > 2) parts.push(`${fxNames.length - 2} more`);
  // the machines it fires, by name (a cue with flames in it says so, whatever else it does)
  const MACHINE_NAME = { flame: 'Flames', sparks: 'Sparks', co2: 'CO2', confetti: 'Confetti', bubbles: 'Bubbles' } as const;
  for (const [k, name] of Object.entries(MACHINE_NAME)) if (Object.values(values).some((v) => typeof v[k as keyof Values] === 'number' && (v[k as keyof Values] as number) > 0)) parts.push(name);
  if (!parts.length && smoke && !lit) return smoke;            // a haze cue is "Haze", not "Off"
  // (everything dark: "Off", not the position still in the programmer; a blackout cue read "Fan out" like cue 1)
  if (off && !lit && !smoke && !fxNames.length && parts.length === nPreset) return 'Off';
  if (!parts.length && off && !lit) return 'Off';
  return parts.join(' + ');
}

// A part cue (R30-7): two times in one cue ("the side light 3 s slower"). The selected lights the cue
// sets move into a new cue right after it with its own fade and delay; the cue goes on to it at once
// (wait 0), so one GO runs both, side by side, and the part takes the cue's own advance (a GO, a
// follow) after it. Nothing changes on stage: a cue on stage keeps its look until the next GO.
export function makePart(app: App, listId: string, cueId: string, fade: number, delay = 0): EditResult {
  const l = app.show.cueLists.find((x) => x.id === listId), i = l ? l.cues.findIndex((c) => c.id === cueId) : -1, c = l?.cues[i];
  if (!l || !c) return { ok: false, said: 'Pick the cue first' };
  const sets = Object.keys(c.values), fids = app.selected.filter((f) => sets.includes(f));
  if (!fids.length) return { ok: false, said: `Select the lights for the part first: lights "${c.name}" sets (${sets.length})` };
  if (fids.length === sets.length && !c.effects?.length) return { ok: false, said: `That's every light in "${c.name}": select only the ones for the part` };
  app.checkpoint();
  const st = app.engine.status(l.id);
  if (st.running && !st.releasing && st.cue === c.id) app.engine.keepLook(l.id, fids);
  const part: Cue = { id: newId('c'), name: `${c.name} (part)`, values: Object.fromEntries(fids.map((f) => [f, c.values[f]])), fade: Math.max(0, fade), advance: c.advance };
  if (delay > 0) part.delay = delay;
  for (const f of fids) delete c.values[f];
  c.advance = { mode: 'wait', time: 0 };
  numbersFor(l, i + 1, [part]);
  l.cues.splice(i + 1, 0, part);
  app.cueSel = [part.id];
  app.thread.showChanged();
  app.markDirty(0);
  app.engine.refresh(l.id);
  const k = fids.length, n = cueNumber(l, i + 1);
  return { ok: true, undo: true, list: l.id, cue: part.id, said: `Part cue ${n} made: ${k === 1 ? '1 light' : `${k} lights`} with a ${part.fade} s fade${delay > 0 ? ` after ${delay} s` : ''}, started by "${c.name}" (it goes on at once)` };
}

// A look taken from the stage, with its preset links (model/values.ts keepLinks): from `first`,
// then the cues played so far in every list that runs, the newest start first.
export function relink(app: App, fid: string, v: Values, first: Values[] = []): Values {
  const from = [...first], runs = app.show.cueLists.map((l) => ({ l, st: app.engine.status(l.id) })).filter((x) => x.st.running && !x.st.releasing).sort((a, b) => b.st.stamp - a.st.stamp);
  for (const { l, st } of runs) for (let i = Math.min(st.index, l.cues.length - 1); i >= 0; i--) { const c = l.cues[i].values[fid]; if (c) from.push(c); }
  if (!from.length) return v;
  const presets = new Map(app.show.presets.map((p) => [p.id, p]));
  return keepLinks(v, from, (x) => resolveValues(x, fid, presets));
}

// Re-record a cue: the programmer's fixtures, with their current look, replace what the cue had
// for them. Everything else in the cue stays.
// `listId`: the cue's list (default: the one open in Program)
// `opt.cueOnly`: the cues after it look as they did (what it changed doesn't track on, R22-5)
export function updateCue(app: App, id: string, listId = app.currentList, opt: { cueOnly?: boolean } = {}): boolean {
  if (app.unseen?.fresh && app.unseen.shown) return false;     // (a new look off stage goes in as its own cue: Save)
  // (the programmer is an off-stage edit's: it goes into that cue only, R30-1)
  if (app.unseen?.shown && (app.unseen.cue !== id || app.unseen.list !== listId)) return false;
  const list = app.show.cueLists.find((l) => l.id === listId), c = list?.cues.find((x) => x.id === id);
  const ids = Object.keys(app.programmer);
  const fx = handEffects(app);
  app.trackNote = null;
  // The cue's effects stopped by hand while it's on stage go out of it (R55-7): a copy started and
  // the original stopped, Update kept both, and two circles fought over the heads.
  const eng = app.panelEngine, st = list ? eng.status(list.id) : undefined;
  const stopped = c && st?.running && st.cue === c.id ? eng.mutedCueEffects().filter((e) => c.effects?.includes(e) && !fx.includes(e)) : [];
  app.fxTakenOut = [];
  if (!list || !c || (!ids.length && !fx.length && !stopped.length)) return false;
  // (how far it tracks: the cue as it was, the others are the same objects before and after)
  const before = trackFrom(app, list, c.id, ids);
  // (as Record does, R21-10: nothing changed since the last save, the show is lastSnap already, no
  // need to turn it into text to find that out. U made the show into text three times on a 150 cue
  // play, two long tasks, R22-11)
  if (app.savePending || app.saveDue || app.holdUndo) app.checkpoint();
  else app.thread.showChanged();
  const look = lookToRecord(app, app.panelEngine);
  for (const fid of ids) {
    const s = look(fid);
    if (!s) continue;
    // the cue's own fog and haze stay unless the programmer sets them (the look never has them)
    const old = c.values[fid] ?? {}, foggy = Object.fromEntries((['fog', 'haze'] as const).filter((k) => old[k] !== undefined).map((k) => [k, old[k]]));
    // (only changes: the programmer's values merged into what the cue had, the rest of it stays)
    const nv = recordsChanges(app, list) ? withProgrammer(JSON.parse(JSON.stringify(old)), app.programmer[fid]) : withProgrammer({ ...stripResolved(s, app.caps(fid)), ...foggy }, app.programmer[fid]);
    keepUnknown(nv, old);                          // (what a newer app put there stays, R43-6)
    relink(app, fid, nv, [old]);
    trimCells(nv, app.caps(fid).cells);
    c.values[fid] = rawCells(nv);                  // (its cells outside the proxies, see rawCells)
  }
  if (stopped.length) {
    c.effects = (c.effects ?? []).filter((e) => !stopped.includes(e));
    if (!c.effects.length) delete c.effects;
    app.fxTakenOut = stopped;
  }
  if (fx.length) { c.effects = [...new Set([...(c.effects ?? []), ...app.panelEngine.takeLiveEffects(fx)])]; app.liveFx = app.panelEngine.liveEffects(); }
  if (before) noteReach(app, list, 'update', before, [c.id], ids, !!opt.cueOnly, false);
  app.programmer = {};
  if (!app.unseen?.shown) app.engine.programmer = {};
  // (saved now, made into text once: the thread gets that very text, so the refresh after it
  // doesn't make it again)
  app.thread.showChanged();
  if (app.holdUndo) app.markDirty(30); else app.checkpoint(true);
  stampNote(app);
  // (an update on stage: lights an earlier off-stage save kept as they were show what the cue has now,
  // which is what the programmer just showed)
  if (!app.unseen?.shown && app.engine.keptLook(list.id).length) app.engine.letKeptGo(list.id, ids);
  app.engine.refresh();                     // if it's on stage, it shows the update right away
  return true;
}

// What Record and Update keep for this list: only the changes, or each touched light's whole look.
// The list's own choice; a list without one goes by the show's (settings.recordChanges, the old
// way: off unless set, so a show that was saved records as it did).
export function stampNote(app: App) { if (app.trackNote) app.trackNote.rev = app.rev; }

export function recordsChanges(app: App, list?: CueList): boolean { return list?.record ? list.record === 'changes' : !!app.show.settings.recordChanges; }

export function setRecordChanges(app: App, list: CueList, on: boolean) {
  app.checkpoint();
  list.record = on ? 'changes' : 'looks';
  app.markDirty(0);
}

// The play's cues as they are now, for reach() after an edit; `changing`: the one cue whose values
// the edit writes into (a copy of those, the rest are kept as they are). Not a play: nothing tracks.
export function trackFrom(app: App, list: CueList, changing?: string, fids?: string[]): Pick<Cue, 'id' | 'values'>[] | null {
  if (!isPlay(list)) return null;
  return list.cues.map((c) => (c.id === changing ? { id: c.id, values: JSON.parse(JSON.stringify(fids ? Object.fromEntries(fids.filter((f) => c.values[f]).map((f) => [f, c.values[f]])) : c.values)) } : { id: c.id, values: c.values }));
}

// After an edit: how far it reached. `cueOnly`: put the other cues back at once (the command line's
// "cue only"). Otherwise kept for the toast, which offers it. `save`: settle the undo step now (the
// edit's own checkpoint comes later).
export function noteReach(app: App, list: CueList, kind: NonNullable<typeof app.trackNote>['kind'], before: Pick<Cue, 'id' | 'values'>[], skip: string[], fids: string[] | null, cueOnly: boolean, save = true) {
  const r = reach(before, list.cues, new Set(skip), fids ? new Set(fids) : null, cueOnly);
  app.trackNote = null;
  if (cueOnly || !r.changed.length) return;
  app.trackNote = { list: list.id, kind, changed: r.changed, before, skip, fids, rev: -1, ...(r.block ? { block: r.block } : {}) };
  if (save) { app.checkpoint(); stampNote(app); }
}

// (the command line's copy, move and delete go through this too)
export function noteTracked(app: App, list: CueList, kind: NonNullable<typeof app.trackNote>['kind'], before: Pick<Cue, 'id' | 'values'>[], skip: string[], fids: string[] | null, cueOnly: boolean) {
  noteReach(app, list, kind, before, skip, fids, cueOnly);
  if (cueOnly) app.engine.refresh(list.id);
}

// What the last edit did to the cues after it, in words ("Tracks on into cues 13 to 17"); empty when nothing.
export function trackSaid(app: App): string {
  const n = app.trackNote, l = n && app.show.cueLists.find((x) => x.id === n.list);
  if (!n || !l) return '';
  const at = n.changed.map((id) => l.cues.findIndex((c) => c.id === id)).filter((i) => i >= 0).sort((a, b) => a - b);
  if (!at.length) return '';
  const what = cuesSaid(at.map((i) => cueNumber(l, i)), at, at.map((i) => l.cues[i].name)), one = at.length === 1, cap = what[0].toUpperCase() + what.slice(1);
  // (and where a block stopped it, R36-3)
  const bk = n.block ? l.cues.findIndex((c) => c.id === n.block) : -1, stop = bk >= 0 ? `, up to the block at cue ${cueNumber(l, bk)}` : '';
  if (n.kind === 'delete') return `${cap} ${one ? 'changes' : 'change'}: ${one ? 'it loses' : 'they lose'} what the deleted cue tracked into ${one ? 'it' : 'them'}${stop}`;
  if (n.kind === 'move') return `${cap} ${one ? 'looks' : 'look'} different now${stop}`;
  return `It tracks on into ${what}${stop}`;
}

// "Cue only" after the fact: the cues the last edit changed look as they did before it (its values
// written into the first of them, as a desk's cue only). One step to undo. How many values; 0:
// nothing to do, or something else changed since (then nothing is done).
export function cueOnly(app: App): number {
  const n = app.trackNote, l = n && app.show.cueLists.find((x) => x.id === n.list);
  if (!n || !l) return 0;
  app.checkpoint();
  if (app.rev !== n.rev) { app.trackNote = null; return 0; }
  const r = reach(n.before, l.cues, new Set(n.skip), n.fids ? new Set(n.fids) : null, true);
  app.trackNote = null;
  if (!r.pinned) return 0;
  app.thread.showChanged();
  app.checkpoint(true);
  app.engine.refresh(l.id);
  return r.pinned;
}

// Keep what's on stage now as a new look (R45-3, Live's K and its Keep button): every light as it
// is (where a fade is going, as Record takes it), the effects running with it (the playing looks'
// own and the ones switched on by hand, never one that fires a machine), the colours and positions
// tapped over it. It goes at the end of the list Live's looks play (a list "Looks" when there's
// none), named after what made it. Nothing on stage changes: no GO, no jump, the programmer stays.
// One Undo. null: nothing to keep (no lights), or Live plays a play (its cues are recorded in Program).
export function keepStage(app: App): { cue: Cue; list: CueList } | null {
  const show = app.show, live = app.liveList;
  if (live && isPlay(live)) return null;
  const ids = show.fixtures.filter((f) => !app.caps(f.id).fog && !app.isMachineFx(f.id)).map((f) => f.id);
  if (!ids.length) return null;
  app.checkpoint();
  const look = lookToRecord(app, app.engine), values: Record<string, Values> = {};
  for (const id of ids) {
    const s = look(id);
    if (!s) continue;
    values[id] = stripResolved(s, app.caps(id));
    relink(app, id, values[id]);
    trimCells(values[id], app.caps(id).cells);
    rawCells(values[id]);
  }
  // what's playing now, and the effects with it
  const on = show.cueLists.filter((l) => app.engine.isOn(l.id)).map((l) => ({ l, c: l.cues.find((c) => c.id === app.engine.status(l.id).cue) })).filter((x) => !!x.c);
  const cueFx = new Set(on.flatMap((x) => x.c!.effects ?? [])), muted = new Set(app.engine.mutedCueEffects()), held = new Set(app.engine.heldEffects());
  const machine = (eid: string) => { const e = show.effects.find((x) => x.id === eid); return !e || (e.group ? show.groups.find((g) => g.id === e.group)?.fixtures ?? [] : e.fixtures ?? []).some((f) => app.isMachineFx(f)); };
  const fx = [...new Set([...[...cueFx].filter((e) => !muted.has(e)), ...app.engine.liveEffects()])].filter((e) => !machine(e) && !held.has(e));
  const list = live ?? app.newList('Looks');
  const extra = fx.filter((e) => !cueFx.has(e)).map((e) => show.effects.find((x) => x.id === e)?.name).filter(Boolean) as string[];
  let name = [...on.filter((x) => x.l.id === list.id || on.length === 1).map((x) => x.c!.name), ...extra].join(' + ') || suggestName(app, values, fx) || 'Kept look';
  if (name.length > 60) name = name.slice(0, 57) + '…';
  const taken = new Set(list.cues.map((c) => c.name));
  for (let n = 2, base = name; taken.has(name); n++) name = `${base} ${n}`;
  const cue: Cue = { id: newId('c'), name, values, fade: 2, advance: { mode: 'manual' } };
  if (fx.length) cue.effects = fx;
  numbersFor(list, list.cues.length, [cue]);
  list.cues.push(cue);
  // (a page of your own with this list's looks gets a button for it too; the made-up one follows by itself)
  for (const pg of show.pages) {
    const last = pg.widgets.reduce((at, w, i) => (w.type === 'cue' && w.list === list.id ? i : at), -1);
    if (last >= 0) pg.widgets.splice(last + 1, 0, { id: newId('w'), type: 'cue', list: list.id, cue: cue.id });
  }
  app.markDirty(0);
  app.checkpoint();
  return { cue, list };
}
