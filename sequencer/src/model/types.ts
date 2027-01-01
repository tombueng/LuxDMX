import type { ScheduleEntry } from './schedule';
import type { PhoneRules } from '../remote/phoneRules';
import type { Place } from './sun';
import type { SetList, Timeline } from './timeline';
import type { RigPiece, RigSeq } from './rigPieces';
import type { PyroShot } from './pyro';
import type { PyroRunRecord } from './pyroRuns';
// The show model, v1. FORMAT.md documents every field; this file is the source of truth for the
// types. Everything here is plain data, so a show saves as JSON exactly as it sits in memory, and
// fields this version doesn't know (from a newer app) survive a load/save untouched.

// ---------------------------------------------------------------- fixture types

// What one DMX channel does.
export type ChannelAttr =
  | 'intensity'
  | 'red' | 'green' | 'blue' | 'white' | 'warmWhite' | 'coolWhite' | 'amber' | 'uv' | 'lime'
  | 'cyan' | 'magenta' | 'yellow'
  | 'cct'                 // colour temperature, warm (0) .. cool (255)
  | 'colorWheel'          // slots described by ranges
  | 'pan' | 'tilt'
  | 'panRotation' | 'tiltRotation'   // endless pan / tilt: turning round and round (ranges: stop, CW, CCW, or an index)
  | 'roll' | 'rollRotation'          // a third axis (the head or bar turning round its beam), and its endless turning
  | 'hoist'                          // a winch: how far down it has let its load (0 at the top of its travel, 1 at the bottom)
  | 'strobe'              // 0 = no strobe, then slow .. fast
  | 'shutter'             // ranges: open / closed / strobe
  | 'gobo' | 'goboRotation' | 'prism' | 'zoom' | 'focus' | 'iris' | 'frost'
  | 'gobo2' | 'gobo2Rotation'   // a second gobo wheel (slots by ranges) and its rotation
  | 'prismRotation'
  | 'animation' | 'animationRotation'   // an animation wheel: how far in (or which part), and its turning
  | 'effectMacro' | 'effectSpeed'       // the light's own built-in effects (picked by their ranges) and their speed
  | 'colorMacro'                        // its own colour programs (picked by their ranges)
  | 'fog' | 'haze' | 'fan'
  | 'confetti' | 'bubbles' | 'flame' | 'sparks' | 'co2'   // effect machines (fire, run while up)
  | 'enable'              // a machine's own safety / enable channel: on while armed, 0 while safe
  | 'speed'               // pan/tilt or effect speed
  | 'control'             // reset, lamp, macros: never driven, sits at its default
  | 'raw';                // anything else: default value unless a cue sets it by channel

export interface ChannelRange {
  from: number;           // DMX 0..255, inclusive
  to: number;
  label: string;
  kind?: 'open' | 'closed' | 'strobe' | 'slot' | 'other';
  color?: string;         // '#rrggbb' for a colour wheel slot
}

export interface Channel {
  name: string;
  attr: ChannelAttr;
  fine?: boolean;         // low byte of the nearest coarse channel with the same attr (16 bit)
  default?: number;       // DMX value when nothing drives it
  ranges?: ChannelRange[];
  cell?: number;          // pixel bars: which cell (0-based) this channel belongs to
  span?: [number, number]; // DMX range the attribute moves through, when it doesn't use the whole
                           // channel (an iris from 0 to 191, effects above): value 0 -> from, 1 -> to
}

// Where the pixels of a ring, a disc or a matrix really are, so an effect can draw on them. Cells
// count in data order (model/pixelLayout.ts works out each one's place).
//   rings: LEDs per ring in the order the data runs through them (rim first: 60, 48, ... 1). A
//     bigger ring is further out. Each ring starts at the top and runs clockwise (`ccw` the other
//     way, `turn` degrees turns the whole thing).
//   matrix: rows of LEDs from the corner `from` (top left unless it says), along the rows
//     (`vertical`: along the columns); `zigzag`: every second row runs back.
export type PixelLayout =
  | { kind: 'rings'; rings: number[]; ccw?: boolean; turn?: number }
  | { kind: 'matrix'; cols: number; rows: number; zigzag?: boolean; vertical?: boolean; from?: 'tl' | 'tr' | 'bl' | 'br' };

// A light's size in metres: w across (a bar's or a strip's length), h, d. Each one left out: as it is.
export interface Dims { w?: number; h?: number; d?: number }

export interface FixtureMode {
  name: string;
  channels: Channel[];
  layout?: PixelLayout;   // a ring or a matrix (`cell` says which pixel a channel belongs to)
  laser?: true;           // a laser (every mode of a laser type says so): waits for Arm like a machine (1.10.0)
  // a pyro ignition node (1.17.0): the protocol it speaks ('openfireworks', model/pyro.ts). Its channels
  // are written by the sequencer's pyro protocol only (engine/pyro.ts), never by looks or effects.
  pyro?: 'openfireworks';
}

export interface FixtureType {
  id: string;
  manufacturer: string;
  model: string;
  source: 'generic' | 'ofl' | 'gdtf' | 'qxf' | 'user';
  ref?: string;           // where it came from (OFL key, file name)
  modes: FixtureMode[];
  // rollDeg: how far its third axis turns (360 when not said); beamDeg: its beam's opening angle in
  // degrees, narrowest and widest (zoom in and out; the same twice: no zoom), from its data sheet
  // travel, hoistSpeed: a winch's travel in metres (from the top of it down) and how fast it goes (m/s)
  // dims: how big it is in metres, as the 3D stage draws it (w: across, a bar's or a strip's length)
  physical?: { panDeg?: number; tiltDeg?: number; rollDeg?: number; beamDeg?: [number, number]; travel?: number; hoistSpeed?: number; dims?: Dims };
  // the light's RDM maker (ESTA) and model ids, and which of its modes each RDM personality is (by
  // number): a light found on the line is patched with this type and the right mode
  rdm?: { maker: number; model: number; modes?: Record<string, string> };
}

// ---------------------------------------------------------------- values

export interface Color { r: number; g: number; b: number }   // 0..1 each
export interface PresetRef { preset: string }

export type NumAttr =
  | 'intensity' | 'white' | 'amber' | 'uv' | 'cct'
  | 'pan' | 'tilt' | 'strobe' | 'zoom' | 'focus' | 'iris' | 'frost' | 'prism' | 'goboRotation'
  | 'gobo' | 'fog' | 'haze' | 'fan' | 'speed'
  | 'gobo2' | 'gobo2Rotation' | 'prismRotation' | 'animation' | 'animationRotation' | 'effectMacro' | 'effectSpeed' | 'colorMacro'
  | 'confetti' | 'bubbles' | 'flame' | 'sparks' | 'co2'
  // a gobo wheel's own functions, on its channel's ranges (render.ts): the gobo shaking (0 still,
  // up to 1 fastest) and the whole wheel running round (-1..1: counter-clockwise .. clockwise, 0 not)
  | 'goboShake' | 'goboScroll' | 'gobo2Shake' | 'gobo2Scroll'
  // more axes than pan and tilt: endless pan / tilt, a third axis (roll) and its endless turning
  | 'panRotation' | 'tiltRotation' | 'roll' | 'rollRotation'
  // a winch (kinetics): how far down its load is, 0 at the top of its travel, 1 at the bottom
  | 'hoist';

// One fixture's state. Every number is 0..1 (gobo, gobo2, effectMacro, colorMacro: the slot's
// position in its range list, as a fraction). Each attribute is either a value or a reference to a preset. Missing = not touched.
export type Values = { [K in NumAttr]?: number | PresetRef } & {
  color?: Color | PresetRef;
  raw?: Record<string, number>;   // channel index in the mode -> DMX value, for channels we don't model
  // a light made of cells (a pixel bar, a ring, each LED of a pixel head): what single cells show,
  // by cell index (as a string key): what makes light (intensity, color, white, amber, uv), and on a
  // light whose cells are heads (a moving bar) where each points (pan, tilt). A cell that isn't
  // named (or doesn't name one of those) shows what the light as a whole shows.
  cells?: Record<string, CellValues>;
};
export type CellAttr = 'intensity' | 'white' | 'amber' | 'uv';
// a head of its own among the cells (a moving bar's heads, each with its own tilt and pan): where it points
export type CellMove = 'pan' | 'tilt' | 'hoist';
export type CellValues = { [K in CellAttr | CellMove]?: number | PresetRef } & { color?: Color | PresetRef };
export const CELL_ATTRS: CellAttr[] = ['intensity', 'white', 'amber', 'uv'];
// Every number attribute a light's values can have: what fades (engine/resolve.ts) and what a file's
// values are mended as (model/format.ts). One list: a new one added in one place reaches both.
export const NUM_ATTRS = ['intensity', 'white', 'amber', 'uv', 'cct', 'pan', 'tilt', 'strobe', 'zoom', 'focus', 'iris',
  'frost', 'prism', 'goboRotation', 'gobo', 'fog', 'haze', 'fan', 'speed', 'confetti', 'bubbles', 'flame', 'sparks', 'co2',
  'gobo2', 'gobo2Rotation', 'prismRotation', 'animation', 'animationRotation', 'effectMacro', 'effectSpeed', 'colorMacro',
  'goboShake', 'goboScroll', 'gobo2Shake', 'gobo2Scroll', 'panRotation', 'tiltRotation', 'roll', 'rollRotation', 'hoist'] as const satisfies readonly NumAttr[];
// Fog, haze and the effect machines: highest wins across lists like a level, and they run only in
// the cue that sets them, never carried on to the next
export const FOGGY = ['fog', 'haze', 'confetti', 'bubbles', 'flame', 'sparks', 'co2'] as const satisfies readonly NumAttr[];
export const CELL_MOVES: CellMove[] = ['pan', 'tilt', 'hoist'];

// Values with every preset looked up: what the engine works with.
export type Resolved = { [K in NumAttr]?: number } & { color?: Color; raw?: Record<string, number>; cells?: Resolved[];   // cells: per pixel, from effects
  cellVals?: Record<string, Resolved>;   // what single cells were set to (Values.cells): sparse, colours and the like
  cellLvl?: Float64Array;                // each cell's level, when the engine worked them out per cell (HTP across lists)
  draw?: Color };   // what the light looks like, for drawing only (a white fixture asked for "Purple" still looks white)

// ---------------------------------------------------------------- patch

// Where each light is at one venue: its universe and address, or not there (the same show, another rig).
// A light that came after the venue was saved isn't in it and stays as it is.
// (`t`, `m`: the light's type and mode there, the house's 16-bit heads at the hall; older venues have none)
// (`kept`: what a light's cues and presets had that its model at another venue can't take, its pixel
// cells and channels by number, by light and then by "c:<cue id>" / "p:<preset id>"; put back when the
// venue is picked again)
// kept[<fixture id>][<"c:" cue id | "p:" preset id | "light">]: what another venue's model changed,
// `was` here and `now` right after the change (1.3.0); older files have only `raw` and `cells`
// (`h`: how the light hangs there, its place on the plan and in 3D, how it's turned, inverted and
// swapped, its offsets and its line-up (1.4.0); a venue saved before has none: picking it leaves those
// as they are. `room`: the 3D room, your trusses and the marks there (1.4.0; camera views stay the
// show's). `focus`: the venue's own position presets, by preset id: its values and per light (R27-1))
export type Hang = Partial<Pick<Fixture, 'x' | 'y' | 'p3' | 'rot' | 'invertPan' | 'invertTilt' | 'swapPanTilt' | 'panReversed' | 'tiltReversed' | 'panOffset' | 'tiltOffset' | 'lined'>>;
export interface VenueRoom { stage3d?: Omit<NonNullable<Show['settings']['stage3d']>, 'views'>; marks?: StageMark[] }
export interface Venue { id: string; name: string; patch: Record<string, { u: number; a: number; absent?: true; t?: string; m?: string; h?: Hang }>; room?: VenueRoom; focus?: Record<string, { values: Values; perFixture?: Record<string, Values> }>; kept?: Record<string, Record<string, { was?: Values; now?: Values; raw?: Values['raw']; cells?: Values['cells'] }>> }

export interface Fixture {
  id: string;
  name: string;
  num?: number;           // its number (from 1, unique): "5 @ full" and the console go by it; kept when others come and go (model/numbers.ts)
  typeId: string;
  mode: string;
  universe: number;       // Art-Net port-address, as set on the LuxDMX output
  address: number;        // 1..512
  x: number;              // stage position 0..1
  y: number;
  invertPan?: boolean;
  invertTilt?: boolean;
  // the 3D stage (stage3d/geometry.ts): where it is (metres, y up), how it's turned (degrees), and
  // where its DMX 50 % really points (calibration, degrees). Unset: from its kind and 2D place.
  p3?: { x: number; y: number; z: number };
  rot?: { yaw: number; pitch: number; roll: number };
  panOffset?: number;
  tiltOffset?: number;
  // the light's own pan and tilt range in degrees, for a type that doesn't say (or says wrong);
  // swapPanTilt: what a cue sends as pan goes to its tilt channel and the other way round
  // (model/fixtureSetup.ts, the light's setup)
  panDeg?: number;
  tiltDeg?: number;
  // this light's own beam angle, at zoom 0 % and at 100 % (over its type's; the wide one first: its zoom
  // channel closes the beam as it goes up)
  beamDeg?: [number, number];
  // how bright the pictures draw it, matched to the real one: at full (1: as drawn, 0.05 to 4) and at
  // 50 % (0.5: straight). Nothing changes on the wire.
  bright?: { full?: number; half?: number };
  dims?: Dims;                  // this light's own size in metres (over its type's): a strip's length, a bigger PAR
  // a winch's soft limits: how high and how low it may go, as parts of its travel (0 the top, 1 the
  // bottom): whatever a cue says, the winch is sent within them
  hoistLimits?: [number, number];
  // a curtain or a drop on a fly bar (stage machinery): the cloth's width and height (m) and, for a
  // drop, what's painted on it (DROP_PICTURES); none: its type's size, a forest
  cloth?: { w?: number; h?: number; picture?: string };
  swapPanTilt?: boolean;
  // its own pan (tilt) turns the other way round from what its type says: the picture, Aim and the
  // 3D stage follow the real one; what goes out on the wire stays the same (invert changes that)
  panReversed?: boolean;
  tiltReversed?: boolean;
  // Lined up with the real stage (model/lineUp.ts): the marks it was steered onto, with what its pan
  // and tilt motors got then (0..1 on the wire). `base`: where the show had it before, `at`: where
  // that put it, `rev`: its pan was the other way round before; `sure`: its place was measured.
  lined?: { base: Hung; at?: Hung; seen: Record<string, { pan: number; tilt: number }>; sure?: boolean; rev?: boolean;
    range?: { was: [number, number]; now: [number, number] } };   // (its pan and tilt ranges before the marks measured them, 0: the type's, and as measured)
  // the real light this fixture is (its RDM UID, "MMMM:DDDDDDDD"): set when it was patched from the
  // rig or matched to it, so the app knows it wherever its address goes (rdm/match.ts)
  uid?: string;
  // a ring or a matrix wired or hung differently from its type: its own layout, with the same
  // number of pixels (model/pixelLayout.ts; the light's LEDs tab sets it)
  layout?: PixelLayout;
  // a light with cells and no ring or matrix (a pixel bar, a strip from the library) hung or wired
  // the other way round: its first cell at the right as you look at it (R39-3; the LEDs tab sets it)
  reversed?: true;
  // how many pixels its controller takes on each universe (1.16.0, R39-11: 170 RGB / 128 RGBW as
  // most do, some are set to 168, 150, 128 or one row a universe); unset: as many whole pixels as fit
  pxPerUni?: number;
  // how its LEDs really light, set by hand (model/ledCurve.ts: gamma, brightness 0..255, power cap
  // and current model); unset: what the box's pixel port says, or a port as it comes
  led?: { gamma?: number; bright?: number; maxMa?: number; maPerCh?: number; idleMa?: number };
  absent?: true;                    // not here tonight (another venue's rig): kept in every look, sent nothing, its address free for others
  // Paperwork (R36-9), words for the hookup and the magic sheet, nothing on the wire: what it's for
  // ("DS wash, area 3"), where it hangs ("FOH bar"), its gel ("L201"), the dimmer or circuit it's on
  // and a note. Each 1..60 characters (notes 1..400).
  purpose?: string;
  position?: string;
  gel?: string;
  circuit?: string;
  notes?: string;
}

// (the paperwork fields, in the order the patch, the CSV and the hookup have them)
export const PAPER_FIELDS = ['purpose', 'position', 'gel', 'circuit', 'notes'] as const;
export type PaperField = typeof PAPER_FIELDS[number];
export const PAPER_MAX: Record<PaperField, number> = { purpose: 60, position: 60, gel: 60, circuit: 60, notes: 400 };

export interface Hung { p: { x: number; y: number; z: number }; rot: { yaw: number; pitch: number; roll: number } }

// A mark on the real stage (a bit of tape): its place in metres, x to the audience's right, y up,
// z towards the audience (stage3d/geometry.ts).
export interface StageMark { id: string; name: string; p: { x: number; y: number; z: number } }

export interface Group {
  id: string;
  name: string;
  fixtures: string[];     // ordered: effects run along this order
  cells?: number[];       // some cells of its lights only ("Rim": the rings' outer LEDs), in order: selecting it picks them, an effect on it runs on them
  auto?: boolean;         // made by the app from the patch (rebuilt when the patch changes)
  num?: number;           // its number on the console ("group 5"): stays when the list is reordered (model/groupnum.ts)
  max?: number;           // never brighter than this (0..1): blinders at 60 % in a small room, whatever a look or a flash asks
  // one surface (1.16.0, R39-5): its lights' LEDs are one picture, each light where `at` puts it
  // (model/pixelSurface.ts); effects on the group draw across all of them. Unset: each light alone.
  surface?: { at: Record<string, SurfacePlace> };
}
// Where a light sits on a surface: its top left LED's column and row (from the top left, in LEDs),
// turned clockwise by `turn` and mirrored left to right (`flip`) first, as you look at it.
export interface SurfacePlace { x: number; y: number; turn?: 90 | 180 | 270; flip?: true }

export type PresetKind = 'color' | 'position' | 'beam' | 'intensity';

export interface Preset {
  id: string;
  name: string;
  kind: PresetKind;
  values: Values;                         // for every fixture (matched by attribute)
  perFixture?: Record<string, Values>;    // overrides, e.g. each mover's own pan/tilt
  mark?: string;                          // a position preset on a mark (settings.marks): kept right when its heads are lined up again
  auto?: boolean;
}

// ---------------------------------------------------------------- playback

export type Advance =
  | { mode: 'manual' }
  | { mode: 'wait'; time: number }        // seconds after the cue started
  | { mode: 'follow'; time: number }      // seconds after the cue's fade finished
  | { mode: 'beats'; beats: number };     // beats after the cue started (speed master tempo)

export type CueAction =
  | { do: 'start' | 'stop' | 'release' | 'go'; list: string }
  | { do: 'master'; list: string; level: number }
  // play that cue of the list (house lights up, whatever they were on); `fade`: seconds it fades in
  // here instead of the cue's own (on the Timeline: a hard change on the drop); `fadeBeats`: in counts
  // instead, at the song's tempo where it's placed ("over 8 counts", R33-8; `fade` then the same in
  // seconds for whoever reads only those)
  | { do: 'goto'; list: string; cue: string; fade?: number; fadeBeats?: number }
  | { do: 'blackout'; on: boolean }
  | { do: 'off' }                                  // everything off: every list fades out, effects stop (not a blackout: the next look comes up)
  // play a song of the set with its timeline (its timed cues and effects run over the play): `song`
  // its place in the set from 0 (unset: the one that's up), `part` the name of the part it starts at
  // (unset: from its start). Only a cue that's played (GO, a follow): a jump by hand never starts it.
  | { do: 'song'; song?: number; part?: string };

export interface Cue {
  id: string;
  name: string;
  values: Record<string, Values>;   // by fixture id; fixtures not listed are left alone
  fade: number;                     // seconds
  // the fade in beats instead (at the tempo when the cue comes on: a 1-bar fade under a 1-bar Auto GO
  // lands at 98 BPM and at 174). Set: it's the fade, `fade` the same at the show's tempo for whoever
  // reads only seconds.
  fadeBeats?: number;
  fadeOut?: number;                 // advanced: intensity going down
  delay?: number;                   // advanced: seconds before the fade starts
  // advanced (1.24.0, R55-5): the delay fanned across the cue's lights, one after the other: the
  // first starts at `delay`, the last `spread.delay` seconds later, the others evenly between, in the
  // order of `spread.group` (its lights in the cue first), the rest in patch order (model/cueSpread.ts)
  spread?: { delay: number; group?: string };
  // advanced: a fade of its own for colour, position and the beam (seconds; not set: the fade), as
  // desks have: a quick colour change while the heads take their time to move
  times?: CueTimes;
  advance: Advance;
  effects?: string[];               // effect ids running while this cue is on
  actions?: CueAction[];
  note?: string;
  auto?: false;                     // Auto GO leaves it out (model/autoGo.ts)
  energy?: 'calm' | 'medium' | 'big';   // which looks Auto GO picks by the music's energy (none: by how big the look is, model/autoGo.ts)
  num?: number;                     // its number (20.5); none: its place in the list (see model/cuenum.ts)
  // this cue starts a scene or an act of a play ("Scene 4: The forest"): a heading over it in the
  // cue list, on Live and on the cue sheet; `goto scene 4` and Ctrl+K go to it (1.6.0)
  scene?: string;
  // a block (1.13.0): tracking stops here. An edit before it (Update, a cue put in or deleted) changes
  // the cues up to it, not this one or the ones after: what would have tracked in is written into it
  // (model/tracking.ts reach). A cue that starts a scene gets it when the scene is named.
  block?: true;
  // the script page the cue is called from ("34", "12a"), on the cue sheet and in its card (1.13.0)
  page?: string;
  // pyro (1.17.0): jacks of OpenFireworks nodes fired when this cue is played by its list's GO or a
  // follow / wait (never by a jump, Back, a flash or the Timeline putting the list on it). model/pyro.ts
  pyro?: PyroShot[];
}

export interface CueList {
  id: string;
  name: string;
  cues: Cue[];
  end: 'loop' | 'stop' | 'release';
  priority?: 'low' | 'normal' | 'high';   // advanced; default normal
  releaseTime?: number;                    // seconds, default 2
  restart?: 'first' | 'resume';            // what starting it again does, default first
  color?: string;                          // button colour on pages
  bpm?: number;                            // the song's tempo: picking this list for GO sets it
  play?: boolean;                          // run as a play (see isPlay); unset: guessed from its cues
  // what Record and Update keep: 'changes' only what the programmer holds (in a play the cues track
  // through), 'looks' each touched light with its whole look; unset: settings.recordChanges says
  record?: 'changes' | 'looks';
  // Move in black (a play only): a light that's dark in a cue already takes the position, colour and
  // beam of the next cue where it comes up, `markDelay` seconds (default 1) after it went out. Unset:
  // off, the list plays as it always did (engine/markMoves.ts)
  markMoves?: boolean;
  markDelay?: number;
  // (1.26.0, R63-4) when it starts, the other lists playing let go (their release time): scenes one
  // after another (a class's groups, a band's songs) don't shine through each other. Unset: as ever
  solo?: true;
}

// An effect running on a group (or a list of fixtures), in their order. `kind` is one of the
// built-in effects (FORMAT.md lists them), `params` its knobs; a missing knob uses the default.
export interface Effect {
  id: string;
  name: string;
  kind: string;
  group?: string;                   // a group id: its fixtures, in its order
  fixtures?: string[];              // or these fixtures, in this order (used when there's no group)
  cells?: number[];                 // on lights with cells: only these (a chase round a ring's rim), in this order
  params: Record<string, unknown>;
}

// Live pages: grids of buttons and faders for playing the show.
export type ListAction = 'go' | 'back' | 'toggle' | 'flash' | 'release' | 'solo' | 'select';   // select: GO plays this list (a song in a set list)
export interface CueTimes { color?: number; position?: number; beam?: number }
export interface MidiBinding { kind: 'note' | 'cc' | 'pc'; ch: number; num: number; dev?: string }   // ch 1..16; pc: a program change; dev: the input it was learned from
// A console fader on a MIDI control: `to` is 'grand', 'list:<id>', 'group:<id>' or 'light:<id>'
export interface ConsoleMidi { to: string; midi: MidiBinding }
interface WidgetBase { id: string; label?: string; color?: string; size?: 1 | 2; key?: string; midi?: MidiBinding; hold?: true; whileLocked?: true }   // hold: fires only when held a moment (a foot or a brush doesn't set it off); whileLocked: a fader that still works on a page locked for the show (the house lights)
export type Widget = WidgetBase & (
  | { type: 'list'; list: string; action: ListAction }                  // a cue list button
  | { type: 'cue'; list: string; cue: string }                          // go straight to one cue
  | { type: 'effect'; effect: string; action: 'toggle' | 'flash' }
  | { type: 'fader'; target: 'grand' | 'list' | 'effect' | 'group' | 'bpm' | 'fxSpeed' | 'fxSize' | 'haze'; ref?: string; free?: true }   // free (1.18.0, fxSpeed only): any speed, not just 1/4, 1/2, 1, 2, 4 (off the beat)
   // fxSpeed / fxSize: every effect slower or faster, smaller or bigger (the middle is as made); haze (1.11.0): the hazers' level for the night
  | { type: 'fog'; fixtures: string[]; level: number; burst: number; max: number }   // seconds
  | { type: 'group'; group: string; level: number; strobe?: number; white?: boolean }    // flash a group while held (white: a blinder)
  | { type: 'preset'; preset: string; group?: string }                  // a colour, a position...: on a group (or every light that can) until tapped again
  | { type: 'special'; do: 'blackout' | 'releaseAll' | 'tap' | 'one' | 'stopEffects' | 'blinder' | 'drop' | 'fadeOut' | 'nextPage' | 'prevPage' | 'autopilot' | 'energy' | 'haze' | 'strobe'; seconds?: number; noFog?: true }   // seconds: fadeOut's time (5); noFog: a Drop without its fog burst; nextPage / prevPage: Live's next or previous page; autopilot / energy / haze (1.11.0): the autopilot on or off, its energy (a tap goes round), the haze on or off; strobe (1.20.0, R45-12): the lights that are on strobe in their own colours while held
  | { type: 'label' }
  | { type: 'cuelist'; list: string }                                  // a whole list, the way a play is run
  | { type: 'song'; do: 'play' | 'next' | 'part' | 'hold' }            // the set list: play / pause the song, next song, next part, hold this part (1.17.0)
);

export interface Page {
  id: string;
  name: string;
  widgets: Widget[];
  locked?: boolean;
  go?: false;           // a page without GO and Back (a staff page of looks: tapped, never stepped into "All off")
}

// host: a LuxDMX box's address, or 'link' for LuxDMX Link on this computer (Art-Net / sACN to any
// node); proto: what Link sends (Art-Net unless said); protos (1.21.0, R46-7): a universe of its
// own, `{ "3": "sacn" }`, the rest as `proto` (never a pyro node's universe: that goes as `proto`)
export interface VenueModel { name: string; store: string; scale: number; x: number; y: number; z: number; yaw: number }
export interface Device { host: string; proto?: 'artnet' | 'sacn' | 'both'; protos?: Record<string, 'artnet' | 'sacn' | 'both'> }

// A note of the designer's, taken during a run: when, the cue that was on stage then (its id, and
// its number and name as they were, for when it's gone or renumbered), the run it was taken in
// ("Dress 2", settings.notesRun then), the text, and whether it's done
export interface DesignerNote { id: string; at: string; text: string; list?: string; cue?: string; label?: string; run?: string; done?: true }

export interface Show {
  format: 'luxdmx-show';
  formatVersion: string;            // semver of the format this file was written with
  minReaderVersion: string;         // oldest format version that can read it safely
  requiredFeatures: string[];       // a reader that doesn't know one of these must refuse
  // id: the show's own id, the same on every laptop it goes to (a copy kept as well gets a new one);
  // modified: when it was last saved; changed: when something in it last changed (R27-2)
  meta: { name: string; created: string; modified: string; app: string; id?: string; changed?: string; client?: string;   // client (1.9.0): who the show is for, the venue (Shows lists, searches and sorts by it)
    // basedOn (1.14.0): a copy of another show (the Christmas copy of "Sunday service", model/variant.ts):
    // the main show's own id and name, when they were last alike, and the lights the main show had then
    basedOn?: { id: string; name: string; at: string; lights?: string[] } };
  fixtureTypes: FixtureType[];      // every non-generic type the show uses, so it's self-contained
  fixtures: Fixture[];
  groups: Group[];
  presets: Preset[];
  cueLists: CueList[];
  effects: Effect[];
  pages: Page[];
  venues?: Venue[];                 // the rig per venue (Club Rex, the town hall): one pick per night
  venue?: string;                   // the venue picked last
  // priority: the show's sACN priority by universe (1..200, 100 when not said); yield: by universe, the
  // first channel left to a house desk (1: the whole universe isn't sent) (R27-6, output/wire.ts)
  outputs: { devices: Device[]; priority?: Record<string, number>; yield?: Record<string, number> };
  // stage.image: a data: URL drawn under the stage; schedule: the timetable (model/schedule.ts)
  // lockPin: the PIN that unlocks a show locked for the service, as its hash (model/pin.ts;
  // staff-proofing, not security);
  // lockPage: the live page it was locked on (the only one shown while locked)
  // place: where the show is, for the timetable's sunrise and sunset (unset: guessed from the time zone)
  // scheduleOff: the timetable switched off; schedulePause: not playing until then (ms since 1970)
  // stage3d.model: your own venue for the 3D stage (a .glb kept in the browser: store is its key);
  // stage3d.room: the built-in room ('pub': a small club or pub; unset: the big stage in a hall)
  // stage3d.rig: your own truss pieces and towers, put up in the 3D stage (model/rigPieces.ts)
  // stage3d.rigSeq: the highest number each kind of piece has had (truss3: 3), so a deleted piece's id isn't handed out again
  // bandName: the band's name on the 3D stage's banners and screens (unset: the band's picture)
  // stageMoves: pan and tilt effects go by the stage: every head turns the same way, however it hangs
  // (engine/stageMoves.ts); unset: by the motors, a percentage of each head's own range
  // bomPrices: the rig's parts list priced your way (model/bom.ts): a price to rent a day and to buy, by
  // the row's id ("type:<type id>" for a light type, "truss.3", "dmx.10"; an older show's light price
  // class "light.spot" still counts), own: true (you have it: listed, costs nothing), qty: a quantity
  // of its own (the crew's rows: hours, only that); bom: the list's days to rent for, crew rate an
  // hour (EUR), and buy: true when it was last looked at as bought
  // marks: tape on the real stage, where they are (metres, the 3D stage's frame): heads are steered
  // onto them to work out where they really hang (model/calibrate.ts), and to point at
  settings: { bpm: number; marks?: StageMark[]; stageMoves?: boolean; stage?: { image?: string; opacity?: number }; stage3d?: { model?: VenueModel; hideVenue?: boolean; room?: 'hall' | 'pub' | 'club' | 'party' | 'truss' | 'custom' | 'cinema' | 'bar' | 'theatre' | 'church' | 'ballroom'; size?: { w: number; d: number; riser?: boolean; trussY?: number; trusses?: number }; act?: 'band' | 'dj' | 'none'; views?: CamView[]; rig?: RigPiece[]; rigSeq?: RigSeq }; bandName?: string; contact?: string; schedule?: ScheduleEntry[]; scheduleOff?: boolean; schedulePause?: number; place?: Place; lockPin?: string; lockPage?: string; lockTouch?: true; phones?: PhoneRules; quiet?: true; consoleMidi?: ConsoleMidi[]; recordChanges?: boolean; strobeMax?: number; handout?: { pin: string; strobeMax: number; fogDuty: { on: number; per: number } }; fogDuty?: { on: number; per: number }; haze?: { level?: number; max?: number; room?: { on: number; per: number } }; autopilot?: true; progFade?: number; backTime?: number | 'cue'; moveAim?: 'with'; notesRun?: string; bomPrices?: Record<string, { rent?: number; buy?: number; own?: true; qty?: number }>; bom?: { days?: number; rate?: number; buy?: true } };   // phones (1.18.0, R41-7): which live page the phones get and whether one is a guest phone (remote/phoneRules.ts); strobeMax: the strobe limit, a share of 20 flashes a second (0.15: 3 a second), for a photosensitive audience (engine/flashLimit.ts); quiet: a quiet room (a service, a play), the made-up Live page puts Blinder, Drop and strobe flashes on no key; fogDuty: a fog machine fogs at most `on` seconds in any `per` seconds, whatever asks (a look, a timer, a button: counted on the wire, R41-5; none: 30 in 300; on 0: no limit); haze (1.11.0): the hazers' level for the night from the Haze button and fader (`level`, none: 0.25) and the most a live button hazes (`max`, none: 0.6); `room` (1.25.0, R61-7): the Haze button hazes `on` seconds in every `per` (a small room; none: all night); autopilot (1.11.0): the made-up Live page starts with the Autopilot (a DJ's show); progFade: seconds a light the programmer changes takes to get there (0 or none: at once); backTime (1.12.0): seconds Back and "As it was" take (0 to 60; none: 1 s), 'cue': Back takes the earlier cue's own fade; moveAim 'with': a moved head's beams move with it (none: they stay on their spots)
  // the designer's notes from the runs ("14 warmer, 3 s slower"), their own list, never shown to the
  // operator on Live (a cue's `note` is the operator's standby) (1.7.0, model/notes.ts)
  notes?: DesignerNote[];
  timeline?: Timeline;              // a song with cues, effects and moments on it (model/timeline.ts): the one that's up
  setlist?: SetList;                // the other songs of the set, before and after it, in order (model/timeline.ts)
  // what the pyro did in the last runs (1.17.0, model/pyroRuns.ts): each run's shots, fired or why
  // not, and whether the jack said "fired" afterwards. The newest last, at most 20.
  pyroRuns?: PyroRunRecord[];
  extensions: Record<string, unknown>;
}

// A camera view saved with the show ("From table 12", "The bride's view"): where the camera stands and
// what it looks at, in metres on the 3D stage
export interface CamView { name: string; p: [number, number, number]; t: [number, number, number] }
