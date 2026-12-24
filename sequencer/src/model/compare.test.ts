// "What changed": an older version of a play against the show now, as a list a designer can read.
import { describe, expect, it } from 'vitest';
import { compareShows, comparisonSaid } from './compare';
import { emptyShow } from './format';
import type { Show } from './types';

function play(): Show {
  const s = emptyShow();
  s.fixtures.push(
    { id: 'd1', name: 'Front', num: 1, typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.2, y: 0.2 },
    { id: 'd2', name: 'Side SL', num: 2, typeId: 'gen-dimmer', mode: '', universe: 0, address: 2, x: 0.4, y: 0.2 },
    { id: 'w1', name: 'Wash', num: 3, typeId: 'gen-rgb', mode: '', universe: 0, address: 10, x: 0.6, y: 0.2 },
  );
  s.presets.push({ id: 'pr-blue', name: 'Night', kind: 'color', values: { color: { r: 0, g: 0.1, b: 1 } } });
  s.groups.push({ id: 'g1', name: 'Specials', fixtures: ['d1'] });
  s.cueLists.push({ id: 'Q', name: 'Play', end: 'stop', play: true, cues: [
    { id: 'a', name: 'Preset', values: { d1: { intensity: 0.5 } }, fade: 3, advance: { mode: 'manual' } },
    { id: 'b', name: 'Sunrise', values: { d1: { intensity: 1 }, w1: { intensity: 0.8, color: { r: 1, g: 0.5, b: 0 } } }, fade: 5, advance: { mode: 'manual' } },
    { id: 'c', name: 'Night', values: { w1: { intensity: 0.4, color: { preset: 'pr-blue' } } }, fade: 8, advance: { mode: 'manual' } },
  ] });
  return s;
}
const copy = (s: Show) => JSON.parse(JSON.stringify(s)) as Show;

describe('compareShows', () => {
  it('the same show: no changes', () => {
    const a = play();
    const c = compareShows(a, copy(a));
    expect(c.changes).toEqual([]);
    expect(comparisonSaid(c)).toBe('No changes');
  });

  it('a cue with a light warmer and slower, one taken out, one added; a cue cut and one new', () => {
    const a = play(), b = copy(a);
    const q = b.cueLists[0];
    q.cues[1].values.d1 = { intensity: 0.7 };
    q.cues[1].values.w1.color = { r: 0, g: 0, b: 1 };
    q.cues[1].fade = 7;
    q.cues[1].values.d2 = { intensity: 0.3 };
    delete (q.cues[1].values as Record<string, unknown>).w1;
    q.cues[1].delay = 1;
    q.cues.splice(0, 1);
    q.cues.push({ id: 'n', name: 'Blackout', values: { d1: { intensity: 0 } }, fade: 2, advance: { mode: 'manual' } });
    const c = compareShows(a, b);
    const sunrise = c.changes.find((x) => x.cue === 'b')!;
    expect(sunrise.what).toBe('changed');
    expect(sunrise.title).toBe('Cue 1 “Sunrise”');                  // (its place now: unnumbered)
    expect(sunrise.details).toContain('fade 5 s → 7 s');
    expect(sunrise.details).toContain('delay 0 s → 1 s');
    expect(sunrise.details).toContain('1 Front: 100 % → 70 %');
    expect(sunrise.details).toContain('2 Side SL added: 30 %');
    expect(sunrise.details.find((d) => d.startsWith('3 Wash taken out'))).toMatch(/80 %/);
    expect(c.changes.find((x) => x.what === 'removed' && x.area === 'cue')!.title).toBe('Cue 1 “Preset”');
    expect(c.changes.find((x) => x.what === 'added' && x.area === 'cue')).toMatchObject({ title: 'Cue 3 “Blackout”', list: 'Q', cue: 'n' });
    // (no "number 2 → 1" for every cue after the cut: those go by their place)
    expect(c.changes.find((x) => x.cue === 'c')).toBeUndefined();
    expect(comparisonSaid(c)).toBe('3 cues changed');
  });

  it('colours by name, presets by name, numbers that were given', () => {
    const a = play();
    a.cueLists[0].cues.forEach((c, i) => (c.num = i + 1));
    const b = copy(a);
    b.cueLists[0].cues[2].num = 2.5;
    b.cueLists[0].cues[2].values.w1.color = { r: 1, g: 0.5, b: 0 };
    b.cueLists[0].cues[2].note = 'slow, the door';
    const c = compareShows(a, b).changes.find((x) => x.cue === 'c')!;
    expect(c.details[0]).toBe('number 3 → 2.5');
    expect(c.details.find((d) => d.startsWith('3 Wash:'))).toMatch(/^3 Wash: Night \(.+\) → .+$/);
    expect(c.details).toContain('note “slow, the door”');
  });

  it('presets, the patch, groups, lists and the rest', () => {
    const a = play(), b = copy(a);
    b.presets[0].values.color = { r: 0, g: 0, b: 0.6 };
    b.presets.push({ id: 'p2', name: 'Amber', kind: 'color', values: { color: { r: 1, g: 0.6, b: 0 } } });
    b.fixtures[1].address = 33;
    b.fixtures.push({ id: 'n1', name: 'Special', num: 4, typeId: 'gen-dimmer', mode: '', universe: 1, address: 5, x: 0, y: 0 });
    b.fixtures.splice(0, 1);
    b.groups[0].fixtures = ['d2'];
    b.cueLists[0].name = 'Act 1';
    b.settings.bpm = 99;
    const c = compareShows(a, b);
    const by = (t: string) => c.changes.find((x) => x.title === t);
    expect(by('Preset “Night”')!.details[0]).toMatch(/→/);
    expect(by('Preset “Amber”')!.what).toBe('added');
    expect(by('Light 2 Side SL')!.details).toContain('address 0.2 → 0.33');
    expect(by('Light 4 Special')!.what).toBe('added');
    expect(by('Light 1 Front')!.what).toBe('removed');
    expect(by('Group “Specials”')!.details).toEqual(['with 2 Side SL', 'without 1 Front']);
    expect(by('Cue list “Act 1”')!.details).toContain('name “Play” → “Act 1”');
    expect(by('Settings (tempo, stage, timetable and the like)')).toBeTruthy();
    expect(comparisonSaid(c)).toMatch(/^.+ and 1 other thing changed$/);
  });
});
