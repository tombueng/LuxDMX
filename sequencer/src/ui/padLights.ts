// The controller's pads lit by what's on: each pad of the page on screen gets a note (or a CC) back,
// in three states and a fourth (R49-9): dark when there's nothing behind it (its look, list or effect
// gone), dim when it has something to play, full while its button is on, and blinking while it's
// armed for the next beat. The values are the controller's own: an APC mini and a Launchpad have a
// colour per value, most other pads a brightness by velocity (a pad that only knows on and off shows
// dim as on). A program change can't light anything: it gets nothing back. Only what changed is sent.
// In every view, as the pads play in every view.
import { app } from '../app.svelte';
import { midiCanLight, onMidiInputs, onMidiSeen, sendMidi } from '../input/midi';
import { PAD_LIGHTS } from '../store/kept';
import { widgetFace } from './widgetFace';
import type { Face } from './widgetFace';
import type { MidiBinding } from '../model/types';

export interface PadStyle { off: number; loaded: number; on: number; armed: number | 'blink' }
// by the controller's name (the input the pad was learned from)
export const PAD_STYLES: { match: RegExp; style: PadStyle }[] = [
  // APC mini (mk1): 0 off, 1 green, 2 green blinking, 5 yellow
  { match: /apc ?mini(?!.*mk ?2)/i, style: { off: 0, loaded: 5, on: 1, armed: 2 } },
  // APC mini mk2 and the Launchpads: a palette, 0 off, 1 a dim white, 21 green, 13 yellow
  { match: /apc ?mini.*mk ?2|launchpad/i, style: { off: 0, loaded: 1, on: 21, armed: 'blink' } },
];
export const GENERIC: PadStyle = { off: 0, loaded: 16, on: 127, armed: 'blink' };
export const styleFor = (dev?: string): PadStyle => (dev && PAD_STYLES.find((s) => s.match.test(dev))?.style) || GENERIC;

// The value a pad gets: `blink` says which half of the blink it's in (twice a second)
export function padValue(face: Pick<Face, 'on' | 'missing'>, armed: boolean, style: PadStyle, blink: boolean): number {
  if (face.missing) return style.off;
  if (armed) return style.armed === 'blink' ? (blink ? style.on : style.loaded) : style.armed;
  return face.on ? style.on : style.loaded;
}
// where its light goes: a note's to that note, a CC's to that CC; a program change: nowhere
export function padKey(m: MidiBinding): string | null {
  if (m.kind === 'pc') return null;
  return `${(m.kind === 'note' ? 0x90 : 0xb0) + m.ch - 1}:${m.num}`;
}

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
  const blink = Math.floor(performance.now() / 250) % 2 === 0, armed = app.armed?.w.id;
  for (const w of page?.widgets ?? []) {
    if (!w.midi || w.type === 'fader') continue;
    const k = padKey(w.midi);
    if (!k) continue;
    const v = padValue(widgetFace(app, w), armed === w.id, styleFor(w.midi.dev), blink);
    // (two buttons on one pad: the brighter wins)
    if (!want.has(k) || v > want.get(k)!) want.set(k, v);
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
onMidiSeen((m) => { const k = padKey(m as MidiBinding); if (k) sent.delete(k); });
