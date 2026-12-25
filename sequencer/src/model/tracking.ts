// How far an edit to a play reaches (tracking, as on a desk): a value a cue sets carries on into
// every cue after it until one sets that attribute again. So an Update at cue 12 can change cues 13
// to 17 as well, deleting cue 31 changes cue 32 (it loses what 31 tracked into it), a cue moved
// elsewhere looks different there, and a cue put in between tracks into the cues after it.
//
// This compares the plain values (presets as references, not looked up) a play tracks, cue by cue,
// before and after an edit, and can pin them back ("Cue only"): the cues after it get the old
// values written in, so they look as they did. Fog, haze and the effect machines don't track (they
// belong to the cue that sets them), and neither do single cells: they're left out here.
import { FOGGY, type Cue, type Values } from './types';

type Track = Record<string, Record<string, unknown>>;
const SKIP = new Set<string>([...FOGGY, 'cells']);
const same = (a: unknown, b: unknown) => a === b || (typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

// one cue's values over what tracked so far (`fids`: only these lights)
function step(state: Track, c: Pick<Cue, 'values'>, fids: Set<string> | null) {
  const put = (fid: string, v: Values | undefined) => {
    if (!v) return;
    const s = (state[fid] ??= {});
    for (const k in v) {
      if (SKIP.has(k)) continue;
      const x = (v as Record<string, unknown>)[k];
      if (x === undefined) continue;
      // (raw channels track one by one, like attributes)
      if (k === 'raw') { for (const ch in x as Record<string, number>) s[`raw.${ch}`] = (x as Record<string, number>)[ch]; continue; }
      s[k] = x;
    }
  };
  if (fids) for (const fid of fids) put(fid, c.values[fid]);
  else for (const fid in c.values) put(fid, c.values[fid]);
}
const copy = (t: Track): Track => { const o: Track = {}; for (const k in t) o[k] = { ...t[k] }; return o; };

export interface Reach {
  changed: string[];       // the cues (ids, in the play's order now) that look different after the edit
  pinned: number;          // values written back (pin, and at a block)
  lost: number;            // values that had nothing before them to go back to (pin only)
  block?: string;          // the block it stopped at (its id): what would have tracked in was written into it
}

// `before` and `after`: the play's cues before and after the edit (the same cue objects where they
// didn't change; only their ids and values are read). `skip`: cues meant to change (the one
// updated, the new one, the pasted ones): not counted, not pinned. `fids`: only these lights (the
// ones the edit touched; null: every light). `pin`: write the old values into the cues of `after`
// that changed (the first one usually puts the rest right too), as "Cue only" does.
// A block (cue.block, R36-3) is pinned always: the edit tracks up to it, never into it or past it. A
// light the edit brought up that had no level before goes out again there (the block's look is
// what it was: that light was dark in it).
export function reach(before: readonly Pick<Cue, 'id' | 'values'>[], after: Cue[], skip: ReadonlySet<string>, fids: Set<string> | null, pin = false): Reach {
  const was = new Map<string, Track>();
  let st: Track = {};
  for (const c of before) { step(st, c, fids); was.set(c.id, copy(st)); }
  st = {};
  const out: Reach = { changed: [], pinned: 0, lost: 0 };
  let pinning = pin;
  for (const c of after) {
    step(st, c, fids);
    const w = was.get(c.id);
    if (!w || skip.has(c.id)) continue;
    const block = !pinning && c.block === true;
    let diff = false;
    const fix: Record<string, Record<string, unknown>> = {};
    for (const fid of new Set([...Object.keys(w), ...Object.keys(st)])) {
      const a = w[fid] ?? {}, b = st[fid] ?? {};
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (same(a[k], b[k])) continue;
        diff = true;
        if (a[k] !== undefined) (fix[fid] ??= {})[k] = a[k];
        else if (block && k === 'intensity') (fix[fid] ??= {})[k] = 0;
        else out.lost++;
      }
    }
    if (!diff) continue;
    if (block) { out.block = c.id; pinning = true; }
    else out.changed.push(c.id);
    if (!pinning) continue;
    for (const fid in fix) {
      const v: Record<string, unknown> = { ...(c.values[fid] ? JSON.parse(JSON.stringify(c.values[fid])) : {}) };
      for (const k in fix[fid]) {
        const x = typeof fix[fid][k] === 'object' ? JSON.parse(JSON.stringify(fix[fid][k])) : fix[fid][k];
        if (k.startsWith('raw.')) (v.raw ??= {} as Record<string, number>)[k.slice(4) as never] = x as never;
        else v[k] = x;
        (st[fid] ??= {})[k] = x;
        out.pinned++;
      }
      c.values[fid] = v as Values;
    }
  }
  return out;
}

// The look a cue has where it is, as plain values: every cue up to it, each over what came before
// (fog, haze and the machines only from the cue itself). For a copy "with status": the cue as it
// plays, not only what it sets.
export function trackedValues(cues: readonly Pick<Cue, 'values'>[], i: number): Record<string, Values> {
  const st: Track = {};
  for (let k = 0; k < i && k < cues.length; k++) step(st, cues[k], null);
  const out: Record<string, Values> = {};
  for (const fid in st) {
    const v: Record<string, unknown> = {};
    for (const k in st[fid]) { if (k.startsWith('raw.')) (v.raw ??= {} as Record<string, number>)[k.slice(4) as never] = st[fid][k] as never; else v[k] = st[fid][k]; }
    out[fid] = v as Values;
  }
  const own = cues[i]?.values ?? {};
  for (const fid in own) out[fid] = { ...out[fid], ...JSON.parse(JSON.stringify(own[fid])), ...(out[fid]?.raw && own[fid].raw ? { raw: { ...out[fid].raw, ...own[fid].raw } } : {}) };
  return out;
}

// "cue 13", "cues 13 to 17", "cues 13, 15 and 20", "cues 13, 15, 20 and 4 more" from their numbers
// in play order (`nums`) and where they are (`at`, to see a run)
// `names`: when the numbers don't go up down the list (a cue moved kept its number: 1, 3, 2), each
// cue is said with its name and never as a run ("cues 3 to 2" read backwards, review 29).
export function cuesSaid(nums: string[], at: number[], names?: string[]): string {
  if (!nums.length) return '';
  if (nums.length === 1) return `cue ${nums[0]}`;
  if (names && nums.some((n, k) => k > 0 && Number(n) <= Number(nums[k - 1]))) {
    const one = (k: number) => `cue ${nums[k]} "${names[k]}"`;
    if (nums.length <= 3) return `${nums.slice(0, -1).map((_, k) => one(k)).join(', ')} and ${one(nums.length - 1)}`;
    return `${[0, 1, 2].map(one).join(', ')} and ${nums.length - 3} more`;
  }
  const run = at.every((x, k) => k === 0 || x === at[k - 1] + 1);
  if (run) return `cues ${nums[0]} to ${nums[nums.length - 1]}`;
  if (nums.length <= 3) return `cues ${nums.slice(0, -1).join(', ')} and ${nums[nums.length - 1]}`;
  return `cues ${nums.slice(0, 3).join(', ')} and ${nums.length - 3} more`;
}

// A play whose every cue sets every light (written out as looks), made to track: each cue keeps only
// what changes from the look before it, so a change made early carries on as a designer expects and
// the cards say how much a cue really does. Fog, haze, the machines and single cells stay as each
// cue had them (they don't track). Every cue plays exactly as before: its tracked look is the same.
export function onlyChanges(cues: Cue[]): void {
  const looks = cues.map((_, i) => trackedValues(cues, i));
  for (let i = cues.length - 1; i >= 0; i--) {
    const c = cues[i], was = i > 0 ? looks[i - 1] : {}, out: Record<string, Values> = {};
    for (const fid in c.values) {
      const v = c.values[fid] as Record<string, unknown>, p = (was[fid] ?? {}) as Record<string, unknown>, keep: Record<string, unknown> = {};
      for (const k in v) {
        if (v[k] === undefined) continue;
        if (SKIP.has(k)) { keep[k] = v[k]; continue; }
        if (k === 'raw') {
          const r = v.raw as Record<string, number>, pr = (p.raw ?? {}) as Record<string, number>, kr: Record<string, number> = {};
          for (const ch in r) if (r[ch] !== pr[ch]) kr[ch] = r[ch];
          if (Object.keys(kr).length) keep.raw = kr;
          continue;
        }
        if (!same(v[k], p[k])) keep[k] = v[k];
      }
      if (Object.keys(keep).length) out[fid] = keep as Values;
    }
    c.values = out;
  }
}
