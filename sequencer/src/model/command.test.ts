import { describe, expect, it } from 'vitest';
import { parseCommand } from './command';

const P = (fixtures: number[] = [], groups: number[] = [], cells: { fixture: number; cells: number[] }[] = [], all?: boolean) => ({ fixtures, groups, cells, ...(all ? { all } : {}) });
const add = (p: ReturnType<typeof P>) => ({ sign: '+', pick: p });
const sub = (p: ReturnType<typeof P>) => ({ sign: '-', pick: p });

describe('the command line', () => {
  it('lights by number, runs, adding and taking out in the order said, a level', () => {
    expect(parseCommand('1 thru 4 @ 50')).toEqual({ steps: [add(P([1, 2, 3, 4]))], base: 'new', level: { abs: 0.5 } });
    expect(parseCommand('1>3+7@full')).toEqual({ steps: [add(P([1, 2, 3, 7]))], base: 'new', level: { abs: 1 } });
    expect(parseCommand('1-4')).toEqual({ steps: [add(P([1])), sub(P([4]))], base: 'new' });                // as on MA and Eos: minus
    expect(parseCommand('1+3-5')).toEqual({ steps: [add(P([1, 3])), sub(P([5]))], base: 'new' });
    expect(parseCommand('1 thru 10-5')).toEqual({ steps: [add(P([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])), sub(P([5]))], base: 'new' });
    expect(parseCommand('1 thru 10 - 5 @ out')).toEqual({ steps: [add(P([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])), sub(P([5]))], base: 'new', level: { abs: 0 } });
    expect(parseCommand('+ 1 thru 10 - 5')).toEqual({ steps: [add(P([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])), sub(P([5]))], base: 'current' });
    expect(parseCommand('- 1 thru 10 + 5')).toEqual({ steps: [sub(P([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])), add(P([5]))], base: 'current' });
    expect(parseCommand('4 thru 1')).toEqual({ steps: [add(P([4, 3, 2, 1]))], base: 'new' });          // (backwards: the order a fan or rainbow takes)
  });
  it('groups (in the order said), all, cells of a light', () => {
    expect(parseCommand('group 2 @ 75')).toEqual({ steps: [add(P([], [2]))], base: 'new', level: { abs: 0.75 } });
    expect(parseCommand('g 3 thru 1')).toEqual({ steps: [add(P([], [3, 2, 1]))], base: 'new' });
    expect(parseCommand('all @ out')).toEqual({ steps: [add(P([], [], [], true))], base: 'new', level: { abs: 0 } });
    expect(parseCommand('1.3 thru 1.6 @ full')).toEqual({ steps: [add(P([], [], [{ fixture: 1, cells: [2, 3, 4, 5] }]))], base: 'new', level: { abs: 1 } });
    expect(parseCommand('1.3 + 2.5')).toEqual({ steps: [add(P([], [], [{ fixture: 1, cells: [2] }, { fixture: 2, cells: [4] }]))], base: 'new' });
  });
  it('levels as on ETC and ChamSys desks: one digit is tens; 05 and 5% are five; full and out without @', () => {
    expect(parseCommand('@ 5')).toEqual({ level: { abs: 0.5 } });
    expect(parseCommand('@ 05')).toEqual({ level: { abs: 0.05 } });
    expect(parseCommand('@ 5%')).toEqual({ level: { abs: 0.05 } });
    expect(parseCommand('@ 50 %')).toEqual({ level: { abs: 0.5 } });
    expect(parseCommand('at + 10')).toEqual({ level: { rel: 0.1 } });
    expect(parseCommand('@-25')).toEqual({ level: { rel: -0.25 } });
    expect(parseCommand('@ 12.5')).toEqual({ level: { abs: 0.125 } });
    expect(parseCommand('@ 150')).toEqual({ level: { abs: 1, asked: 150 } });          // (full, and what was typed: said)
    expect(parseCommand('1 thru 4 full')).toEqual({ steps: [add(P([1, 2, 3, 4]))], base: 'new', level: { abs: 1 } });
    expect(parseCommand('2 out')).toEqual({ steps: [add(P([2]))], base: 'new', level: { abs: 0 } });
  });
  it('words on their own, lists by number', () => {
    expect(parseCommand('clear')).toEqual({ action: 'clear' });
    expect(parseCommand('rec')).toEqual({ action: 'record' });
    expect(parseCommand('go 2')).toEqual({ action: 'go', list: 2 });
    expect(parseCommand('release list 3')).toEqual({ action: 'release', list: 3 });
    expect(parseCommand('bo')).toEqual({ action: 'blackout' });
    // cues by number, in a list or the one Live plays
    expect(parseCommand('goto cue 5')).toEqual({ action: 'goto', cue: 5 });
    expect(parseCommand('goto 2.5')).toEqual({ action: 'goto', cue: 2.5 });
    expect(parseCommand('go list 2 cue 3')).toEqual({ action: 'goto', list: 2, cue: 3 });
    expect(parseCommand('list 2 goto cue 3')).toEqual({ action: 'goto', list: 2, cue: 3 });
    expect(parseCommand('record cue 7 time 3')).toEqual({ action: 'record', cue: 7, time: 3 });
    expect(parseCommand('update cue 4')).toEqual({ action: 'update', cue: 4 });
    expect(parseCommand('delete cue 4')).toEqual({ action: 'delete', cue: 4 });
    expect(parseCommand('cue 4 time 0.5')).toEqual({ action: 'time', cue: 4, time: 0.5 });
    expect(parseCommand('q 4 time 2')).toEqual({ action: 'time', cue: 4, time: 2 });
    expect(parseCommand('next')).toEqual({ action: 'next' });
    expect(parseCommand('oops')).toEqual({ action: 'undo' });
    expect(parseCommand('?')).toEqual({ action: 'help' });
    expect(parseCommand('undo 3').error).toMatch(/nothing after it/);
    expect(parseCommand('cue 4').error).toMatch(/cue 4 what\?/);
    expect(parseCommand('delete').error).toMatch(/takes a cue/);
    expect(parseCommand('go 2 time 3').error).toMatch(/list number or nothing/);
    expect(parseCommand('update cue 4 time 3').error).toMatch(/goes with a cue/);
    expect(parseCommand('cue 0 time 3').error).toMatch(/cue takes a number/);
    // as on ETC desks: a number straight after record, update, delete is the cue
    expect(parseCommand('record 5')).toEqual({ action: 'record', cue: 5 });
    expect(parseCommand('update 2.5')).toEqual({ action: 'update', cue: 2.5 });
    expect(parseCommand('delete 3')).toEqual({ action: 'delete', cue: 3 });
    // a typo'd run is said, not built
    expect(parseCommand('1 thru 999999999').error).toBeTruthy();
    expect(parseCommand('1.1 thru 1.200000').error).toBeTruthy();
    expect(parseCommand('1 thru 20000').error).toMatch(/at most/);
    expect(parseCommand('1 thru 9000').steps![0].pick.fixtures.length).toBe(9000);
  });
  it('says what it can\'t read', () => {
    expect(parseCommand('1 thru')).toEqual({ error: '"thru" takes a number after it' });
    expect(parseCommand('@').error).toMatch(/takes a level/);
    expect(parseCommand('banana')).toEqual({ error: '"banana"? Try 1 thru 4 @ 50, group 2, goto cue 5, go, clear' });
    expect(parseCommand('1.3 thru 2.4')).toEqual({ error: 'a run of cells stays in one light' });
    expect(parseCommand('clear 3')).toEqual({ error: '"clear" takes nothing after it' });
    expect(parseCommand('0 @ 50')).toEqual({ error: 'lights count from 1' });
    expect(parseCommand('group 0')).toEqual({ error: 'group takes a number from 1' });
    expect(parseCommand('1 full 2').error).toMatch(/nothing goes after/);
    expect(parseCommand('')).toEqual({});
  });
});

describe('numbers too big to be one', () => {
  it('a run of twenty-digit numbers is said, not counted to', () => {
    expect(parseCommand('9007199254740992 thru 9007199254740994').error).toBeTruthy();
    expect(parseCommand('99999 @ full').steps![0].pick.fixtures).toEqual([99999]);
    expect(parseCommand('100000 @ full').error).toBeTruthy();
  });
  it('a comma between digits is a point (a German keypad types one): 22,3 @ 50,5', () => {
    expect(parseCommand('22,3 @ 50,5')).toEqual(parseCommand('22.3 @ 50.5'));
  });
  it('desk words: go to, store, fixture/chan, release all, off, fade, lowlight; long words said plainly', () => {
    expect(parseCommand('go to cue 5')).toEqual(parseCommand('goto cue 5'));
    expect(parseCommand('go to 5')).toEqual(parseCommand('goto 5'));
    expect(parseCommand('store cue 9')).toEqual(parseCommand('record cue 9'));
    expect(parseCommand('fixture 5 @ 50')).toEqual(parseCommand('5 @ 50'));
    expect(parseCommand('chan 1 thru 4 @ full')).toEqual(parseCommand('1 thru 4 @ full'));
    expect(parseCommand('release all')).toEqual({ action: 'releaseall' });
    expect(parseCommand('off')).toEqual({ action: 'releaseall' });
    expect(parseCommand('cue 5 fade 3')).toEqual(parseCommand('cue 5 time 3'));
    expect(parseCommand('lowlight')).toEqual({ action: 'lowlight' });
    expect(parseCommand('x'.repeat(3000)).error!.length).toBeLessThan(120);
    expect(parseCommand('fade 3').error).toMatch(/goes with a cue/);
    expect(parseCommand('redo')).toEqual({ action: 'redo' });
  });
  it('a cue\'s name in quotes or after "label"; more than full is full and says what was typed', () => {
    expect(parseCommand('record cue 12 "Verse one"')).toEqual({ action: 'record', cue: 12, label: 'Verse one' });
    expect(parseCommand('record "Intro"')).toEqual({ action: 'record', label: 'Intro' });
    expect(parseCommand('cue 12 "Big chorus"')).toEqual({ action: 'label', cue: 12, label: 'Big chorus' });
    expect(parseCommand('cue 5 label Bridge')).toEqual({ action: 'label', cue: 5, label: 'Bridge' });
    expect(parseCommand('list 2 cue 3 “Outro”')).toEqual({ action: 'label', cue: 3, list: 2, label: 'Outro' });
    expect(parseCommand('3 "oops"').error).toMatch(/goes with a cue/);
    expect(parseCommand('cue 5').error).toMatch(/cue 5 what\?/);
    expect(parseCommand('cue 5')).toEqual({ error: expect.any(String) });       // (nothing else on an error)
    expect(parseCommand('1 @ 150').level).toEqual({ abs: 1, asked: 150 });
    expect(parseCommand('1 @ 100').level).toEqual({ abs: 1 });
  });
});

describe('a cue\'s delay from the command line', () => {
  it('cue 5 delay 2, with a time too, and its errors', async () => {
    const { parseCommand } = await import('./command');
    expect(parseCommand('cue 5 delay 2')).toEqual({ action: 'time', cue: 5, delay: 2 });
    expect(parseCommand('cue 5 time 3 delay 0.5')).toEqual({ action: 'time', cue: 5, time: 3, delay: 0.5 });
    expect(parseCommand('q 5 wait 1')).toEqual({ action: 'time', cue: 5, delay: 1 });
    expect(parseCommand('delay 2').error).toBeTruthy();
    expect(parseCommand('record cue 5 delay 2').error).toContain('after it is recorded');
  });
});

describe('pan and tilt in degrees, name as label (review 10)', () => {
  it('reads pan and tilt from the middle, with a selection and a level', () => {
    expect(parseCommand('1 thru 4 pan 30 tilt -45 @ full')).toMatchObject({ aim: { pan: 30, tilt: -45 }, level: { abs: 1 } });
    expect(parseCommand('pan -12.5')).toEqual({ aim: { pan: -12.5 } });
    expect(parseCommand('tilt 30°')).toEqual({ aim: { tilt: 30 } });
    expect(parseCommand('pan').error).toMatch(/degrees/);
    expect(parseCommand('pan 900').error).toMatch(/720/);
  });
  it('name is another word for label', () => {
    expect(parseCommand('cue 5 name Chorus')).toMatchObject({ action: 'label', cue: 5, label: 'Chorus' });
  });
});

describe('review 55: cue runs, renumber, groups and presets from the line', () => {
  it('a run of cues for time, delay, delete and copy (R55-6)', () => {
    expect(parseCommand('cue 10 thru 25 time 3 delay 1')).toEqual({ action: 'time', cue: 10, cueTo: 25, time: 3, delay: 1 });
    expect(parseCommand('cue 1 > 60 fade 3')).toEqual({ action: 'time', cue: 1, cueTo: 60, time: 3 });
    expect(parseCommand('cue 1 > 2 time 5')).toEqual({ action: 'time', cue: 1, cueTo: 2, time: 5 });
    expect(parseCommand('cue 25 thru 10 time 3')).toEqual({ action: 'time', cue: 10, cueTo: 25, time: 3 });
    expect(parseCommand('delete cue 3 thru 5')).toEqual({ action: 'delete', cue: 3, cueTo: 5 });
    expect(parseCommand('copy cue 1 thru 2 at cue 10')).toEqual({ action: 'copy', cue: 1, cueTo: 2, to: 10 });
    expect(parseCommand('copy cue 1 at cue 12.5')).toEqual({ action: 'copy', cue: 1, to: 12.5 });
    expect(parseCommand('move cue 3 to 9')).toEqual({ action: 'move', cue: 3, to: 9 });
    expect(parseCommand('cue 10 thru 25 follow 2')).toEqual({ action: 'cueset', cue: 10, cueTo: 25, set: { follow: 2 } });
    expect(parseCommand('goto cue 1 thru 4').error).toMatch(/a run of cues goes with/);
    expect(parseCommand('cue 1 thru 3 note hi').error).toMatch(/a run of cues/);
  });
  it('renumber (R55-6)', () => {
    expect(parseCommand('renumber')).toEqual({ action: 'renumber' });
    expect(parseCommand('renumber list 2')).toEqual({ action: 'renumber', list: 2 });
    expect(parseCommand('renumber cue 5').error).toMatch(/renumber/);
  });
  it('the delay fanned across the lights (R55-5)', () => {
    expect(parseCommand('cue 1 delay 0 thru 2')).toEqual({ action: 'time', cue: 1, delay: 0, spread: 2 });
    expect(parseCommand('cue 1 time 3 delay 1 thru 4')).toEqual({ action: 'time', cue: 1, time: 3, delay: 1, spread: 3 });
    expect(parseCommand('cue 1 delay 2 thru 1').error).toMatch(/delay 2 thru what/);
  });
  it('record group, record preset, update preset (R55-8)', () => {
    expect(parseCommand('record group 6')).toEqual({ action: 'recgroup', group: 6 });
    expect(parseCommand('store group 6 "Spots"')).toEqual({ action: 'recgroup', group: 6, label: 'Spots' });
    expect(parseCommand('1 thru 4 record group 7')).toEqual({ action: 'recgroup', group: 7, steps: [add(P([1, 2, 3, 4]))], base: 'new' });
    expect(parseCommand('record preset "Teal"')).toEqual({ action: 'recpreset', preset: '', label: 'Teal' });
    expect(parseCommand('group 1 record preset "Teal"')).toEqual({ action: 'recpreset', preset: '', label: 'Teal', steps: [add(P([], [1]))], base: 'new' });
    expect(parseCommand('update preset 22')).toEqual({ action: 'updpreset', preset: '22' });
    expect(parseCommand('update preset deep blue')).toEqual({ action: 'updpreset', preset: 'deep blue' });
    expect(parseCommand('update pal 4')).toEqual({ action: 'updpreset', preset: '4' });
    expect(parseCommand('update preset').error).toMatch(/which preset/);
    expect(parseCommand('record group').error).toMatch(/record group takes a number/);
  });
});
