// Generic fixture types, built in. Most cheap hobby gear is one of these channel orders; the manual's
// channel table says which. Anything else: the Open Fixture Library, a QLC+ .qxf, or the wizard.
import type { PixelLayout, Channel, ChannelAttr, ChannelRange, FixtureMode, FixtureType, Show } from './types';
import { layoutCells } from './pixelLayout';
import { openFireworksType } from './pyro';

const ch = (name: string, attr: ChannelAttr, extra: Partial<Channel> = {}): Channel => ({ name, attr, ...extra });
const I = ch('Dimmer', 'intensity'), R = ch('Red', 'red'), G = ch('Green', 'green'), B = ch('Blue', 'blue');
const W = ch('White', 'white'), A = ch('Amber', 'amber'), UV = ch('UV', 'uv'), S = ch('Strobe', 'strobe');

function gen(id: string, model: string, channels: Channel[]): FixtureType {
  return { id, manufacturer: 'Generic', model, source: 'generic', modes: [{ name: `${channels.length} ch`, channels }] };
}

function laser(): FixtureType {
  const t = gen('gen-laser', 'DJ laser (mode, pattern, colour, speed: 4 ch)', [
    ch('Mode', 'effectMacro', { ranges: [{ from: 0, to: 49, label: 'Laser off' }, { from: 50, to: 99, label: 'Auto' }, { from: 100, to: 149, label: 'Sound active' }, { from: 150, to: 255, label: 'DMX' }] }),
    ch('Pattern', 'raw', { ranges: [{ from: 0, to: 255, label: 'Patterns (DMX mode)' }] }),
    ch('Colour', 'colorMacro', { ranges: [{ from: 0, to: 63, label: 'Red', color: '#ff0000' }, { from: 64, to: 127, label: 'Green', color: '#00ff00' }, { from: 128, to: 191, label: 'Yellow', color: '#ffff00' }, { from: 192, to: 255, label: 'Red and green' }] }),
    ch('Speed', 'effectSpeed')]);
  t.modes[0].laser = true;
  return t;
}

function pixelBar(cells: number): FixtureType {
  const channels: Channel[] = [];
  for (let c = 0; c < cells; c++)
    channels.push(ch(`Red ${c + 1}`, 'red', { cell: c }), ch(`Green ${c + 1}`, 'green', { cell: c }), ch(`Blue ${c + 1}`, 'blue', { cell: c }));
  return gen(`gen-bar${cells}`, `Pixel bar, ${cells} RGB cells`, channels);
}
// A pixel strip (WS2811/WS2812/SK6812 on the box's pixel port, or a pixel controller): one light
// with a cell per pixel, so a rainbow or a chase runs along it (not 50 lights in the list).
function pixelStrip(pixels: number, white = false): FixtureType {
  const channels: Channel[] = [];
  for (let c = 0; c < pixels; c++) {
    channels.push(ch(`Red ${c + 1}`, 'red', { cell: c }), ch(`Green ${c + 1}`, 'green', { cell: c }), ch(`Blue ${c + 1}`, 'blue', { cell: c }));
    if (white) channels.push(ch(`White ${c + 1}`, 'white', { cell: c }));
  }
  return gen(`gen-strip${pixels}${white ? 'w' : ''}`, `Pixel strip, ${pixels} ${white ? 'RGBW pixels (SK6812)' : 'RGB pixels (WS2811/WS2812)'}`, channels);
}

// The order a pixel's colours come in on the wire, as strips and chips have them (WS2812 is GRB)
export const PIXEL_ORDERS = ['RGB', 'GRB', 'BRG', 'RBG', 'BGR', 'GBR', 'RGBW', 'GRBW'] as const;
const COLOR_OF = { R: ['Red', 'red'], G: ['Green', 'green'], B: ['Blue', 'blue'], W: ['White', 'white'] } as const;
// A ring, a disc of rings, a matrix or a strip (a matrix one LED high): pixels with a shape, so
// effects can draw on them. `order`: each pixel's colours in the order they come (RGB unless it
// says; with a W, white too). (app-made ones come from here too: the LED maker)
export function pixelShape(id: string, model: string, layout: PixelLayout, white = false, source: FixtureType['source'] = 'generic', order?: (typeof PIXEL_ORDERS)[number]): FixtureType {
  const n = layoutCells(layout), channels: Channel[] = [], seq = (order ?? (white ? 'RGBW' : 'RGB')).split('') as (keyof typeof COLOR_OF)[];
  for (let c = 0; c < n; c++) for (const k of seq) channels.push(ch(`${COLOR_OF[k][0]} ${c + 1}`, COLOR_OF[k][1], { cell: c }));
  const t = gen(id, model, channels);
  t.source = source;
  if (source !== 'generic') t.manufacturer = '';
  t.modes[0].layout = layout;
  return t;
}
const disc = (...rings: number[]) => pixelShape(`gen-disc${rings.reduce((a, b) => a + b, 0)}`, `LED disc, ${rings.reduce((a, b) => a + b, 0)} pixels on ${rings.length} rings (WS2812)`, { kind: 'rings', rings });
const ring = (n: number) => pixelShape(`gen-ring${n}`, `LED ring, ${n} pixels (WS2812)`, { kind: 'rings', rings: [n] });
const matrix = (cols: number, rows: number, vertical = false, from?: 'br') => pixelShape(`gen-matrix${cols}x${rows}`, `LED matrix, ${cols} x ${rows} (WS2812)`, { kind: 'matrix', cols, rows, zigzag: true, vertical, ...(from ? { from } : {}) });

// An endless axis's turning channel: off (the axis goes to its position), then turning one way and the
// other with a stop between
const endless = (name: string, attr: ChannelAttr) => ch(name, attr, { ranges: [
  { from: 0, to: 9, label: 'Off' }, { from: 10, to: 127, label: 'Rotation CW fast..slow' },
  { from: 128, to: 137, label: 'Stop' }, { from: 138, to: 255, label: 'Rotation CCW slow..fast' }] });
// The rotation channel of a wheel or a prism, as real heads have it: an angle, then spinning one way
// and the other with a stop between
const turning = (name: string, attr: ChannelAttr) => ch(name, attr, { ranges: [
  { from: 0, to: 127, label: 'Index 0..360°' }, { from: 128, to: 189, label: 'Rotation CW fast..slow' },
  { from: 190, to: 193, label: 'Stop' }, { from: 194, to: 255, label: 'Rotation CCW slow..fast' }] });
// a gobo wheel's slots ten values each from 0, then a shake range for each gobo, then the wheel running
// round both ways
function wheel(name: string, attr: ChannelAttr, gobos: string[], shake: boolean): Channel {
  const slots = ['Open', ...gobos].map((label, i) => ({ from: i * 8, to: i * 8 + 7, label, kind: 'slot' as const }));
  const at = slots.length * 8, room = shake ? 120 : 0, each = shake ? Math.floor(room / gobos.length) : 0;
  const shakes = shake ? gobos.map((g, i) => ({ from: at + i * each, to: at + i * each + each - 1, label: `Shake ${i + 2} (${g}) slow..fast`, kind: 'other' as const })) : [];
  const rest = at + room, half = Math.floor((255 - rest) / 2);
  return ch(name, attr, { ranges: [...slots, ...shakes,
    { from: rest, to: rest + half, label: 'Wheel rotation CW fast..slow', kind: 'other' },
    { from: rest + half + 1, to: 255, label: 'Wheel rotation CCW slow..fast', kind: 'other' }] });
}
function headBar(n: number): FixtureType {
  const heads: Channel[] = [];
  for (let k = 0; k < n; k++) heads.push(ch(`Tilt ${k + 1}`, 'tilt', { cell: k, default: 128 }), ch(`Dimmer ${k + 1}`, 'intensity', { cell: k }),
    ch(`Red ${k + 1}`, 'red', { cell: k }), ch(`Green ${k + 1}`, 'green', { cell: k }), ch(`Blue ${k + 1}`, 'blue', { cell: k }), ch(`White ${k + 1}`, 'white', { cell: k }));
  return gen(`gen-headbar${n}`, `Moving bar, ${n} heads with their own tilt, RGBW (${2 + n * 6} ch)`, [ch('Pan', 'pan', { default: 128 }), ch('Speed', 'speed'), ...heads]);
}
function profile(): FixtureType {
  return gen('gen-profile', 'Profile spot, 16-bit, CMY, 2 gobo wheels, animation, prisms (22 ch)', [
    ch('Pan', 'pan', { default: 128 }), ch('Pan fine', 'pan', { fine: true }), ch('Tilt', 'tilt', { default: 128 }), ch('Tilt fine', 'tilt', { fine: true }),
    ch('Speed', 'speed'), I,
    ch('Shutter', 'shutter', { default: 32, ranges: [{ from: 0, to: 31, label: 'Closed', kind: 'closed' }, { from: 32, to: 63, label: 'Open', kind: 'open' }, { from: 64, to: 255, label: 'Strobe slow..fast', kind: 'strobe' }] }),
    ch('Cyan', 'cyan'), ch('Magenta', 'magenta'), ch('Yellow', 'yellow'),
    ch('Colour wheel', 'colorWheel', { ranges: [['Open', '#ffffff'], ['Red', '#ff2020'], ['Orange', '#ff8a1a'], ['Green', '#20e060'], ['Blue', '#2050ff'], ['Magenta', '#ff30d0'], ['CTO', '#ffb070'], ['UV', '#7a30ff']]
      .map(([label, color], i) => ({ from: i * 16, to: i * 16 + 15, label, color, kind: 'slot' as const })) }),
    wheel('Gobo 1 (rotating)', 'gobo', ['Breakup', 'Leaves', 'Water', 'Stars', 'Ring of dots', 'Spiral', 'Tunnel', 'Flower'], true),
    turning('Gobo 1 rotation', 'goboRotation'),
    wheel('Gobo 2 (fixed)', 'gobo2', ['Rainbow glass', 'Fire glass', 'Window', 'Snowflake', 'Triangle', 'Galaxy glass', 'Grid', 'Aurora'], false),
    ch('Animation wheel', 'animation', { ranges: [{ from: 0, to: 9, label: 'Out' }, { from: 10, to: 255, label: 'In (how far)' }] }),
    turning('Animation rotation', 'animationRotation'),
    ch('Prism', 'prism', { ranges: [{ from: 0, to: 9, label: 'Open' }, { from: 10, to: 89, label: '3-facet prism' }, { from: 90, to: 169, label: '5-facet linear prism' }, { from: 170, to: 255, label: '8-facet prism' }] }),
    turning('Prism rotation', 'prismRotation'),
    ch('Iris', 'iris'), ch('Zoom', 'zoom'), ch('Focus', 'focus'), ch('Frost', 'frost'),
  ]);
}

// The beam's opening angle (narrowest, widest) of the generic heads, as such lights have it on their
// data sheets; the rest leave it to the 3D stage's guess for their kind
const BEAMS: Record<string, [number, number]> = {
  'gen-mover8': [14, 14], 'gen-mover16': [12, 12], 'gen-wash': [7, 50], 'gen-spotgobo': [13, 30], 'gen-profile': [5, 50],
  'gen-endless': [3, 42], 'gen-roll': [2, 18], 'gen-headbar4': [4, 4],
};
// Stage machinery on a winch channel, by its type's model name: a curtain track (its halves part),
// a fly curtain (flown out, up), a fly bar with a painted drop (flown in, down); else none
export type Machinery = 'curtain' | 'flycurtain' | 'flybar';
export function machineryOf(model = ''): Machinery | undefined {
  return /fly curtain|flies out/i.test(model) ? 'flycurtain' : /curtain/i.test(model) ? 'curtain' : /fly bar/i.test(model) ? 'flybar' : undefined;
}

export const GENERIC: FixtureType[] = [
  gen('gen-dimmer', 'Dimmer', [I]),
  gen('gen-rgb', 'RGB', [R, G, B]),
  gen('gen-drgb', 'Dimmer + RGB', [I, R, G, B]),
  gen('gen-rgbd', 'RGB + Dimmer', [R, G, B, I]),
  gen('gen-rgbw', 'RGBW', [R, G, B, W]),
  gen('gen-drgbw', 'Dimmer + RGBW', [I, R, G, B, W]),
  gen('gen-drgbws', 'Dimmer + RGBW + Strobe', [I, R, G, B, W, S]),
  // the cheap PARs with built-in programs: mode and speed stay at 0 for DMX control
  gen('gen-drgbsms', 'Dimmer + RGB + Strobe + Mode + Speed (7 ch PAR)', [I, R, G, B, S, ch('Mode', 'control'), ch('Program speed', 'raw')]),
  gen('gen-drgbwsms', 'Dimmer + RGBW + Strobe + Mode + Speed (8 ch PAR)', [I, R, G, B, W, S, ch('Mode', 'control'), ch('Program speed', 'raw')]),
  gen('gen-rgba', 'RGBA', [R, G, B, A]),
  // the same cheap PARs with colour first ("CH1 Red" in the manual): the dimmer after the colours
  gen('gen-rgbwd', 'RGBW + Dimmer', [R, G, B, W, I]),
  gen('gen-rgbwds', 'RGBW + Dimmer + Strobe', [R, G, B, W, I, S]),
  gen('gen-rgbdsms', 'RGB + Dimmer + Strobe + Mode + Speed (7 ch PAR)', [R, G, B, I, S, ch('Mode', 'control'), ch('Program speed', 'raw')]),
  gen('gen-rgbwdsm', 'RGBW + Dimmer + Strobe + Mode (7 ch PAR)', [R, G, B, W, I, S, ch('Mode', 'control')]),
  gen('gen-rgbwauv', 'RGBWA-UV (6-in-1 PAR, 6 ch)', [R, G, B, W, A, UV]),
  gen('gen-drgbwauvs', 'Dimmer + RGBWA-UV + Strobe (6-in-1 PAR)', [I, R, G, B, W, A, UV, S]),
  gen('gen-cct', 'Dimmer + colour temperature', [I, ch('Colour temperature', 'cct')]),
  gen('gen-wwcw', 'Warm white + cool white', [ch('Warm white', 'warmWhite'), ch('Cool white', 'coolWhite')]),
  gen('gen-strobe', 'Strobe (dimmer + rate)', [I, ch('Rate', 'strobe')]),
  gen('gen-fog', 'Fog machine', [ch('Fog', 'fog')]),
  gen('gen-hazer', 'Hazer (haze + fan)', [ch('Haze', 'haze'), ch('Fan', 'fan')]),
  gen('gen-haze1', 'Hazer, 1 channel', [ch('Haze', 'haze')]),
  gen('gen-mover8', 'Moving head, 8 ch', [ch('Pan', 'pan', { default: 128 }), ch('Tilt', 'tilt', { default: 128 }), I, R, G, B, S, ch('Speed', 'speed')]),
  gen('gen-mover16', 'Moving head, 16-bit (11 ch)', [
    ch('Pan', 'pan', { default: 128 }), ch('Pan fine', 'pan', { fine: true }), ch('Tilt', 'tilt', { default: 128 }),
    ch('Tilt fine', 'tilt', { fine: true }), ch('Speed', 'speed'), I, S, R, G, B, W]),
  pixelBar(8), pixelBar(12), pixelBar(16), pixelBar(24),
  // (170 RGB or 128 RGBW pixels fill a universe)
  pixelStrip(30), pixelStrip(50), pixelStrip(60), pixelStrip(100), pixelStrip(144), pixelStrip(150), pixelStrip(170),
  pixelStrip(30, true), pixelStrip(60, true), pixelStrip(100, true), pixelStrip(128, true),
  // rings and matrices (over 170 pixels: they run on over the next universe, as a box's pixel port does)
  ring(12), ring(16), ring(24), ring(60),
  disc(16, 12, 8, 1), disc(24, 16, 12, 8, 1), disc(32, 24, 16, 12, 8, 1), disc(31, 28, 24, 20, 16, 12, 8, 4, 1), disc(60, 48, 40, 32, 24, 16, 12, 8, 1),
  // (the 16 x 16: as a real flexible panel here is wired, up and down its columns from the bottom right)
  matrix(8, 8), matrix(16, 16, true, 'br'), matrix(32, 8, true),
  // effect machines: they fire or run while their channel is up (the 3D stage shows what they throw)
  gen('gen-confetti', 'Confetti cannon', [ch('Fire', 'confetti')]),
  gen('gen-bubbles', 'Bubble machine', [ch('Bubbles', 'bubbles'), ch('Fan', 'fan')]),
  gen('gen-flame', 'Flame projector', [ch('Flame', 'flame')]),
  gen('gen-sparks', 'Cold spark machine', [ch('Height', 'sparks')]),
  gen('gen-co2', 'CO2 jet', [ch('Jet', 'co2')]),
  // a DJ laser as most of them come (OFL "Laser"): a mode channel (off, auto, sound active, DMX), its
  // patterns, colours and their speed. It waits for Arm like the machines (model/safety.ts isLaser).
  laser(),
  // the OpenFireworks pyro ignition node (model/pyro.ts): its channels are only ever written by its
  // safety protocol (engine/pyro.ts), from pyro cues; never by a look, a fader or an effect
  openFireworksType(),
  gen('gen-blinder2', 'Blinder, 2-lite', [I]),
  gen('gen-wash', 'Wash moving head, 16-bit + zoom (14 ch)', [
    ch('Pan', 'pan', { default: 128 }), ch('Pan fine', 'pan', { fine: true }), ch('Tilt', 'tilt', { default: 128 }), ch('Tilt fine', 'tilt', { fine: true }),
    ch('Speed', 'speed'), I, S, R, G, B, W, ch('Zoom', 'zoom'), ch('Mode', 'control'), ch('Reset', 'control')]),
  // the typical LED spot: a gobo wheel (slots in 10s, the first one open), a rotating prism, zoom and focus
  // (the gobo and the prism turn either way: index, CW, stop, CCW, as real heads have it)
  gen('gen-spotgobo', 'Spot moving head, 16-bit + gobos + prism (17 ch)', [
    ch('Pan', 'pan', { default: 128 }), ch('Pan fine', 'pan', { fine: true }), ch('Tilt', 'tilt', { default: 128 }), ch('Tilt fine', 'tilt', { fine: true }),
    ch('Speed', 'speed'), I, S, R, G, B, W,
    ch('Gobo', 'gobo', { ranges: ['Open', 'Dots', 'Star', 'Ring', 'Bars', 'Flower', 'Triangles', 'Spiral'].map((label, i) => ({ from: i * 10, to: i * 10 + 9, label, kind: 'slot' as const })) }),
    turning('Gobo rotation', 'goboRotation'), ch('Prism', 'prism'), ch('Zoom', 'zoom'), ch('Focus', 'focus'), turning('Prism rotation', 'prismRotation')]),
  // a head that turns round and round: endless pan and tilt (a turning range each way, or off: the
  // position), as hybrid beam heads have them
  gen('gen-endless', 'Moving head, endless pan and tilt, 16-bit (14 ch)', [
    ch('Pan', 'pan', { default: 128 }), ch('Pan fine', 'pan', { fine: true }), ch('Tilt', 'tilt', { default: 128 }), ch('Tilt fine', 'tilt', { fine: true }),
    endless('Pan rotation', 'panRotation'), endless('Tilt rotation', 'tiltRotation'), ch('Speed', 'speed'), I, S, R, G, B, W, ch('Zoom', 'zoom')]),
  // a beam head with a third axis: it turns round its beam too (a roll), to an angle or on and on
  { ...gen('gen-roll', 'Beam head with a third axis (roll), endless (13 ch)', [
    ch('Pan', 'pan', { default: 128 }), ch('Tilt', 'tilt', { default: 128 }), ch('Roll', 'roll', { default: 128 }), endless('Roll rotation', 'rollRotation'),
    I, R, G, B,
    ch('Gobo', 'gobo', { ranges: ['Open', 'Bars', 'Triangles', 'Dots', 'Star'].map((label, i) => ({ from: i * 10, to: i * 10 + 9, label, kind: 'slot' as const })) }),
    ch('Gobo rotation', 'goboRotation'), ch('Prism', 'prism', { ranges: [{ from: 0, to: 9, label: 'Open' }, { from: 10, to: 255, label: '5-facet linear prism' }] }), ch('Zoom', 'zoom'), ch('Speed', 'speed')]),
    physical: { rollDeg: 360 } },
  // a moving bar: the bar pans, each of its four heads tilts on its own (a cell each, with its own
  // dimmer and RGBW): waves and fans run along the heads
  headBar(4),
  // a kinetic winch with an LED ball on it: its height (16-bit, 0 at the top), how fast, its motion
  // enable (the machines' Arm opens it), and the ball's light
  { ...gen('gen-winch', 'Kinetic winch with an LED ball (8 ch)', [
    ch('Height', 'hoist'), ch('Height fine', 'hoist', { fine: true }), ch('Speed', 'speed'),
    ch('Motion enable', 'enable', { ranges: [{ from: 0, to: 99, label: 'Safe' }, { from: 100, to: 255, label: 'Motion enabled' }] }),
    I, R, G, B]), physical: { travel: 4, hoistSpeed: 0.5 } },
  // a mirror ball's motor: the ball turns one way or the other, slow to fast (0 and the middle: stopped)
  gen('gen-mirrorball', 'Mirror ball with a DMX motor (1 ch)', [ch('Motor', 'rollRotation', { ranges: [
    { from: 0, to: 9, label: 'Stop' }, { from: 10, to: 127, label: 'Turning clockwise slow..fast' },
    { from: 128, to: 137, label: 'Stop' }, { from: 138, to: 255, label: 'Turning anticlockwise slow..fast' }] })]),
  // stage machinery, driven by a winch channel each (kinetics: only armed on the wire): a curtain
  // track, its two halves parting from the middle (0 closed, 1 open; travel: the width it spans),
  // and a fly bar lowering a painted drop in (0 flown out, 1 in; travel: how far it flies)
  { ...gen('gen-curtain', 'Curtain track (a house or screen curtain, 2 ch)', [ch('Open', 'hoist'), ch('Speed', 'speed')]), physical: { travel: 18, hoistSpeed: 1.2 } },
  // (a house curtain on a winch that flies it out, up into the tower: travel is how far it rises)
  { ...gen('gen-flycurtain', 'Fly curtain (a house curtain that flies out, 2 ch)', [ch('Open', 'hoist'), ch('Speed', 'speed')]), physical: { travel: 10.4, hoistSpeed: 2 } },
  { ...gen('gen-flybar', 'Fly bar with a painted drop (2 ch)', [ch('Fly in', 'hoist'), ch('Speed', 'speed')]), physical: { travel: 10.2, hoistSpeed: 1.5 } },
  // a big profile spot as touring rigs have them: CMY and a colour wheel, a rotating gobo wheel (each
  // gobo can shake; the wheel can run round), a fixed wheel with glass gobos, an animation wheel,
  // three prisms that turn, iris, zoom, focus and frost; the rotation channels index or spin
  profile(),
];
for (const t of GENERIC) if (BEAMS[t.id]) t.physical = { ...t.physical, beamDeg: BEAMS[t.id] };
// The generic heads' pan and tilt range: what the app always took for a head that doesn't say (540 /
// 270, model/fixtureSetup.ts opticsOf, the console's "pan 30"), now said by the type, so a swap to a
// head with another range goes over by angle (R27-7). Still a typical head's, not a measured one:
// lining up treats it as a guess (model/lineUp.ts), and the setup says so.
export const TYPICAL_RANGE = { panDeg: 540, tiltDeg: 270 } as const;
for (const t of GENERIC) if (t.modes.some((m) => m.channels.some((c) => c.attr === 'pan' || c.attr === 'tilt'))) t.physical = { ...TYPICAL_RANGE, ...t.physical };

// A cue list that only switches fog or haze (a fog timer): it lives with the fog, not with the songs.
// A play: a list run cue by cue, with standby notes or cues that follow on by themselves (not a set
// of moods to pick from). The list can say so itself (its settings), else it's guessed.
// The mode to begin with: one with a dimmer when there is one (a maker's shortest mode often has
// none: no fades, only on and off)
export function bestMode(t: FixtureType, fits: (m: FixtureMode) => boolean = () => true): FixtureMode {
  const ms = t.modes.filter(fits);
  return ms.find((m) => m.channels.some((c) => c.attr === 'intensity')) ?? ms[0] ?? t.modes[0];
}

export function isPlay(l: { play?: boolean; cues: { note?: string; advance: { mode: string } }[] }): boolean {
  return l.play ?? l.cues.some((c) => !!c.note || c.advance.mode === 'follow');
}

// A list of looks: picked by hand, a look at a time (not a play, not a chase): a look sets the
// lights it names and leaves the rest as they are. A play, or a chase (every step goes on by
// itself), adds up from the top, so going round comes back to step 1's look. One timed look among
// the others doesn't make a list of looks a chase.
export function isLooks(l: { play?: boolean; cues: { note?: string; advance: { mode: string } }[] }): boolean {
  return !isPlay(l) && !(l.cues.length > 0 && l.cues.every((c) => c.advance.mode !== 'manual'));
}

export function isFogTimer(l: { cues: { values: Record<string, Record<string, unknown>> }[] }): boolean {
  // (out at the first value that's anything else: a list of looks says so at once; going through
  // every value of every cue took 30 ms a change on the festival, read through the show's proxies)
  let fog = false;
  for (const c of l.cues) for (const id in c.values) for (const k in c.values[id]) { if (k !== 'fog' && k !== 'haze') return false; fog = true; }
  return fog;
}

export function typeMap(show: Pick<Show, 'fixtureTypes'>): Map<string, FixtureType> {
  return new Map([...GENERIC, ...show.fixtureTypes].map((t) => [t.id, t]));
}

// A channel that does its job over part of its values only, said by its ranges ("0-127 dimmer,
// 128-255 strobe" on a cheap PAR): that part, from the range named for the job. Without it full
// sent 255, a fast strobe, review 15. Undefined: the whole channel (or a span set already).
const SPAN_WORDS: Partial<Record<string, RegExp>> = {
  intensity: /dimm|intens|bright|level|master/i, strobe: /strob|flash|puls/i, zoom: /zoom/i, focus: /focus/i,
  iris: /iris/i, frost: /frost/i, speed: /speed/i, cct: /cct|temp|kelvin|warm|cool/i,
};
export function spanFromRanges(c: Channel): [number, number] | undefined {
  const word = SPAN_WORDS[c.attr];
  if (c.span || !word || !c.ranges || c.ranges.length < 2) return undefined;
  const r = c.ranges.find((x) => word.test(x.label) && x.kind !== 'open' && x.kind !== 'closed');
  return r && (r.from > 0 || r.to < 255) && r.to > r.from ? [r.from, r.to] : undefined;
}
// A colour wheel's slot named for a colour ("Red", "dark blue", "CTO"): that colour, so a red cue finds
// it. Typed in by hand the slots had none, and the wheel never moved for a cue's colour, review 15.
const SLOT_COLOURS: [RegExp, string][] = [
  [/\b(uv|black ?light)\b/i, '#6a00ff'], [/\b(cto|warm)\b/i, '#ffbf73'], [/\b(ctb|cool)\b/i, '#d6e6ff'],
  [/\b(dark|deep) ?blue\b|\bcongo\b/i, '#1a0099'], [/\b(light|pale) ?blue\b/i, '#80c0ff'], [/\b(light|pale) ?green\b|\blime\b/i, '#99ff33'],
  [/\bred\b/i, '#ff0000'], [/\borange\b/i, '#ff7300'], [/\bamber\b/i, '#ffa61a'], [/\byellow\b/i, '#ffe600'],
  [/\bgreen\b/i, '#00ff00'], [/\bcyan\b|\bturquoise\b/i, '#00ffff'], [/\bblue\b/i, '#0000ff'], [/\b(purple|violet|lavender)\b/i, '#9900ff'],
  [/\bmagenta\b/i, '#ff00ff'], [/\bpink\b|\brose\b/i, '#ff4d99'], [/\b(white|open)\b/i, '#ffffff'],
];
export function slotColour(label: string): string | undefined { return SLOT_COLOURS.find(([re]) => re.test(label))?.[1]; }
// A type made by hand, filled in where its ranges say more than its channels: the span of a channel
// that shares its values, the colours of a wheel's slots named for one (in place; the type back)
// The part its ranges name for its job, whatever span it has now
export const rangeSpan = (c: Channel) => spanFromRanges({ ...c, span: undefined });
const sameSpan = (a?: [number, number], b?: [number, number]) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
// (a span that reaches into a range that flashes: full would strobe)
const strobeIn = (c: Channel) => !!c.span && !!c.ranges?.some((r) => (r.kind === 'strobe' || /strob|flash|puls/i.test(r.label)) && r.from <= c.span![1] && r.to >= c.span![0]);
// The span follows the ranges it came from (R44-1): named ranges changed ("0-127 dimmer, 128-255
// strobe" put right on a "8-134 dimmer" channel), the span is worked out from them again, or goes
// when they don't name one any more. A span that never came from the ranges (an importer's, set on
// purpose) stays, unless the ranges now put a strobe inside it. `was`: the channel before the edit
// (none: a new type, kept as it is unless its span reaches into a strobe). Before, a span once set
// was never looked at again, and full sent 134 into the new "Strobe 128-255".
export function respan(c: Channel, was?: Channel): void {
  if (!SPAN_WORDS[c.attr]) return;
  const sp = rangeSpan(c);
  if (!was) {
    if (!c.span) { if (sp) c.span = sp; }
    else if (strobeIn(c)) { if (sp) c.span = sp; else delete c.span; }
    return;
  }
  const same = was.attr === c.attr && JSON.stringify(was.ranges ?? []) === JSON.stringify(c.ranges ?? []);
  if (same) { if (!c.span && sp) c.span = sp; return; }
  if (sp) { c.span = sp; return; }
  if (c.span && (!was.span || sameSpan(rangeSpan(was), was.span) || strobeIn(c))) delete c.span;
}
// `before`: the type as it was (its modes by name, else by place; channels by place), so an edit
// to a channel's ranges moves its span with them
export function withSpans<T extends FixtureType>(t: T, before?: FixtureType): T {
  (t.modes ?? []).forEach((m, mi) => {
    const bm = before?.modes?.find((x) => x.name === m.name) ?? before?.modes?.[mi];
    (m.channels ?? []).forEach((c, ci) => respan(c, bm?.channels?.[ci]));
  });
  for (const m of t.modes ?? []) for (const c of m.channels ?? []) {
    if (c.attr === 'colorWheel' && c.ranges && !c.ranges.some((r) => r.color)) for (const r of c.ranges) {
      const col = slotColour(r.label);
      if (col && (r.kind === undefined || r.kind === 'other' || r.kind === 'slot')) { r.kind = 'slot'; r.color = col; }
    }
  }
  return t;
}
// Where each channel of one mode is in another of the same light: the same name (and job), else the
// one channel doing the same job when each mode has just one. Channels with no match aren't in it.
export function channelMap(from: FixtureMode, to: FixtureMode): Map<number, number> {
  const out = new Map<number, number>(), used = new Set<number>();
  const count = (m: FixtureMode, a: string) => m.channels.filter((c) => c.attr === a).length;
  from.channels.forEach((c, i) => {
    let j = to.channels.findIndex((d, k) => !used.has(k) && d.name === c.name && d.attr === c.attr);
    if (j < 0 && count(from, c.attr) === 1 && count(to, c.attr) === 1) j = to.channels.findIndex((d) => d.attr === c.attr);
    if (j >= 0 && !used.has(j)) { out.set(i, j); used.add(j); }
  });
  return out;
}
export function modeOf(t: FixtureType | undefined, name: string): FixtureMode | undefined {
  if (!t) return undefined;
  return t.modes.find((m) => m.name === name) ?? t.modes[0];
}

export const typeLabel = (t: FixtureType) => (t.manufacturer === 'Generic' ? t.model : `${t.manufacturer} ${t.model}`);

// A light without a dimmer goes dark with its shutter (a small moving head's short mode: pan, tilt,
// colour wheel, shutter): it stayed lit with nothing playing, and in Blackout. Not fog or machines.
const NOT_LIGHT: ChannelAttr[] = ['intensity', 'fog', 'haze', 'confetti', 'bubbles', 'flame', 'sparks', 'co2'];
export const byShutter = (m: FixtureMode) => !m.channels.some((c) => NOT_LIGHT.includes(c.attr)) && m.channels.some((c) => shutAt(c) !== undefined);
// where a shutter is closed (no such range: 0, where nothing says it's open or flashes there)
export function shutAt(c: Channel): number | undefined {
  if (c.attr !== 'shutter' || c.fine) return undefined;
  const r = c.ranges?.find((x) => x.kind === 'closed');
  if (r) return Math.round((r.from + r.to) / 2);
  return c.ranges?.length && !c.ranges.some((x) => (x.kind === 'open' || x.kind === 'strobe') && x.from <= 0) ? 0 : undefined;
}

// A dimmer channel that strobes over part of its values ("8-134 dimmer, 135-239 strobe" on a cheap
// head): its strobe range, when the light has no strobe or shutter channel of its own, so a strobe
// from a look or the programmer uses it (R44-10). The whole light's dimmer only, not a cell's.
export function dimStrobeOf(m: FixtureMode, c: Channel): ChannelRange | undefined {
  if (c.attr !== 'intensity' || c.fine || c.cell !== undefined) return undefined;
  const r = c.ranges?.find((x) => x.kind === 'strobe' && x.to > x.from);
  return r && !m.channels.some((x) => x.attr === 'strobe' || x.attr === 'shutter') ? r : undefined;
}

// What a fixture can do, for showing the right controls.
export function caps(m: FixtureMode | undefined) {
  const has = (...a: ChannelAttr[]) => !!m?.channels.some((c) => a.includes(c.attr));
  return {
    intensity: has('intensity') || (!!m && byShutter(m)),
    color: has('red', 'green', 'blue', 'cyan', 'magenta', 'yellow', 'colorWheel'),
    white: has('white'),
    amber: has('amber'),
    uv: has('uv'),
    cct: has('cct', 'warmWhite', 'coolWhite'),
    position: has('pan', 'tilt'),   // (a moving bar's heads too: their pan and tilt are cells')
    strobe: has('strobe', 'shutter') || !!m?.channels.some((c) => dimStrobeOf(m, c)),
    beam: has('gobo', 'prism', 'zoom', 'focus', 'iris', 'frost'),
    fog: has('fog', 'haze'),
    // a hazer (haze, no fog channel): runs at a level all night, not in bursts, and the fog limit isn't its (R35-5)
    hazer: has('haze') && !has('fog'),
    sfx: has('confetti', 'bubbles', 'flame', 'sparks', 'co2'),
    cells: m ? Math.max(0, ...m.channels.map((c) => (c.cell ?? -1) + 1)) : 0,
    // cells that are heads of their own (a moving bar): those with a pan or tilt channel of their own
    heads: m ? new Set(m.channels.filter((c) => c.cell !== undefined && (c.attr === 'pan' || c.attr === 'tilt')).map((c) => c.cell)).size : 0,
    // which of pan and tilt its heads have of their own (a bar that pans as one, its heads tilting each)
    cellMoves: (['pan', 'tilt', 'hoist'] as const).filter((a) => !!m?.channels.some((c) => c.attr === a && c.cell !== undefined)),
  };
}

// The cells that are heads of their own (a moving bar's), in order; remembered per mode
const headCache = new WeakMap<FixtureMode, number[]>();
export function headCellsOf(m: FixtureMode): number[] {
  let h = headCache.get(m);
  if (!h) { h = [...new Set(m.channels.filter((c) => c.cell !== undefined && (c.attr === 'pan' || c.attr === 'tilt')).map((c) => c.cell!))].sort((a, b) => a - b); headCache.set(m, h); }
  return h;
}

// The same, remembered per mode (it's asked for every frame and in every list row).
const capsCache = new WeakMap<FixtureMode, ReturnType<typeof caps>>();
export function capsOf(m: FixtureMode | undefined) {
  if (!m) return caps(undefined);
  let c = capsCache.get(m);
  if (!c) { c = caps(m); capsCache.set(m, c); }
  return c;
}

// What kind of thing a fixture is, for its icon and how the stage draws it.
export type FixtureKind = 'mover' | 'bar' | 'fog' | 'sfx' | 'laser' | 'strobe' | 'par' | 'dimmer' | 'other';
// The name a light of this type gets when it's added ("PAR", "Head", "Flame"): a library type by its model
export function lightName(t: FixtureType | undefined): string {
  const m = modeOf(t, ''), k = kindOf(m), c = caps(m);
  if (t && t.source !== 'generic') return t.model;
  // (a pyro node by what it is, numbered by Add: "OpenFireworks 1"; "Pyro" read like any light, R47-10)
  if (m?.pyro) return 'OpenFireworks';
  // (a pixel strip is a strip, not a "Bar", R39-10; a ring, a disc or a matrix by what it is)
  const lay = m?.layout;
  if (k === 'bar' && t?.id.startsWith('gen-strip')) return 'Strip';
  if (k === 'bar' && lay) return lay.kind === 'matrix' ? 'Matrix' : lay.rings.length > 1 ? 'Disc' : 'Ring';
  return k === 'laser' ? 'Laser' : k === 'mover' ? 'Head' : k === 'bar' ? 'Bar' : k === 'fog' ? (m?.channels.some((x) => x.attr === 'haze') ? 'Hazer' : 'Fog') : k === 'sfx' ? typeLabel(t!).split(' ')[0]
    : k === 'strobe' ? 'Strobe' : k === 'dimmer' ? 'Dimmer' : !c.color && c.cct ? 'White' : 'PAR';
}
export function kindOf(m: FixtureMode | undefined): FixtureKind {
  if (!m) return 'other';
  // (a laser first: one that pans or has a dimmer is still a laser)
  if (m.laser) return 'laser';
  const c = capsOf(m);
  if (c.position || c.heads) return 'mover';
  if (c.cells > 1) return 'bar';
  if (c.sfx) return 'sfx';
  if (c.fog) return 'fog';
  if (c.color || c.white || c.cct) return 'par';
  if (c.strobe) return 'strobe';
  if (c.intensity) return 'dimmer';
  return 'other';
}
export const KIND_LABEL: Record<FixtureKind, string> = {
  mover: 'Moving head', bar: 'Pixel bar', fog: 'Fog / haze', sfx: 'Effect machine', laser: 'Laser', strobe: 'Strobe', par: 'Colour light', dimmer: 'Dimmer', other: 'Other',
};
