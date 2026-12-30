// What changed between two versions of a show, in full (R30-4): cues added, removed and changed
// (which lights, their levels and colours, the times, the number, the name, the note), presets,
// the patch, groups, cue lists, and a line for the rest. For "what did the designer change last
// night": the Versions dialog compares an older copy (or a file) with the show as it is now.
// describeChange (diff.ts) is the two-phrase version for Undo's message.
import type { Cue, CueList, Fixture, Preset, PresetRef, Show, Values } from './types';
import { colourWords } from './colourName';
import { cueNumber, fmtNum } from './cuenum';

export interface Change {
  area: 'cue' | 'list' | 'preset' | 'light' | 'group' | 'other';
  what: 'added' | 'removed' | 'changed';
  title: string;              // "Cue 14 “Sunrise”"
  details: string[];          // "D3: 50 % → 80 %", "fade 3 s → 5 s"
  list?: string;              // a cue's list and id in the show as it is now (to go to it)
  cue?: string;
}
export interface Comparison { changes: Change[]; counts: Record<Change['area'], number> }

const pct = (v: number) => `${Math.round(v * 100)} %`;
const secs = (v: number | undefined) => (v === undefined ? 'none' : `${fmtNum(v)} s`);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const isRef = (v: unknown): v is PresetRef => !!v && typeof v === 'object' && 'preset' in v;

// a light by its number and name, as the patch has it ("3 Spot SL")
const lightName = (f: Fixture | undefined, id: string) => (f ? `${f.num !== undefined ? `${f.num} ` : ''}${f.name}` : id);

// A light's look in a cue in a few words: its level, its colour, what else it sets
function lookWords(v: Values, presets: Preset[]): string {
  const out: string[] = [];
  const i = v.intensity;
  if (typeof i === 'number') out.push(pct(i));
  else if (isRef(i)) out.push(presets.find((p) => p.id === i.preset)?.name ?? 'an intensity preset');
  const c = colourWords(v.color, presets);
  if (c) out.push(c);
  const pos = isRef(v.pan) || isRef(v.tilt) ? presets.find((p) => p.id === ((v.pan ?? v.tilt) as PresetRef).preset)?.name : undefined;
  if (pos) out.push(`at ${pos}`);
  else if (v.pan !== undefined || v.tilt !== undefined) out.push('a position');
  const rest = Object.keys(v).filter((k) => !['intensity', 'color', 'pan', 'tilt'].includes(k));
  if (rest.length) out.push(rest.length > 2 ? `${rest.length} more` : rest.join(', '));
  return out.join(', ') || 'nothing set';
}
// What changed in one light's look: "50 % → 80 %, amber → deep blue, the position"
function lookChange(a: Values, b: Values, presets: { before: Preset[]; after: Preset[] }): string {
  const out: string[] = [];
  const lv = (v: Values, ps: Preset[]) => { const i = v.intensity; return typeof i === 'number' ? pct(i) : isRef(i) ? ps.find((p) => p.id === i.preset)?.name ?? 'a preset' : 'not set'; };
  if (!same(a.intensity, b.intensity)) out.push(`${lv(a, presets.before)} → ${lv(b, presets.after)}`);
  if (!same(a.color, b.color)) out.push(`${colourWords(a.color, presets.before) || 'no colour'} → ${colourWords(b.color, presets.after) || 'no colour'}`);
  if (!same(a.pan, b.pan) || !same(a.tilt, b.tilt)) out.push('the position');
  const keys = new Set([...Object.keys(a), ...Object.keys(b)].filter((k) => !['intensity', 'color', 'pan', 'tilt'].includes(k)));
  const other = [...keys].filter((k) => !same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
  if (other.length) out.push(other.length > 3 ? `${other.length} other settings` : other.join(', '));
  return out.join(', ');
}

function advanceWords(c: Cue): string {
  const a = c.advance;
  return a.mode === 'manual' ? 'GO by hand' : a.mode === 'beats' ? `on after ${a.beats} beats` : a.mode === 'follow' ? `follows ${fmtNum(a.time)} s after its fade` : `goes on after ${fmtNum(a.time)} s`;
}

// One cue's changes, line by line (lights by their names in the show as it is now)
function cueChanges(a: Cue, b: Cue, la: CueList, lb: CueList, ia: number, ib: number, fx: (id: string) => string, presets: { before: Preset[]; after: Preset[] }): string[] {
  const out: string[] = [];
  // (the number only where somebody gave one: unnumbered cues go by their place, and a cue cut
  // before them moved every number after it)
  if ((a.num !== undefined || b.num !== undefined) && cueNumber(la, ia) !== cueNumber(lb, ib)) out.push(`number ${cueNumber(la, ia)} → ${cueNumber(lb, ib)}`);
  if (a.name !== b.name) out.push(`name “${a.name}” → “${b.name}”`);
  if (a.fade !== b.fade || a.fadeBeats !== b.fadeBeats) out.push(`fade ${a.fadeBeats !== undefined ? `${fmtNum(a.fadeBeats)} beats` : secs(a.fade)} → ${b.fadeBeats !== undefined ? `${fmtNum(b.fadeBeats)} beats` : secs(b.fade)}`);
  if (a.fadeOut !== b.fadeOut) out.push(`fade down ${secs(a.fadeOut)} → ${secs(b.fadeOut)}`);
  if ((a.delay ?? 0) !== (b.delay ?? 0)) out.push(`delay ${secs(a.delay ?? 0)} → ${secs(b.delay ?? 0)}`);
  if ((a.spread?.delay ?? 0) !== (b.spread?.delay ?? 0) || (a.spread?.group ?? '') !== (b.spread?.group ?? '')) out.push(`delay spread ${secs(a.spread?.delay ?? 0)} → ${secs(b.spread?.delay ?? 0)}`);
  for (const k of ['color', 'position', 'beam'] as const) if (a.times?.[k] !== b.times?.[k]) out.push(`${k === 'color' ? 'colour' : k} time ${secs(a.times?.[k])} → ${secs(b.times?.[k])}`);
  if (!same(a.advance, b.advance)) out.push(`${advanceWords(a)} → ${advanceWords(b)}`);
  if ((a.note ?? '') !== (b.note ?? '')) out.push(b.note ? `note “${b.note}”${a.note ? ` (was “${a.note}”)` : ''}` : `note “${a.note}” taken out`);
  if ((a.scene ?? '') !== (b.scene ?? '')) out.push(b.scene ? `starts the scene “${b.scene}”` : `no longer starts “${a.scene}”`);
  if (!same(a.effects ?? [], b.effects ?? [])) out.push('its effects');
  if (!same(a.actions ?? [], b.actions ?? [])) out.push('what it does besides the lights (its actions)');
  if (a.auto !== b.auto || a.energy !== b.energy) out.push('how Auto GO picks it');
  // the lights
  const ids = [...new Set([...Object.keys(a.values), ...Object.keys(b.values)])];
  for (const id of ids) {
    const va = a.values[id], vb = b.values[id];
    if (same(va, vb)) continue;
    if (!va) out.push(`${fx(id)} added: ${lookWords(vb, presets.after)}`);
    else if (!vb) out.push(`${fx(id)} taken out (was ${lookWords(va, presets.before)})`);
    else out.push(`${fx(id)}: ${lookChange(va, vb, presets) || 'changed'}`);
  }
  return out;
}

const cueTitle = (l: CueList, i: number, many: boolean) => `${many ? `${l.name} ` : ''}cue ${cueNumber(l, i)} “${l.cues[i].name}”`.replace(/^c/, 'C');

// `before`: the older version (or the file); `after`: the show as it is now
export function compareShows(before: Show, after: Show): Comparison {
  const changes: Change[] = [];
  const fxA = new Map(before.fixtures.map((f) => [f.id, f])), fxB = new Map(after.fixtures.map((f) => [f.id, f]));
  const fx = (id: string) => lightName(fxB.get(id) ?? fxA.get(id), id);
  const presets = { before: before.presets, after: after.presets };
  const many = new Set([...before.cueLists, ...after.cueLists].map((l) => l.id)).size > 1;

  // cue lists and their cues
  const listsA = new Map(before.cueLists.map((l) => [l.id, l]));
  for (const lb of after.cueLists) {
    const la = listsA.get(lb.id);
    if (!la) { changes.push({ area: 'list', what: 'added', title: `Cue list “${lb.name}”`, details: [`${lb.cues.length} cue${lb.cues.length === 1 ? '' : 's'}`] }); continue; }
    const d: string[] = [];
    if (la.name !== lb.name) d.push(`name “${la.name}” → “${lb.name}”`);
    const { cues: _a, name: _n, ...ra } = la, { cues: _b, name: _m, ...rb } = lb;
    if (!same(ra, rb)) d.push('its settings (end, priority, play, record)');
    if (d.length) changes.push({ area: 'list', what: 'changed', title: `Cue list “${lb.name}”`, details: d });
    const ia = new Map(la.cues.map((c, i) => [c.id, i]));
    lb.cues.forEach((c, i) => {
      const j = ia.get(c.id);
      if (j === undefined) {
        const n = Object.keys(c.values).length;
        changes.push({ area: 'cue', what: 'added', title: cueTitle(lb, i, many), list: lb.id, cue: c.id,
          details: [`${n} light${n === 1 ? '' : 's'}${n ? `: ${Object.entries(c.values).slice(0, 4).map(([id, v]) => `${fx(id)} ${lookWords(v, after.presets)}`).join('; ')}${n > 4 ? `; ${n - 4} more` : ''}` : ''}`, `fade ${secs(c.fade)}`] });
        return;
      }
      if (same(la.cues[j], c) && ((la.cues[j].num === undefined && c.num === undefined) || cueNumber(la, j) === cueNumber(lb, i))) return;
      const d2 = cueChanges(la.cues[j], c, la, lb, j, i, fx, presets);
      if (d2.length) changes.push({ area: 'cue', what: 'changed', title: cueTitle(lb, i, many), details: d2, list: lb.id, cue: c.id });
    });
    const ib = new Set(lb.cues.map((c) => c.id));
    la.cues.forEach((c, i) => { if (!ib.has(c.id)) changes.push({ area: 'cue', what: 'removed', title: cueTitle(la, i, many), details: [`${Object.keys(c.values).length} lights, fade ${secs(c.fade)}`] }); });
    // (cues moved: the order of the ones in both)
    const order = (l: CueList) => l.cues.map((c) => c.id).filter((id) => ia.has(id) && ib.has(id)).join();
    if (order(la) !== order(lb)) changes.push({ area: 'list', what: 'changed', title: `Cue list “${lb.name}”`, details: ['cues moved to other places in the list'] });
  }
  const listsB = new Set(after.cueLists.map((l) => l.id));
  for (const la of before.cueLists) if (!listsB.has(la.id)) changes.push({ area: 'list', what: 'removed', title: `Cue list “${la.name}”`, details: [`${la.cues.length} cue${la.cues.length === 1 ? '' : 's'}`] });

  // presets
  const pA = new Map(before.presets.map((p) => [p.id, p]));
  for (const p of after.presets) {
    const q = pA.get(p.id);
    if (!q) { changes.push({ area: 'preset', what: 'added', title: `Preset “${p.name}”`, details: [lookWords(p.values, after.presets)] }); continue; }
    const d: string[] = [];
    if (q.name !== p.name) d.push(`name “${q.name}” → “${p.name}”`);
    if (!same(q.values, p.values)) d.push(lookChange(q.values, p.values, presets) || 'its values');
    if (!same(q.perFixture ?? {}, p.perFixture ?? {})) {
      const ids = [...new Set([...Object.keys(q.perFixture ?? {}), ...Object.keys(p.perFixture ?? {})])].filter((id) => !same(q.perFixture?.[id], p.perFixture?.[id]));
      d.push(`its own values for ${ids.slice(0, 4).map(fx).join(', ')}${ids.length > 4 ? ` and ${ids.length - 4} more` : ''}`);
    }
    if (d.length) changes.push({ area: 'preset', what: 'changed', title: `Preset “${p.name}”`, details: d });
  }
  const pB = new Set(after.presets.map((p) => p.id));
  for (const p of before.presets) if (!pB.has(p.id)) changes.push({ area: 'preset', what: 'removed', title: `Preset “${p.name}”`, details: [] });

  // the patch
  const addr = (f: Fixture) => `${f.universe}.${f.address}`;
  const typeName = (s: Show, f: Fixture) => { const t = s.fixtureTypes.find((x) => x.id === f.typeId); return t ? `${t.manufacturer} ${t.model}`.trim() : f.typeId; };
  for (const f of after.fixtures) {
    const g = fxA.get(f.id);
    if (!g) { changes.push({ area: 'light', what: 'added', title: `Light ${lightName(f, f.id)}`, details: [`${typeName(after, f)}${f.mode ? ` (${f.mode})` : ''} at ${addr(f)}`] }); continue; }
    const d: string[] = [];
    if (g.name !== f.name || g.num !== f.num) d.push(`was ${lightName(g, g.id)}`);
    if (addr(g) !== addr(f)) d.push(`address ${addr(g)} → ${addr(f)}`);
    if (g.typeId !== f.typeId || g.mode !== f.mode) d.push(`type ${typeName(before, g)}${g.mode ? ` (${g.mode})` : ''} → ${typeName(after, f)}${f.mode ? ` (${f.mode})` : ''}`);
    if (g.x !== f.x || g.y !== f.y || !same(g.p3, f.p3) || !same(g.rot, f.rot)) d.push('moved or turned on the stage');
    const { name: _1, num: _2, universe: _3, address: _4, typeId: _5, mode: _6, x: _7, y: _8, p3: _9, rot: _10, ...ra } = g;
    const { name: _11, num: _12, universe: _13, address: _14, typeId: _15, mode: _16, x: _17, y: _18, p3: _19, rot: _20, ...rb } = f;
    if (!same(ra, rb)) d.push('its setup (inverted, ranges, offsets, beam)');
    if (d.length) changes.push({ area: 'light', what: 'changed', title: `Light ${lightName(f, f.id)}`, details: d });
  }
  for (const g of before.fixtures) if (!fxB.has(g.id)) changes.push({ area: 'light', what: 'removed', title: `Light ${lightName(g, g.id)}`, details: [`was at ${addr(g)}`] });

  // groups
  const gA = new Map(before.groups.map((g) => [g.id, g]));
  for (const g of after.groups) {
    const h = gA.get(g.id);
    if (!h) { if (!g.auto) changes.push({ area: 'group', what: 'added', title: `Group “${g.name}”`, details: [`${g.fixtures.length} lights`] }); continue; }
    const d: string[] = [];
    if (h.name !== g.name) d.push(`name “${h.name}” → “${g.name}”`);
    const plus = g.fixtures.filter((id) => !h.fixtures.includes(id)), minus = h.fixtures.filter((id) => !g.fixtures.includes(id));
    if (plus.length) d.push(`with ${plus.slice(0, 4).map(fx).join(', ')}${plus.length > 4 ? ` and ${plus.length - 4} more` : ''}`);
    if (minus.length) d.push(`without ${minus.slice(0, 4).map(fx).join(', ')}${minus.length > 4 ? ` and ${minus.length - 4} more` : ''}`);
    if (!plus.length && !minus.length && !same(h.fixtures, g.fixtures)) d.push('its lights in another order');
    if (h.max !== g.max) d.push(g.max === undefined ? 'no longer held below full' : `never brighter than ${pct(g.max)}`);
    if (d.length) changes.push({ area: 'group', what: 'changed', title: `Group “${g.name}”`, details: d });
  }
  const gB = new Set(after.groups.map((g) => g.id));
  for (const g of before.groups) if (!gB.has(g.id) && !g.auto) changes.push({ area: 'group', what: 'removed', title: `Group “${g.name}”`, details: [] });

  // the rest, a line each
  const rest: [string, unknown, unknown][] = [
    ['effects', before.effects, after.effects], ['live pages and their buttons', before.pages, after.pages],
    ['the song on the Timeline', before.timeline, after.timeline], ['the set list', before.setlist, after.setlist],
    ['fixture types', before.fixtureTypes, after.fixtureTypes], ['venues', before.venues, after.venues],
  ];
  for (const [what, a, b] of rest) if (!same(a, b)) changes.push({ area: 'other', what: 'changed', title: what.replace(/^./, (c) => c.toUpperCase()), details: [] });
  const na = before.notes ?? [], nb = after.notes ?? [];
  if (!same(na, nb)) {
    const was = new Map(na.map((n) => [n.id, n])), d: string[] = [];
    const added = nb.filter((n) => !was.has(n.id)).length, gone = na.filter((n) => !nb.some((m) => m.id === n.id)).length;
    const ticked = nb.filter((n) => n.done && was.has(n.id) && !was.get(n.id)!.done).length;
    if (added) d.push(`${added} new`);
    if (ticked) d.push(`${ticked} ticked off`);
    if (gone) d.push(`${gone} deleted`);
    changes.push({ area: 'other', what: 'changed', title: 'The designer’s notes', details: d.length ? [d.join(', ')] : ['edited'] });
  }
  const { lockPage: _la, notesRun: _ra, ...sa } = before.settings, { lockPage: _lb, notesRun: _rb, ...sb } = after.settings;
  if (!same(sa, sb)) changes.push({ area: 'other', what: 'changed', title: 'Settings (tempo, stage, timetable and the like)', details: [] });
  if (before.meta.name !== after.meta.name) changes.push({ area: 'other', what: 'changed', title: 'The show’s name', details: [`“${before.meta.name}” → “${after.meta.name}”`] });

  const counts = { cue: 0, list: 0, preset: 0, light: 0, group: 0, other: 0 };
  for (const c of changes) counts[c.area]++;
  return { changes, counts };
}

// "3 cues, 1 preset and the patch changed" (or "no changes")
export function comparisonSaid(c: Comparison): string {
  const n = c.counts, parts: string[] = [];
  const p = (k: number, one: string, many: string) => { if (k) parts.push(`${k} ${k === 1 ? one : many}`); };
  p(n.cue, 'cue', 'cues'); p(n.list, 'cue list', 'cue lists'); p(n.preset, 'preset', 'presets'); p(n.light, 'light', 'lights'); p(n.group, 'group', 'groups');
  if (n.other) parts.push(`${n.other} other thing${n.other === 1 ? '' : 's'}`);
  if (!parts.length) return 'No changes';
  return `${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]} changed`;
}
