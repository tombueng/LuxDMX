// The Pyro panel's checklist before any GO (R47-3): everything that keeps a jack from firing, each
// line ok or not with what to do about it. The same tests the app runs when a run starts
// (app/pyro.svelte.ts warnBefore), worked out live from what the app knows now. Pure: the panel
// gathers the facts, this says them. It never arms anything and never fires: it only says.
import { LEAD_S, NODE_STATE_SAID, type NodeHealth } from './pyro';
import { LINK_PYRO, linkNewEnough } from '../output/wire';

export type CheckState = 'ok' | 'bad' | 'later';
// what a line's button does (the panel maps it to the app): never Arm, never GO
export type CheckDo = 'link' | 'ask' | 'page' | 'stage' | 'testcue' | 'rig';
export interface CheckLine { id: string; state: CheckState; text: string; fix?: string; act?: { do: CheckDo; label: string; node?: string } }
export interface CheckFacts {
  link?: { state?: string; version?: string };      // the Link bridge as it is (undefined: none in the show)
  otherWindow: boolean;                              // another window has the pyro nodes
  nodes: { id: string; name: string; found: boolean; health?: NodeHealth; page?: boolean }[];
  safety: boolean;                                   // the safety is up now (the node's "sees it" can be read)
  live: boolean;                                     // on stage (not Blind)
  armed: boolean;                                    // the machines are armed (Arm held)
  shots: { where: string; first: boolean; delay: number }[];   // the cues and moments with jacks
  overlaps: [string, string][];
}

export function pyroChecklist(f: CheckFacts): CheckLine[] {
  const out: CheckLine[] = [];
  const ready = f.link?.state === 'ready';
  // LuxDMX Link, new enough
  if (!f.link || !ready) out.push({ id: 'link', state: 'bad', text: 'LuxDMX Link isn\'t connected', fix: 'pyro only goes out through LuxDMX Link on this computer', act: { do: 'link', label: f.link ? 'Get Link' : 'Connect Link' } });
  else if (!linkNewEnough(f.link.version, LINK_PYRO)) out.push({ id: 'link', state: 'bad', text: `LuxDMX Link ${f.link.version || '(an old one)'} is too old for pyro`, fix: `${LINK_PYRO} or newer is needed: run the new file, it takes the old one's place`, act: { do: 'link', label: 'Update Link' } });
  else out.push({ id: 'link', state: 'ok', text: `LuxDMX Link ${f.link.version} is connected` });
  // this window has the nodes
  out.push(f.otherWindow
    ? { id: 'window', state: 'bad', text: 'Another window is sending to the pyro nodes', fix: 'close it, or disarm there: one window at a time' }
    : { id: 'window', state: 'ok', text: 'No other window has the pyro nodes' });
  for (const n of f.nodes) {
    // found and answering
    if (!n.found || !n.health) out.push({ id: `seen:${n.id}`, state: 'bad', text: `${n.name} isn't found over RDM yet`, fix: 'its state and jacks can\'t be checked: Ask the nodes scans the rig', act: { do: 'ask', label: 'Ask the nodes' } });
    else out.push({ id: `seen:${n.id}`, state: 'ok', text: `${n.name} answers` });
    // armed in its own page (never from here)
    const st = n.health?.state;
    if (n.health && st !== 'armed') out.push({ id: `armed:${n.id}`, state: 'bad', text: `${n.name} is ${st ? NODE_STATE_SAID[st] : 'in an unknown state'}, not ARMED`, fix: 'arm it in its own page (this app never arms a node)', ...(n.page ? { act: { do: 'page', label: 'Open its page', node: n.id } } : {}) });
    else if (n.health) out.push({ id: `armed:${n.id}`, state: 'ok', text: `${n.name} is ARMED` });
    // DMX on: the node says it sees the safety only while it's up
    if (f.safety && n.health?.valid === false) out.push({ id: `dmx:${n.id}`, state: 'bad', text: `${n.name} doesn't see your safety`, fix: 'DMX off on the node (dmx on in its console), or a wrong universe or address' });
    else if (f.safety && n.health?.valid) out.push({ id: `dmx:${n.id}`, state: 'ok', text: `${n.name} sees your safety (its DMX is on)` });
    else out.push({ id: `dmx:${n.id}`, state: 'later', text: `${n.name}: DMX on in its console?`, fix: `checked ${LEAD_S} s after a GO puts the safety up: a node with DMX off doesn't see it (dmx on in its console)` });
  }
  for (const [x, y] of f.overlaps) out.push({ id: `overlap:${x}:${y}`, state: 'bad', text: `${x} and ${y} share channels`, fix: 'the nodes ignore both: give each its own 26 channels (its start address)' });
  // on stage, armed
  out.push(f.live ? { id: 'live', state: 'ok', text: 'On stage' } : { id: 'live', state: 'bad', text: 'Blind: nothing goes out', fix: 'go on stage (the top bar)', act: { do: 'stage', label: 'Go on stage' } });
  out.push(f.armed ? { id: 'arm', state: 'ok', text: 'Arm is on' } : { id: 'arm', state: 'bad', text: 'Arm is off', fix: 'hold Arm in the top bar until it says Armed, just before the GO' });
  // something to fire
  if (!f.shots.length) out.push({ id: 'cue', state: 'bad', text: 'No cue or moment fires a jack yet', fix: 'a cue\'s Pyro section (on the right when a cue is picked), or a test cue here', act: { do: 'testcue', label: 'Make a test cue' } });
  else {
    const early = f.shots.filter((s) => s.first && s.delay < LEAD_S);
    out.push({ id: 'cue', state: 'ok', text: `${f.shots.length} cue${f.shots.length > 1 ? 's or moments fire' : ' or moment fires'} jacks` });
    for (const s of early) out.push({ id: `early:${s.where}`, state: 'bad', text: `${s.where} is a list's first cue: its pyro is skipped`, fix: `the safety goes up with the GO and needs ${LEAD_S} s: give it a delay of 2 s, or put a cue before it` });
  }
  return out;
}
