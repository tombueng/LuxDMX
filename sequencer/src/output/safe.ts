// Frames made safe: the channels of some attributes at 0 (fog, haze, the machines), and a machine's
// own safety / enable channel at its safe value, which isn't always 0. The page and the output
// thread use the same rule.
import { byShutter, shutAt } from '../model/library';
import { darkChannels, enableValue, isGated, isKinetic, isLaser, isMachine, KINETIC_CTL, kineticOff, laserGated, MACHINE_PROGRAMS, programChannels, programSafe } from '../model/safety';
import type { Fixture, FixtureMode } from '../model/types';
import { isPyro, writeNode } from '../model/pyro';

export const ATMOS_AND_MACHINES = ['fog', 'haze', 'confetti', 'bubbles', 'flame', 'sparks', 'co2', 'enable'];
export const atmosAndMachines = (a: string) => ATMOS_AND_MACHINES.includes(a);
export const machinesSafe = (a: string) => isGated(a) || a === 'enable';

// a copy of these frames with the channels of `which` attributes made safe
export function zeroedFrames(frames: Map<number, Uint8Array>, fixtures: Fixture[], modeOf: (f: Fixture) => FixtureMode | undefined, which: (attr: string) => boolean) {
  const out = new Map([...frames].map(([u, d]) => [u, d.slice()] as const));
  // (made safe from the machines: a machine's own programs too, a flame projector's "Auto 1" fires it)
  const machinesToo = which('flame');
  for (const f of fixtures) {
    const m = modeOf(f), d = out.get(f.universe);
    if (!m || !d || f.absent) continue;              // (not here tonight: its channels may be another light's)
    // (a pyro node, in every frame made safe, whatever for: safety, key and every fire channel at 0,
    // model/pyro.ts. A frozen look, a dark one, the page gone quiet: none of them keeps a node armed)
    if (isPyro(m)) { writeNode(d, f.address - 1, false, new Set()); continue; }
    const blackout = which('intensity'), dark = blackout && byShutter(m);      // (no dimmer: its shutter goes dark)
    const programs = machinesToo && isMachine(m), winch = machinesToo && isKinetic(m);
    // (a laser: everything that makes it shine at its off; a blackout frame: every light's own
    // programs and modes at their off too, a derby on Sound active kept running, R35-1)
    const off = new Map<number, number>((machinesToo || blackout) && isLaser(m) ? laserGated(m).map((x) => [x.i, x.safe]) : []);
    if (blackout) for (const { i, safe } of programChannels(m)) if (!off.has(i)) off.set(i, safe);
    // (and every light channel dark whatever mode the light is really in: emitters, a dimmer's Closed,
    // strobe off, shutter closed, R44-3)
    if (blackout) for (const { i, safe } of darkChannels(m)) if (!off.has(i)) off.set(i, safe);
    m.channels.forEach((c, i) => {
      const at = f.address - 1 + i;
      if (at < 0 || at >= 512) return;
      // (a winch's own programs and control channels: at their off, they'd move it)
      if (dark) { const shut = shutAt(c); if (shut !== undefined) { d[at] = shut; return; } }
      if (winch && KINETIC_CTL.includes(c.attr)) { d[at] = kineticOff(c); return; }
      const ls = off.get(i);
      if (ls !== undefined) { d[at] = ls; return; }
      const program = programs && (MACHINE_PROGRAMS as readonly string[]).includes(c.attr);
      if (!(which(c.attr) || program)) return;
      // (a program at its off: 0 unless its ranges put the off elsewhere)
      d[at] = c.attr === 'enable' ? enableValue(c.ranges).off : program ? programSafe(c) : 0;
    });
  }
  return out;
}
