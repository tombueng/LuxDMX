// "Light this song for me": the show's own looks placed on the song's parts. The quiet looks go to
// the intro, breaks and the outro, the middle ones to the verses, the big ones to the choruses (the
// same one each time, that's what makes it the chorus), the biggest to the last. Long parts change
// look every 8 or 16 bars, the heads move on the choruses. Nothing that fires: machines, smoke and
// their looks are left for a hand to place. The same song, looks and `way` give the same show.
import type { Cue, CueList, Effect, Show } from '../model/types';
import type { Timeline, TimelineItem } from '../model/timeline';
import { cueRisk, type MachineOf } from '../model/safety';
import { isLooks } from '../model/library';
import { ms } from './litIds';
import { EFFECT_MAP } from '../engine/effects';
import { partKind } from './partKind';
import type { PartKind } from './cueing';

const WANT: Record<PartKind, number> = { outro: 0.1, intro: 0.15, break: 0.2, verse: 0.4, build: 0.6, inst: 0.6, solo: 0.85, chorus: 0.8 };
const BIG: PartKind[] = ['chorus', 'solo', 'inst'];

const isWhite = (c: unknown) => { const x = c as { r?: number; g?: number; b?: number } | undefined; return !!x && typeof x.r === 'number' && Math.min(x.r, x.g ?? 0, x.b ?? 0) > 0.6; };
// How big a look is, 0..1: how many of the lamps are lit and how bright, and what moves in it
export function bigness(show: Show, c: Cue, lamps: number): number {
  let lit = 0;
  let named = 0;
  for (const v of Object.values(c.values)) { const l = typeof v.intensity === 'number' ? v.intensity : v.color !== undefined ? 1 : 0; lit += l; if (l) named++; }
  let fx = 0;
  for (const id of c.effects ?? []) { const cat = EFFECT_MAP.get(show.effects.find((e) => e.id === id)?.kind ?? '')?.category; fx += cat === 'intensity' ? 0.2 : 0.12; }
  const strobe = Object.values(c.values).some((v) => typeof v.strobe === 'number' && v.strobe > 0.1) ? 0.2 : 0;
  // (a few lamps at full glare: two blinders are the loudest look there is, not the quietest)
  const glare = named && named < lamps / 3 && lit / named > 0.9 && Object.values(c.values).some((v) => typeof v.white === 'number' ? v.white > 0.8 : isWhite(v.color)) ? 0.5 : 0;
  return Math.min(1, 0.6 * Math.min(1, lit / Math.max(1, lamps)) + Math.min(0.3, fx) + strobe + glare);
}
// The looks it can use from a list, quiet to big: lit, and without smoke, machines or winches
export function looksFor(show: Show, list: CueList, lamps: number, machineOf?: MachineOf): Cue[] {
  if (!isLooks(list)) return [];
  const ok = list.cues.filter((c) => !c.actions?.length && cueRisk(show, c, undefined, machineOf) === 'light');
  // A look with only some of the lights leaves the others as the look before had them: a quiet part
  // after a drop stayed as bright as the drop. Those wait for a hand, as long as there are enough
  // whole ones.
  const most = Math.max(0, ...ok.map((c) => Object.keys(c.values).length)), whole = ok.filter((c) => Object.keys(c.values).length >= most * 0.8);
  return (whole.length > 1 ? whole : ok)
    .map((c) => ({ c, b: bigness(show, c, lamps) })).filter((x) => x.b > 0.04).sort((a, b) => a.b - b.b).map((x) => x.c);
}

interface Part { at: number; end: number; kind: PartKind; energy?: number }
export function partsIn(t: Timeline): { parts: Part[]; found: boolean; bar: number } {
  const bar = t.bpm ? 240 / t.bpm : 2.5, s = [...(t.sections ?? [])].sort((a, b) => a.at - b.at).filter((x) => x.at < t.duration);
  if (s.length > 1) return { bar, found: true, parts: s.map((x, i) => ({ at: i ? x.at : Math.max(0, x.at), end: s[i + 1]?.at ?? t.duration, kind: partKind(x.name, x.energy), energy: x.energy })) };
  // no parts known: a change every 16 bars, up and down
  const each = 16 * bar, kinds: PartKind[] = ['verse', 'chorus', 'verse', 'chorus', 'break', 'chorus'], parts: Part[] = [];
  for (let at = t.offset ?? 0, i = 0; at < t.duration - 4 * bar; at += each, i++) parts.push({ at, end: Math.min(t.duration, at + each), kind: i ? kinds[(i - 1) % kinds.length] : 'intro' });
  return { bar, found: false, parts: parts.length ? parts : [{ at: 0, end: t.duration, kind: 'verse' }] };
}

// a number 0..1 that's always the same for the same two
const dice = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

export interface Lit { items: TimelineItem[]; looks: number; parts: number; found: boolean }
// `way` 0: the plain one; 1, 2...: others with the same idea. `quietEnd`: in a set the band talks after
// the song, so it ends on the quietest look, not in the dark
// `busy` (Show it off, R44-8): a look every 2 bars on the big parts and every 4 on the others, and
// the heads move on every part but the intro and the outro: "look what my lights can do", not a
// song lit for an evening
export function lightSong(t: Timeline, list: string, looks: Cue[], moves: Effect[], way = 0, quietEnd = false, busy = false): Lit {
  const { parts, bar, found } = partsIn(t), n = looks.length, items: TimelineItem[] = [], used = new Array<number>(n).fill(0);
  let prev = -1, k = 0, hook = -1;
  const id = () => String(++k);                // (its whole name at the end: how many there are is in it)
  const pick = (want: number, not: number) => {
    let best = 0, cost = Infinity;
    for (let i = 0; i < n; i++) {
      const c = Math.abs((n > 1 ? i / (n - 1) : 0.5) - want) + 0.12 * used[i] + (n > 1 && i === not ? 2 : 0) + (way ? 0.35 * dice(way * 31 + i, k) : 0);
      if (c < cost - 1e-9) { cost = c; best = i; }
    }
    return best;
  };
  // (hard on the big parts, a short fade within them, the look's own on the quiet ones: two seconds
  // into a chorus is a bar late)
  const put = (at: number, i: number, fade?: number) => {
    if (i === prev) return;
    items.push({ id: id(), at: Math.round(at * 1000) / 1000, lane: `list:${list}`, do: { do: 'goto', list, cue: looks[i].id, ...(fade === undefined ? {} : { fade }) } });
    used[i]++; prev = i;
  };
  const choruses = parts.filter((p) => p.kind === 'chorus'), last = choruses.length > 1 ? choruses[choruses.length - 1] : undefined;
  let m = way;
  for (const p of parts) {
    const want = Math.max(0, Math.min(1, WANT[p.kind] + (p.energy !== undefined && Number.isFinite(p.energy) ? (p.energy - 0.7) * 0.3 : 0)));
    const each = (busy ? (BIG.includes(p.kind) ? 2 : 4) : BIG.includes(p.kind) ? 8 : 16) * bar;
    for (let at = p.at, i = 0; i === 0 || at < p.end - (busy ? 2 : 4) * bar + 0.01; at += each, i++) {
      const first = i === 0;
      let look = p === last && first ? n - 1 : p.kind === 'chorus' && first && hook >= 0 ? hook : pick(want, prev);
      if (look === prev && n > 1) look = pick(want, prev);
      if (p.kind === 'chorus' && first && hook < 0) hook = look;
      put(at, look, BIG.includes(p.kind) ? (first ? 0 : 0.4) : p.kind === 'verse' || p.kind === 'build' ? 0.8 : undefined);
    }
    // (the heads move on the big parts, one move each, in turn)
    if (moves.length && (p.kind === 'chorus' || p.kind === 'solo' || (busy && p.kind !== 'intro' && p.kind !== 'outro'))) items.push({ id: id(), at: Math.round(p.at * 1000) / 1000, lane: 'fx', len: Math.round((p.end - p.at) * 1000) / 1000, do: { do: 'effect', effect: moves[m++ % moves.length].id, on: true } });
  }
  // the end: the lights go out as the music does
  const end = parts[parts.length - 1], out = Math.max(end.at + Math.min(bar, (end.end - end.at) / 2), t.duration - 4);
  if (quietEnd) put(out, 0, 3);
  else items.push({ id: id(), at: Math.round(out * 1000) / 1000, lane: `list:${list}`, do: { do: 'release', list } });
  for (const i of items) i.id = `ls${way}-${items.length}-${i.id}-${ms(i.at)}-${ms(i.len ?? 0)}`;
  return { items: items.sort((a, b) => a.at - b.at), looks: used.filter(Boolean).length, parts: parts.length, found };
}
// What makes the heads move: effects of the show that only move
export const movesOf = (show: Show): Effect[] => show.effects.filter((e) => EFFECT_MAP.get(e.kind)?.category === 'move');
