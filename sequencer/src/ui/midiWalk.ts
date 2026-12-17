// Learning a whole live page in one go: the controls in the page's order, each waits for a pad, knob
// or fader of the controller. Pure, so what counts as an answer can be tested.
import { sameBinding, type MidiBinding, type MidiMsg } from '../input/midi';
import type { Widget } from '../model/types';

// what can have a control at all, in the order of the page (headings and whole cue lists can't)
export const learnable = (ws: readonly Widget[]) => ws.filter((w) => w.type !== 'label' && w.type !== 'cuelist');

export type Answer = { ok: true } | { ok: false; why?: string };
// `taken`: what this walk gave out so far. A knob sends a whole stream while it's turned and a pad
// is easily hit twice: what's given out already never counts as the next control's answer.
export function answers(w: Widget, m: MidiMsg, taken: readonly MidiBinding[]): Answer {
  if (taken.some((b) => sameBinding(b, m))) return { ok: false };
  if (w.type === 'fader' && m.kind === 'note') return { ok: false, why: "That's a pad: this one wants a fader or a knob" };
  if (w.type !== 'fader' && m.value <= 0.5 && m.kind === 'cc') return { ok: false };
  return { ok: true };
}
