// MIDI controllers (pads, knobs, faders) for the live pages, through Web MIDI (Chrome, Edge,
// Opera; Firefox asks for an add-on; Safari has none). Every incoming note or control change goes
// to one listener; "learn" hands the next one to whoever asked.
// (`pc`: a program change, what many foot switches send: a press with no let-go. `dev`: the input it
// came from, so a stage piano on the same channel as the pads doesn't play the page)
export interface MidiMsg { kind: 'note' | 'cc' | 'pc'; ch: number; num: number; value: number; dev?: string; at?: number }   // value 0..1; at: when it came in (ms, performance.now()'s clock)
export interface MidiBinding { kind: 'note' | 'cc' | 'pc'; ch: number; num: number; dev?: string }

import { how, kindOf } from '../app/platform';

type Listener = (m: MidiMsg) => void;
let access: MIDIAccess | null = null;
let listener: Listener | null = null;
let learn: ((m: MidiMsg) => void) | null = null;
let inputs: string[] = [];
const watchers = new Set<(names: string[]) => void>();

export const midiSupported = () => typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;
export const midiReady = () => !!access;
export function onMidiInputs(f: (names: string[]) => void) { watchers.add(f); f(inputs); return () => watchers.delete(f); }

// Ask for MIDI (the browser may show a prompt). Resolves to the input names.
// `sysex`: SysEx too (a timecode's full frames, R40-4: the browser asks more sternly for it). Asked
// for once MIDI is already on: asked again with it; refused, the MIDI there was stays.
let sysexOn = false;
export const midiSysex = () => sysexOn;
export async function enableMidi(sysex = false): Promise<string[]> {
  if (!midiSupported()) throw new Error(how('midi'));
  if (sysex && !sysexOn) {
    try {
      const a = await navigator.requestMIDIAccess({ sysex: true });
      if (access && access !== a) access.inputs.forEach((inp) => { inp.onmidimessage = null; });
      access = a; sysexOn = true;
      access.onstatechange = () => attach();
    } catch { /* no SysEx: quarter frames only, said by whoever asked */ }
  }
  if (!access) {
    // (the browser's own words were the message: "NotAllowedError: Permission denied" and the like)
    try { access = await navigator.requestMIDIAccess({ sysex: false }); }
    catch (e) {
      const n = (e as DOMException)?.name;
      throw new Error(n === 'NotAllowedError' || n === 'SecurityError'
        ? (kindOf() === 'android' ? 'MIDI is blocked for this page: tap the icon left of the address, Permissions, MIDI devices, Allow, then try again' : 'MIDI is blocked for this page: allow it in the site settings (the icon left of the address), then try again')
        : n === 'NotSupportedError' ? how('midi')
        : "MIDI couldn't start here. Plug the controller in and try again");
    }
    access.onstatechange = () => attach();
  }
  attach();
  return inputs;
}
function attach() {
  if (!access) return;
  inputs = [];
  // a device that was unplugged can stay in the map for a while, marked disconnected
  access.inputs.forEach((inp) => { if (inp.state === 'disconnected') return; inp.onmidimessage = (e) => handle(e.data, inp.name ?? undefined, e.timeStamp); inputs.push(inp.name ?? 'MIDI input'); });
  for (const w of watchers) w(inputs);
}

// Raw MIDI bytes -> a message. Note on with velocity 0 is a note off (most pads send that).
export function parseMidi(d: Uint8Array | null): MidiMsg | null {
  if (!d || d.length < 2) return null;
  const type = d[0] & 0xf0, ch = (d[0] & 0x0f) + 1;
  if (type === 0xc0) return { kind: 'pc', ch, num: d[1], value: 1 };
  if (d.length < 3) return null;
  if (type === 0x90) return { kind: 'note', ch, num: d[1], value: d[2] / 127 };
  if (type === 0x80) return { kind: 'note', ch, num: d[1], value: 0 };
  if (type === 0xb0) return { kind: 'cc', ch, num: d[1], value: d[2] / 127 };
  return null;
}
function handle(d: Uint8Array | null, dev?: string, at = performance.now()) {
  // (clock, Start, Continue, Stop: one byte each, 24 clocks a beat, for whoever follows the tempo)
  if (d && d.length === 1 && d[0] >= 0xf8) { clock?.(d[0], at, dev); return; }
  // (Song Position Pointer: where the song is, in sixteenths, before a Continue)
  if (d && d.length === 3 && d[0] === 0xf2) { clock?.(0xf2, at, dev, d[1] | (d[2] << 7)); return; }
  // (Song Select: which song the DAW or the player has up, 0 the first; R40-3)
  if (d && d.length >= 2 && d[0] === 0xf3) { clock?.(0xf3, at, dev, d[1] & 0x7f); return; }
  // (MIDI timecode: a quarter frame, or a SysEx (a full frame among them), R40-4)
  if (d && d.length >= 2 && d[0] === 0xf1) { timecode?.(d, at); return; }
  if (d && d.length > 0 && d[0] === 0xf0) { timecode?.(d, at); return; }
  const m = parseMidi(d);
  if (!m) return;
  if (dev) m.dev = dev;
  m.at = at;
  for (const f of seen) f(m);
  if (learn && (m.kind !== 'note' || m.value > 0)) { const l = learn; learn = null; l(m); return; }
  listener?.(m);
}
// everything that comes in, for whoever only looks
const seen = new Set<Listener>();
export function onMidiSeen(f: Listener) { seen.add(f); return () => seen.delete(f); }
// To the controller: its lit pads. Only to an output that goes with a plugged-in input (the same
// device's), so a synth or a drum machine on the same computer doesn't play the pads as notes.
export function sendMidi(bytes: number[]) {
  access?.outputs?.forEach((o) => { if (o.state !== 'disconnected' && inputs.includes(o.name ?? '')) try { o.send(bytes); } catch { /* just unplugged */ } });
}
export const midiCanLight = () => { let yes = false; access?.outputs?.forEach((o) => { yes ||= o.state !== 'disconnected' && inputs.includes(o.name ?? ''); }); return yes; };
export function onMidi(f: Listener | null) { listener = f; }
let clock: ((b: number, at: number, dev?: string, pos?: number) => void) | null = null;
export function onMidiClock(f: typeof clock) { clock = f; }
let timecode: ((d: Uint8Array, at: number) => void) | null = null;
export function onMidiTimecode(f: typeof timecode) { timecode = f; }
// The next note or control that arrives goes to f instead of the pages.
export function learnMidi(f: ((m: MidiMsg) => void) | null) { learn = f; }
// (a binding learned from one device answers only that device; one from before devices were kept, any)
export const sameBinding = (b: MidiBinding | undefined, m: MidiMsg) => !!b && b.kind === m.kind && b.ch === m.ch && b.num === m.num && (!b.dev || !m.dev || b.dev === m.dev);
export const bindingLabel = (b: MidiBinding) => `${b.kind === 'note' ? 'Note' : b.kind === 'pc' ? 'Program' : 'CC'} ${b.num} · ch ${b.ch}${b.dev ? ` · ${b.dev}` : ''}`;
// the binding a control learns: kind, channel, number and the device it came from
export const bindingOf = (m: MidiBinding): MidiBinding => ({ kind: m.kind, ch: m.ch, num: m.num, ...(m.dev ? { dev: m.dev } : {}) });
