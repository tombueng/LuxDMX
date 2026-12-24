// Beginner words and first steps (R32-10, R32-11): a glossary of the words on the way to the first lit
// light, read in Basics (help) and as tooltips where the words appear (ui/Term.svelte), plus what
// "Find the box" and "Nothing lights up" say. Plain words, one or two lines each.

export interface Word { term: string; short: string; more?: string; also?: string[] }

// (alphabetical by term; `short` is the tooltip, `more` adds to it in the glossary)
export const WORDS: Word[] = [
  { term: 'Address', short: 'The DMX channel a light starts at, 1 to 512. Set it on the light (its display or little switches) to what the patch says.', more: 'A light with 7 channels at address 10 uses 10 to 16; the next light starts at 17 or later. Two lights at the same address do the same thing.', also: ['DMX address', 'From address', 'start address'] },
  { term: 'Art-Net', short: 'A way to send DMX over a network cable or Wi-Fi. Your LuxDMX box understands it.', also: ['sACN'] },
  { term: 'Blackout', short: 'Every light off at once, until you press it again. The show goes on underneath.' },
  { term: 'Blind', short: 'You see what you do here, the real lights don\'t get it. Press it to go on stage.', more: 'Every browser starts blind, so opening the app never changes the lights by itself.' },
  { term: 'Box', short: 'Your LuxDMX: it takes the show from this computer over the network and sends DMX down the cable to the lights.', also: ['LuxDMX', 'node', 'interface'] },
  { term: 'Channel', short: 'One number a light listens to: brightness, red, green, pan... A light uses a few channels in a row, from its address.', also: ['channels'] },
  { term: 'Cue', short: 'A look stored with a fade time. GO plays the next one.', also: ['cues', 'look', 'looks'] },
  { term: 'Cue list', short: 'Cues in order. Several can run at once (the show, the house lights, a fog timer).' },
  { term: 'Dimmer', short: 'The brightness channel of a light; or a dimmer pack that powers ordinary lamps and gives each a channel.', also: ['dimmer pack', 'dimmer channels'] },
  { term: 'DMX', short: 'The signal lighting gear understands: up to 512 numbers (channels), sent many times a second down a cable from light to light.', also: ['DMX512'] },
  { term: 'DMX cable', short: 'A 3- or 5-pin XLR cable from the box\'s DMX out to the first light\'s DMX in, then light to light.', more: 'A microphone cable looks the same and often works for a few metres, but a real DMX cable (110 ohm) is what keeps a long run steady.', also: ['XLR'] },
  { term: 'Effect', short: 'Something that moves by itself on the lights you pick: a chase, a rainbow, a circle. It follows the tempo.', also: ['effects'] },
  { term: 'Fade', short: 'How long a cue takes to get there, in seconds (or beats).' },
  { term: 'Fixture', short: 'A light, or anything else DMX controls (fog, a strobe, a moving head).', also: ['fixtures', 'light', 'lights'] },
  { term: 'GO', short: 'Plays the next cue of the list (Space does the same).' },
  { term: 'Group', short: 'Lights picked together under a name ("Front PARs") so one click selects them.', also: ['groups'] },
  { term: 'Mode', short: 'How many channels a light uses and what each one does. The light\'s menu sets it (often "7CH" or "d-7"); it has to match the patch.', more: 'The same PAR can be 3 channels (red, green, blue) or 7 (dimmer, colours, strobe, programs). In the wrong mode the colours come out wrong or it stays dark.', also: ['channel mode', 'personality'] },
  { term: 'Moving head', short: 'A light that turns (pan) and tilts its beam by itself.', also: ['heads', 'pan', 'tilt'] },
  { term: 'On stage', short: 'What you do here goes out to the lights. Blind takes it back.' },
  { term: 'PAR', short: 'A simple can light, these days usually an LED that mixes colours.', also: ['PARs', 'LED PAR'] },
  { term: 'Patch', short: 'The list of your lights with their type, mode and address: which numbers drive which light.', also: ['patched'] },
  { term: 'Preset', short: 'A named colour or position ("Warm white", "On the singer"). Cues remember the preset: change it once, every cue follows.', also: ['presets'] },
  { term: 'Programmer', short: 'What you\'re setting now, before you Record it into a cue.' },
  { term: 'Record', short: 'Stores the lights you changed as a new cue.' },
  { term: 'Release', short: 'Lets go of what a list or the programmer holds, so the lights go back to what plays underneath.' },
  { term: 'Terminator', short: 'A small plug with a 120 ohm resistor in the last light\'s DMX out. It stops the signal bouncing back on long runs.', also: ['termination'] },
  { term: 'Universe', short: 'One DMX line of 512 channels. Small rigs need one; each output of the box plays one universe.', also: ['universes'] },
];

// the word for a term or one of its other names, any case ("universes", "DMX address")
export function word(t: string): Word | undefined {
  const k = t.trim().toLowerCase();
  return WORDS.find((w) => w.term.toLowerCase() === k || w.also?.some((a) => a.toLowerCase() === k));
}

// The names to try for a box nobody knows the address of: what the firmware calls itself out of the
// box (mDNS dmx-gateway.local; the plain name for Windows, which often has no mDNS, when the router
// registers it). Tried one at a time, only when asked: nothing scans the network.
export const BOX_NAMES = ['dmx-gateway.local', 'dmx-gateway'];
export const SETUP_WIFI = 'LuxDMX-setup';
export const AP_ADDRESS = '192.168.4.1';
