// The controller's pads lit by what's on: each pad of the page on screen gets a note back, at full
// while its button is on, 0 while it isn't (most pads light up on exactly that; the colour is the
// controller's own for that value). Only what changed is sent. In every view, as the pads play in
// every view.
import { app } from '../app.svelte';
import { midiCanLight, onMidiInputs, onMidiSeen, sendMidi } from '../input/midi';
import { PAD_LIGHTS } from '../store/kept';
import { widgetFace } from './widgetFace';

const sent = new Map<string, number>();        // 'status:number' -> the value it was sent last
let timer: ReturnType<typeof setInterval> | undefined;

function tell(want: Map<string, number>) {
  for (const k of sent.keys()) if (!want.has(k)) want.set(k, 0);       // (another page: its pads go dark)
  for (const [k, v] of want) {
    if (sent.get(k) === v) continue;
    const [status, num] = k.split(':').map(Number);
    sendMidi([status, num, v]);
    sent.set(k, v);
  }
}
function look() {
  const page = app.pages.find((p) => p.id === app.page) ?? app.pages[0], want = new Map<string, number>();
  for (const w of page?.widgets ?? []) {
    if (!w.midi || w.type === 'fader') continue;
    const k = `${(w.midi.kind === 'note' ? 0x90 : 0xb0) + w.midi.ch - 1}:${w.midi.num}`;
    if (widgetFace(app, w).on) want.set(k, 127); else if (!want.has(k)) want.set(k, 0);
  }
  tell(want);
}
export function padLights(on: boolean) {
  if (PAD_LIGHTS.get() !== on) PAD_LIGHTS.set(on);
  clearInterval(timer); timer = undefined;
  if (on && midiCanLight()) timer = setInterval(look, 80);
  else { tell(new Map()); sent.clear(); }
}
// (plugged in again its pads are dark: all of them are told afresh)
onMidiInputs(() => { sent.clear(); padLights(PAD_LIGHTS.get()); });
// (many pads light while they're pressed and go dark by themselves when let go: told again)
onMidiSeen((m) => { sent.delete(`${(m.kind === 'note' ? 0x90 : 0xb0) + m.ch - 1}:${m.num}`); });
