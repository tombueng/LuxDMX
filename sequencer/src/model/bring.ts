// Bringing things from another show into this one: cues pasted from another show (R43-5) and
// "Bring in from another show" (R43-10: lists, effects, Live pages, with the presets and groups they
// need). Lights are found by what they are, never by their name alone: the same light (its id, the
// shows are copies of one another), then the same address with the same type, then the name, the
// nth "Wash" there to the nth "Wash" here. A light found nowhere, or a preset that can't come along,
// is said; nothing plays another show's look on the wrong light or with another preset's colour.
// Plain functions over the shows' data (app.svelte.ts and ui/MergeFrom.svelte use them).
import type { Cue, CueAction, CueList, Effect, Fixture, Group, Page, Preset, Show, Values, Widget } from './types';
import type { Timeline, TimelineItem } from './timeline';
import { newId } from '../app/ids';

// what a light is, as a clip carries it (the light itself may not come along)
export interface LightOf { id: string; name: string; num?: number; universe: number; address: number; typeId: string }
export const lightOf = (f: Fixture): LightOf => ({ id: f.id, name: f.name, ...(f.num !== undefined ? { num: f.num } : {}), universe: f.universe, address: f.address, typeId: f.typeId });

export type FoundBy = 'id' | 'address' | 'name';
export interface LightMatch { map: Map<string, string>; by: Map<string, FoundBy>; lost: LightOf[] }

// Each light there to one light here (never two to one), in this order: the same id and type (a
// copy of the same show), the same universe and address and type, then by name in order.
export function matchLights(from: LightOf[], here: LightOf[]): LightMatch {
  const map = new Map<string, string>(), by = new Map<string, FoundBy>(), used = new Set<string>();
  const take = (a: LightOf, b: LightOf, how: FoundBy) => { map.set(a.id, b.id); by.set(a.id, how); used.add(b.id); };
  const hereById = new Map(here.map((h) => [h.id, h]));
  for (const a of from) { const b = hereById.get(a.id); if (b && b.typeId === a.typeId && !used.has(b.id)) take(a, b, 'id'); }
  const at = (l: LightOf) => `${l.universe}.${l.address}.${l.typeId}`;
  const hereAt = new Map<string, LightOf>();
  for (const h of here) if (!hereAt.has(at(h))) hereAt.set(at(h), h);
  for (const a of from) { if (map.has(a.id)) continue; const b = hereAt.get(at(a)); if (b && !used.has(b.id)) take(a, b, 'address'); }
  // (by name: the nth of that name there to the nth not yet taken here, in patch order)
  const left = new Map<string, LightOf[]>();
  for (const h of here) if (!used.has(h.id)) left.set(h.name, [...(left.get(h.name) ?? []), h]);
  for (const a of from) {
    if (map.has(a.id)) continue;
    const b = left.get(a.name)?.shift();
    if (b) take(a, b, 'name');
  }
  return { map, by, lost: from.filter((a) => !map.has(a.id)) };
}

// A light's values with its preset references put through `ref` (an id here, or undefined: that
// value is left out, said by the caller); cells too. A copy.
export function remapRefs(v: Values, ref: (id: string) => string | undefined, dropped?: Set<string>): Values {
  const of = (o: Record<string, unknown>) => {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) {
      const p = x && typeof x === 'object' && typeof (x as { preset?: unknown }).preset === 'string' ? (x as { preset: string }).preset : undefined;
      if (p === undefined) { out[k] = k === 'cells' ? x : JSON.parse(JSON.stringify(x)); continue; }
      const to = ref(p);
      if (to) out[k] = { ...(x as object), preset: to }; else dropped?.add(p);
    }
    return out;
  };
  const top = of(v as Record<string, unknown>) as Values;
  if (v.cells) top.cells = Object.fromEntries(Object.entries(v.cells).map(([k, c]) => [k, of(c as Record<string, unknown>)])) as Values['cells'];
  return top;
}

// The presets that values refer to (their cells' too)
export function presetRefs(values: Iterable<Values>): Set<string> {
  const out = new Set<string>();
  const of = (o: object) => { for (const x of Object.values(o)) { const p = x && typeof x === 'object' && (x as { preset?: unknown }).preset; if (typeof p === 'string') out.add(p); } };
  for (const v of values) { of(v); for (const c of Object.values(v.cells ?? {})) of(c); }
  return out;
}

// A name not taken here: "Band red", else "Band red (Band show)", else with a number after it
export function freeName(name: string, taken: Set<string>, from = ''): string {
  if (!taken.has(name)) return name;
  const tagged = from ? `${name} (${from})` : name;
  if (!taken.has(tagged)) return tagged;
  for (let k = 2; ; k++) if (!taken.has(`${tagged} ${k}`)) return `${tagged} ${k}`;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const perFixtureVia = (p: Preset, lights: Map<string, string>) => p.perFixture ? Object.fromEntries(Object.entries(p.perFixture).flatMap(([f, v]) => { const t = lights.get(f); return t ? [[t, JSON.parse(JSON.stringify(v))]] : []; })) : undefined;

export interface PresetPlan {
  map: Map<string, string>;          // their id -> the id here
  add: Preset[];                     // presets that come in (with ids of their own here)
  reused: string[];                  // names of presets here that are the same: those are used
  renamed: { from: string; to: string }[];   // came in under another name (theirs was taken)
  missing: string[];                 // referred to, but not with the clip or the show: values left out
}
// The presets `ids` (theirs) brought over: one here with the same name, kind and values is used;
// one of theirs that isn't here comes in (renamed when the name is taken here, its own values per
// light following the lights here); one they don't have either is missing.
export function planPresets(ids: Iterable<string>, theirs: Preset[], here: Preset[], lights: Map<string, string>, fromName = ''): PresetPlan {
  const plan: PresetPlan = { map: new Map(), add: [], reused: [], renamed: [], missing: [] };
  const names = new Set(here.map((p) => p.name)), hereIds = new Set(here.map((p) => p.id));
  for (const id of ids) {
    if (plan.map.has(id)) continue;
    const p = theirs.find((x) => x.id === id);
    if (!p) { plan.missing.push(id); continue; }
    const per = perFixtureVia(p, lights);
    const twin = here.find((h) => h.kind === p.kind && h.name === p.name && same(h.values, p.values) && same(h.perFixture && Object.keys(h.perFixture).length ? h.perFixture : undefined, per && Object.keys(per).length ? per : undefined));
    if (twin) { plan.map.set(id, twin.id); plan.reused.push(twin.name); continue; }
    const name = freeName(p.name, names, fromName);
    names.add(name);
    const copy: Preset = { ...JSON.parse(JSON.stringify(p)), id: hereIds.has(p.id) || plan.add.some((x) => x.id === p.id) ? newId('p') : p.id, name };
    if (per && Object.keys(per).length) copy.perFixture = per; else delete copy.perFixture;
    delete copy.auto;
    if (name !== p.name) plan.renamed.push({ from: p.name, to: name });
    plan.add.push(copy);
    plan.map.set(id, copy.id);
  }
  return plan;
}

// Values by light there -> by light here, preset references through `presets`. What can't come:
// the lights not here (their ids), the presets that couldn't be brought (their ids).
export function valuesHere(values: Record<string, Values>, lights: Map<string, string>, presets: Map<string, string>, lostLights?: Set<string>, lostPresets?: Set<string>): Record<string, Values> {
  const out: Record<string, Values> = {};
  for (const [id, v] of Object.entries(values)) {
    const t = lights.get(id);
    if (!t) { lostLights?.add(id); continue; }
    out[t] = remapRefs(v, (p) => presets.get(p), lostPresets);
  }
  return out;
}

// ---- bringing lists, effects and pages over from another show (R43-10)

// songs (R63-4): their set's songs by place (before, the one up, after; songsOf); onlyNew: a cue the
// same as one here (its id in the list here of that id or name, the same values) stays out; solo:
// the lists that come let the others go as they start (CueList.solo)
export interface MergePick { lists: string[]; effects: string[]; pages: string[]; songs?: number[]; onlyNew?: boolean; solo?: boolean }
// a show's songs in set order: the ones before, the one that's up, the ones after
export const songsOf = (s: Show): Timeline[] => [...(s.setlist?.before ?? []), ...(s.timeline ? [s.timeline] : []), ...(s.setlist?.after ?? [])];
export const songName = (t: Timeline, k: number) => t.name || t.audio?.name?.replace(/\.[a-z0-9]+$/i, '') || (t.demo ? 'The demo beat' : `Song ${k + 1}`);
// the show is a copy of that one (a class's template and a group's file): the same show id, or lists with the same ids
export const sameRoots = (a: Show, b: Show) => (!!a.meta.id && a.meta.id === b.meta.id) || a.cueLists.some((l) => b.cueLists.some((m) => m.id === l.id));
export interface MergePlan {
  from: string;                                        // the other show's name
  lights: LightMatch;
  presets: PresetPlan;
  groups: { add: Group[]; reused: string[]; renamed: { from: string; to: string }[]; map: Map<string, string> };
  effects: { add: Effect[]; renamed: { from: string; to: string }[]; map: Map<string, string>; empty: string[]; reused: string[] };
  lists: { add: CueList[]; renamed: { from: string; to: string }[]; map: Map<string, string>; same: number; none: string[] };
  songs: { add: Timeline[]; names: string[] };
  pages: { add: Page[]; renamed: { from: string; to: string }[]; dropped: number };
  // what doesn't come: values for lights not here (how many lights), actions to lists not brought
  lostLights: LightOf[];
  lostPresets: string[];
  droppedActions: number;
}

// What comes over for `pick` (their ids): the lists with the effects their cues start, the pages
// with what their buttons play, and every preset and group those need. Nothing here is touched:
// mergeInto puts the plan in.
export function planMerge(theirs: Show, here: Show, pick: MergePick): MergePlan {
  const from = theirs.meta.name || 'the other show';
  const lights = matchLights(theirs.fixtures.map(lightOf), here.fixtures.map(lightOf));
  const listIds = new Set(pick.lists), fxIds = new Set(pick.effects), pageIds = new Set(pick.pages);
  const pages = theirs.pages.filter((p) => pageIds.has(p.id));
  // (what the picked pages play comes with them)
  for (const p of pages) for (const w of p.widgets) {
    if ((w.type === 'list' || w.type === 'cue') && theirs.cueLists.some((l) => l.id === w.list)) listIds.add(w.list);
    if (w.type === 'effect' && theirs.effects.some((e) => e.id === w.effect)) fxIds.add(w.effect);
    if (w.type === 'fader' && w.target === 'list' && w.ref && theirs.cueLists.some((l) => l.id === w.ref)) listIds.add(w.ref);
    if (w.type === 'fader' && w.target === 'effect' && w.ref && theirs.effects.some((e) => e.id === w.ref)) fxIds.add(w.ref);
  }
  // (what the picked songs play comes with them: the lists their cues are on, their effects, the groups their hands move)
  const theirSongs = songsOf(theirs), songs = (pick.songs ?? []).flatMap((k) => (theirSongs[k] ? [{ t: theirSongs[k], k }] : []));
  const songGroups = new Set<string>();
  for (const { t } of songs) for (const it of t.items) {
    const lane = it.lane.startsWith('list:') ? it.lane.slice(5) : '';
    if (lane && theirs.cueLists.some((l) => l.id === lane)) listIds.add(lane);
    const a = it.do as { do: string; list?: string; effect?: string; fader?: string; group?: string };
    if (a.list && theirs.cueLists.some((l) => l.id === a.list)) listIds.add(a.list);
    if (a.do === 'effect' && a.effect && theirs.effects.some((e) => e.id === a.effect)) fxIds.add(a.effect);
    if (a.do === 'fader' && a.fader?.startsWith('group:')) songGroups.add(a.fader.slice(6));
    if (a.do === 'flash' && a.group) songGroups.add(a.group);
  }
  const lists = theirs.cueLists.filter((l) => listIds.has(l.id));
  for (const l of lists) for (const c of l.cues) for (const e of c.effects ?? []) if (theirs.effects.some((x) => x.id === e)) fxIds.add(e);
  const effects = theirs.effects.filter((e) => fxIds.has(e.id));
  // groups: the effects' and the pages' flash and preset buttons'
  const groupIds = new Set<string>();
  for (const e of effects) if (e.group) groupIds.add(e.group);
  for (const g of songGroups) if (theirs.groups.some((x) => x.id === g)) groupIds.add(g);
  for (const p of pages) for (const w of p.widgets) {
    if (w.type === 'group') groupIds.add(w.group);
    if (w.type === 'preset' && w.group) groupIds.add(w.group);
    if (w.type === 'fader' && w.target === 'group' && w.ref) groupIds.add(w.ref);
  }
  const hereGroupNames = new Set(here.groups.map((g) => g.name)), groupMap = new Map<string, string>(), gAdd: Group[] = [], gReused: string[] = [], gRenamed: { from: string; to: string }[] = [];
  const hereGroupIds = new Set(here.groups.map((g) => g.id));
  for (const g of theirs.groups.filter((x) => groupIds.has(x.id))) {
    const fixtures = g.fixtures.flatMap((f) => { const t = lights.map.get(f); return t ? [t] : []; });
    const twin = here.groups.find((h) => h.name === g.name && same(h.fixtures, fixtures) && same(h.cells, g.cells));
    if (twin) { groupMap.set(g.id, twin.id); gReused.push(twin.name); continue; }
    const name = freeName(g.name, hereGroupNames, from);
    hereGroupNames.add(name);
    const copy: Group = { ...JSON.parse(JSON.stringify(g)), id: hereGroupIds.has(g.id) ? newId('g') : g.id, name, fixtures };
    delete copy.auto; delete copy.num;
    if (copy.surface) copy.surface = { at: Object.fromEntries(Object.entries(copy.surface.at).flatMap(([f, at]) => { const t = lights.map.get(f); return t ? [[t, at]] : []; })) };
    if (name !== g.name) gRenamed.push({ from: g.name, to: name });
    gAdd.push(copy); groupMap.set(g.id, copy.id);
  }
  // presets: every one a cue, an effect's or a page's button refers to
  const refs = presetRefs(lists.flatMap((l) => l.cues.flatMap((c) => Object.values(c.values))));
  for (const p of pages) for (const w of p.widgets) if (w.type === 'preset') refs.add(w.preset);
  const presets = planPresets(refs, theirs.presets, here.presets, lights.map, from);
  // effects, with their lights here
  const hereFxNames = new Set(here.effects.map((e) => e.name)), hereFxIds = new Set(here.effects.map((e) => e.id)), fxMap = new Map<string, string>(), fxAdd: Effect[] = [], fxRenamed: { from: string; to: string }[] = [], empty: string[] = [], fxReused: string[] = [];
  // (an effect the same as one here, its name and all it does on the same lights, is that one: the
  // template's own effects came once per group, renamed, R63-4)
  const fxKey = (e: Effect) => { const { id: _i, name: _n, ...rest } = e; return JSON.stringify(rest); };
  for (const e of effects) {
    const mapped: Effect = { ...JSON.parse(JSON.stringify(e)) };
    if (e.group) { const g = groupMap.get(e.group); if (g) mapped.group = g; else delete mapped.group; }
    if (e.fixtures) mapped.fixtures = e.fixtures.flatMap((f) => { const t = lights.map.get(f); return t ? [t] : []; });
    const twin = here.effects.find((h) => h.name === e.name && fxKey(h) === fxKey(mapped));
    if (twin) { fxMap.set(e.id, twin.id); fxReused.push(twin.name); continue; }
    const name = freeName(e.name, hereFxNames, from);
    hereFxNames.add(name);
    const copy: Effect = { ...JSON.parse(JSON.stringify(e)), id: hereFxIds.has(e.id) ? newId('e') : e.id, name };
    if (e.group) { const g = groupMap.get(e.group); if (g) copy.group = g; else delete copy.group; }
    if (e.fixtures) copy.fixtures = e.fixtures.flatMap((f) => { const t = lights.map.get(f); return t ? [t] : []; });
    if (!copy.group && !copy.fixtures?.length) empty.push(name);
    if (name !== e.name) fxRenamed.push({ from: e.name, to: name });
    fxAdd.push(copy); fxMap.set(e.id, copy.id);
  }
  // lists and their cues, with ids of their own here
  const hereListNames = new Set(here.cueLists.map((l) => l.name)), hereListIds = new Set(here.cueLists.map((l) => l.id)), listMap = new Map<string, string>(), lAdd: CueList[] = [], lRenamed: { from: string; to: string }[] = [];
  const cueMap = new Map<string, string>();
  // (a cue that's the same as one here stays out, pick.onlyNew: the list here of that id, else that
  // name, has a cue of its id with the same values; a song's or an action's way to it goes to that one)
  const lostLightIds = new Set<string>(), lostPresets = new Set<string>();
  const cueKey = (c: Cue) => { const { id: _i, ...rest } = c; return JSON.stringify(rest); };
  const sameAs = new Map<string, { list: string; cue: string }>();
  let sameCues = 0;
  const noneNew: string[] = [];
  const keep = lists.filter((l) => {
    if (!pick.onlyNew) return true;
    const mine = here.cueLists.find((m) => m.id === l.id) ?? here.cueLists.find((m) => m.name === l.name);
    if (!mine) return true;
    for (const c of l.cues) {
      const h = mine.cues.find((x) => x.id === c.id);
      if (h && cueKey(h) === cueKey({ ...c, values: valuesHere(c.values, lights.map, presets.map) })) { sameAs.set(c.id, { list: mine.id, cue: h.id }); sameCues++; }
    }
    if (l.cues.every((c) => sameAs.has(c.id))) { noneNew.push(l.name); listMap.set(l.id, mine.id); return false; }
    return true;
  });
  for (const l of keep) {
    listMap.set(l.id, hereListIds.has(l.id) ? newId('l') : l.id);
    for (const c of l.cues) if (!sameAs.has(c.id)) cueMap.set(c.id, newId('c'));
  }
  // (where a cue of theirs is here: the new cue, else the same one here)
  const cueTo = (list: string, cue: string): { list: string; cue: string } | undefined => {
    const s = sameAs.get(cue);
    if (s) return s;
    const l = listMap.get(list), k = cueMap.get(cue);
    return l && k ? { list: l, cue: k } : undefined;
  };
  let droppedActions = 0;
  for (const l of keep) {
    const name = freeName(l.name, hereListNames, from);
    hereListNames.add(name);
    const cues: Cue[] = l.cues.filter((c) => !sameAs.has(c.id)).map((c) => {
      const cue: Cue = { ...JSON.parse(JSON.stringify(c)), id: cueMap.get(c.id)!, values: valuesHere(c.values, lights.map, presets.map, lostLightIds, lostPresets) };
      if (c.effects) { cue.effects = c.effects.flatMap((e) => { const t = fxMap.get(e); return t ? [t] : []; }); if (!cue.effects.length) delete cue.effects; }
      if (c.actions) {
        const n = c.actions.length;
        cue.actions = c.actions.flatMap((a): CueAction[] => {
          if (!('list' in a)) return [a];
          const to = listMap.get(a.list);
          if (!to) return [];
          if (a.do === 'goto') { const k = cueTo(a.list, a.cue); return k ? [{ ...a, list: k.list, cue: k.cue }] : []; }
          return [{ ...a, list: to }];
        });
        droppedActions += n - cue.actions.length;
        if (!cue.actions.length) delete cue.actions;
      }
      // (pyro shots go by the node's light: one not here can't fire)
      if (c.pyro) { cue.pyro = c.pyro.flatMap((p) => { const t = lights.map.get(p.fixture); return t ? [{ ...p, fixture: t }] : []; }); if (!cue.pyro.length) delete cue.pyro; }
      return cue;
    });
    const copy: CueList = { ...JSON.parse(JSON.stringify(l)), id: listMap.get(l.id)!, name, cues };
    if (pick.solo) copy.solo = true;
    if (name !== l.name) lRenamed.push({ from: l.name, to: name });
    lAdd.push(copy);
  }
  // pages, their buttons pointing here; a button whose target didn't come is left out
  const hereLights = new Set(here.fixtures.map((f) => f.id)), herePresets = new Set(here.presets.map((p) => p.id));
  const presetHere = (id: string) => presets.map.get(id) ?? (herePresets.has(id) ? id : undefined);
  const hereGroups = new Set(here.groups.map((g) => g.id)), groupHere = (id: string) => groupMap.get(id) ?? (hereGroups.has(id) ? id : undefined);
  const herePageNames = new Set(here.pages.map((p) => p.name)), pAdd: Page[] = [], pRenamed: { from: string; to: string }[] = [];
  let pDropped = 0;
  for (const p of pages) {
    const name = freeName(p.name, herePageNames, from);
    herePageNames.add(name);
    const widgets: Widget[] = [];
    for (const w0 of p.widgets) {
      const w = JSON.parse(JSON.stringify(w0)) as Widget;
      let ok = true;
      if (w.type === 'list') { const t = listMap.get(w.list); if (t) w.list = t; else ok = false; }
      else if (w.type === 'cue') { const k = cueTo(w.list, w.cue); if (k) { w.list = k.list; w.cue = k.cue; } else ok = false; }
      else if (w.type === 'effect') { const t = fxMap.get(w.effect); if (t) w.effect = t; else ok = false; }
      else if (w.type === 'group') { const t = groupHere(w.group); if (t) w.group = t; else ok = false; }
      else if (w.type === 'preset') { const t = presetHere(w.preset); if (t) w.preset = t; else ok = false; if (ok && w.group) { const g = groupHere(w.group); if (g) w.group = g; else delete w.group; } }
      else if (w.type === 'fog') { w.fixtures = w.fixtures.flatMap((f) => { const t = lights.map.get(f); return t && hereLights.has(t) ? [t] : []; }); ok = w.fixtures.length > 0; }
      else if (w.type === 'fader' && w.ref) {
        const t = w.target === 'list' ? listMap.get(w.ref) : w.target === 'effect' ? fxMap.get(w.ref) : w.target === 'group' ? groupHere(w.ref) : w.ref;
        if (t) w.ref = t; else ok = false;
      }
      if (!ok) { pDropped++; continue; }
      w.id = newId('w');
      widgets.push(w);
    }
    const copy: Page = { ...JSON.parse(JSON.stringify(p)), id: newId('pg'), name, widgets };
    delete copy.locked;
    if (name !== p.name) pRenamed.push({ from: p.name, to: name });
    pAdd.push(copy);
  }
  // songs: at the end of the set here, in their order, with their own ids; their lanes, cues, effects,
  // hands and shots on what's here (a thing whose target didn't come is left out, counted as a button is)
  const sAdd: Timeline[] = [], sNames: string[] = [];
  for (const { t, k } of songs) {
    const song: Timeline = JSON.parse(JSON.stringify(t));
    song.id = newId('song');
    song.items = [];
    for (const it0 of t.items) {
      const it: TimelineItem = JSON.parse(JSON.stringify(it0));
      if (it.lane.startsWith('list:')) { const l = listMap.get(it.lane.slice(5)); if (!l) { droppedActions++; continue; } it.lane = `list:${l}`; }
      const a = it.do as Record<string, unknown> & { do: string };
      let ok = true;
      if (typeof a.list === 'string') {
        if (typeof a.cue === 'string') { const c = cueTo(a.list, a.cue); if (c) { a.list = c.list; a.cue = c.cue; if (it.lane.startsWith('list:')) it.lane = `list:${c.list}`; } else ok = false; }
        else { const l = listMap.get(a.list); if (l) a.list = l; else ok = false; }
      }
      if (a.do === 'effect') { const e = fxMap.get(a.effect as string); if (e) a.effect = e; else ok = false; }
      if (a.do === 'fader' && typeof a.fader === 'string' && a.fader.startsWith('group:')) { const g = groupHere(a.fader.slice(6)); if (g) a.fader = `group:${g}`; else ok = false; }
      if (a.do === 'flash' && typeof a.group === 'string') { const g = groupHere(a.group); if (g) a.group = g; else ok = false; }
      if (a.do === 'pyro') { a.shots = (a.shots as { fixture: string }[]).flatMap((s) => { const f = lights.map.get(s.fixture); return f ? [{ ...s, fixture: f }] : []; }); ok = (a.shots as unknown[]).length > 0; }
      if (!ok) { droppedActions++; continue; }
      it.id = newId('ti');
      song.items.push(it);
    }
    if (t.levels) song.levels = Object.fromEntries(Object.entries(t.levels).flatMap(([id, v]) => { const l = listMap.get(id); return l ? [[l, v]] : []; }));
    delete song.tc;
    sAdd.push(song); sNames.push(songName(t, k));
  }
  return {
    from, lights, presets,
    groups: { add: gAdd, reused: gReused, renamed: gRenamed, map: groupMap },
    effects: { add: fxAdd, renamed: fxRenamed, map: fxMap, empty, reused: fxReused },
    lists: { add: lAdd, renamed: lRenamed, map: listMap, same: sameCues, none: noneNew },
    songs: { add: sAdd, names: sNames },
    pages: { add: pAdd, renamed: pRenamed, dropped: pDropped },
    lostLights: theirs.fixtures.filter((f) => lostLightIds.has(f.id)).map(lightOf),
    lostPresets: [...lostPresets].map((id) => theirs.presets.find((p) => p.id === id)?.name ?? id),
    droppedActions,
  };
}

// The plan put into the show (the caller makes it one undo step)
export function mergeInto(here: Show, plan: MergePlan) {
  here.presets.push(...plan.presets.add);
  here.groups.push(...plan.groups.add);
  here.effects.push(...plan.effects.add);
  here.cueLists.push(...plan.lists.add);
  here.pages.push(...plan.pages.add);
  // (songs at the end of the set; none up here yet: the first is the one that's up)
  for (const s of plan.songs.add) {
    if (!here.timeline) { here.timeline = s; continue; }
    here.setlist = { before: here.setlist?.before ?? [], ...(here.setlist ?? {}), after: [...(here.setlist?.after ?? []), s] };
  }
}

// In plain words, for the dialog and the message: what comes and what clashes
export function mergeSaid(plan: MergePlan): { comes: string[]; clashes: string[] } {
  const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
  const names = (xs: string[]) => xs.slice(0, 4).map((x) => `"${x}"`).join(', ') + (xs.length > 4 ? ', …' : '');
  const comes = [
    plan.lists.add.length ? `${n(plan.lists.add.length, 'list')} (${names(plan.lists.add.map((l) => l.name))}), ${n(plan.lists.add.reduce((k, l) => k + l.cues.length, 0), 'cue')}` : '',
    plan.effects.add.length ? `${n(plan.effects.add.length, 'effect')} (${names(plan.effects.add.map((e) => e.name))})` : '',
    plan.pages.add.length ? `${n(plan.pages.add.length, 'Live page')} (${names(plan.pages.add.map((p) => p.name))})` : '',
    plan.songs.add.length ? `${n(plan.songs.add.length, 'song')} at the end of the set (${names(plan.songs.names)})` : '',
    plan.presets.add.length ? `${n(plan.presets.add.length, 'preset')} they need (${names(plan.presets.add.map((p) => p.name))})` : '',
    plan.groups.add.length ? `${n(plan.groups.add.length, 'group')} they need (${names(plan.groups.add.map((g) => g.name))})` : '',
    plan.presets.reused.length || plan.groups.reused.length || plan.effects.reused.length ? `the same here already, used as they are: ${names([...plan.presets.reused, ...plan.groups.reused, ...plan.effects.reused])}` : '',
    plan.lists.same ? `${n(plan.lists.same, 'cue')} the same as here already left out${plan.lists.none.length ? ` (nothing new in ${names(plan.lists.none)})` : ''}` : '',
  ].filter(Boolean);
  const byName = [...plan.lights.by.values()].filter((b) => b === 'name').length;
  const renamed = [...plan.lists.renamed, ...plan.effects.renamed, ...plan.pages.renamed, ...plan.presets.renamed, ...plan.groups.renamed];
  const clashes = [
    plan.lostLights.length ? `${n(plan.lostLights.length, 'light')} of theirs ${plan.lostLights.length === 1 ? "isn't" : "aren't"} here (${names(plan.lostLights.map((l) => l.name))}): ${plan.lostLights.length === 1 ? 'its' : 'their'} part of the looks stays out` : '',
    byName ? `${n(byName, 'light')} found only by name (another address or type here): check ${byName === 1 ? 'it' : 'them'}` : '',
    renamed.length ? `a name taken here, so it comes as: ${renamed.slice(0, 4).map((r) => `"${r.to}"`).join(', ')}${renamed.length > 4 ? ', …' : ''}` : '',
    plan.lostPresets.length || plan.presets.missing.length ? `${n(plan.lostPresets.length || plan.presets.missing.length, 'preset')} the looks use ${(plan.lostPresets.length || plan.presets.missing.length) === 1 ? "isn't" : "aren't"} in that show: those values stay out` : '',
    plan.effects.empty.length ? `${n(plan.effects.empty.length, 'effect')} on no light here (${names(plan.effects.empty)})` : '',
    plan.droppedActions ? `${n(plan.droppedActions, 'cue action')} to a list that doesn't come along left out` : '',
    plan.pages.dropped ? `${n(plan.pages.dropped, 'button')} on the pages whose target isn't here left out` : '',
  ].filter(Boolean);
  return { comes, clashes };
}
