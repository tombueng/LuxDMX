// The console's command line (model/command.ts reads it): what a command does to the show, and
// what's said back. The app's runCommand hands over to this.
import type { app as theApp } from '../app.svelte';
import { parseCommand, type Command } from '../model/command';
import { cueAt } from '../model/values';
import { cueNumber, fmtNum, freezeNumbers, setNumber } from '../model/cuenum';
import { findScene, scenesOf } from '../model/scenes';
import { trackedValues } from '../model/tracking';
import { isPlay } from '../model/library';
// (a new cue's id, as the app makes them: a copy is a cue of its own)
const newId = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
import { groupByNumber } from '../model/groupnum';
import { byNum, numberFixtures } from '../model/numbers';

type App = typeof theApp;
type Said = { ok: boolean; said: string };

export function runCommand(app: App, text: string): Said {
  const n = byPresetNumber(app, text); if (n) return n;
  const c = parseCommand(text);
  // ("1 thru 4 red", "group 2 @ 50 warm white", "red" for what's selected: a preset by its name)
  if (c.error) return byPreset(app, text) ?? { ok: false, said: c.error };
  if (c.action) { const r = commandAction(app, c); if (r) return r; }
  const said: string[] = [], gaps: number[] = [], tail: string[] = [];
  if (c.steps) { const r = commandPick(app, c, said, gaps, tail); if (r) return r; }
  if (c.aim) {
    if (!app.selected.length) return { ok: false, said: 'Select lights first (1 thru 4, group 2)' };
    const n = app.aimDeg(c.aim);
    if (!n) return { ok: false, said: 'None of them can pan or tilt' };
    said.push([c.aim.pan !== undefined ? `pan ${c.aim.pan}°` : '', c.aim.tilt !== undefined ? `tilt ${c.aim.tilt}°` : ''].filter(Boolean).join(' '));
    if (n < app.selected.length) tail.push(`(${app.selected.length - n} of them can't move)`);
  }
  if (c.level) { const r = commandLevel(app, c, said, tail); if (r) return r; }
  // "warmer 10", "group 2 cooler 20", "brighter 10": from where each light is (R22-12)
  if (c.shift) {
    if (!app.selected.length) return { ok: false, said: 'Select lights first (1 thru 4, group 2)' };
    const { by, pct } = c.shift, k = app.selected.length;
    const n = by === 'warmer' || by === 'cooler' ? app.warmer((by === 'warmer' ? 1 : -1) * pct / 100) : app.scaleLevel(by === 'brighter' ? 1 + pct / 100 : 1 - pct / 100);
    if (!n) return { ok: false, said: by === 'warmer' || by === 'cooler' ? `None of them can change their colour or warmth` : 'None of them has a level' };
    said.push(`${fmtNum(pct)}% ${by}`);
    if (n < k) tail.push(`(${k - n} of them can't)`);
  }
  if (gaps.length && gaps.length <= 3) said.push(`(no ${gaps.join(', ')})`);
  return { ok: true, said: [...said, ...tail].join(' ') };
}

// A preset by its number, as palettes on a desk: "1 thru 4 @ preset 3", "group 2 preset 3", "preset 3"
// for what's selected (the number is on its tile: where it is in the show's presets)
function byPresetNumber(app: App, text: string): Said | undefined {
  const m = /^(.*?)\s*(?:@|\bat\b)?\s*\b(?:preset|pre|palette|pal)\s*(\d+)\s*$/i.exec(text.trim());
  if (!m) return;
  const p = app.show.presets[+m[2] - 1];
  if (!p) return { ok: false, said: `there's no preset ${m[2]} (${app.show.presets.length ? `1 to ${app.show.presets.length}, the number is on each tile` : 'no presets yet'})` };
  const rest = m[1].trim();
  if (rest) { const c = parseCommand(rest); if (c.error) return { ok: false, said: c.error }; if (c.action || c.level) return; const r = runCommand(app, rest); if (!r.ok) return r; }
  if (!app.selected.length) return { ok: false, said: `preset ${m[2]} (${p.name}) for which lights? 1 thru 4 @ preset ${m[2]}` };
  app.applyPreset(p.id);
  const k = app.selected.length;
  return { ok: true, said: `${k} light${k > 1 ? 's' : ''}: ${p.name} (preset ${m[2]})` };
}

// The longest preset name the text ends in, put on the lights said before it (or the selection)
function byPreset(app: App, text: string): Said | undefined {
  const t = text.trim().toLowerCase().replace(/\s+/g, ' ');
  const p = app.show.presets.filter((x) => { const n = x.name.trim().toLowerCase(); return n && (t === n || t.endsWith(` ${n}`)); }).sort((a, b) => b.name.length - a.name.length)[0];
  if (!p) return;
  const rest = t.slice(0, t.length - p.name.trim().length).trim();
  if (rest) { const c = parseCommand(rest); if (c.error || c.action) return; const r = runCommand(app, rest); if (!r.ok) return r; }
  if (!app.selected.length) return { ok: false, said: `${p.name} for which lights? 1 thru 4 ${p.name.toLowerCase()}` };
  app.applyPreset(p.id);
  const n = app.selected.length;
  return { ok: true, said: `${n} light${n > 1 ? 's' : ''}: ${p.name}` };
}

// A command that does something (GO, record, clear...): what it said, or undefined to go on
function commandAction(app: App, c: Command): Said | undefined {
  const list = c.list ? app.show.cueLists[c.list - 1] : app.liveList;
  if (c.list && !list) return { ok: false, said: `there's no list ${c.list} (${app.show.cueLists.length === 0 ? 'no cue lists yet' : app.show.cueLists.length === 1 ? 'there is 1' : `there are ${app.show.cueLists.length}`})` };
  const needList = () => ({ ok: false, said: 'No cue list to play yet: select lights, set them, record' });
  switch (c.action) {
    // (as on MA: Clear with nothing set lets go of the selection; with something set it says
    // what stays selected, "@ 50" then went to all 47 lights without a word)
    case 'clear': {
      if (!Object.keys(app.programmer).length) { const n = app.selected.length; app.selectNone(); return { ok: true, said: n ? 'Nothing set: the selection let go' : 'Nothing to clear' }; }
      app.clearProgrammer();
      return { ok: true, said: app.selected.length ? `Cleared (${app.selected.length} still selected: clear again lets go)` : 'Cleared' };
    }
    case 'releaseall': app.releaseAll(); return { ok: true, said: 'Released everything' };
    case 'lowlight': app.lowlight = app.lowlight > 0 ? 0 : 0.15; return { ok: true, said: app.lowlight > 0 ? `Lowlight on${app.highlight ? '' : ' (with Highlight)'}` : 'Lowlight off' };
    case 'record': {
      // (where it goes: the list asked for, the one Live plays, else the one open; the same
      // for the cue's number being taken: a second "record cue 12" said nothing to record)
      const into = c.list ? list : app.liveList ?? app.list;
      if (c.cue !== undefined && into) { const k = cueAt(into, c.cue); if (k >= 0) return { ok: false, said: `${into.name} has cue ${fmtNum(c.cue)} (${into.cues[k].name}): update cue ${fmtNum(c.cue)}, or another number` }; }
      if (!app.record(into?.id, { num: c.cue, fade: c.time, name: c.label, cueOnly: c.cueOnly })) return { ok: false, said: 'Nothing to record yet' };
      const l = into ?? app.list;
      return { ok: true, said: `Recorded${c.cue !== undefined ? ` cue ${fmtNum(c.cue)}` : ''} into ${l?.name ?? 'a new list'}${c.cueOnly ? ' (cue only)' : ''}${app.recordedAside ? ' (the play stays where it is; Clear lets go of your changes)' : ''}${reachSaid(app, 'record cue only')}` };
    }
    case 'update': {
      if (c.cue === undefined) { const r = app.updateOnStage(c.list ? list : undefined, { cueOnly: c.cueOnly }); return r.ok ? { ...r, said: r.said + reachSaid(app, 'update cue only') } : r; }
      if (!list) return needList();
      const k = cueAt(list, c.cue);
      if (k < 0) return { ok: false, said: `${list.name} has no cue ${fmtNum(c.cue)}` };
      return app.updateCue(list.cues[k].id, list.id, { cueOnly: c.cueOnly }) ? { ok: true, said: `Updated cue ${fmtNum(c.cue)} in ${list.name}${c.cueOnly ? ' (cue only)' : ''}${reachSaid(app, `update cue ${fmtNum(c.cue)} cue only`)}` } : { ok: false, said: 'Nothing changed to update' };
    }
    case 'label': {
      if (!list) return needList();
      const k = cueAt(list, c.cue!);
      if (k < 0) return { ok: false, said: `${list.name} has no cue ${fmtNum(c.cue!)}` };
      app.checkpoint(); list.cues[k].name = c.label!; app.markDirty(0);
      return { ok: true, said: `Cue ${fmtNum(c.cue!)} is "${c.label}" now` };
    }
    // copy cue 1 at cue 10 (a copy with its own number), move cue 3 to cue 9 (the same cue, renumbered)
    case 'copy': case 'move': {
      if (!list) return needList();
      const k = cueAt(list, c.cue!);
      if (k < 0) return { ok: false, said: `${list.name} has no cue ${fmtNum(c.cue!)}` };
      const q = list.cues[k];
      if (cueAt(list, c.to!) >= 0) return { ok: false, said: `${list.name} has a cue ${fmtNum(c.to!)} already (${list.cues[cueAt(list, c.to!)].name})` };
      app.checkpoint();
      freezeNumbers(list);
      const play = isPlay(list), before = play ? list.cues.map((x) => ({ id: x.id, values: x.values })) : null;
      // (a copy in a play: "status" takes the look cue 5 plays with, every light it had there; else
      // only what it sets, which may look different where it goes, R22-5)
      const look = play ? trackedValues(list.cues, k) : undefined;
      // (the list's own copy of it: what's pushed into a reactive list isn't the object handed in)
      let it = q;
      if (c.action === 'copy') { list.cues.push({ ...JSON.parse(JSON.stringify(q)), ...(c.status && look ? { values: look } : {}), id: newId('c') }); it = list.cues[list.cues.length - 1]; }
      const bad = setNumber(list, it, c.to!);
      if (bad) { if (c.action === 'copy') list.cues.splice(list.cues.indexOf(it), 1); return { ok: false, said: bad }; }
      let differ = 0;
      if (c.action === 'copy' && look && !c.status) { const now = trackedValues(list.cues, list.cues.indexOf(it)); for (const id in look) if (JSON.stringify(now[id] ?? {}) !== JSON.stringify(look[id])) differ++; }
      if (before) app.noteTracked(list, c.action === 'copy' ? 'paste' : 'move', before, c.action === 'copy' ? [it.id] : [], c.action === 'copy' ? Object.keys(it.values) : null, !!c.cueOnly);
      app.markDirty(0);
      const also = differ ? ` (${differ} light${differ > 1 ? 's look' : ' looks'} different there: it brings only its own values; copy cue ${fmtNum(c.cue!)} at cue ${fmtNum(c.to!)} status takes the look as it plays)` : '';
      return { ok: true, said: c.action === 'copy' ? `Copied cue ${fmtNum(c.cue!)} ${q.name} to cue ${fmtNum(c.to!)}${c.status ? ' as it plays' : ''}${c.cueOnly ? ' (cue only)' : ''}${also}${reachSaid(app, `copy cue ${fmtNum(c.cue!)} at cue ${fmtNum(c.to!)} cue only`)}` : `Cue ${q.name} is cue ${fmtNum(c.to!)} now${reachSaid(app)}` };
    }
    case 'goto': case 'delete': case 'time': {
      if (!list) return needList();
      // a scene of the play: its first cue, a quiet jump like any other
      if (c.action === 'goto' && c.scene !== undefined) {
        const s = findScene(list, c.scene);
        if (!s) { const all = scenesOf(list); return { ok: false, said: all.length ? `${list.name} has no scene "${c.scene}". Its scenes: ${all.slice(0, 6).map((x) => x.name).join(', ')}${all.length > 6 ? ', …' : ''}` : `${list.name} has no scenes yet: a cue's settings, Starts a scene` }; }
        app.jump(list.id, s.at);
        return { ok: true, said: `${s.name}: cue ${cueNumber(list, s.at)} ${list.cues[s.at].name} in ${list.name}${app.safeNote(list.id)}` };
      }
      const k = cueAt(list, c.cue!);
      if (k < 0) return { ok: false, said: `${list.name} has no cue ${fmtNum(c.cue!)}` };
      const q = list.cues[k];
      if (c.action === 'goto') { app.jump(list.id, k); return { ok: true, said: `Cue ${fmtNum(c.cue!)} ${q.name} in ${list.name}${app.safeNote(list.id)}` }; }
      app.checkpoint();
      if (c.action === 'delete') {
        freezeNumbers(list);
        const before = isPlay(list) ? list.cues.map((x) => ({ id: x.id, values: x.values })) : null;
        list.cues.splice(k, 1); app.cueSel = app.cueSel.filter((id) => id !== q.id);
        if (before) app.noteTracked(list, 'delete', before, [], Object.keys(q.values), !!c.cueOnly);
        app.markDirty(0);
        return { ok: true, said: `Deleted cue ${fmtNum(c.cue!)} ${q.name}${c.cueOnly ? ' (cue only: the next cue keeps its look)' : ''} (Undo brings it back)${reachSaid(app, `delete cue ${fmtNum(c.cue!)} cue only`)}` };
      }
      if (c.time !== undefined) q.fade = c.time;
      if (c.delay !== undefined) { if (c.delay > 0) q.delay = c.delay; else delete q.delay; }
      app.markDirty(0);
      const said = [c.time !== undefined ? `fades in ${fmtNum(c.time)} s` : '', c.delay !== undefined ? (c.delay > 0 ? `waits ${fmtNum(c.delay)} s first` : 'starts at once') : ''].filter(Boolean).join(', ');
      return { ok: true, said: `Cue ${fmtNum(c.cue!)} ${said}` };
    }
    // (GO on the last cue and Back on the first did nothing and said they had)
    case 'go': {
      if (!list) return needList();
      const st = app.engine.status(list.id);
      if (st.running && !st.releasing && list.end === 'stop' && list.cues.length && st.index >= list.cues.length - 1) return { ok: false, said: `${list.name} is on its last cue: release lets it go, then GO starts it again` };
      app.go(list.id); return { ok: true, said: `GO ${list.name}${app.safeNote(list.id)}` };
    }
    case 'backtime': { const said = app.setBackTime(c.value ?? ''); return said ? { ok: true, said } : { ok: false, said: 'back time takes seconds from 0 to 60, or "cue"' }; }
    case 'back': {
      if (!list) return needList();
      const st = app.engine.status(list.id);
      if (!st.running) return { ok: false, said: `${list.name} isn't playing` };
      if (st.index <= 0) return { ok: false, said: `${list.name} is on its first cue` };
      app.back(list.id); return { ok: true, said: `Back ${list.name}` };
    }
    case 'release': if (!list) return needList(); app.release(list.id); return { ok: true, said: `Released ${list.name}` };
    case 'blackout': app.setBlackout(!app.blackout); return { ok: true, said: app.blackout ? 'Blackout' : 'Blackout off' };
    case 'highlight': app.highlight = !app.highlight; return { ok: true, said: app.highlight ? 'Highlight on' : 'Highlight off' };
    case 'undo': {
      if (!app.canUndo) return { ok: false, said: 'Nothing to undo' };
      app.undo();
      // (what it undid: the last change to the show, which may not be the last command)
      return { ok: true, said: app.stepSaid ? `Undone: ${app.stepSaid}` : 'Undone' };
    }
    case 'redo': {
      if (!app.canRedo) return { ok: false, said: 'Nothing to redo' };
      app.redo();
      return { ok: true, said: app.stepSaid ? `Redone: ${app.stepSaid}` : 'Redone' };
    }
    case 'help': return { ok: true, said: 'Try: 5 @ full · 1 thru 4 @ 50 (one digit is tens: @ 5 is 50 %, @ 05 is 5 %) · 1 - 3 · group 2 @ out · 1.3 thru 1.8 · record cue 5 · goto cue 5 · goto scene 4 · update · back time 2 · warmer 10 · dimmer 20 · next · clear · release all · undo' };
    case 'next': case 'prev': {
      app.stepSel(c.action === 'next' ? 1 : -1);
      const f = app.show.fixtures.find((x) => x.id === app.selected[0]), all = app.stepAll;
      return f ? { ok: true, said: `${f.num ?? ''} ${f.name}${all ? ` (${all.indexOf(f.id) + 1} of ${all.length})` : ''}`.trim() } : { ok: false, said: 'No lights yet' };
    }
  }
  return undefined;
}

// How far the last edit tracked into the cues after it, for the reply; with what to type to keep it
// to that cue
function reachSaid(app: App, instead?: string): string {
  const t = app.trackSaid;
  return t ? `. ${t}${instead ? ` (${instead} keeps it to this cue)` : ''}` : '';
}

// Lights and cells picked ("1 thru 4", "group 2", "1.3 thru 1.8", "- 3"): the selection, said;
// what's wrong with it said instead
function commandPick(app: App, c: Command, said: string[], gaps: number[], tail: string[]): Said | undefined {
  const steps = c.steps!;
  const fx = app.show.fixtures;
  numberFixtures(fx);
  const lightNo = (n: number) => byNum(fx, n);
  const problems: string[] = [];
  for (const st of steps) {
    // (a number without a light: in a run with others it's a gap, skipped as desks do; all on
    // its own it's said)
    const nums = st.pick.fixtures, have = nums.filter((n) => lightNo(n));
    if (nums.length && !have.length) problems.push(nums.length === 1 ? `no light ${nums[0]}` : `no lights ${nums[0]} to ${nums[nums.length - 1]}`);
    else gaps.push(...nums.filter((n) => !lightNo(n)));
    st.pick.fixtures = have;
    for (const n of st.pick.cells.map((x) => x.fixture)) if (!lightNo(n)) problems.push(`no light ${n}`);
    for (const g of st.pick.groups) if (!groupByNumber(app.show.groups, g)) problems.push(`no group ${g}`);
    for (const x of st.pick.cells) {
      const f = lightNo(x.fixture);
      if (!f) continue;
      const n = app.caps(f.id).cells, over = x.cells.filter((k) => k >= n);
      if (n < 2) problems.push(`light ${x.fixture} has no cells`);
      else if (over.length) problems.push(`light ${x.fixture} has only ${n} cells (${x.fixture}.1 to ${x.fixture}.${n})`);
    }
  }
  if (problems.length) return { ok: false, said: [...new Set(problems)].join('; ') };
  // the steps one after the other, from nothing or from what's selected; cells by light
  let ids = c.base === 'current' ? [...app.selected] : [];
  const outHit: string[] = [], outMiss: string[] = [];
  const cells = new Map<string, number[]>(c.base === 'current' ? Object.entries(app.cellSel) : []);
  for (const st of steps) {
    // whole lights, and cells by light (a group of cells: its cells on each of its lights)
    const whole: string[] = [], picks: { id: string; cells: number[] }[] = [];
    // ("all" while stepping through a selection is that selection again, as on MA and MagicQ)
    if (st.pick.all) whole.push(...(app.stepAll ?? fx.map((f) => f.id)));
    for (const n of st.pick.fixtures) whole.push(lightNo(n)!.id);
    for (const g of st.pick.groups) {
      const grp = groupByNumber(app.show.groups, g);
      if (!grp) continue;
      if (!grp.cells?.length) { whole.push(...grp.fixtures); continue; }
      for (const id of grp.fixtures) { const n = app.caps(id).cells, cs = grp.cells.filter((k) => k < n); if (n > 1 && cs.length) picks.push({ id, cells: cs }); }
    }
    for (const x of st.pick.cells) picks.push({ id: lightNo(x.fixture)!.id, cells: x.cells });
    if (st.sign === '+') {
      for (const id of whole) { if (!ids.includes(id)) ids.push(id); cells.delete(id); }
      for (const x of picks) {
        if (!ids.includes(x.id)) ids.push(x.id);
        const had = cells.get(x.id) ?? [];
        cells.set(x.id, [...had, ...x.cells.filter((k) => !had.includes(k))]);
      }
    } else {
      for (const id of whole) (ids.includes(id) ? outHit : outMiss).push(id);
      ids = ids.filter((id) => !whole.includes(id));
      for (const id of whole) cells.delete(id);
      for (const x of picks) {
        const left = (cells.get(x.id) ?? []).filter((k) => !x.cells.includes(k));
        if (left.length) cells.set(x.id, left); else { cells.delete(x.id); ids = ids.filter((y) => y !== x.id); }
      }
    }
  }
  if (c.thin) { const { step, offset } = c.thin; ids = ids.filter((_, k) => k % step === offset); for (const id of [...cells.keys()]) if (!ids.includes(id)) cells.delete(id); }
  // cells on some lights and whole lights next to them can't go in one selection (what would a
  // colour do to the whole ones?): said, not guessed
  if (cells.size && ids.some((id) => !cells.has(id))) return { ok: false, said: 'cells and whole lights in one command: say them one after the other (1.3 thru 1.8, then 5 @ 50)' };
  app.selected = ids;
  app.cellSel = Object.fromEntries([...cells].filter(([id]) => ids.includes(id)));
  const nc = [...cells.values()].reduce((a, x) => a + x.length, 0);
  said.push(ids.length ? `${ids.length} light${ids.length > 1 ? 's' : ''}${nc ? `, ${nc} cell${nc > 1 ? 's' : ''}` : ''}` : 'nothing selected');
  // (what "-" took out, said: "1-4" is light 1 without 4 here, as on MA and Eos; one that wasn't
  // in it said so, with how a run is typed: "1-5" read as light 1 said "5 taken out")
  const noOf = (id: string) => app.show.fixtures.find((f) => f.id === id)?.num ?? app.show.fixtures.findIndex((f) => f.id === id) + 1;
  if (outHit.length && outHit.length <= 3) tail.push(`(${outHit.map(noOf).join(', ')} taken out)`);
  if (outMiss.length && outMiss.length <= 3) {
    const from = steps.find((st) => st.sign === '+')?.pick.fixtures, to = noOf(outMiss[0]);
    const run = from?.length === 1 && outMiss.length === 1 && from[0] < to ? `; a run is ${from[0]} thru ${to}` : '';
    tail.push(`(${outMiss.map(noOf).join(', ')} wasn't in it${run})`);
  }
  return undefined;
}

// A level for the selection ("@ 50", "@ +10")
function commandLevel(app: App, c: Command, said: string[], tail: string[]): Said | undefined {
  const level = c.level!;
  if (!app.selected.length) return { ok: false, said: 'Select lights first (1 thru 4, group 2)' };
  if ('abs' in level) { if (level.abs === 0) app.off(); else app.set({ intensity: level.abs }); }
  else app.nudge('intensity', level.rel);
  said.push('abs' in level ? `at ${Math.round(level.abs * 100)}%` : `${level.rel > 0 ? '+' : ''}${Math.round(level.rel * 100)}%`);
  if ('abs' in level && level.asked) tail.push(`(${level.asked} is more than full)`);
  // (a group master pulled down holds some of them lower: said, or "5 @ full" staying dim is a mystery)
  const down = app.show.groups.filter((g) => (app.groupMasters[g.id] ?? 1) < 0.995 && g.fixtures.some((id) => app.selected.includes(id)));
  if (down.length) tail.push(`(${down.map((g) => `${g.name}'s master at ${Math.round(app.groupMasters[g.id] * 100)}%`).join(', ')})`);
  return undefined;
}
