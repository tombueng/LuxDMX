// The console's command line, the way desks take it: lights by number (their fixture number,
// model/numbers.ts), "thru" for a run, "+" and "-" to add and take out (in the order said), "group 2",
// "all", "1.3" for cell 3 of light 1 (a sub-fixture), "@" and a level, and a few words on their
// own: clear, record, update, go / back / release (a list by its number), blackout, highlight,
// next / prev (one light of the selection at a time), undo (oops), help (?). Cues by their number (5, 2.5), in the list
// Live plays or "list 2": goto cue 5, record cue 5 (time 3), update cue 5, delete cue 5, cue 5 time 3.
// Levels as on ETC and ChamSys desks: "@ 5" is 50 % (one digit is tens), "@ 05" or "@ 5%" is 5 %,
// "@ 75", "@ full", "@ out", "@ +10" / "@ -10" from where each light is; "full" and "out" also
// without the "@". Parsing only: the app does what it says (app.runCommand).

// (`asked`: more than full was typed, 150: it's full, and said so)
export type Level = { abs: number; asked?: number } | { rel: number };
export interface Pick { fixtures: number[]; groups: number[]; cells: { fixture: number; cells: number[] }[]; all?: boolean }
// One step of a selection: add it, or take it out. `base`: start from nothing (a new selection)
// or from what's selected now (a command starting with + or -).
export interface Step { sign: '+' | '-'; pick: Pick }
export interface Command {
  steps?: Step[];
  base?: 'new' | 'current';
  level?: Level;            // on what was said, or on the selection
  action?: 'backtime' | 'clear' | 'record' | 'go' | 'back' | 'release' | 'releaseall' | 'blackout' | 'highlight' | 'lowlight' | 'update' | 'next' | 'prev' | 'goto' | 'delete' | 'time' | 'undo' | 'redo' | 'help' | 'label' | 'copy' | 'move'
    | 'cueset' | 'load' | 'hold' | 'dnote' | 'renumber' | 'recgroup' | 'recpreset' | 'updpreset';
  list?: number;            // which list (from 1); none: the one Live plays
  cue?: number;             // a cue by its number (goto, record, update, delete, time)
  cueTo?: number;           // a run of cues, "cue 10 thru 25" (time, delay, follow, delete, copy, R55-6): the last one
  spread?: number;          // "cue 1 delay 0 thru 2": the delay fanned over the cue's lights, the last 2 s later (R55-5)
  group?: number;           // "record group 6": the group's number (R55-8)
  preset?: string;          // "update preset 22" / "update preset blue": the preset by number or name (R55-8)
  time?: number;            // a fade in seconds (cue 5 time 3, record cue 5 time 3)
  fadeOut?: number;         // up and down: "cue 5 time 3/5" fades up in 3 s, down in 5
  empty?: boolean;          // "record cue 12.5 empty": a cue that sets nothing (a GO point to fill later)
  // "cue 5 note ...", "cue 5 follow 2", "cue 5 scene "Act 3"", "cue 5 block", "cue 5 page 34",
  // "cue 5 up 3" / "cue 5 down 5": what changes on that cue (null: taken away; follow null: wait for GO)
  set?: { note?: string | null; follow?: number | null; scene?: string | null; block?: boolean; page?: string | null; fade?: number; fadeOut?: number };
  delay?: number;           // seconds before the fade starts (cue 5 delay 2, cue 5 time 3 delay 1)
  to?: number;              // copy cue 1 at cue 10, move cue 3 to cue 9: the new number
  aim?: { pan?: number; tilt?: number };   // degrees from the middle (pan 30, tilt -45), on what was said or the selection
  thin?: { step: number; offset: number };   // odd, even, "/ 3": every 2nd / 3rd of what's picked (in its order)
  scene?: string;           // goto scene 4, goto scene forest, goto act 2: a scene of the play by its name or place
  label?: string;           // a cue's name, in quotes (record cue 5 "Verse", cue 5 "Chorus"), or after "label"
  cueOnly?: boolean;        // "cue only" (record, update, delete in a play): the cues after it look as they did
  status?: boolean;         // "copy cue 5 at cue 9 status": the copy takes the look cue 5 plays with, not only its own values
  value?: string;           // "back time 2" / "back time cue": what was typed after it
  shift?: { by: 'warmer' | 'cooler' | 'brighter' | 'dimmer'; pct: number };   // "warmer 10", "group 2 dimmer 20": from where each light is, in per cent
  error?: string;
}

const WORDS: Record<string, string> = {
  thru: 'thru', through: 'thru', t: 'thru', '>': 'thru', to: 'thru',
  at: '@', '@': '@', full: 'full', ff: 'full', out: 'out',
  group: 'group', g: 'group', grp: 'group', all: 'all',
  clear: 'clear', clr: 'clear', record: 'record', rec: 'record', update: 'update', upd: 'update',
  go: 'go', back: 'back', release: 'release', rel: 'release', blackout: 'blackout', bo: 'blackout',
  highlight: 'highlight', hl: 'highlight', list: 'list', l: 'list',
  next: 'next', prev: 'prev', previous: 'prev', last: 'prev',
  goto: 'goto', cue: 'cue', q: 'cue', time: 'time', delay: 'delay', wait: 'delay', delete: 'delete', del: 'delete',
  pan: 'pan', tilt: 'tilt', odd: 'odd', even: 'even', '/': '/',
  undo: 'undo', oops: 'undo', redo: 'redo', help: 'help', '?': 'help', copy: 'copy', cp: 'copy', move: 'move', mv: 'move',
  renumber: 'renumber', renum: 'renumber', preset: 'preset', pal: 'preset', palette: 'preset', pre: 'preset',
  only: 'only', status: 'status', empty: 'empty', warmer: 'warmer', cooler: 'cooler', colder: 'cooler', brighter: 'brighter', dimmer: 'dimmer', darker: 'dimmer',
  // (desk words from MA and Eos: store is record, fade is time, a fixture or channel number is just
  // the number, "release all" and "off" let go of everything; lowlight as the panel's button)
  store: 'record', sto: 'record', fade: 'time', lowlight: 'lowlight', ll: 'lowlight', off: 'releaseall', releaseall: 'releaseall',
  fixture: '', fix: '', fixt: '', chan: '', ch: '', channel: '',
};

// "-" takes out, as on MA and Eos desks ("1-4" is light 1 without 4; a run is "1 thru 4" or "1>4").
function tokens(text: string): string[] {
  // (a comma between digits is a point: a German keypad's decimal key types one, "22,3", "@ 50,5")
  // ("go to" is goto as on Eos, "to" read as thru; "release all" one word; desk words that only name
  // what the number is, fixture, chan, dropped)
  return text.toLowerCase().replace(/(\d),(\d)/g, '$1.$2').replace(/\bgo\s+to\b/g, 'goto').replace(/\brel(?:ease)?\s+all\b/g, 'releaseall')
    .replace(/°/g, ' ').replace(/%/g, ' % ').replace(/([@+\-.>/])/g, ' $1 ').split(/\s+/).filter(Boolean).map((t) => WORDS[t] ?? t).filter(Boolean);
}
// (a number a light, a cell, a group or a cue can have: no bigger than 99999, so a typo of twenty
// digits is said, not counted to)
const isNum = (t: string | undefined) => t !== undefined && /^\d{1,5}$/.test(t);
const empty = (): Pick => ({ fixtures: [], groups: [], cells: [] });
// (a run: at most this long, "1 thru 999999999" is a typo, not a selection)
export const MAX_RUN = 10000;
const run = (a: number, b: number) => { const out: number[] = []; const s = b >= a ? 1 : -1; for (let k = a; ; k += s) { out.push(k); if (k === b) break; } return out; };
const tooLong = (a: number, b: number) => Math.abs(b - a) >= MAX_RUN;
const pushAll = (to: number[], xs: number[]) => { for (const x of xs) to.push(x); };

function levelOf(v: string[]): Level | string {
  const bad = `"${v.join(' ')}" isn't a level: 5 (50 %), 05 (5 %), 75, full, out, +10`;
  if (v[v.length - 1] === '%') { const n = v.slice(0, -1); if (n.length === 1 && /^\d+(\.\d+)?$/.test(n[0])) return { abs: Math.min(100, +n[0]) / 100 }; return bad; }
  if (v.length === 1 && v[0] === 'full') return { abs: 1 };
  if (v.length === 1 && v[0] === 'out') return { abs: 0 };
  if (v.length === 1 && /^\d+$/.test(v[0])) { const n = v[0].length === 1 ? +v[0] * 10 : +v[0]; return n > 100 ? { abs: 1, asked: n } : { abs: n / 100 }; }   // (one digit: tens)
  if (v.length === 2 && (v[0] === '+' || v[0] === '-') && /^\d+$/.test(v[1])) return { rel: (v[0] === '+' ? 1 : -1) * Math.min(100, +v[1]) / 100 };
  // (three or more decimals is a typo, a patch typed here maybe: 1.201 dimmed the light to 1 %)
  if (v.length === 3 && isNum(v[0]) && v[1] === '.' && /^\d{3,}$/.test(v[2])) return `"${v.join('')}" isn't a level (two decimals at most: 50.5). Addresses are set in the light's patch`;
  if (v.length === 3 && isNum(v[0]) && v[1] === '.' && isNum(v[2])) return { abs: Math.min(100, +`${v[0]}.${v[2]}`) / 100 };
  return bad;
}

// (a word it doesn't know, cut short: 3000 characters ran across the panels)
const unknown = (w: string) => `"${w.length > 24 ? `${w.slice(0, 24)}…` : w}"? Try 1 thru 4 @ 50, group 2, goto cue 5, go, clear`;
const SHIFTS = ['warmer', 'cooler', 'brighter', 'dimmer'];
const ACTS = ['clear', 'record', 'go', 'back', 'release', 'releaseall', 'blackout', 'highlight', 'lowlight', 'update', 'next', 'prev', 'goto', 'delete', 'undo', 'redo', 'help', 'copy', 'move', 'renumber'];
const PLAIN = ['clear', 'releaseall', 'blackout', 'highlight', 'lowlight', 'next', 'prev', 'undo', 'redo', 'help'];
function actionOf(t: string[]): Command {
  let action: string | undefined, list: number | undefined, cue: number | undefined, time: number | undefined, delay: number | undefined, to: number | undefined, fadeOut: number | undefined, i = 0;
  let cueTo: number | undefined, spread: number | undefined, group: number | undefined, preset: string | undefined;
  let cueOnly = false, status = false, empty = false;
  // (a number, "2.5" too)
  const num = () => { if (!isNum(t[i])) return undefined; let s = t[i++]; if (t[i] === '.' && isNum(t[i + 1])) { s += `.${t[i + 1]}`; i += 2; } return +s; };
  while (i < t.length) {
    const w = t[i++];
    if (w === 'list') { const n = num(); if (n === undefined || n < 1 || !Number.isInteger(n)) return { error: 'list takes a number from 1' }; list = n; continue; }
    // ("update cue only", "delete cue 5 cue only": as on a desk, the cues after it stay as they were)
    if (w === 'cue' && t[i] === 'only') { cueOnly = true; i++; continue; }
    if (w === 'status') { status = true; continue; }
    if (w === 'cue') { const n = num(); if (n === undefined || !(n > 0)) return { error: 'cue takes a number (5, 2.5)' }; cue = n; continue; }
    // a run of cues (R55-6): "cue 10 thru 25 time 3", "delete cue 3 thru 5", "copy cue 1 thru 2 at cue 10"
    // (move takes "to" for its new number, and "to" reads as thru: only copy with an "at" after it)
    if (w === 'thru' && cue !== undefined && cueTo === undefined && to === undefined && (action === 'copy' ? t.slice(i).includes('@') : action !== 'move')) {
      if (t[i] === 'cue') i++;
      const n = num(); if (n === undefined || !(n > 0)) return { error: `cue ${cue} thru what? cue ${cue} thru ${cue + 5} time 3` };
      if (tooLong(cue, n)) return { error: `a run of at most ${MAX_RUN} cues` };
      cueTo = n; continue;
    }
    // record group 6, store group 6 "Spots"; record preset "Teal"; update preset 22, update preset blue (R55-8)
    if (w === 'group' && action === 'record' && cue === undefined) { const n = num(); if (n === undefined || n < 1 || !Number.isInteger(n)) return { error: 'record group takes a number from 1: record group 6 "Spots"' }; group = n; continue; }
    if (w === 'preset' && (action === 'record' || action === 'update') && cue === undefined) {
      const rest = t.slice(i).join(' ').trim(); i = t.length;
      if (action === 'update' && !rest) return { error: 'update which preset? update preset 22, update preset blue' };
      preset = rest; continue;
    }
    // (copy cue 1 at cue 10, move cue 3 to 9: "at" and "to" came in as @ and thru)
    if ((w === '@' || w === 'thru') && (action === 'copy' || action === 'move') && cue !== undefined && to === undefined) {
      if (t[i] === 'cue') i++;
      const n = num(); if (n === undefined || !(n > 0)) return { error: `${action} cue ${cue} to what number? ${action} cue ${cue} at cue 10` }; to = n; continue;
    }
    if (w === 'delay' || w === 'wait') {
      const n = num(); if (n === undefined || n > 3600) return { error: 'delay takes seconds (2, 0.5)' }; delay = n;
      // ("delay 0 thru 2": the first light at 0 s, the last at 2 s, the others between, R55-5)
      if (t[i] === 'thru') { i++; const b = num(); if (b === undefined || b > 3600 || b < n) return { error: `delay ${n} thru what? delay 0 thru 2: the first light at once, the last after 2 s` }; spread = b - n; }
      continue;
    }
    if (w === 'time') {
      const n = num(); if (n === undefined || n > 3600) return { error: 'time takes seconds (3, 0.5)' }; time = n;
      // (up and down, as on a desk: "time 3/5")
      if (t[i] === '/') { i++; const d = num(); if (d === undefined || d > 3600) return { error: 'time 3/5: up in 3 s, down in 5 s' }; fadeOut = d; }
      continue;
    }
    if (w === 'empty') { empty = true; continue; }
    if (ACTS.includes(w) && !action) {
      action = w;
      // (a number straight after: "go 2" is list 2, "goto 5" cue 5)
      if (isNum(t[i])) {
        if (['go', 'back', 'release'].includes(w)) { const n = num()!; if (n < 1 || !Number.isInteger(n)) return { error: `"${w}" takes a list number or nothing` }; list = n; }
        // ("goto 5", and as on ETC desks "record 5", "update 5", "delete 5": cue 5)
        else if (['goto', 'record', 'update', 'delete', 'copy', 'move'].includes(w)) { const n = num()!; if (!(n > 0)) return { error: 'cue takes a number (5, 2.5)' }; cue = n; }
        else return { error: `"${w}" takes ${PLAIN.includes(w) ? 'nothing after it' : '"cue" and a number'}` };
      }
      continue;
    }
    return { error: unknown(w) };
  }
  if (action === 'go' && cue !== undefined) action = 'goto';             // ("go cue 5": to cue 5)
  if (action === 'record' && group !== undefined) action = 'recgroup';
  else if (action === 'record' && preset !== undefined) action = 'recpreset';
  else if (action === 'update' && preset !== undefined) action = 'updpreset';
  if ((action === 'recgroup' || action === 'recpreset' || action === 'updpreset') && (list !== undefined || time !== undefined || delay !== undefined || cueOnly || empty)) return { error: `${action === 'updpreset' ? 'update' : 'record'} ${action === 'recgroup' ? 'group' : 'preset'} takes nothing more${action === 'recgroup' ? ' than its number and a name: record group 6 "Spots"' : ''}` };
  if (action === 'renumber' && (cue !== undefined || time !== undefined || delay !== undefined)) return { error: '"renumber" takes a list or nothing: renumber, renumber list 2' };
  if (cueTo !== undefined && action !== undefined && !['delete', 'copy'].includes(action)) return { error: `a run of cues goes with time, delay, follow, delete and copy: cue ${cue} thru ${cueTo} time 3` };
  if (spread !== undefined && cueTo !== undefined) { /* (a run of cues: each gets the same spread) */ }
  if (!action) {
    if (cue !== undefined && (time !== undefined || delay !== undefined)) action = 'time';
    else if (cue !== undefined) return { cue, ...(list !== undefined ? { list } : {}), error: `cue ${cue} what? goto cue ${cue}, update cue ${cue}, delete cue ${cue}, cue ${cue} time 3, cue ${cue} delay 2, cue ${cue} "Chorus"` };
    else return { error: 'list what? go list 2, goto list 2 cue 5' };
  }
  if (PLAIN.includes(action) && (list !== undefined || cue !== undefined || time !== undefined)) return { error: `"${action}" takes nothing after it` };
  if ((action === 'goto' || action === 'delete') && cue === undefined) return { error: `"${action}" takes a cue: ${action} cue 5` };
  if ((action === 'copy' || action === 'move') && (cue === undefined || to === undefined)) return { error: `${action} cue 1 at cue 10: which cue, and its new number` };
  if (['go', 'back', 'release'].includes(action) && time !== undefined) return { error: `"${action}" takes a list number or nothing` };
  if (time !== undefined && action !== 'time' && action !== 'record') return { error: `"time" goes with a cue: cue 5 time 3` };
  if (delay !== undefined && action !== 'time') return { error: `"delay" goes with a cue: cue 5 delay 2${action === 'record' ? ' (after it is recorded)' : ''}` };
  if (cueOnly && !['record', 'update', 'delete', 'copy'].includes(action)) return { error: '"cue only" goes with record, update, delete or copy: update cue only' };
  if (status && action !== 'copy') return { error: '"status" goes with copy: copy cue 5 at cue 9 status' };
  if (empty && action !== 'record') return { error: '"empty" goes with record: record cue 12.5 empty' };
  if (fadeOut !== undefined && action !== 'time') return { error: '"time 3/5" goes with a cue: cue 5 time 3/5' };
  const c: Command = { action: action as Command['action'] };
  if (empty) c.empty = true;
  if (fadeOut !== undefined) c.fadeOut = fadeOut;
  if (cueOnly) c.cueOnly = true;
  if (status) c.status = true;
  if (list !== undefined) c.list = list;
  if (cue !== undefined) c.cue = cue;
  if (cueTo !== undefined) { c.cueTo = Math.max(cue!, cueTo); c.cue = Math.min(cue!, cueTo); }
  if (spread !== undefined) c.spread = spread;
  if (group !== undefined) c.group = group;
  if (preset !== undefined) c.preset = preset;
  if (time !== undefined) c.time = time;
  if (delay !== undefined) c.delay = delay;
  if (to !== undefined) c.to = to;
  return c;
}

// What a cue gets from "cue 5 note ...", "cue 5 follow 2" and the like (R36-12); undefined: not one of those
// (a run of cues for follow, up, down, block: "cue 10 thru 25 follow 0", R55-6)
const CUE_SET = /^\s*(?:(?:list|l)\s+(\d+)\s+)?(?:cue|q)\s*(\d{1,5}(?:[.,]\d{1,3})?)(?:\s*(?:thru|through|>)\s*(?:(?:cue|q)\s*)?(\d{1,5}(?:[.,]\d{1,3})?))?\s+(note|follow|scene|act|block|unblock|page|up|down|fade\s*out)\b\s*(.*)$/i;
const unquote = (v: string) => v.trim().replace(/^["“„]([^"“”„]*)["“”]?$/, '$1').trim();
const OFF = /^(off|none|clear|-)$/i;
function cueSet(text: string): Command | undefined {
  const m = CUE_SET.exec(text);
  if (!m) return undefined;
  const c0 = Number(m[2].replace(',', '.')), c1 = m[3] ? Number(m[3].replace(',', '.')) : undefined, what = m[4].toLowerCase().replace(/\s+/g, ''), rest = m[5].trim(), list = m[1] ? Number(m[1]) : undefined;
  if (!(c0 > 0) || (c1 !== undefined && !(c1 > 0))) return { error: 'cue takes a number (5, 2.5)' };
  if (c1 !== undefined && ['note', 'scene', 'act', 'page'].includes(what)) return { error: `a run of cues goes with time, delay, follow, up, down, block, delete and copy: ${what} is one cue's` };
  const cue = c1 !== undefined ? Math.min(c0, c1) : c0;
  const at = { ...(list ? { list } : {}), ...(c1 !== undefined ? { cueTo: Math.max(c0, c1) } : {}) };
  const secs = (v: string) => { const n = Number(v.replace(/\s*s$/i, '').replace(',', '.')); return v !== '' && Number.isFinite(n) && n >= 0 && n <= 3600 ? n : undefined; };
  switch (what) {
    case 'note': { const v = unquote(rest); return { action: 'cueset', cue, ...at, set: { note: !v || OFF.test(v) ? null : v.slice(0, 500) } }; }
    case 'page': { const v = unquote(rest); return { action: 'cueset', cue, ...at, set: { page: !v || OFF.test(v) ? null : v.slice(0, 20) } }; }
    case 'follow': {
      if (/^(off|go|manual)$/i.test(rest)) return { action: 'cueset', cue, ...at, set: { follow: null } };
      const n = rest === '' ? 0 : secs(rest);
      return n === undefined ? { error: `follow takes seconds after its fade: cue ${m[2]} follow 2 (follow off: it waits for GO)` } : { action: 'cueset', cue, ...at, set: { follow: n } };
    }
    case 'scene': case 'act': {
      const v = unquote(rest);
      if (OFF.test(v)) return { action: 'cueset', cue, ...at, set: { scene: null } };
      if (!v) return { error: `which scene? cue ${m[2]} scene "Act 2"` };
      return { action: 'cueset', cue, ...at, set: { scene: (what === 'act' && !/^act\b/i.test(v) ? `Act ${v}` : v).slice(0, 80) } };
    }
    case 'block': if (rest && !/^(on|off)$/i.test(rest)) return { error: `cue ${m[2]} block, or cue ${m[2]} block off` }; return { action: 'cueset', cue, ...at, set: { block: !/^off$/i.test(rest) } };
    case 'unblock': return { action: 'cueset', cue, ...at, set: { block: false } };
    case 'up': { const n = secs(rest); return n === undefined ? { error: `up takes seconds: cue ${m[2]} up 3` } : { action: 'cueset', cue, ...at, set: { fade: n } }; }
    default: { const n = secs(rest); return n === undefined ? { error: `down takes seconds: cue ${m[2]} down 5` } : { action: 'cueset', cue, ...at, set: { fadeOut: n } }; }
  }
}

export function parseCommand(text: string): Command {
  const cs = cueSet(text); if (cs) return cs;
  // hold the running fades where they are, or let them go on (R36-11)
  if (/^\s*(hold|pause)\s*$/i.test(text)) return { action: 'hold' };
  // the cue GO plays next (R36-6): "next 14", "next cue 14", "load cue 14"; "next off" back to the one after
  const ld = /^\s*(?:next|load)\s+(?:cue\s*)?(\d{1,5}(?:[.,]\d{1,3})?|off|clear)\s*$/i.exec(text);
  if (ld) return /^(off|clear)$/i.test(ld[1]) ? { action: 'load' } : { action: 'load', cue: Number(ld[1].replace(',', '.')) };
  // a designer's note at the cue on stage (R36-12): "note warmer please"
  const dn = /^\s*note\s+(.+)$/i.exec(text);
  if (dn) return { action: 'dnote', value: unquote(dn[1]) };
  // the back time (R36-2): "back time 2", "back time cue" (the cue's own fade), "back time" alone: 1 s
  const bt = /^\s*back\s*time\b\s*(.*)$/i.exec(text);
  if (bt) {
    const v = bt[1].trim().toLowerCase().replace(/\s*s(ec(onds?)?)?$/, '');
    if (v !== '' && v !== 'cue' && !(Number.isFinite(Number(v.replace(',', '.'))) && Number(v.replace(',', '.')) >= 0 && Number(v.replace(',', '.')) <= 60)) return { error: 'back time takes seconds from 0 to 60, or "cue": back time 2' };
    return { action: 'backtime', value: v };
  }
  // a scene of a play: "goto scene 4", "go to act 2", "scene forest" (by its name or its place, the
  // words kept as typed; "list 2" in front for another list)
  const sc = /^\s*(?:(?:list|l)\s+(\d+)\s+)?(?:(?:goto|go\s*to|go)\s+)?(scene|sc|act)\b\s*(.*)$/i.exec(text);
  if (sc) {
    const what = sc[3].trim(), list = sc[1] ? Number(sc[1]) : undefined;
    if (!what) return { error: `which ${sc[2].toLowerCase() === 'act' ? 'act' : 'scene'}? goto scene 4, goto scene forest` };
    return { action: 'goto', scene: sc[2].toLowerCase() === 'act' ? `act ${what}`.slice(0, 80) : what.slice(0, 80), ...(list ? { list } : {}) };
  }
  // a cue's name: in quotes ("Verse", “Chorus”), or the rest after "label" (as on Eos); kept as typed
  let label: string | undefined;
  const q = /["“”„]([^"“”„]*)["“”]?/.exec(text) ?? /\b(?:label|name)\s+(.+)$/i.exec(text);
  if (q) { label = q[1].trim().slice(0, 60); text = text.slice(0, q.index) + text.slice(q.index + q[0].length); }
  const c = parseWords(text);
  if (label === undefined) return c.error ? { error: c.error } : c;
  // ("cue 5 "Chorus"": that cue's new name)
  if (!c.action && !c.steps && !c.level && c.cue !== undefined) return label ? { action: 'label', cue: c.cue, ...(c.list !== undefined ? { list: c.list } : {}), label } : { error: 'a name goes in quotes: cue 5 "Chorus"' };
  if (c.error) return { error: c.error };
  if (c.action === 'record' || c.action === 'recgroup' || c.action === 'recpreset') return label ? { ...c, label } : c;
  return { error: 'a name in quotes goes with a cue: record cue 5 "Verse", cue 5 "Chorus"' };
}
function parseWords(text: string): Command {
  const t = tokens(text);
  if (!t.length) return {};
  // (a time on its own, "fade 3": it quoted "time" back, a word not typed)
  if (t[0] === 'time') return { error: 'a fade goes with a cue: cue 5 time 3 (or fade 3)' };
  // a word on its own, or about a list and a cue
  if (ACTS.includes(t[0]) || t[0] === 'cue' || t[0] === 'list') return actionOf(t);
  const steps: Step[] = [];
  let i = 0, sign: '+' | '-' = '+', base: Command['base'] = 'new', thin: Command['thin'];
  if (t[0] === '+' || t[0] === '-') { base = 'current'; sign = t[0]; i = 1; }
  const put = (f: (p: Pick) => void) => {
    const last = steps[steps.length - 1];
    if (last && last.sign === sign) f(last.pick); else { const p = empty(); f(p); steps.push({ sign, pick: p }); }
  };
  while (i < t.length && t[i] !== '@' && t[i] !== 'full' && t[i] !== 'out' && t[i] !== 'pan' && t[i] !== 'tilt' && !SHIFTS.includes(t[i])) {
    const w = t[i];
    // (lights, then what to make of them, as on a desk: "1 thru 12 record group 6", "group 1 record preset", R55-8)
    if ((w === 'record' || w === 'update') && (t[i + 1] === 'group' || t[i + 1] === 'preset') && steps.length) {
      const a = actionOf(t.slice(i));
      if (a.error) return a;
      return { ...a, steps, base, ...(thin ? { thin } : {}) };
    }
    if (w === '+' || w === '-') { sign = w; i++; continue; }
    if (w === 'all') { put((p) => (p.all = true)); i++; continue; }
    // (every other one or every Nth of what's picked so far: odd red, even blue, review 17)
    if (w === 'odd' || w === 'even') { thin = { step: 2, offset: w === 'odd' ? 0 : 1 }; i++; continue; }
    if (w === '/') { if (!isNum(t[i + 1]) || +t[i + 1] < 2) return { error: '"/" takes a number from 2: 1 thru 12 / 3 is every third' }; thin = { step: +t[i + 1], offset: 0 }; i += 2; continue; }
    if (w === 'group') {
      if (!isNum(t[i + 1]) || +t[i + 1] < 1) return { error: 'group takes a number from 1' };
      const a = +t[i + 1];
      let b = a; i += 2;
      if (t[i] === 'thru' && isNum(t[i + 1])) { b = +t[i + 1]; i += 2; }
      if (b < 1) return { error: 'groups count from 1' };
      if (tooLong(a, b)) return { error: `a run of at most ${MAX_RUN}` };
      put((p) => pushAll(p.groups, run(a, b)));
      continue;
    }
    if (isNum(w)) {
      const a = +w;
      if (t[i + 1] === '.') {
        // cells: "1.3", "1.3 thru 1.16", "1.3 thru 16"
        if (!isNum(t[i + 2])) return { error: `"${a}." takes a cell number` };
        const c0 = +t[i + 2];
        let c1 = c0; i += 3;
        if (t[i] === 'thru') {
          if (isNum(t[i + 1]) && t[i + 2] === '.' && isNum(t[i + 3])) { if (+t[i + 1] !== a) return { error: 'a run of cells stays in one light' }; c1 = +t[i + 3]; i += 4; }
          else if (isNum(t[i + 1])) { c1 = +t[i + 1]; i += 2; }
          else return { error: '"thru" takes a number after it' };
        }
        if (a < 1) return { error: 'lights count from 1' };
        if (c0 < 1 || c1 < 1) return { error: 'cells count from 1' };
        if (tooLong(c0, c1)) return { error: `a run of at most ${MAX_RUN}` };
        put((p) => p.cells.push({ fixture: a, cells: run(c0, c1).map((k) => k - 1) }));
        continue;
      }
      let b = a; i++;
      if (t[i] === 'thru') { if (!isNum(t[i + 1])) return { error: '"thru" takes a number after it' }; b = +t[i + 1]; i += 2; }
      if (a < 1 || b < 1) return { error: 'lights count from 1' };
      if (tooLong(a, b)) return { error: `a run of at most ${MAX_RUN}` };
      put((p) => pushAll(p.fixtures, run(a, b)));
      continue;
    }
    return { error: unknown(w) };
  }
  const cmd: Command = {};
  if (steps.length) { cmd.steps = steps; cmd.base = base; }
  if (thin) { cmd.thin = thin; if (!steps.length) { cmd.steps = []; cmd.base = 'current'; } }
  // pan and tilt in degrees from the middle, before a level ("1 thru 4 pan 30 tilt -45 @ full")
  while (t[i] === 'pan' || t[i] === 'tilt') {
    const ax = t[i] as 'pan' | 'tilt';
    i++;
    let s = 1;
    if (t[i] === '-' || t[i] === '+') { if (t[i] === '-') s = -1; i++; }
    if (!isNum(t[i])) return { error: `${ax} takes degrees from the middle: pan 30, tilt -45` };
    let v = +t[i]; i++;
    if (t[i] === '.' && /^\d+$/.test(t[i + 1] ?? '')) { v = +`${v}.${t[i + 1]}`; i += 2; }
    if (v > 720) return { error: `${ax} ${v}°? At most 720 either way` };
    (cmd.aim ??= {})[ax] = s * v;
  }
  // "warmer 10", "cooler", "brighter 20", "dimmer 10 %": relative, from where each light is (10 % unless said)
  if (SHIFTS.includes(t[i])) {
    const by = t[i] as NonNullable<Command['shift']>['by'];
    let k = i + 1, pct = 10;
    if (isNum(t[k])) { pct = +t[k]; k++; if (t[k] === '.' && /^\d+$/.test(t[k + 1] ?? '')) { pct = +`${t[k - 1]}.${t[k + 1]}`; k += 2; } }
    if (t[k] === '%') k++;
    if (k < t.length) return { error: `nothing goes after "${by} ${pct}"` };
    if (!(pct > 0) || pct > 100) return { error: `${by} takes a per cent from 1 to 100: ${by} 10` };
    cmd.shift = { by, pct };
    return cmd;
  }
  if (i < t.length && t[i] !== '@' && t[i] !== 'full' && t[i] !== 'out') return { error: unknown(t[i]) };
  if (t[i] === 'full' || t[i] === 'out') {
    if (t.length > i + 1) return { error: `nothing goes after "${t[i]}"` };
    cmd.level = { abs: t[i] === 'full' ? 1 : 0 };
  } else if (t[i] === '@') {
    const v = t.slice(i + 1);
    if (!v.length) return { error: '"@" takes a level: 5 (50 %), 05 (5 %), 75, full, out, +10' };
    const l = levelOf(v);
    if (typeof l === 'string') return { error: l };
    cmd.level = l;
  }
  if (!cmd.steps && !cmd.level && !cmd.aim && !cmd.shift) return { error: 'say which lights (1 thru 4, group 2, 1.3) or a level (@ 50)' };
  return cmd;
}
