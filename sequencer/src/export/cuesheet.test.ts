import { describe, expect, it } from 'vitest';
import { cueSheetCsv, cueSheetHtml, runs } from './cuesheet';
import { emptyShow } from '../model/format';

describe('the cue sheet', () => {
  const s = emptyShow();
  s.fixtures = [
    { id: 'f1', name: 'Front 1', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.2, y: 0.5 },
    { id: 'f2', name: 'Front 2', typeId: 'gen-dimmer', mode: '', universe: 0, address: 2, x: 0.4, y: 0.5 },
    { id: 'b1', name: 'Back 1', typeId: 'gen-dimmer', mode: '', universe: 0, address: 3, x: 0.6, y: 0.5 },
  ];
  s.cueLists = [
    { id: 'show', name: 'Show', end: 'stop', cues: [{ id: 'c1', name: 'Preset', values: { f1: { intensity: 0.3 } }, fade: 2, advance: { mode: 'manual' } }] },
    { id: 'play', name: 'The Play', end: 'stop', cues: [{ id: 'p1', name: 'Dawn', values: { f1: { intensity: 0.5 }, f2: { intensity: 0.5 }, b1: { intensity: 1 } }, fade: 3, advance: { mode: 'manual' } }] },
  ];
  it('counts the first list\'s cues, the rest in brackets; a winch says its height', () => {
    const w = emptyShow();
    w.fixtures = [{ id: 'fl1', name: 'Fly 1', typeId: 'gen-flybar', mode: '', universe: 0, address: 1, x: 0.5, y: 0.2 }];
    w.cueLists = [
      { id: 'p', name: 'Show', end: 'stop', cues: [1, 2, 3].map((k) => ({ id: `c${k}`, name: `Q${k}`, values: { fl1: { hoist: 0.6 } }, fade: 0, advance: { mode: 'manual' } })) },
      { id: 'h', name: 'House', end: 'stop', cues: [{ id: 'h1', name: 'Up', values: {}, fade: 0, advance: { mode: 'manual' } }] },
    ] as never;
    const html = cueSheetHtml(w);
    expect(html).toContain('3 cues in Show (4 in all lists)');
    expect(html).toContain('Fly 1 @ height 60 %');
    expect(cueSheetHtml(w, 'p')).toContain('· 3 cues</div>');
  });
  it('says each light\'s level, by level ("Front 1, 2 @ 50 %")', () => {
    const html = cueSheetHtml(s);
    expect(html).toContain('Front 1, 2 @ 50 % · Back 1 @ full');
  });
  it('says the colour in words beside the level, a preset by its name and its colour (R29-3); in English for a reader', () => {
    const w = emptyShow();
    w.fixtures = [1, 2, 3].map((k) => ({ id: `c${k}`, name: `Cyc ${k}`, typeId: 'gen-rgb', mode: '', universe: 0, address: k * 3, x: k / 4, y: 0.2 }));
    w.presets = [{ id: 'night', name: 'Night', kind: 'color', values: { color: { r: 0.1, g: 0, b: 0.6 } } }];
    w.cueLists = [{ id: 'p', name: 'Show', end: 'stop', cues: [{ id: 'q', name: 'Night', fade: 3, advance: { mode: 'manual' },
      values: { c1: { intensity: 1, color: { preset: 'night' } }, c2: { intensity: 1, color: { preset: 'night' } }, c3: { intensity: 1, color: { r: 1, g: 0.65, b: 0.1 } } } }] }] as never;
    const html = cueSheetHtml(w);
    expect(html).toContain('Cyc 1, 2 @ full, Night (deep blue) · Cyc 3 @ full, amber');
    expect(html).toMatch(/^<!doctype html><html lang="en">/);
  });
  it('for the stage manager: no Then when every cue is GO, no Effects when none has any, a blank Changes column', () => {
    const html = cueSheetHtml(s, 'play');
    expect(html).not.toContain('<th>Then</th>');
    expect(html).not.toContain('<th>Effects / also</th>');
    expect(html).toContain('<th>Note</th><th>Changes</th>');
  });
  it('one list only, from its own menu', () => {
    const html = cueSheetHtml(s, 'play');
    expect(html).toContain('The Play');
    expect(html).not.toContain('Preset');
  });
  it('as CSV for a German spreadsheet: ; between the columns, 2,5 for the times, a name with ; kept whole', () => {
    const t = structuredClone(s);
    t.cueLists[0].cues[0] = { ...t.cueLists[0].cues[0], fade: 2.5, delay: 1, name: 'Größe; Übung' };
    const de = cueSheetCsv(t, ',').split('\r\n');
    expect(de[0]).toBe('List;Cue;Name;Fade (s);Delay (s);Fade out (s);Then;Lights;Effects;Also;Note');
    expect(de[1].startsWith('Show;1;"Größe; Übung";2,5;1;;')).toBe(true);
    expect(cueSheetCsv(t).split('\r\n')[1].startsWith('Show,1,Größe; Übung,2.5,1,,')).toBe(true);
  });
  it('names lights in runs on paper, and past a dozen, how many more (the festival was 62 pages for 67 cues)', () => {
    expect(runs(['Boom 1', 'Boom 2', 'Boom 3', 'Boom 4', 'Spot 2', 'Hazer'])).toBe('Boom 1–4, Spot 2, Hazer');
    expect(runs(['Par 1', 'Par 3', 'Par 4', 'Par 5', 'Par 9'])).toBe('Par 1, 3–5, 9');
    expect(runs(Array.from({ length: 14 }, (_, i) => `Light ${String.fromCharCode(65 + i)}`))).toMatch(/and 4 more$/);
  });
  it('wraps every cell, keeps a heading with its table, numbers the pages with the show on each', () => {
    const html = cueSheetHtml(s);
    expect(html).toContain('overflow-wrap: anywhere');
    expect(html).toContain('break-after: avoid');
    expect(html).toMatch(/@bottom-right \{ content: "page " counter\(page\)/);
  });
  it('says when it was printed and when the show was saved', () => {
    const t = structuredClone(s); t.meta.modified = '2026-11-13T21:03:00.000Z';
    expect(cueSheetHtml(t)).toMatch(/printed .*, show saved /);
  });
});
