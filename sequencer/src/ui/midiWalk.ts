// Learning a whole live page in one go: the controls in the page's order, each waits for a pad, knob
// or fader of the controller. Pure, so what counts as an answer can be tested.
import { sameBinding, type MidiBinding, type MidiMsg } from '../input/midi';
import type { Widget } from '../model/types';

// what can have a control at all, in the order of the page (headings and whole cue lists can't)
export const learnable = (ws: readonly Widget[]) => ws.filter((w) => w.type !== 'label' && w.type !== 'cuelist');

// how far a knob or fader has to move before it's taken for a fader (R45-5): a knob brushed while
// reaching for a pad sends a value or two, and that's no answer
export const REAL_MOVE = 0.15;
// a control's own key, whatever its value
export const ctlKey = (m: MidiBinding) => `${m.dev ?? ''}|${m.kind}|${m.ch}|${m.num}`;

// What a walk has seen of the controller so far: the CCs that sent a value in between (knobs and
// faders: never a pad's answer, a pad sends all or nothing), and how far each moved in this step.
export interface Seen { knobs: Set<string>; lo: Map<string, number>; hi: Map<string, number> }
export const newSeen = (): Seen => ({ knobs: new Set(), lo: new Map(), hi: new Map() });
// a new step: how far each moved counts anew, the knobs stay knobs
export const nextStep = (s: Seen) => { s.lo.clear(); s.hi.clear(); };
export function see(s: Seen, m: MidiMsg) {
  if (m.kind !== 'cc') return;
  const k = ctlKey(m);
  if (m.value > 0.02 && m.value < 0.98) s.knobs.add(k);
  s.lo.set(k, Math.min(s.lo.get(k) ?? m.value, m.value)); s.hi.set(k, Math.max(s.hi.get(k) ?? m.value, m.value));
}

export type Answer = { ok: true } | { ok: false; why?: string };
// `taken`: what this walk gave out so far. A knob sends a whole stream while it's turned and a pad
// is easily hit twice: what's given out already never counts as the next control's answer.
// `seen` (fed by see() before): a fader is learned once its knob really moved, a pad never from a knob.
export function answers(w: Widget, m: MidiMsg, taken: readonly MidiBinding[], seen?: Seen): Answer {
  if (taken.some((b) => sameBinding(b, m))) return { ok: false };
  if (w.type === 'fader' && m.kind !== 'cc') return { ok: false, why: "That's a pad: this one wants a fader or a knob" };
  if (w.type === 'fader' && seen) {
    const k = ctlKey(m), moved = (seen.hi.get(k) ?? m.value) - (seen.lo.get(k) ?? m.value);
    if (moved < REAL_MOVE) return { ok: false, why: 'Turn it a good bit (a knob just brushed isn\'t learned)' };
    return { ok: true };
  }
  if (w.type !== 'fader' && m.kind === 'cc' && seen?.knobs.has(ctlKey(m))) return { ok: false, why: "That's a knob: this one wants a pad" };
  if (w.type !== 'fader' && m.value <= 0.5 && m.kind === 'cc') return { ok: false };
  return { ok: true };
}
