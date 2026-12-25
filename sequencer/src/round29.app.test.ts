// @vitest-environment happy-dom
// Round 29, batch A (review 29: a school musical, 13-year-olds on the desk, rehearsals that reorder
// the cues every day, three performances). Numbers that fit after a move, scenes in a play (and the
// format that carries them: 1.6.0, old files open exactly as they did), goto scene, the cue sheet's
// scene headings, Ready for the next performance and what a reload on the last cue offers.
import { describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { fitNumbers, outOfOrder, cueNumber } from './model/cuenum';
import { cuesSaid } from './model/tracking';
import { findScene, sceneAt, scenesOf } from './model/scenes';
import { emptyShow, parseShow, serializeShow } from './model/format';
import { parseCommand } from './model/command';
import { cueSheetCsv, cueSheetHtml } from './export/cuesheet';
import type { CueList } from './model/types';

const cue = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, name, values: {}, fade: 0, advance: { mode: 'manual' as const }, ...extra });
const list = (cues: ReturnType<typeof cue>[]): CueList => ({ id: 'L', name: 'Show', end: 'stop', cues } as CueList);
const nums = (l: CueList) => l.cues.map((_, i) => cueNumber(l, i));

describe('R29-8 numbers after a move', () => {
  it('out of order is seen; fitting changes only the moved cue (3 before 2 becomes 1.5)', () => {
    const l = list([cue('a', 'Preset', { num: 1 }), cue('c', 'Scene 4 top', { num: 3 }), cue('b', 'Curtain up', { num: 2 }), cue('d', 'Forest', { num: 4 })]);
    expect(outOfOrder(l)).toBe(true);
    const ch = fitNumbers(l, new Set(['c']));
    expect(ch).toEqual([{ id: 'c', from: 3, to: 1.5 }]);
    expect(nums(l)).toEqual(['1', '1.5', '2', '4']);
    expect(outOfOrder(l)).toBe(false);
    expect(fitNumbers(l)).toEqual([]);                                  // (in order: nothing changes)
  });
  it('a cue moved later gets a number between its new neighbours; a block moved together gets a run', () => {
    const l = list([cue('a', 'A', { num: 1 }), cue('c', 'C', { num: 3 }), cue('d', 'D', { num: 4 }), cue('b', 'B', { num: 2 }), cue('e', 'E', { num: 5 })]);
    fitNumbers(l, new Set(['b']));
    expect(nums(l)).toEqual(['1', '3', '4', '4.5', '5']);
    const m = list([cue('x', 'X', { num: 5 }), cue('y', 'Y', { num: 6 }), cue('a', 'A', { num: 1 }), cue('b', 'B', { num: 2 }), cue('c', 'C', { num: 3 })]);
    fitNumbers(m, new Set(['x', 'y']));
    expect(nums(m)).toEqual(['0.1', '0.2', '1', '2', '3']);             // (the others kept theirs)
    expect(outOfOrder(m)).toBe(false);
  });
  it('the toast speaks in names when the numbers run backwards, never "cues 3 to 2"', () => {
    expect(cuesSaid(['3', '2'], [1, 2], ['Scene 4 top', 'Curtain up'])).toBe('cue 3 "Scene 4 top" and cue 2 "Curtain up"');
    expect(cuesSaid(['2', '3'], [1, 2], ['B', 'C'])).toBe('cues 2 to 3');           // (in order: as before)
    expect(cuesSaid(['5', '2', '3', '4'], [0, 1, 2, 3], ['E', 'B', 'C', 'D'])).toBe('cue 5 "E", cue 2 "B", cue 3 "C" and 1 more');
  });
  it('moveCues in a play: numbers kept (R22-2), trackSaid in names, fitCueNumbers one undo step', async () => {
    const { app, tick } = await freshApp();
    smallShow(app);
    const l = app.show.cueLists[0];
    l.play = true;
    delete l.cues[1].values.p2;                                          // (Late keeps P2 from Warm: tracking)
    l.cues.push({ id: 'c3', name: 'Hall', values: { p2: { intensity: 0.8 } }, fade: 0, advance: { mode: 'manual' } });
    app.checkpoint(); app.currentList = 'L'; tick(1);
    app.moveCues(['c3'], 1);
    expect(nums(l)).toEqual(['1', '3', '2']);
    expect(app.trackSaid).toMatch(/^Cue 3 "Hall" and cue 2 "Late" look different now$/);
    const ch = app.fitCueNumbers('L');
    expect(ch).toEqual([{ id: 'c3', from: 3, to: 1.5 }]);
    expect(nums(app.show.cueLists[0])).toEqual(['1', '1.5', '2']);
    app.undo();
    expect(nums(app.show.cueLists[0])).toEqual(['1', '3', '2']);
    app.renumberCues('L');
    expect(nums(app.show.cueLists[0])).toEqual(['1', '2', '3']);
  });
});

describe('R29-9 scenes in a play', () => {
  const play = () => list([cue('a', 'Preset'), cue('b', 'Curtain up', { scene: 'Scene 1: The village' }), cue('c', 'Sunrise'), cue('d', 'Night', { scene: 'Scene 2' }),
    cue('e', 'Storm', { scene: '3. The forest' }), cue('f', 'Interval', { scene: 'Act 2' }), cue('g', 'Market', { scene: 'Scene 4: Market day' })]);
  it('where scenes start, which scene a cue is in', () => {
    const l = play();
    expect(scenesOf(l).map((s) => s.at)).toEqual([1, 3, 4, 5, 6]);
    expect(sceneAt(l, 2)?.name).toBe('Scene 1: The village');
    expect(sceneAt(l, 0)).toBeUndefined();
  });
  it('found by its number in the name, else by place; by words', () => {
    const l = play();
    expect(findScene(l, '4')?.at).toBe(6);                                // "Scene 4: Market day", not the 4th heading
    expect(findScene(l, '3')?.at).toBe(4);                                // "3. The forest"
    expect(findScene(l, '2')?.at).toBe(3);                                // "Scene 2", not "Act 2"
    expect(findScene(l, 'act 2')?.at).toBe(5);
    expect(findScene(l, 'forest')?.at).toBe(4);
    expect(findScene(l, '9')).toBeUndefined();
    const plain = list([cue('a', 'A', { scene: 'Opening' }), cue('b', 'B', { scene: 'Middle' }), cue('c', 'C', { scene: 'Finale' })]);
    expect(findScene(plain, '2')?.at).toBe(1);                            // (no numbers in the names: the second heading)
  });
  it('the command line: goto scene 4, go to act 2, scene forest; a scene not there is said', async () => {
    expect(parseCommand('goto scene 4')).toEqual({ action: 'goto', scene: '4' });
    expect(parseCommand('go to act 2')).toEqual({ action: 'goto', scene: 'act 2' });
    expect(parseCommand('list 2 scene forest')).toEqual({ action: 'goto', scene: 'forest', list: 2 });
    expect(parseCommand('goto scene').error).toMatch(/which scene/);
    expect(parseCommand('goto cue 5')).toEqual({ action: 'goto', cue: 5 });   // (cues as ever)
    const { app } = await freshApp();
    smallShow(app);
    const l = app.show.cueLists[0];
    l.play = true;
    l.cues.push(cue('c3', 'Forest', { scene: 'Scene 4: The forest', values: { p1: { intensity: 0.3 } } }) as never);
    app.checkpoint();
    const r = app.runCommand('goto scene 4');
    expect(r.ok).toBe(true);
    expect(r.said).toMatch(/^Scene 4: The forest: cue 3 Forest in Moods/);
    expect(app.engine.status('L').at).toBe(2);
    const no = app.runCommand('goto scene 7');
    expect(no.ok).toBe(false);
    expect(no.said).toMatch(/no scene "7". Its scenes: Scene 4: The forest/);
  });
  it('the format: 1.6.0 keeps a scene, mends a bad one, a 1.5.0 file opens and writes back identical but the version', () => {
    const s: any = emptyShow();
    s.cueLists = [{ id: 'L', name: 'Show', end: 'stop', cues: [cue('a', 'A', { scene: '  Scene 1  ' }), cue('b', 'B', { scene: 42 }), cue('c', 'C', { scene: '' })] }];
    const back = parseShow(serializeShow(s));
    expect(back.cueLists[0].cues.map((c) => c.scene)).toEqual(['Scene 1', undefined, undefined]);
    const old: any = emptyShow(); old.formatVersion = '1.5.0';
    old.cueLists = [{ id: 'L', name: 'Show', end: 'stop', cues: [cue('a', 'A', { note: 'standby' })] }];
    const text = JSON.stringify(old);
    const opened = parseShow(text);
    expect(opened.cueLists[0].cues[0].scene).toBeUndefined();
    const written = JSON.parse(serializeShow(opened));
    expect(written.formatVersion).toBe('1.12.0');
    expect(written.cueLists).toEqual(old.cueLists);
  });
  it('the schema takes a scene', async () => {
    const fs = await import('node:fs');
    const { default: Ajv2020 } = await import('ajv/dist/2020');
    const validate = new Ajv2020({ allErrors: true, strict: false }).compile(JSON.parse(fs.readFileSync('schema/luxdmx-show.schema.json', 'utf8')));
    const s: any = emptyShow();
    s.cueLists = [{ id: 'L', name: 'Show', end: 'stop', cues: [cue('a', 'A', { scene: 'Scene 1' })] }];
    const j = JSON.parse(serializeShow(s));
    expect(validate(j), JSON.stringify(validate.errors)).toBe(true);
    j.cueLists[0].cues[0].scene = '';
    expect(validate(j)).toBe(false);
  });
  it('the cue sheet: a heading row where a scene starts, a Scene column in the CSV only when there are scenes', () => {
    const s: any = emptyShow();
    s.cueLists = [{ id: 'L', name: 'Show', end: 'stop', cues: [cue('a', 'Preset'), cue('b', 'Curtain up', { scene: 'Scene 1: The village' })] }];
    const html = cueSheetHtml(s);
    expect(html).toMatch(/<tr class="scene"><th colspan="\d" scope="colgroup">Scene 1: The village<\/th><\/tr><tr><td class="n">2<\/td>/);
    const csv = cueSheetCsv(s).split('\r\n');
    expect(csv[0].endsWith(',Note,Scene')).toBe(true);
    expect(csv[2].endsWith(',Scene 1: The village')).toBe(true);
    delete s.cueLists[0].cues[1].scene;
    expect(cueSheetCsv(s).split('\r\n')[0]).toBe('List,Cue,Name,Fade (s),Delay (s),Fade out (s),Then,Lights,Effects,Also,Note');
  });
});

describe('R29-10 ready for the next performance', () => {
  async function lastNight() {
    const r = await freshApp();
    const { app, tick } = r;
    smallShow(app);
    const l = app.show.cueLists[0];
    l.play = true;
    l.cues.push(cue('c3', 'Bows', { values: { p1: { intensity: 1 }, p2: { intensity: 1 } } }) as never);
    app.show.cueLists.push({ id: 'H', name: 'House lights', end: 'stop', cues: [cue('h1', 'Up', { values: { p2: { intensity: 0.6 } } })] } as never);
    app.checkpoint();
    app.goList = 'L';
    app.engine.jumpTo('L', 2, 0); app.engine.jumpTo('H', 0, 0);
    app.setMaster('L', 0.5); app.grandMaster = 0.7; app.blackout = true; app.groupMasters = { g: 0.2 };
    app.selected = ['fg']; app.set({ fog: 0.5 });
    tick(3);
    return r;
  }
  it('everything off at once, masters full, blackout off, the play before cue 1; GO plays cue 1', async () => {
    const { app, tick } = await lastNight();
    expect(app.othersOn('L').map((l: CueList) => l.name)).toEqual(['House lights']);
    const said = app.readyForShow();
    expect(said).toBe('Ready for the next performance: everything off and dark, Moods waits before 1. Warm. GO starts it');
    tick(2);
    expect(app.engine.isOn('L')).toBe(false);
    expect(app.engine.isOn('H')).toBe(false);
    expect(app.engine.status('L').master).toBe(1);
    expect([app.grandMaster, app.blackout, app.autoGo]).toEqual([1, false, 0]);
    expect(app.groupMasters).toEqual({});
    expect(app.programmer).toEqual({});
    expect(Object.values(app.stage).every((v: any) => !(v?.intensity > 0) && !(v?.fog > 0))).toBe(true);
    app.go(); tick(2);
    expect(app.engine.status('L').at).toBe(0);
    // the same state again from anywhere (deterministic)
    app.engine.jumpTo('H', 0, 0); app.engine.jumpTo('L', 1, 0); tick(2);
    app.readyForShow(); tick(2);
    expect([app.engine.isOn('L'), app.engine.isOn('H')]).toEqual([false, false]);
  });
  it('Backspace on Live (putBack) brings back what was on', async () => {
    const { app, tick } = await lastNight();
    app.readyForShow(); tick(2);
    app.putBack(); tick(2);
    expect(app.engine.status('L').at).toBe(2);
    expect(app.engine.isOn('H')).toBe(true);
  });
  it('releaseOthers lets the other lists go, the play stays', async () => {
    const { app, tick } = await lastNight();
    expect(app.releaseOthers('L')).toBe(1);
    tick(1);
    expect(app.engine.isOn('H')).toBe(false);
    expect(app.engine.isOn('L')).toBe(true);
  });
  it('a reload on the last cue of the play asks; mid-show it picks up silently as before', async () => {
    let r = await lastNight();
    r.app.pbAt = -1e9; r.tick(1);
    r.app.channel?.close();
    r = await freshApp({ keepStorage: true });
    const { ui } = await import('./ui/ui.svelte');
    r.tick(2);
    await Promise.resolve(); await Promise.resolve();
    const q = ui.question as any;
    expect(q?.title).toBe('The show ended here');
    expect(q.body).toMatch(/Moods is on its last cue, 3\. Bows\. House lights is still on too\./);
    q.done('ok');
    await new Promise((ok) => setTimeout(ok, 0));
    r.tick(2);
    expect([r.app.engine.isOn('L'), r.app.engine.isOn('H')]).toEqual([false, false]);
    // mid-show (cue 2 of 3): no question
    r.app.show.cueLists.find((l: CueList) => l.id === 'L').play = true;
    r.app.engine.jumpTo('L', 1, 0); r.tick(2);
    r.app.pbAt = -1e9; r.tick(1);
    r.app.channel?.close();
    r = await freshApp({ keepStorage: true });
    const ui2 = (await import('./ui/ui.svelte')).ui;
    r.tick(2);
    await Promise.resolve(); await Promise.resolve();
    // (the pick-up after a reload is async: under a loaded full run two microtasks weren't always enough)
    await vi.waitFor(() => { r.tick(1); expect(r.app.engine.status('L').at).toBe(1); });
    expect(ui2.question).toBeFalsy();
  });
});
