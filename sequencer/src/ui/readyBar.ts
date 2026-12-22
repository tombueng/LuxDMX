// What Live's ready bar says and offers (ReadyBar.svelte): while the lights get nothing from here,
// Blind, or no box connected, the one button that fixes what's missing.
// The boxes it connects are not the ones the red bar above already speaks for (a box that was live
// and dropped: it tries again by itself and says so, with its own Reconnect once that hasn't
// helped, ConnectionBanner), nor one trying again by itself. The bar offered Connect for those too,
// a tap did nothing, and it said "boxes" for the one box (review 25).
import type { Bridge } from '../output/bridge';

export interface ReadyApp {
  output: string; locked: boolean; show: { fixtures: unknown[] }; bridges: Bridge[];
  alarmed(b: Bridge): boolean;
}
export interface Ready { show: boolean; what: string; label: string; off: Bridge[]; none: boolean; boxHere: boolean; blind: boolean }

export function readyBar(app: ReadyApp): Ready {
  const blind = app.output !== 'live';
  const off = app.bridges.filter((b) => b.state !== 'ready' && b.state !== 'reconnecting' && !app.alarmed(b));
  const none = !app.bridges.length;
  const noBox = none || !app.bridges.some((b) => b.state === 'ready');
  // (what this bar can do something about: Blind, no box at all, a box nobody else offers to connect)
  const boxHere = noBox && (none || off.length > 0);
  const show = !app.locked && app.show.fixtures.length > 0 && (blind || boxHere);
  const offWord = off.length > 1 ? "The boxes aren't" : app.bridges.length > 1 && off[0]?.name ? `${off[0].name} isn't` : "The box isn't";
  const what = blind && boxHere ? (none ? 'Blind, and no box connected' : `Blind, and ${offWord[0].toLowerCase() + offWord.slice(1)} connected`)
    : blind ? 'Blind' : none ? 'No LuxDMX box' : `${offWord} connected`;
  const connectWord = off.length > 1 ? 'Connect the boxes' : 'Connect the box';
  const label = blind && boxHere ? (none ? 'Connect and go on stage' : `${connectWord} and go on stage`) : blind ? 'Go on stage' : connectWord;
  return { show, what, label, off, none, boxHere, blind };
}
