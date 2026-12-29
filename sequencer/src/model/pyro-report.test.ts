// R47-6, R47-7: the words after a pyro run. "The jacks say fired" only when the node said so; a node
// nobody could ask is said as that; when nothing went off, the reason per shot (the node not armed,
// never saw the safety, Link too old, too late, already fired) in plain words. And the reason kept
// with the run (format 1.22.0, `cause`).
import { describe, expect, it } from 'vitest';
import { afterSaid, applyResult, CAUSE_SAID, checkRun, cleanRuns, markCause, newRun, runCount, shotWhy, type PyroRunRecord } from './pyroRuns';

const name = (id: string) => (id === 'N' ? 'Front node' : 'Back node');
const run = (shots: { jack: number; fixture?: string }[]): PyroRunRecord =>
  newRun('list', 'L', 'Main', shots.map((s, i) => ({ fixture: s.fixture ?? 'N', jack: s.jack, key: `cue:L:c${i}`, label: `Main, cue ${i + 1}` })), []);
const fire = (r: PyroRunRecord, i: number, ok = true, why?: 'oldlink' | 'late' | 'disarmed') => applyResult(r, { key: r.shots[i].key, fixture: r.shots[i].fixture, jack: r.shots[i].jack, ok, why });

describe('after a pyro run', () => {
  it('the jacks say fired only when the node said so', () => {
    const r = run([{ jack: 1 }]); fire(r, 0);
    checkRun(r, () => 'fired');
    expect(afterSaid(r, name)).toEqual({ warn: false, text: 'Pyro, Main: J1 of Front node fired, the jack says fired.' });
    const two = run([{ jack: 1 }, { jack: 2 }]); fire(two, 0); fire(two, 1); checkRun(two, () => 'fired');
    expect(afterSaid(two, name).text).toBe('Pyro, Main: all 2 shots fired, the jacks say fired.');
  });
  it('a node never asked (patched from the library, not found over RDM): sent, not known', () => {
    const r = run([{ jack: 1 }]); fire(r, 0);
    markCause(r, 'N', 'noanswer');
    checkRun(r, () => undefined);
    expect(r.shots[0].went).toBe('unknown');
    const a = afterSaid(r, name);
    expect(a.warn).toBe(true);
    expect(a.text).toBe("Pyro, Main: J1 of Front node was sent. The node wasn't asked afterwards, so whether it went off isn't known (not found over RDM: Ask the nodes in the Pyro panel scans the rig).");
    expect(a.text).not.toMatch(/say fired/);
    expect(shotWhy(r.shots[0])).toBe(`sent, the node wasn't asked afterwards, so whether it went off isn't known: ${CAUSE_SAID.noanswer}`);
    expect(runCount(r)).toEqual({ all: 1, sent: 1, off: 0, unknown: 1 });
  });
  it('nothing went off: counted as sent and went off, with the reason per shot', () => {
    // (node DMX off: it never saw the safety; the other node not armed)
    const r = run([{ jack: 1 }, { jack: 1, fixture: 'B' }]); fire(r, 0); fire(r, 1);
    markCause(r, 'N', 'unseen'); markCause(r, 'B', 'notarmed');
    checkRun(r, () => 'ok');
    const a = afterSaid(r, name);
    expect(a.text).toBe(`Pyro, Main: 2 of 2 shots didn't go off (2 sent, 0 went off). Why: ${CAUSE_SAID.unseen}; ${CAUSE_SAID.notarmed}.`);
    expect(shotWhy(r.shots[0])).toBe(`sent, but it didn't go off (the jack says match ok): ${CAUSE_SAID.unseen}`);
    expect(shotWhy(r.shots[1])).toBe(`sent, but it didn't go off (the jack says match ok): ${CAUSE_SAID.notarmed}`);
    // (one shot: said by its jack, never "1 fired" next to "didn't go off")
    const one = run([{ jack: 3 }]); fire(one, 0); markCause(one, 'N', 'notarmed'); checkRun(one, () => 'ok');
    expect(afterSaid(one, name).text).toBe(`Pyro, Main: J3 of Front node was sent but didn't go off. Why: ${CAUSE_SAID.notarmed}.`);
  });
  it('skipped shots say their own reason: Link too old, too late, Arm off', () => {
    const r = run([{ jack: 1 }]); fire(r, 0, false, 'oldlink');
    expect(afterSaid(r, name).text).toBe('Pyro, Main: J1 of Front node didn\'t fire. Why: LuxDMX Link was too old: 1.6.1 or newer is needed for pyro (update it).');
    const l = run([{ jack: 1 }, { jack: 2 }]); fire(l, 0, false, 'late'); fire(l, 1, false, 'disarmed');
    expect(afterSaid(l, name).text).toMatch(/^Pyro, Main: 2 of 2 shots didn't go off \(0 sent, 0 went off\)\. Why: it came too late .*; Arm was off\.$/);
  });
  it('the first cause known for a node stays (not armed says more than unseen)', () => {
    const r = run([{ jack: 1 }, { jack: 2 }]);
    expect(markCause(r, 'N', 'notarmed')).toBe(2);
    expect(markCause(r, 'N', 'unseen')).toBe(0);
    expect(r.shots.map((s) => s.cause)).toEqual(['notarmed', 'notarmed']);
  });
  it('kept with the show: a known cause stays, an unknown one is left out', () => {
    const r = run([{ jack: 1 }, { jack: 2 }]); r.shots[0].cause = 'unseen'; (r.shots[1] as any).cause = 'gremlins';
    const back = cleanRuns(JSON.parse(JSON.stringify([r])))!;
    expect(back[0].shots[0].cause).toBe('unseen');
    expect('cause' in back[0].shots[1]).toBe(false);
  });
});
