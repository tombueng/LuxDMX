// @vitest-environment happy-dom
// The console's command line on the app as a whole (clock stopped, a fake box): cues by their
// number, Next / Prev through the selection, lights by their fixed numbers.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

async function show() {
  const r = await freshApp();
  r.app.show.settings.strobeMax = 1;      // (not about the strobe limit: none, on purpose; 3 a second is every show's default, R45-2)
  r.app.show.fixtures.push(
    { id: 'a', name: 'A', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.2, y: 0.3 },
    { id: 'b', name: 'B', typeId: 'gen-dimmer', mode: '', universe: 0, address: 2, x: 0.4, y: 0.3 },
    { id: 'c', name: 'C', typeId: 'gen-dimmer', mode: '', universe: 0, address: 3, x: 0.6, y: 0.3 },
  );
  r.app.checkpoint();
  return r;
}
const run = (app: any, t: string) => app.runCommand(t);

describe('cues by number on the command line', () => {
  it('record cue N goes where its number belongs, with its time; a taken number is said', async () => {
    const { app } = await show();
    run(app, '1 @ full'); expect(run(app, 'record').ok).toBe(true);
    run(app, '2 @ full'); expect(run(app, 'record').ok).toBe(true);
    const l = app.liveList ?? app.list;
    run(app, '3 @ full');
    expect(run(app, 'record cue 1.5 time 4')).toEqual({ ok: true, said: `Recorded cue 1.5 into ${l.name}` });
    expect(l.cues.map((c: any) => c.num)).toEqual([1, 1.5, 2]);
    expect(l.cues[1].fade).toBe(4);
    run(app, '1 @ 50');
    const r = run(app, 'record cue 2');
    expect(r.ok).toBe(false);
    expect(r.said).toMatch(/has cue 2 .*update cue 2/);
  });
  it('goto, update, time and delete by number', async () => {
    const r = await show(), { app } = r;
    run(app, '1 @ full'); run(app, 'record');
    run(app, '2 @ full'); run(app, 'record');
    const l = app.liveList ?? app.list;
    run(app, 'clear');
    expect(run(app, 'goto cue 2').ok).toBe(true);
    r.tick(5);
    expect(app.engine.status(l.id).index).toBe(1);
    expect(run(app, 'cue 2 time 0.5')).toEqual({ ok: true, said: 'Cue 2 fades in 0.5 s' });
    expect(l.cues[1].fade).toBe(0.5);
    run(app, '3 @ 30');
    expect(run(app, 'update cue 1')).toEqual({ ok: true, said: `Updated cue 1 in ${l.name}` });
    expect(l.cues[0].values.c.intensity).toBeCloseTo(0.3);
    expect(run(app, 'goto cue 9')).toEqual({ ok: false, said: `${l.name} has no cue 9` });
    expect(run(app, 'delete cue 1').ok).toBe(true);
    expect(l.cues.length).toBe(1);
    app.undo();
    expect((app.liveList ?? app.list).cues.length).toBe(2);
  });
});

describe('Next and Prev', () => {
  it('step through the selection one light at a time, All brings it back; one light: by number', async () => {
    const { app } = await show();
    run(app, '3 + 1');
    expect(app.selected).toEqual(['c', 'a']);
    expect(run(app, 'next').said).toBe('3 C (1 of 2)');
    expect(run(app, 'next').said).toBe('1 A (2 of 2)');
    expect(run(app, 'next').said).toBe('3 C (1 of 2)');
    expect(run(app, 'prev').said).toBe('1 A (2 of 2)');
    app.stepBack();
    expect(app.selected).toEqual(['c', 'a']);
    expect(app.stepAll).toBe(null);
    // one selected: the next by number; a new selection ends stepping
    run(app, '1');
    expect(run(app, 'next').said).toBe('2 B');
    expect(run(app, 'prev').said).toBe('1 A');
    expect(run(app, 'prev').said).toBe('3 C');
    run(app, '1 thru 2'); run(app, 'next');
    expect(app.stepAll).toEqual(['a', 'b']);
    app.select('c', false);
    expect(app.stepAll).toBe(null);
  });
});

describe('review fixes', () => {
  it('record cue N far from the cue a running play is on: stored, the play and the stage stay', async () => {
    const r = await show(), { app } = r;
    for (const n of [1, 2, 3]) { run(app, `${n} @ full`); r.tick(1); run(app, 'record'); r.tick(1); }
    const l = app.liveList ?? app.list;
    l.play = true;
    for (const c of l.cues) { c.fade = 0; c.fadeOut = 0; }               // (the clock is the real one: no fades to wait for)
    app.go(l.id); r.tick(1);
    run(app, 'goto cue 1'); r.tick(5);
    const before = [...app.engine.tick().frames.get(0)!.slice(0, 3)];
    run(app, '2 @ 40'); r.tick(1);
    const said = run(app, 'record cue 4.5').said;
    expect(said).toMatch(/the play stays where it is/);
    r.tick(5);
    expect(app.engine.status(l.id).index).toBe(0);                          // still on cue 1
    expect(app.programmer.b?.intensity).toBeCloseTo(0.4);                   // the programmer keeps it
    expect(l.cues.map((c: any) => c.num)).toEqual([1, 2, 3, 4.5]);
    run(app, 'clear'); r.tick(5);
    expect([...app.engine.tick().frames.get(0)!.slice(0, 3)]).toEqual(before);
  });
  it('a list let go by its fader plays at full when a goto starts it again', async () => {
    const r = await show(), { app } = r;
    run(app, '1 @ full'); r.tick(1); run(app, 'record'); r.tick(1);
    const l = app.liveList ?? app.list;
    for (const c of l.cues) { c.fade = 0; c.fadeOut = 0; }               // (the clock is the real one: no fades to wait for)
    run(app, 'clear');
    app.playbackFader(l.id, 1); r.tick(2);
    app.playbackFader(l.id, 0); r.tick(5);
    expect(run(app, 'goto cue 1').ok).toBe(true);
    r.tick(5);
    expect(app.engine.status(l.id).master).toBe(1);
    expect(app.engine.tick().frames.get(0)![0]).toBe(255);
  });
  it('update list N needs that list playing; delete keeps the other numbers; "-" says what it took out', async () => {
    const r = await show(), { app } = r;
    for (const n of [1, 2, 3]) { run(app, `${n} @ full`); r.tick(1); run(app, 'record'); r.tick(1); }
    const l = app.liveList ?? app.list;
    app.engine.stop(l.id);
    run(app, '1 @ 50');
    expect(run(app, 'update list 1').said).toMatch(/isn't playing/);
    run(app, 'clear');
    run(app, 'delete cue 1');
    expect(run(app, 'goto cue 3').ok).toBe(true);
    expect(run(app, '1 thru 3 - 2').said).toBe('2 lights (2 taken out)');
  });
  it('a cell group by command picks its cells; effects take only lights with the same picks', async () => {
    const r = await freshApp(), { app } = r;
    app.show.fixtures.push(
      { id: 'b', name: 'Bar', typeId: 'gen-bar8', mode: '', universe: 0, address: 1, x: 0.3, y: 0.3 },
      { id: 'b2', name: 'Bar 2', typeId: 'gen-bar8', mode: '', universe: 0, address: 31, x: 0.5, y: 0.3 },
    );
    app.checkpoint();
    run(app, '1 + 2'); app.selectCells([0, 7]);
    app.groupFromSelection('Ends');
    run(app, 'clear'); app.selectNone();
    expect(run(app, 'group 1').said).toBe('2 lights, 4 cells');
    expect(app.cellSel).toEqual({ b: [0, 7], b2: [0, 7] });
    // different cells on each: the effect only on the one picked like the first
    run(app, '1.1 thru 1.2 + 2.5');
    const e = app.addEffect('chase');
    expect(e.fixtures).toEqual(['b']);
    expect(e.cells).toEqual([0, 1]);
  });
});

describe('record only changes', () => {
  it('stores just what the programmer holds, so a play tracks; Update merges into the cue', async () => {
    const r = await show(), { app } = r;
    run(app, '1 + 2 @ full'); r.tick(1); run(app, 'record'); r.tick(1);
    const l = app.liveList ?? app.list;
    l.play = true;
    app.show.settings.recordChanges = true;
    run(app, '1 @ 50'); r.tick(1); run(app, 'record'); r.tick(1);
    expect(l.cues[1].values).toEqual({ a: { intensity: 0.5 } });            // (light 2 isn't in it: it tracks)
    run(app, '3 @ 30'); r.tick(1);
    expect(run(app, 'update cue 2').ok).toBe(true);
    expect(l.cues[1].values).toEqual({ a: { intensity: 0.5 }, c: { intensity: 0.3 } });
    run(app, '1 @ 70'); r.tick(1);
    run(app, 'update cue 2');
    expect(l.cues[1].values.a).toEqual({ intensity: 0.7 });
    // whole looks again: a touched light keeps all it shows
    delete app.show.settings.recordChanges;
    run(app, 'clear'); run(app, '2 @ 20'); r.tick(1); run(app, 'record'); r.tick(1);
    expect(Object.keys(l.cues[l.cues.length - 1].values)).toEqual(['b']);
  });
});

describe('console faders on MIDI', () => {
  it('take over only once they reach the fader; a pad flashes and goes back; locked: nothing', async () => {
    const r = await show(), { app } = r;
    app.show.settings.consoleMidi = [{ to: 'grand', midi: { kind: 'cc', ch: 1, num: 7 } }, { to: 'grand', midi: { kind: 'note', ch: 1, num: 36 } }];
    const cc = (v: number) => app.midiIn.take({ kind: 'cc', ch: 1, num: 7, value: v });
    app.grandMaster = 0.5;
    cc(0.1); expect(app.grandMaster).toBe(0.5);                   // (far from it: not yet)
    cc(0.3); expect(app.grandMaster).toBe(0.5);
    cc(0.6); expect(app.grandMaster).toBe(0.6);                   // (crossed it: taken over)
    cc(0.2); expect(app.grandMaster).toBe(0.2);
    app.midiIn.take({ kind: 'note', ch: 1, num: 36, value: 1 }); expect(app.grandMaster).toBe(1);
    app.midiIn.take({ kind: 'note', ch: 1, num: 36, value: 0 }); expect(app.grandMaster).toBe(0.2);
    app.midiIn.take({ kind: 'note', ch: 1, num: 36, value: 1 }); app.midiIn.releaseAll(); expect(app.grandMaster).toBe(0.2);
    cc(0.2); cc(0.3); expect(app.grandMaster).toBe(0.3);         // (taken over again, at the fader)
    app.show.pages = [{ id: 'p', name: 'Service', widgets: [], locked: true }]; app.view = 'live';   // (locked for the service)
    expect(app.locked).toBe(true);
    cc(0.35); expect(app.grandMaster).toBe(0.3);                 // (taken over, so only the lock holds it)
    app.view = 'console';
    cc(0.4); expect(app.grandMaster).toBe(0.4);
  });
});

describe('undo and help by command', () => {
  it('"undo" takes the last change back; "help" says what to type', async () => {
    const r = await show(), { app } = r;
    run(app, '1 @ full'); r.tick(1); run(app, 'record'); r.tick(1);
    const l = app.liveList ?? app.list;
    expect(l.cues.length).toBe(1);
    const u = run(app, 'oops');
    expect(u.ok).toBe(true);
    expect(u.said).toMatch(/^Undone(: .*cue)?/);                     // (and what it undid, when it can say)
    expect((app.liveList ?? app.list)?.cues.length ?? 0).toBe(0);
    expect(run(app, 'help').said).toMatch(/^Try: 5 @ full/);
  });
});

describe('the console says what it did (round 17 minors)', () => {
  it('a name with record and on its own, a taken cue said the second time, more than full said, "1-3" with 3 not in it said honestly', async () => {
    const { app } = await show();
    run(app, '1 @ full');
    expect(run(app, 'record cue 12 "Verse one"').ok).toBe(true);
    const l = app.liveList ?? app.list;
    expect(l.cues.map((c: any) => [c.num, c.name])).toEqual([[12, 'Verse one']]);
    run(app, '2 @ full');
    expect(run(app, 'record cue 12').said).toMatch(/has cue 12 \(Verse one\): update cue 12/);   // (it said "Nothing to record yet")
    expect(run(app, 'cue 12 "Big chorus"')).toEqual({ ok: true, said: 'Cue 12 is "Big chorus" now' });
    expect(l.cues[0].name).toBe('Big chorus');
    expect(run(app, 'cue 99 "x"')).toEqual({ ok: false, said: `${l.name} has no cue 99` });
    expect(run(app, '2 @ 150').said).toBe('1 light at 100% (150 is more than full)');
    expect(run(app, '1-3').said).toBe("1 light (3 wasn't in it; a run is 1 thru 3)");
    expect(run(app, '1 thru 3 - 3').said).toBe('2 lights (3 taken out)');
  });
});

describe('a console owner on the command line (review 7)', () => {
  it('a preset by its number, as palettes on a desk; one there isn\'t is said', async () => {
    const { app } = await show();
    app.show.presets.push({ id: 'p1', name: 'Half', kind: 'intensity', values: { intensity: 0.5 } } as never,
      { id: 'p2', name: 'Low', kind: 'intensity', values: { intensity: 0.2 } } as never);
    const n = app.show.presets.length;
    const r = run(app, `1 thru 2 @ preset ${n}`);
    expect(r.ok).toBe(true); expect(r.said).toContain(`Low (preset ${n})`);
    expect(app.selected.length).toBe(2);
    expect(run(app, `preset ${n - 1}`).said).toContain('Half');
    expect(run(app, `3 pal ${n + 5}`)).toMatchObject({ ok: false });
    expect(run(app, `3 pal ${n + 5}`).said).toContain(`there's no preset ${n + 5}`);
  });
  it('a level with three decimals is a typo, not 1 %', async () => {
    const { app } = await show();
    const r = run(app, '1 at 1.201');
    expect(r.ok).toBe(false); expect(r.said).toContain("isn't a level");
    expect(app.programmer.a).toBeUndefined();
  });
});

describe('copy and move a cue on the command line', () => {
  it('copy cue 1 at cue 10 makes a copy with that number; move cue 2 to 5 renumbers it; a taken number is said', async () => {
    const { app } = await show();
    run(app, '1 @ full'); run(app, 'record');
    run(app, '2 @ full'); run(app, 'record');
    const l = app.liveList ?? app.list, n0 = l.cues.length;
    const r = run(app, 'copy cue 1 at cue 10');
    expect(r.ok, r.said).toBe(true);
    expect(l.cues.length).toBe(n0 + 1);
    const last = l.cues[l.cues.length - 1];
    expect(last.num).toBe(10);
    expect(last.id).not.toBe(l.cues[0].id);
    expect(last.values).toEqual(l.cues[0].values);
    expect(run(app, 'move cue 2 to 9.5').ok).toBe(true);
    expect(l.cues.map((c: any) => c.num).slice(-2)).toEqual([9.5, 10]);
    expect(run(app, 'copy cue 1 at 10')).toMatchObject({ ok: false });
    expect(run(app, 'copy cue 1')).toMatchObject({ ok: false });
  });
});

// Review 55: a gala programmed from the line. Runs of cues (R55-6), renumber, groups and presets
// stored (R55-8), the delay fanned over the lights (R55-5).
describe('review 55 on the command line', () => {
  async function thirty() {
    const r = await show(), { app } = r;
    app.show.presets.push({ id: 'pb', name: 'Blue', kind: 'color', values: { color: { r: 0, g: 0, b: 1 } } });
    for (let i = 1; i <= 30; i++) { run(app, `${1 + (i % 3)} @ ${10 + i}`); expect(run(app, `record cue ${i}`).ok).toBe(true); run(app, 'clear'); }
    const l = app.liveList ?? app.list;
    l.cues[0].values.a = { intensity: 1, color: { preset: 'pb' } };
    l.cues[1].values.a = { intensity: 1, color: { preset: 'pb' } };
    app.checkpoint();
    return { ...r, l };
  }
  it('cue 10 thru 25 time 3 delay 1: exactly those cues, one Undo puts them back', async () => {
    const { app, l } = await thirty();
    const was = l.cues.map((c: any) => [c.fade, c.delay]);
    const r = run(app, 'cue 10 thru 25 time 3 delay 1');
    expect(r).toEqual({ ok: true, said: 'Cues 10 to 25 (16) fades in 3 s, waits 1 s first' });
    expect(l.cues.map((c: any) => c.fade)).toEqual(l.cues.map((_: any, i: number) => (i >= 9 && i <= 24 ? 3 : was[i][0])));
    expect(l.cues[8].delay).toBeUndefined(); expect(l.cues[25].delay).toBeUndefined(); expect(l.cues[9].delay).toBe(1);
    run(app, 'undo');
    expect(l.cues.map((c: any) => [c.fade, c.delay])).toEqual(was);
  });
  it('copy cue 1 thru 2 at cue 40: 40 and 41 with the same preset references; a taken number is said', async () => {
    const { app, l } = await thirty();
    expect(run(app, 'copy cue 1 thru 2 at cue 40')).toEqual({ ok: true, said: 'Copied cues 1 to 2 (2) to 40, 41' });
    const c40 = l.cues.find((c: any) => c.num === 40), c41 = l.cues.find((c: any) => c.num === 41);
    expect(c40.values.a.color).toEqual({ preset: 'pb' });
    expect(c41.values.a.color).toEqual({ preset: 'pb' });
    expect(c40.id).not.toBe(l.cues[0].id);
    const n = l.cues.length;
    const r = run(app, 'copy cue 1 thru 3 at cue 29');
    expect(r.ok).toBe(false);
    expect(r.said).toMatch(/cues 29, 30 already/);
    expect(l.cues.length).toBe(n);
  });
  it('delete cue 3 thru 5, follow on a run, renumber', async () => {
    const { app, l } = await thirty();
    expect(run(app, 'delete cue 3 thru 5').said).toMatch(/^Deleted cues 3 to 5 \(3\)/);
    expect(l.cues.length).toBe(27);
    expect(run(app, 'cue 6 thru 8 follow 0').ok).toBe(true);
    expect(l.cues.filter((c: any) => c.advance.mode === 'follow').map((c: any) => c.num)).toEqual([6, 7, 8]);
    expect(run(app, 'renumber').said).toMatch(/renumbered 1 to 27/);
    expect(l.cues.every((c: any) => c.num === undefined)).toBe(true);
    run(app, 'undo');
    expect(l.cues[2].num).toBe(6);
  });
  it('cue 1 delay 0 thru 2: the fanned delay is stored and said', async () => {
    const { app, l } = await thirty();
    expect(run(app, 'cue 1 delay 0 thru 2')).toEqual({ ok: true, said: 'Cue 1 its lights start one after the other from 0 s to 2 s' });
    expect(l.cues[0].spread).toEqual({ delay: 2 });
    run(app, 'cue 1 delay 1');
    expect(l.cues[0].spread).toEqual({ delay: 2 });
    run(app, 'cue 1 delay 0 thru 0');
    expect(l.cues[0].spread).toBeUndefined();
  });
  it('1 thru 2 record group 6 "Front", record group again, update preset by number and by name', async () => {
    const { app } = await thirty();
    expect(run(app, '1 thru 2 record group 6 "Front"')).toEqual({ ok: true, said: 'Group 6 "Front": 2 lights' });
    expect(run(app, 'group 6 @ 50').said).toMatch(/^2 lights/);
    expect(run(app, '1 thru 3 record group 6')).toEqual({ ok: true, said: 'Group 6 "Front" has 3 lights now (it had 2; Undo puts them back)' });
    run(app, 'clear'); run(app, 'clear');
    app.show.fixtures.push({ id: 'w', name: 'Wash', typeId: 'gen-drgb', mode: '', universe: 1, address: 1, x: 0.5, y: 0.5 });
    app.checkpoint();
    run(app, '4 @ full'); app.set({ color: { r: 0, g: 0.6, b: 0.6 } }); app.tick();
    const n = app.show.presets.length;
    expect(run(app, 'record preset "Teal"')).toEqual({ ok: true, said: `Preset ${n + 1} "Teal" (colour) from 1 light` });
    app.set({ color: { r: 0, g: 0.5, b: 0.9 } }); app.tick();
    const byNum = run(app, `update preset ${n + 1}`);
    expect(byNum.ok).toBe(true);
    expect(byNum.said).toMatch(/^"Teal" updated: 1 light changed/);
    app.set({ color: { r: 0, g: 0.4, b: 0.9 } }); app.tick();
    expect(run(app, 'update preset teal').said).toMatch(/^"Teal" updated/);
    expect(run(app, 'update preset 99').said).toMatch(/no preset 99/);
  });
  it('group 1 @ 80 preset 1: the level and the preset number together', async () => {
    const r = await show(), { app } = r;
    app.show.fixtures.push({ id: 'w', name: 'Wash', typeId: 'gen-drgb', mode: '', universe: 1, address: 1, x: 0.5, y: 0.5 });
    app.show.presets.push({ id: 'pb', name: 'Blue', kind: 'color', values: { color: { r: 0, g: 0, b: 1 } } });
    app.checkpoint();
    run(app, '4 record group 1 "Washes"'); run(app, 'clear');
    const k = app.show.presets.findIndex((p: any) => p.id === 'pb') + 1;
    const said = run(app, `group 1 @ 80 preset ${k}`);
    expect(said).toEqual({ ok: true, said: `1 light at 80%: Blue (preset ${k})` });
    expect(app.programmer.w).toEqual({ intensity: 0.8, color: { preset: 'pb' } });
    expect(run(app, `group 1 @ 80 pal ${k}`).ok).toBe(true);
  });
});
