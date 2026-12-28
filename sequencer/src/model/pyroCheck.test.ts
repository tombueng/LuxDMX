// R47-3: the Pyro panel's checklist before any GO. Each line ok or not, with what to do; the node's
// DMX can only be told while the safety is up, so it waits for that; nothing here arms anything.
import { describe, expect, it } from 'vitest';
import { pyroChecklist, type CheckFacts } from './pyroCheck';

const ok = (): CheckFacts => ({
  link: { state: 'ready', version: '1.6.2' }, otherWindow: false,
  nodes: [{ id: 'N', name: 'Front', found: true, page: true, health: { state: 'armed', jacks: [], from: 'status' } }],
  safety: false, live: true, armed: true, shots: [{ where: 'Main, cue 2 Bang', first: false, delay: 0 }], overlaps: [],
});
const by = (f: CheckFacts) => Object.fromEntries(pyroChecklist(f).map((l) => [l.id, l]));

describe('the pyro checklist', () => {
  it('all set: every line ok but the node\'s DMX, which is checked once the safety is up', () => {
    const l = pyroChecklist(ok());
    expect(l.filter((x) => x.state === 'bad')).toEqual([]);
    expect(l.map((x) => x.id)).toEqual(['link', 'window', 'seen:N', 'armed:N', 'dmx:N', 'live', 'arm', 'cue']);
    expect(by(ok())['dmx:N']).toMatchObject({ state: 'later', text: 'Front: DMX on in its console?' });
    expect(by(ok()).link.text).toBe('LuxDMX Link 1.6.2 is connected');
  });
  it('Link: not there, not connected, too old (its version said, an update offered)', () => {
    expect(by({ ...ok(), link: undefined }).link).toMatchObject({ state: 'bad', act: { do: 'link', label: 'Connect Link' } });
    expect(by({ ...ok(), link: { state: 'silent' } }).link).toMatchObject({ state: 'bad', act: { label: 'Get Link' } });
    expect(by({ ...ok(), link: { state: 'ready', version: '1.4.0' } }).link).toMatchObject({ state: 'bad', text: 'LuxDMX Link 1.4.0 is too old for pyro', act: { do: 'link', label: 'Update Link' } });
    expect(by({ ...ok(), link: { state: 'ready', version: '1.6.0' } }).link.state).toBe('bad');
    expect(by({ ...ok(), link: { state: 'ready', version: '1.6.1' } }).link.state).toBe('ok');
  });
  it('the node: not found (Ask the nodes), not armed (its own page, never from here), DMX off while the safety is up', () => {
    const f = ok(); f.nodes[0].found = false; f.nodes[0].health = undefined;
    expect(by(f)['seen:N']).toMatchObject({ state: 'bad', act: { do: 'ask' } });
    expect(by(f)['armed:N']).toBeUndefined();
    const s = ok(); s.nodes[0].health = { state: 'safe', jacks: [] };
    expect(by(s)['armed:N']).toMatchObject({ state: 'bad', text: 'Front is SAFE, not ARMED', act: { do: 'page' } });
    const d = ok(); d.safety = true; d.nodes[0].health = { state: 'armed', jacks: [], valid: false };
    expect(by(d)['dmx:N']).toMatchObject({ state: 'bad', text: "Front doesn't see your safety" });
    d.nodes[0].health.valid = true;
    expect(by(d)['dmx:N'].state).toBe('ok');
  });
  it('Blind, Arm off, another window, overlapping nodes', () => {
    const b = by({ ...ok(), live: false, armed: false, otherWindow: true, overlaps: [['Front', 'Back']] });
    expect(b.live).toMatchObject({ state: 'bad', act: { do: 'stage' } });
    expect(b.arm.state).toBe('bad');
    expect(b.arm.act).toBeUndefined();                                     // (never armed from here)
    expect(b.window.state).toBe('bad');
    expect(b['overlap:Front:Back'].state).toBe('bad');
  });
  it('no cue with jacks: a test cue offered; a first cue without its delay said', () => {
    expect(by({ ...ok(), shots: [] }).cue).toMatchObject({ state: 'bad', act: { do: 'testcue', label: 'Make a test cue' } });
    const e = by({ ...ok(), shots: [{ where: 'Main, cue 1', first: true, delay: 0 }] });
    expect(e['early:Main, cue 1']).toMatchObject({ state: 'bad' });
    expect(by({ ...ok(), shots: [{ where: 'Pyro test, cue 1', first: true, delay: 2 }] })['early:Pyro test, cue 1']).toBeUndefined();
  });
});
