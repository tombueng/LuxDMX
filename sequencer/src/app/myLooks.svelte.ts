// What this browser keeps across shows, moved out of app.svelte.ts (R37-11): My looks (R34-9,
// model/lookLib.ts), looks put into another show on its lights, kept as a file and read back; and
// My fixtures (R34-8), the types of your own: a show file's offered once, renamed, imported,
// exported, which shows use them. The app keeps a one-line method for each.
import { typesFileText } from '../store/typesFile';
import { fitLook as fitMyLook, lookFrom, looksFileText, type MyLook } from '../model/lookLib';
import { isFogTimer } from '../model/library';
import { type FixtureType, type Show, type Values } from '../model/types';
import { readShow, saveMyType, deleteMyType } from '../store/shows';
import { ui } from '../ui/ui.svelte';
import { MY_LOOKS } from '../store/kept';
import { newId } from './ids';
import { aimValues, rangeOf, scaleBetween } from '../model/aim';
import { download } from './files.svelte';
import type { app as theApp } from '../app.svelte';

type App = typeof theApp;

export function putLooks(app: App, l: MyLook[]): boolean {
  if (!MY_LOOKS.set(l)) { ui.warn("My looks couldn't be kept: this browser's storage is full or blocked. Save them as a file (My looks, Save all as a file)", 12000); return false; }
  app.myLooks = l;
  return true;
}

export function keepLook(app: App, values: Record<string, Values>, name: string, fade = 0): MyLook | undefined {
  const look = lookFrom($state.snapshot(app.show) as Show, $state.snapshot(values) as Record<string, Values>, (id) => app.types.get(id), { id: newId('look'), name, fade });
  if (!look.lights.length) { ui.toast('Nothing to keep: no light in it shows anything a look can carry (fog and machines stay out)', 5000); return undefined; }
  if (!app.putLooks([...app.myLooks, look])) return undefined;
  ui.toast(`"${look.name}" is in My looks: ${look.lights.length} light${look.lights.length === 1 ? '' : 's'}. Any show here can put it on its own lights (My looks)`, 6000);
  return look;
}

export function keepCueLook(app: App, listId: string, cueId: string) {
  const c = app.show.cueLists.find((l) => l.id === listId)?.cues.find((x) => x.id === cueId);
  return c ? app.keepLook(c.values, c.name, c.fade) : undefined;
}

export function renameLook(app: App, id: string, name: string) { if (name.trim()) app.putLooks(app.myLooks.map((l) => (l.id === id ? { ...l, name: name.trim().slice(0, 80) } : l))); }

export function forgetLook(app: App, id: string) { app.putLooks(app.myLooks.filter((l) => l.id !== id)); }

// looks from a file (or a backup): one with the id of one here takes its place
export function addLooks(app: App, looks: MyLook[]): number {
  const ids = new Set(looks.map((l) => l.id));
  return app.putLooks([...app.myLooks.filter((l) => !ids.has(l.id)), ...looks]) ? looks.length : 0;
}

export function exportLooks(app: App, ids: string[]) {
  const looks = app.myLooks.filter((l) => ids.includes(l.id));
  if (!looks.length) return;
  download(new Blob([looksFileText(looks)], { type: 'application/json' }), `${looks.length === 1 ? looks[0].name.replace(/[^\p{L}\p{N}_-]+/gu, '_') : `my-looks-${looks.length}`}.luxdmx-looks.json`);
}

// a kept look on this show's lights: each light's values from the look light it plays (fitted to
// what it can show), and the lights it has nothing for
export function lookHere(app: App, id: string): { values: Record<string, Values>; none: string[]; made: string } | undefined {
  const look = app.myLooks.find((l) => l.id === id);
  if (!look) return undefined;
  const { map, none } = fitMyLook(look, $state.snapshot(app.show) as Show, (t) => app.types.get(t));
  const values: Record<string, Values> = {};
  for (const [fid, i] of Object.entries(map)) {
    const src = look.lights[i], v: Values = JSON.parse(JSON.stringify(src.values)), cells = v.cells, c = app.caps(fid);
    app.fitValues(v, c);
    // (a head of another range: by angle, as a type swap does, R50-5)
    const f = app.show.fixtures.find((x) => x.id === fid);
    if (src.range && c.position && f) { const k = scaleBetween(src.range, rangeOf(f, app.types.get(f.typeId))); if (k) aimValues(v, k); }
    // (only what this light can show: a cue that names a colour for a dimmer reads as if it had one;
    // white, amber and UV on a colour light without that LED are made from its colours, R50-2)
    const can: Record<string, boolean> = { color: c.color, white: c.white || c.color, amber: c.amber || c.color, uv: c.uv || c.color, cct: c.cct, pan: c.position, tilt: c.position, strobe: c.strobe, zoom: c.beam, focus: c.beam, iris: c.beam, frost: c.beam, intensity: true };
    for (const k of Object.keys(v)) if (can[k] === false) delete (v as Record<string, unknown>)[k];
    if (cells && src.cells > 1 && c.cells === src.cells) v.cells = cells;
    if (Object.keys(v).length) values[fid] = v;
  }
  return { values, none, made: app.madeFromOn(Object.keys(values), [values]) };
}

// ...as a new cue at the end of a list (the one open in Program, else the one GO plays; none: a
// new list "My looks"); one undo step
export function insertLook(app: App, id: string, listId?: string): { list: string; cue: string; lights: number; none: string[]; made: string } | undefined {
  const look = app.myLooks.find((l) => l.id === id), here = app.lookHere(id);
  if (!look || !here || app.guest.refuse('record')) return undefined;
  if (!Object.keys(here.values).length) { ui.toast(`None of this show's lights can play "${look.name}"`, 5000); return undefined; }
  app.checkpoint();
  let l = app.show.cueLists.find((x) => x.id === (listId ?? app.currentList)) ?? app.liveList ?? app.show.cueLists.find((x) => !isFogTimer(x));
  if (!l) { app.show.cueLists.push({ id: newId('l'), name: 'My looks', cues: [], end: 'stop', play: false }); l = app.show.cueLists[app.show.cueLists.length - 1]; }
  const cue = { id: newId('c'), name: look.name, values: here.values, fade: look.fade, advance: { mode: 'manual' as const } };
  l.cues.push(cue);
  app.currentList = l.id;
  app.markDirty(0);
  return { list: l.id, cue: cue.id, lights: Object.keys(here.values).length, none: here.none, made: here.made };
}

// ...into the programmer, to look at it (and record or update from there)
export function lookToProgrammer(app: App, id: string): number {
  const here = app.lookHere(id);
  if (!here) return 0;
  app.programmer = here.values;
  app.selected = Object.keys(here.values);
  return app.selected.length;
}

export function offerFileTypes(app: App, s: Show) {
  const known = new Set(app.myTypes.map((t) => t.id));
  const theirs = (s.fixtureTypes ?? []).filter((t) => t.source !== 'generic' && !known.has(t.id));
  app.typesOffer = { show: s.meta.name, types: theirs.map((t) => JSON.parse(JSON.stringify(t))) };
  if (!theirs.length) return;
  const names = theirs.slice(0, 3).map((t) => t.model).join(', ') + (theirs.length > 3 ? ', …' : '');
  ui.warn(`"${s.meta.name}" brings ${theirs.length === 1 ? 'a fixture type' : `${theirs.length} fixture types`} of its own (${names}): in this show only, My fixtures stays as it was`, 20000, { label: 'Keep in My fixtures', run: () => void app.keepFileTypes() });
}

export async function keepFileTypes(app: App): Promise<number> {
  const { types } = app.typesOffer;
  app.typesOffer = { show: '', types: [] };
  const known = new Set(app.myTypes.map((t) => t.id)), n = await app.rememberAll(types.filter((t) => !known.has(t.id)));
  if (n) ui.toast(`${n === 1 ? `"${types[0].model}" is` : `${n} fixture types are`} in My fixtures now: Add fixtures offers ${n === 1 ? 'it' : 'them'} in every show here`, 5000);
  return n;
}

// My fixtures kept by hand (ui/MyFixtures.svelte): renamed, imported. A rename is My fixtures' copy
// only: the shows that use the type keep theirs (a show file is whole by itself).
export async function renameMyType(app: App, id: string, model: string, manufacturer?: string) {
  const t = app.myTypes.find((x) => x.id === id);
  if (!t || !model.trim()) return;
  await saveMyType({ ...t, model: model.trim().slice(0, 120), ...(manufacturer !== undefined ? { manufacturer: manufacturer.trim().slice(0, 120) } : {}) });
  await app.refreshMyTypes();
}

export async function addMyTypes(app: App, types: FixtureType[]): Promise<number> { return app.rememberAll(types); }

// one or several of My fixtures as a file (store/typesFile.ts): a single one named after it
export function exportMyTypes(app: App, ids: string[]) {
  const types = app.myTypes.filter((t) => ids.includes(t.id));
  if (!types.length) return;
  const one = types.length === 1 ? `${types[0].manufacturer} ${types[0].model}`.trim().replace(/[^\p{L}\p{N}_-]+/gu, '_') : `my-fixtures-${types.length}`;
  download(new Blob([typesFileText(types)], { type: 'application/json' }), `${one}.luxdmx-types.json`);
}

// which shows here use each of My fixtures (by its id, among the show's own types and its lights)
export async function typeUse(app: App): Promise<Map<string, { shows: string[]; lights: number }>> {
  await app.refreshShows();
  const out = new Map<string, { shows: string[]; lights: number }>();
  const count = (name: string, show: { fixtureTypes?: { id: string }[]; fixtures?: { typeId: string }[] }) => {
    for (const t of app.myTypes) {
      const lights = (show.fixtures ?? []).filter((f) => f.typeId === t.id || f.typeId.startsWith(`${t.id}#`)).length;
      if (!lights && !(show.fixtureTypes ?? []).some((x) => x.id === t.id)) continue;
      const u = out.get(t.id) ?? { shows: [], lights: 0 };
      u.shows.push(name); u.lights += lights; out.set(t.id, u);
    }
  };
  count(app.show.meta.name || 'Untitled', app.show);
  for (const m of app.shows) {
    if (m.id === app.showId) continue;
    const txt = await readShow(m.id).catch(() => undefined);
    if (!txt) continue;
    try { count(m.name, JSON.parse(txt)); } catch { /* unreadable: not counted */ }
  }
  return out;
}

export async function forgetMyType(app: App, id: string) { await deleteMyType(id); await app.refreshMyTypes(); }

export async function forgetBrokenTypes(app: App) { for (const b of app.brokenTypes) await deleteMyType(b.id).catch(() => { /* tried */ }); await app.refreshMyTypes(); }
