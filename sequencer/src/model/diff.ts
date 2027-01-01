// What changed between two versions of a show, in a few words ("light “Par 3” removed",
// "2 cues changed"), for Undo and Redo to say what they did. Worked out from the two snapshots,
// so every action gets it without having to name itself.
import type { Show } from './types';

interface Item { id: string; name?: string; label?: string }
interface Kind { one: string; many: string; items: (s: Show) => Item[] }

const KINDS: Kind[] = [
  { one: 'light', many: 'lights', items: (s) => s.fixtures },
  { one: 'cue', many: 'cues', items: (s) => s.cueLists.flatMap((l) => l.cues) },
  { one: 'cue list', many: 'cue lists', items: (s) => s.cueLists.map((l) => ({ ...l, cues: undefined })) },
  { one: 'effect', many: 'effects', items: (s) => s.effects },
  { one: 'preset', many: 'presets', items: (s) => s.presets },
  { one: 'group', many: 'groups', items: (s) => s.groups },
  { one: 'button', many: 'buttons', items: (s) => s.pages.flatMap((p) => p.widgets) as Item[] },
  { one: 'live page', many: 'live pages', items: (s) => s.pages.map((p) => ({ ...p, widgets: undefined })) },
  { one: 'fixture type', many: 'fixture types', items: (s) => s.fixtureTypes },
];

const say = (k: Kind, list: Item[], what: string) =>
  list.length === 1 && (list[0].name || list[0].label) ? `${k.one} “${list[0].name || list[0].label}” ${what}` : `${list.length === 1 ? k.one : `${list.length} ${k.many}`} ${what}`;

// `before` and `after` in the order the change happened (for an undo: the restored version first).
export function describeChange(before: Show, after: Show): string {
  const out: string[] = [];
  for (const k of KINDS) {
    const a = k.items(before), b = k.items(after);
    const ia = new Map(a.map((x) => [x.id, x])), ib = new Map(b.map((x) => [x.id, x]));
    const added = b.filter((x) => !ia.has(x.id)), removed = a.filter((x) => !ib.has(x.id));
    const changed: Item[] = [], moved: Item[] = [];
    for (const x of b) {
      const y = ia.get(x.id);
      if (!y || JSON.stringify(x) === JSON.stringify(y)) continue;
      // a light dragged on the stage is "moved", not "changed"
      if (k.one === 'light' && JSON.stringify({ ...x, x: 0, y: 0 }) === JSON.stringify({ ...y, x: 0, y: 0 })) moved.push(x); else changed.push(x);
    }
    if (added.length) out.push(say(k, added, 'added'));
    if (removed.length) out.push(say(k, removed, 'removed'));
    if (changed.length) out.push(say(k, changed, 'changed'));
    if (moved.length) out.push(say(k, moved, 'moved'));
    if (!added.length && !removed.length && !changed.length && !moved.length) {
      const order = (l: Item[]) => l.map((x) => x.id).join();
      if (order(a) !== order(b)) out.push(`${k.many} reordered`);
    }
    if (out.length >= 2) break;
  }
  if (!out.length) {
    if (before.meta.name !== after.meta.name) out.push(`show renamed to “${after.meta.name}”`);
    else if (JSON.stringify(before.settings.stage) !== JSON.stringify(after.settings.stage)) out.push('stage picture');
    else if (before.settings.bpm !== after.settings.bpm) out.push(`tempo ${after.settings.bpm} BPM`);
    else if (JSON.stringify(before.timeline?.items) !== JSON.stringify(after.timeline?.items)) out.push(`what's on the song (${after.timeline?.items.length ?? 0} things, before ${before.timeline?.items.length ?? 0})`);
    else if (JSON.stringify(before.outputs) !== JSON.stringify(after.outputs)) out.push('boxes');
    // (a setting: named, R61-F1; the phone rules and a haze level said only "a change")
    else out.push(...settingsSaid(before, after));
  }
  return out.slice(0, 2).join(', ') || 'a change';
}

// The show's settings that differ, in words (the first two)
const SETTING: Record<string, string> = {
  phones: 'what the phones get', haze: 'the haze', schedule: 'the timetable', scheduleOff: 'the timetable on or off', schedulePause: 'the timetable paused',
  lockPin: 'the lock', lockPage: 'the lock', lockTouch: 'the lock', strobeMax: 'the strobe limit', fogDuty: 'the fog limit', autopilot: 'the Autopilot',
  progFade: 'the programmer fade', backTime: 'how long Back takes', moveAim: 'moved heads\' beams', marks: 'the stage marks', stage3d: 'the 3D stage',
  stageMoves: 'the stage picture', bandName: 'the band\'s name', contact: 'the contact', place: 'the place', quiet: 'a quiet room', consoleMidi: 'the console\'s MIDI',
  recordChanges: 'recording changes', notesRun: 'the notes', bomPrices: 'the price list', bom: 'the price list',
};
function settingsSaid(before: Show, after: Show): string[] {
  const a = before.settings as unknown as Record<string, unknown>, b = after.settings as unknown as Record<string, unknown>;
  const out: string[] = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (JSON.stringify(a[k]) === JSON.stringify(b[k])) continue;
    const lv = (s: Record<string, unknown>) => (s.haze as { level?: number } | undefined)?.level;
    const w = k === 'haze' && lv(a) !== lv(b) && lv(b) !== undefined ? `haze level ${Math.round(lv(b)! * 100)} %` : SETTING[k] ?? k;
    if (!out.includes(w)) out.push(w);
    if (out.length >= 2) break;
  }
  return out;
}
