import { describe, expect, it } from 'vitest';
import { buskingPage, buskingPages, isMachineList, looksPage, looksPages, LOOKS_PER_PAGE, LOOK_KEYS, MIX_COLOR_KEYS, MIX_POS_KEYS, mixPage } from './busking';
import { emptyShow } from '../model/format';
import type { CueList } from '../model/types';

const list = (id: string, cues: CueList['cues']): CueList => ({ id, name: id, end: 'loop', cues });
const cue = (id: string, values: CueList['cues'][number]['values'], effects?: string[]) => ({ id, name: id, values, fade: 0, advance: { mode: 'manual' as const }, ...(effects ? { effects } : {}) });

describe('the generated live page', () => {
  it('a fog timer sits with the fog; a list of effect-only cues stays a cue list with its key', () => {
    const s = emptyShow();
    s.cueLists = [
      list('main', [cue('a', {})]),
      list('timer', [cue('on', { fog1: { fog: 1 } }), cue('off', { fog1: { fog: 0 } })]),
      list('fx', [cue('x', {}, ['e1'])]),
    ];
    const w = buskingPage(s).widgets;
    const ids = w.map((x) => x.id);
    expect(ids.indexOf('tog-timer')).toBeGreaterThan(ids.indexOf('h-sfx'));
    expect(ids.indexOf('tog-fx')).toBeGreaterThan(ids.indexOf('h-lists'));
    expect(ids.indexOf('tog-fx')).toBeLessThan(ids.indexOf('h-sfx'));
    expect(w.find((x) => x.id === 'tog-fx')?.key).toBe('q');
  });
});

describe('the staff page of looks', () => {
  it('the looks of the main list (not a fog timer), keys on the first twenty (Shift with the numbers past ten, R45-3), no GO on it', () => {
    const s = emptyShow();
    s.cueLists = [list('timer', [cue('on', { fog1: { fog: 1 } }), cue('off', { fog1: { fog: 0 } })]),
      list('moods', Array.from({ length: 22 }, (_, i) => cue(`m${i}`, { p: { intensity: i / 22 } })))];
    const pg = looksPage(s, 'pg1');
    expect(pg.go).toBe(false);
    expect(pg.widgets.map((w) => w.type)).toEqual(Array(22).fill('cue'));
    expect(pg.widgets.slice(0, 20).map((w) => w.key)).toEqual(LOOK_KEYS.slice(0, 20));
    expect(pg.widgets[9].key).toBe('0'); expect(pg.widgets[10].key).toBe('⇧1'); expect(pg.widgets[19].key).toBe('⇧0');
    expect(pg.widgets[20].key).toBe('`1');                              // (` held with the numbers past twenty, R49-8)
  });
  it('every list of looks, each under its name; not the house lights over the others', () => {
    const s = emptyShow();
    s.cueLists = [list('church', [cue('a', { p: { intensity: 1 } })]), list('hall', [cue('b', { q: { intensity: 1 } })]),
      { ...list('house', [cue('h', { r: { intensity: 1 } })]), priority: 'high' }];
    const pg = looksPage(s, 'pg');
    expect(pg.widgets.map((w) => (w.type === 'label' ? w.label : w.type))).toEqual(['church', 'cue', 'hall', 'cue']);
  });
  it('more than 16 moods: the generated page has them all (up to 48)', () => {
    const s = emptyShow();
    s.cueLists = [list('moods', Array.from({ length: 20 }, (_, i) => cue(`m${i}`, { p: { intensity: 0.5 } })))];
    expect(buskingPage(s).widgets.filter((w) => w.type === 'cue').length).toBe(20);
  });
});

describe('the effect machines', () => {
  const shot = (id: string, values: CueList['cues'][number]['values']): CueList => ({ id, name: id, end: 'release', releaseTime: 0, cues: [{ id: `${id}1`, name: 'Shot', values, fade: 0, advance: { mode: 'wait', time: 0.5 } }] });
  it('a list that only fires machines is a shot: its own section, a tap fires it, no master fader, not a look for staff', () => {
    const s = emptyShow();
    s.cueLists = [shot('conf', { c1: { confetti: 1 } }), list('moods', [cue('a', { p: { intensity: 1 } })]), shot('bub', { b1: { bubbles: 1, fan: 1 } }), list('haze', [cue('h', { hz: { haze: 0.3, fan: 0.5 } })])];
    expect(s.cueLists.map((l) => isMachineList(l))).toEqual([true, false, true, false]);
    const w = buskingPage(s).widgets, ids = w.map((x) => x.id);
    // the looks are the first list that isn't a machine's shot
    expect(w.find((x) => x.type === 'cue')).toMatchObject({ list: 'moods', key: '1' });
    expect(ids.indexOf('h-machines')).toBeLessThan(ids.indexOf('sfx-conf'));
    expect(w.find((x) => x.id === 'sfx-conf')).toMatchObject({ type: 'list', list: 'conf', action: 'toggle' });
    expect(w.find((x) => x.id === 'sfx-bub')).toMatchObject({ type: 'list', list: 'bub', action: 'toggle' });
    expect(ids).not.toContain('tog-conf');
    expect(ids).not.toContain('lvl-conf');
    expect(ids).toContain('lvl-moods');
    // haze with its fan sits with the fog, not with the cue lists
    expect(ids.indexOf('tog-haze')).toBeGreaterThan(ids.indexOf('h-sfx'));
    expect(ids).not.toContain('h-lists');
    expect(looksPage(s, 'pg').widgets.map((x) => (x.type === 'cue' ? x.list : x.type))).toEqual(['moods']);
  });
  it('a light that is not a machine, or a list with nothing in it, is not a shot', () => {
    expect(isMachineList(shot('x', { p: { intensity: 1, confetti: 1 } }))).toBe(false);
    expect(isMachineList(shot('y', {}))).toBe(false);
    expect(isMachineList(shot('z', { b: { fan: 1 } }))).toBe(false);
  });
});

describe('fog or haze', () => {
  it('a hazer gets Haze on/off and its level on the generated page (R35-5), a fog machine a Fog button', () => {
    const s = emptyShow();
    s.fixtures = [{ id: 'h', name: 'Hazer', typeId: 'gen-hazer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 }];
    s.cueLists = [list('m', [cue('a', {})])];
    const kinds = () => buskingPage(s).widgets.filter((w) => w.type === 'fog' || (w.type === 'special' && w.do === 'haze') || (w.type === 'fader' && w.target === 'haze')).map((w) => `${w.type}:${w.key ?? ''}`);
    expect(kinds()).toEqual(['special:v', 'fader:']);
    // both: Fog holds (key V), Haze switches
    s.fixtures.push({ id: 'f', name: 'Fog', typeId: 'gen-fog', mode: '', universe: 0, address: 5, x: 0.5, y: 0.5 });
    expect(kinds()).toEqual(['fog:v', 'special:', 'fader:']);
    expect(buskingPage(s).widgets.find((w) => w.type === 'fog')).toMatchObject({ label: 'Fog', fixtures: ['f'] });
    // a list of the show hazes it already (a template's Haze): its toggle, no second Haze
    s.cueLists.push(list('H', [cue('h1', { h: { haze: 0.3 } })]));
    expect(kinds()).toEqual(['fog:v']);
  });
  it('a DJ show starts its page with the Autopilot and its Energy (R35-4); any page of looks has the Autopilot, on P (R45-4)', () => {
    const s = emptyShow();
    s.cueLists = [list('m', [cue('a', {}), cue('b', {})])];
    const ap = (p: ReturnType<typeof buskingPage>) => p.widgets.find((w) => w.type === 'special' && w.do === 'autopilot');
    // (not a DJ's: after the looks, no Energy)
    const plain = buskingPage(s);
    expect(ap(plain)).toMatchObject({ key: 'p' });
    expect(plain.widgets.findIndex((w) => w === ap(plain))).toBeGreaterThan(plain.widgets.findIndex((w) => w.type === 'cue'));
    expect(plain.widgets.some((w) => w.type === 'special' && w.do === 'energy')).toBe(false);
    // (a quiet room, a play or one look: none)
    expect(ap(buskingPage({ ...s, settings: { ...s.settings, quiet: true } }))).toBeUndefined();
    expect(ap(buskingPage({ ...s, cueLists: [list('m', [cue('a', {})])] }))).toBeUndefined();
    s.settings.autopilot = true;
    expect(buskingPage(s).widgets.slice(0, 3).map((w) => (w.type === 'special' ? w.do : w.type))).toEqual(['label', 'autopilot', 'energy']);
    expect(ap(buskingPage(s))).toMatchObject({ key: 'p' });
  });
});

describe('the generated page and the list GO plays', () => {
  it('a play picked for GO is the one its whole-list panel shows (not the first list)', () => {
    const s = emptyShow();
    s.fixtures = [{ id: 'p', name: 'P', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 }];
    const a = { ...list('show', [cue('a1', { p: { intensity: 1 } })]), play: true }, b = { ...list('play', [cue('b1', { p: { intensity: 0.5 } })]), play: true };
    s.cueLists = [a, b];
    expect(buskingPage(s).widgets.find((w) => w.type === 'cuelist')).toMatchObject({ list: 'show' });
    expect(buskingPage(s, 'play').widgets.find((w) => w.type === 'cuelist')).toMatchObject({ list: 'play' });
    expect(buskingPage(s, 'gone').widgets.find((w) => w.type === 'cuelist')).toMatchObject({ list: 'show' });   // (one that isn't there: the first)
  });
});

// Review 21: the generated page stopped at 48 looks, the rest silently gone. They go on further
// pages now ("Looks 2"...), said on the main page, and the staff page the same.
describe('more looks than a page holds', () => {
  const many = (n: number) => { const s = emptyShow(); s.cueLists = [list('moods', Array.from({ length: n }, (_, i) => cue(`m${i}`, { p: { intensity: 0.5 } })))]; return s; };
  it('exactly 48: one page, nothing said', () => {
    const pages = buskingPages(many(48));
    expect(pages).toHaveLength(1);
    expect(pages[0].widgets.some((w) => w.id === 'h-more')).toBe(false);
  });
  it('120 looks: the main page has 48, then "Looks 2" (48) and "Looks 3" (24), none lost, no keys past the first page', () => {
    const pages = buskingPages(many(120));
    expect(pages.map((p) => p.name)).toEqual(['Main', 'Looks 2', 'Looks 3']);
    const cues = pages.map((p) => p.widgets.filter((w) => w.type === 'cue'));
    expect(cues.map((c) => c.length)).toEqual([LOOKS_PER_PAGE, 48, 24]);
    const all = cues.flat().map((w) => (w as { cue: string }).cue);
    expect(new Set(all).size).toBe(120);
    expect(all[48]).toBe('m48');
    expect(cues[1].concat(cues[2]).every((w) => !w.key)).toBe(true);
    expect(pages[0].widgets.find((w) => w.id === 'h-more')).toMatchObject({ type: 'label', label: '72 more looks on "Looks 2" and after' });
    expect(pages[1].widgets[0]).toMatchObject({ type: 'label', label: 'moods' });
    expect(new Set(pages.map((p) => p.id)).size).toBe(3);
    // every widget id once over all the pages (a page's controls are found by id)
    const ids = pages.flatMap((p) => p.widgets.map((w) => w.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('the staff page: 60 looks over two pages, the second with its own id, no GO on either', () => {
    const s = many(60);
    const pages = looksPages(s, looksPage(s, 'st'), (n) => `st-${n}`);
    expect(pages.map((p) => [p.id, p.name, p.go, p.widgets.filter((w) => w.type === 'cue').length])).toEqual([['st', 'Looks', false, 48], ['st-2', 'Looks 2', false, 12]]);
    expect(looksPages(many(10), looksPage(many(10), 'x'), () => 'y')).toHaveLength(1);
  });
});

// R45-4, R45-12: keys a busker reaches without looking
describe('keys for one hand on the keyboard (R45-4, R45-12)', () => {
  const rig = () => {
    const s = emptyShow();
    s.fixtures.push({ id: 'a', name: 'A', typeId: 'gen-rgb', mode: '', universe: 0, address: 1, x: 0.3, y: 0.5 }, { id: 'b', name: 'B', typeId: 'gen-rgb', mode: '', universe: 0, address: 4, x: 0.6, y: 0.5 });
    s.cueLists = [list('m', [cue('x', { a: { intensity: 1 } }), cue('y', { b: { intensity: 1 } })])];
    return s;
  };
  it('a Strobe in the lights\' own colours beside the Drop, on J; a quiet room: held, no key', () => {
    const s = rig();
    expect(buskingPage(s).widgets.find((w) => w.type === 'special' && w.do === 'strobe')).toMatchObject({ key: 'j', label: 'Strobe' });
    s.settings.quiet = true;
    const q = buskingPage(s).widgets.find((w) => w.type === 'special' && w.do === 'strobe');
    expect(q).toMatchObject({ hold: true }); expect(q?.key).toBeUndefined();
  });
  it('the made-up page never puts a list, an effect or a flash on P, M, K or J (the busker\'s own)', () => {
    const s = rig();
    for (let i = 0; i < 12; i++) s.cueLists.push(list(`l${i}`, [cue(`c${i}`, { a: { intensity: 0.5 } })]));
    for (let i = 0; i < 10; i++) s.effects.push({ id: `e${i}`, name: `E${i}`, kind: 'rainbow', fixtures: ['a'], params: {} } as never);
    for (let i = 0; i < 8; i++) s.groups.push({ id: `g${i}`, name: `G${i}`, fixtures: ['a'] });
    const keys = buskingPage(s).widgets.filter((w) => !(w.type === 'special' && (w.do === 'autopilot' || w.do === 'strobe'))).map((w) => w.key).filter(Boolean);
    for (const k of ['p', 'm', 'k', 'j']) expect(keys).not.toContain(k);
    expect(new Set(keys).size).toBe(keys.length);           // (and no key twice)
  });
  it('the By hand page: the first row\'s colours on the Q row, its positions on the A row; the rows after it none', () => {
    const s = rig();
    s.presets = [...['Red', 'Blue', 'Green'].map((n, i) => ({ id: `c${i}`, name: n, kind: 'color', values: {} })), ...['Stage', 'Audience'].map((n, i) => ({ id: `p${i}`, name: n, kind: 'position', values: {} }))] as never;
    s.groups = [{ id: 'g1', name: 'Front', fixtures: ['a'] }, { id: 'g2', name: 'Back', fixtures: ['b'] }];
    const pg = mixPage(s, 'bh', () => ({ color: true, position: true, lamp: true }));
    const front = pg.widgets.filter((w) => w.type === 'preset' && w.group === 'g1'), back = pg.widgets.filter((w) => w.type === 'preset' && w.group === 'g2');
    expect(front.map((w) => w.key)).toEqual([...MIX_COLOR_KEYS.slice(0, 3), ...MIX_POS_KEYS.slice(0, 2)]);
    expect(back.every((w) => !w.key)).toBe(true);
    for (const k of ['p', 'm', 'k', 'j', 'b', 'h', 'n']) expect([...MIX_COLOR_KEYS, ...MIX_POS_KEYS]).not.toContain(k);
  });
});
