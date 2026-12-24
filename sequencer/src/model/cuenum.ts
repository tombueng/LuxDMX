// Cue numbers like a script's. A list is numbered by position (1, 2, 3...) until a cue goes in
// between two others: then every cue keeps the number it has, and the new one gets one in between
// (20.5 between 20 and 21), so the numbers on the director's paper stay right. Moving cues keeps
// their numbers too; Renumber makes it 1, 2, 3 again.
import type { Cue, CueList } from './types';

export const fmtNum = (n: number) => String(Math.round(n * 1000) / 1000);
export const cueNum = (list: CueList, i: number): number => list.cues[i]?.num ?? i + 1;
export const cueNumber = (list: CueList, i: number): string => (list.cues[i] ? fmtNum(cueNum(list, i)) : '');
export const numbered = (list: CueList) => list.cues.some((c) => c.num !== undefined);

// Every cue keeps the number it shows now (before something goes in between).
export function freezeNumbers(list: CueList) { list.cues.forEach((c, i) => { if (c.num === undefined) c.num = i + 1; }); }
export function renumber(list: CueList) { for (const c of list.cues) delete c.num; }

// A number after `a` and before `b` (none: the next whole one), as round as it can be: 20.5
// between 20 and 21, 20.3 between 20 and 20.5, 3 between 1 and 5.
export function between(a: number, b?: number): number {
  if (b === undefined || b <= a) return Math.floor(a) + 1;
  const mid = (a + b) / 2;
  for (const d of [1, 10, 100, 1000]) { const r = Math.round(mid * d) / d; if (r > a && r < b) return r; }
  return mid;
}

// k numbers after `a` and before `b` (none: the next whole ones). One goes in the middle, as round
// as it can be (20.5); several go in a row from the first free tenth (20.1, 20.2, 20.3).
export function spread(a: number, b: number | undefined, k: number): number[] {
  if (b === undefined || b <= a) return Array.from({ length: k }, (_, j) => Math.floor(a) + 1 + j);
  if (k === 1) return [between(a, b)];
  for (const d of [10, 100, 1000]) {
    const lo = Math.floor(a * d + 1e-9) + 1, hi = Math.ceil(b * d - 1e-9) - 1;
    if (hi - lo + 1 >= k) return Array.from({ length: k }, (_, j) => (lo + j) / d);
  }
  return Array.from({ length: k }, (_, j) => a + ((b - a) * (j + 1)) / (k + 1));
}

// New cues go in at `at` (they're not in the list yet): numbers for them. A list still numbered by
// position stays so when they go at the end; anything in between freezes the numbers first. The
// number they go before is the next one above anywhere in the list (a moved cue can sit out of order).
export function numbersFor(list: CueList, at: number, cues: Cue[]) {
  if (at >= list.cues.length && !numbered(list)) return;
  freezeNumbers(list);
  const prev = at > 0 ? cueNum(list, at - 1) : 0;
  const above = list.cues.map((_, i) => cueNum(list, i)).filter((n) => n > prev);
  const nums = spread(prev, above.length ? Math.min(...above) : undefined, cues.length);
  cues.forEach((c, k) => { c.num = nums[k]; });
}

// Another cue in the list with this number (a typed one, or after moving things around).
export const takenBy = (list: CueList, cue: Cue, n: number) => list.cues.find((c, i) => c !== cue && Math.abs(cueNum(list, i) - n) < 1e-9);
// A number typed for a cue: it goes where that number says (20.5 between 20 and 21; 0.5 before 1),
// every other cue keeps its number. A number another cue has already is said, nothing changes.
export function setNumber(list: CueList, cue: Cue, v: number): string | undefined {
  const n = Math.round(v * 1000) / 1000;
  if (!(n > 0) || !Number.isFinite(n)) return 'A cue number is above 0 (like 3 or 20.5).';
  freezeNumbers(list);
  if (list.cues.some((c) => c !== cue && c.num === n)) return `There's a cue ${fmtNum(n)} in ${list.name} already.`;
  cue.num = n;
  const rest = list.cues.filter((c) => c !== cue);
  const at = rest.findIndex((c) => (c.num ?? 0) > n);
  rest.splice(at < 0 ? rest.length : at, 0, cue);
  list.cues.splice(0, list.cues.length, ...rest);
  return undefined;
}

// The numbers don't go up down the list any more (a cue moved keeps its number: 1, 3, 2).
export function outOfOrder(list: CueList): boolean {
  for (let i = 1; i < list.cues.length; i++) if (cueNum(list, i) <= cueNum(list, i - 1)) return true;
  return false;
}
// Numbers that fit again with as few changed as can be: the longest run of cues whose numbers go up
// keeps them, the others get numbers in between their neighbours (3 moved before 2 becomes 1.5).
// `moved`: cues to change first when two ways change as many (the ones just moved, not the cue
// they were put in front of). What changed, in list order; nothing changes when it's in order.
export function fitNumbers(list: CueList, moved: Set<string> = new Set()): { id: string; from: number; to: number }[] {
  const n = list.cues.length, nums = list.cues.map((_, i) => cueNum(list, i));
  if (!outOfOrder(list)) return [];
  // the heaviest run that goes up (a cue that wasn't moved weighs a little more)
  const w = list.cues.map((c) => (moved.has(c.id) ? 1 : 1.001));
  const best = new Array<number>(n).fill(0), prev = new Array<number>(n).fill(-1);
  for (let i = 0; i < n; i++) {
    best[i] = w[i];
    for (let j = 0; j < i; j++) if (nums[j] < nums[i] && best[j] + w[i] > best[i] + 1e-9) { best[i] = best[j] + w[i]; prev[i] = j; }
  }
  let end = 0;
  for (let i = 1; i < n; i++) if (best[i] > best[end] + 1e-9) end = i;
  const keep = new Set<number>();
  for (let i = end; i >= 0; i = prev[i]) keep.add(i);
  freezeNumbers(list);
  const out: { id: string; from: number; to: number }[] = [];
  for (let i = 0; i < n;) {
    if (keep.has(i)) { i++; continue; }
    let j = i;
    while (j < n && !keep.has(j)) j++;
    const lo = i > 0 ? nums[i - 1] : 0, hi = j < n ? nums[j] : undefined;
    const fresh = spread(lo, hi, j - i);
    for (let k = i; k < j; k++) { const c = list.cues[k]; out.push({ id: c.id, from: nums[k], to: fresh[k - i] }); c.num = fresh[k - i]; }
    i = j;
  }
  return out;
}
