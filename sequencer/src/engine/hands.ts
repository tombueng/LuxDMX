// What a take's flash holds on, light by light (R49-2, R58-F1): a group's flash or "Strobe on what's
// lit". One function for the page (app.handNow) and the output thread (thread.ts, a song item it
// plays before the page does), so both hold the same values over the same while.
import { capsOf } from '../model/library';
import { isMachine } from '../model/safety';
import { groupFlash } from '../model/values';
import type { FixtureMode, Show, Values } from '../model/types';
import type { BurstAttr, HandAction } from '../model/timeline';

type Flash = Extract<HandAction, { do: 'flash' }>;
// the hold's key (the page's widget id for it) and its values; null: nothing to hold (a group gone,
// nothing lit). `lit`: how lit each light is by the lists at the flash's moment (Engine.litAt).
export function flashHold(show: Show, modes: Map<string, FixtureMode | undefined>, a: Flash, lit: () => Map<string, number>): { key: string; values: Record<string, Values> } | null {
  if (a.group) {
    const g = show.groups.find((x) => x.id === a.group);
    if (!g) return null;
    const values = Object.fromEntries(g.fixtures.map((f) => [f, groupFlash(g, f, capsOf(modes.get(f)).cells, { intensity: a.level ?? 1, ...(a.strobe ? { strobe: a.strobe } : {}), ...(a.white ? { color: { r: 1, g: 1, b: 1 } } : {}) })]));
    return Object.keys(values).length ? { key: `tl:flash:${g.id}`, values } : null;
  }
  if (a.lit) {
    const lv = lit();
    const on = show.fixtures.filter((f) => { const m = modes.get(f.id), c = capsOf(m); return !c.fog && !isMachine(m) && (c.intensity || c.color || c.white) && (lv.get(f.id) ?? 0) > 0.02; });
    return on.length ? { key: 'tl:flash:lit', values: Object.fromEntries(on.map((f) => [f.id, { strobe: a.strobe ?? 0.85 }])) } : null;
  }
  return null;
}

// What a burst on the timeline holds on, light by light (the page's app.burstValues, a render's, and
// the output thread's for a burst it plays before the page does, round 60): a blinder or a strobe on
// every light that isn't a machine, fog on the fog machines, a machine's own channel on the machines
// that have it.
export function burstValues(show: Show, modes: Map<string, FixtureMode | undefined>, attr: BurstAttr): Record<string, Values> {
  const caps = (id: string) => capsOf(modes.get(id));
  const lights = show.fixtures.filter((f) => { const c = caps(f.id); return !c.fog && !c.sfx && (c.intensity || c.color || c.white || c.cct); });
  const has = (id: string, a: string) => !!modes.get(id)?.channels.some((c) => c.attr === a);
  return attr === 'blinder' ? Object.fromEntries(lights.map((f) => [f.id, { intensity: 1, color: { r: 1, g: 1, b: 1 }, strobe: 0 }]))
    : attr === 'strobe' ? Object.fromEntries(lights.map((f) => [f.id, { intensity: 1, color: { r: 1, g: 1, b: 1 }, strobe: 0.85 }]))
    : attr === 'fog' ? Object.fromEntries(show.fixtures.filter((f) => caps(f.id).fog).map((f) => [f.id, { fog: 1, haze: 1 }]))
    : Object.fromEntries(show.fixtures.filter((f) => has(f.id, attr)).map((f) => [f.id, { [attr]: 1 }]));
}

// A song item's engine moment to the microsecond (round 60): the page and the output thread work it out
// from their own last frame or clock word, and the sums' last bits differ; rounded, a hold that ends
// right on a frame's moment ends there in every replay.
export const toMicro = (t: number) => Math.round(t * 1e6) / 1e6;
