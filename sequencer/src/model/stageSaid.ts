// What's on stage, in words (R36-7): for a screen reader, and for anyone who'd rather read it than
// look at the plan. By group (each light in the first group it's in: the show's own groups before
// the ones the app made from the patch), then the lights in none of them by name. Levels in round
// tens, colours by name (model/colourName.ts), what each light looks like (a white light asked for
// purple is still white).
import { colourName, coloursSaid } from './colourName';
import type { Color, Fixture, Group, Resolved } from './types';

export interface StageSaid {
  head: string;        // one sentence: "8 of 20 lights on, mostly amber" / "The stage is dark"
  lines: string[];     // one per group with something on, then the others, then what's off
}

const pct = (v: number) => Math.round(v * 10) * 10;
const level = (vs: number[]) => {
  const lo = pct(Math.min(...vs)), hi = pct(Math.max(...vs));
  const w = (p: number) => (p >= 100 ? 'full' : p <= 0 ? 'just on' : `${p} %`);
  return lo === hi ? (hi >= 100 ? 'at full' : hi <= 0 ? 'just on' : `at about ${hi} %`) : `${w(lo)} to ${w(hi)}`;
};
const ON = 0.005;
// (no colour to say for a plain dimmer: it has none of its own)
const seen = (r: Resolved | undefined): Color | undefined => r?.draw ?? r?.color;

export function stageSaid(fixtures: readonly Fixture[], groups: readonly Group[], drawn: Record<string, Resolved>, opts: { blackout?: boolean; effects?: string[]; max?: number } = {}): StageSaid {
  const max = opts.max ?? 8;
  const lvl = (id: string) => drawn[id]?.intensity ?? 0;
  const here = fixtures.filter((f) => !f.absent);
  const on = here.filter((f) => lvl(f.id) > ON);
  if (!here.length) return { head: 'No lights in the show yet', lines: [] };
  const lines: string[] = [];
  const taken = new Set<string>(), off: string[] = [];
  const byId = new Map(here.map((f) => [f.id, f]));
  for (const g of [...groups.filter((x) => !x.auto), ...groups.filter((x) => x.auto)]) {
    const mine = g.fixtures.filter((id) => byId.has(id) && !taken.has(id));
    if (!mine.length) continue;
    mine.forEach((id) => taken.add(id));
    const lit = mine.filter((id) => lvl(id) > ON);
    if (!lit.length) { off.push(g.name); continue; }
    const cs = coloursSaid(lit.map((id) => seen(drawn[id])));
    lines.push(`${g.name}: ${lit.length === mine.length ? (mine.length > 1 ? `all ${mine.length} on` : 'on') : `${lit.length} of ${mine.length} on`}, ${level(lit.map(lvl))}${cs ? `, ${cs}` : ''}`);
  }
  const rest = here.filter((f) => !taken.has(f.id));
  const restOn = rest.filter((f) => lvl(f.id) > ON);
  const say = (f: Fixture) => { const c = colourName(seen(drawn[f.id])); return `${f.num ? `${f.num} ` : ''}${f.name} ${level([lvl(f.id)])}${c ? `, ${c}` : ''}`; };
  if (restOn.length) lines.push(`${taken.size ? 'Also on' : 'On'}: ${restOn.slice(0, max).map(say).join('; ')}${restOn.length > max ? `; and ${restOn.length - max} more` : ''}`);
  const restOff = rest.length - restOn.length;
  if (off.length || (restOff && taken.size)) lines.push(`Off: ${[...off, ...(restOff && taken.size ? [`${restOff} other light${restOff > 1 ? 's' : ''}`] : [])].join(', ')}`);
  if (opts.effects?.length) lines.push(`Effects running: ${opts.effects.join(', ')}`);
  const mix = coloursSaid(on.map((f) => seen(drawn[f.id])));
  const head = !on.length ? 'The stage is dark'
    : `${on.length === here.length ? `All ${here.length} lights on` : `${on.length} of ${here.length} light${here.length > 1 ? 's' : ''} on`}${mix ? `, ${mix}` : ''}`;
  return { head: opts.blackout ? `Blackout: the stage is dark${on.length ? ` (without it: ${head.charAt(0).toLowerCase()}${head.slice(1)})` : ''}` : head, lines };
}
