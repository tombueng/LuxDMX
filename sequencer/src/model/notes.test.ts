// The designer's notes in a show file (1.7.0): put right when a file has them wrong, left out
// entirely when there are none (a file from before opens and saves as it was), and the list as
// text, CSV and a page to print.
import { describe, expect, it } from 'vitest';
import { emptyShow, parseShow, serializeShow } from './format';
import { noteCue, notesCsv, notesHtml, notesShown, notesText, runsOf } from './notes';

describe('notes in the file', () => {
  it('a show from before 1.7.0 opens and saves without notes: everything else as it was', () => {
    const old: any = emptyShow('Old play'); old.formatVersion = '1.6.0';
    old.cueLists = [{ id: 'Q', name: 'Play', end: 'stop', cues: [{ id: 'a', name: 'A', values: {}, fade: 2, advance: { mode: 'manual' }, note: 'standby' }] }];
    const text = JSON.stringify(old);
    const out = JSON.parse(serializeShow(parseShow(text)));
    expect('notes' in out).toBe(false);
    expect(out.settings.notesRun).toBeUndefined();
    const was = JSON.parse(text);
    delete out.formatVersion; delete was.formatVersion; delete out.meta.modified; delete was.meta.modified;
    expect(out).toEqual(was);
  });
  it('notes go through a save and back as they are', () => {
    const s: any = emptyShow();
    s.settings.notesRun = 'Dress 2';
    s.notes = [{ id: 'n1', at: '2026-12-24T19:42:00.000Z', text: 'warmer', list: 'Q', cue: 'a', label: '14 Sunrise', run: 'Dress 2', done: true }];
    const back = parseShow(serializeShow(s));
    expect(back.notes).toEqual(s.notes);
    expect(back.settings.notesRun).toBe('Dress 2');
  });
  it('broken notes are left out and said; not a list: none', () => {
    const s: any = emptyShow();
    s.notes = [{ id: 'ok', at: '2026-12-24T19:00:00Z', text: 'x'.repeat(3000), done: 'yes', run: 5 }, { id: 'ok', at: '2026-12-24T19:00:00Z', text: 'twice' }, { text: 'no id' }, 'junk', { id: 't', at: 'not a time', text: 'x' }];
    const notes: string[] = [];
    const back = parseShow(JSON.stringify(s), notes);
    expect(back.notes!.length).toBe(1);
    expect(back.notes![0].text.length).toBe(2000);
    expect(back.notes![0].done).toBe(true);
    expect(back.notes![0].run).toBeUndefined();
    expect(notes.join(' ')).toMatch(/4 of the designer's notes couldn't be read/);
    const t: any = emptyShow(); t.notes = 'nope'; t.settings.notesRun = '   ';
    const n2: string[] = [];
    const b2 = parseShow(JSON.stringify(t), n2);
    expect(b2.notes).toBeUndefined(); expect(b2.settings.notesRun).toBeUndefined();
    expect(n2.join(' ')).toMatch(/notes couldn't be read \(not a list\)/);
  });
});

describe('the list', () => {
  const s: any = emptyShow('Tempest');
  s.cueLists = [{ id: 'Q', name: 'Play', end: 'stop', cues: [{ id: 'a', name: 'Storm', num: 14, values: {}, fade: 2, advance: { mode: 'manual' } }] }];
  s.notes = [
    { id: '1', at: '2026-12-24T19:42:00.000Z', text: 'warmer, "3 s" slower', list: 'Q', cue: 'a', label: '12 Storm', run: 'Dress 1' },
    { id: '2', at: '2026-12-24T19:50:00.000Z', text: 'SL side <b>', list: 'Q', cue: 'gone', label: '15 Calm', run: 'Dress 2', done: true },
    { id: '3', at: '2026-12-24T19:55:00.000Z', text: 'house too bright' },
  ];
  it('filters: open ones, a run; runs in order', () => {
    expect(notesShown(s, { open: true }).map((n) => n.id)).toEqual(['1', '3']);
    expect(notesShown(s, { run: 'Dress 2' }).map((n) => n.id)).toEqual(['2']);
    expect(notesShown(s, { run: '' }).map((n) => n.id)).toEqual(['3']);
    expect(runsOf(s)).toEqual(['Dress 1', 'Dress 2', '']);
  });
  it('a note\'s cue as it is now (renumbered), or as it was when it is gone', () => {
    expect(noteCue(s, s.notes[0])).toEqual({ label: '14 Storm', here: true });
    expect(noteCue(s, s.notes[1])).toEqual({ label: '15 Calm (gone now)', here: false });
    expect(noteCue(s, s.notes[2])).toEqual({ label: '', here: false });
  });
  it('as text, CSV and a page to print', () => {
    const t = notesText(s);
    expect(t).toMatch(/^Notes for Tempest/);
    expect(t).toMatch(/\[ \] .+ · Dress 1 · 14 Storm: warmer, "3 s" slower/);
    expect(t).toMatch(/\[x\] .+ · Dress 2 · 15 Calm \(gone now\): SL side <b>/);
    const csv = notesCsv(s).split('\r\n');
    expect(csv[0]).toBe('Done,Time,Run,Cue,Note');
    expect(csv[1]).toBe(',2026-12-24T19:42:00.000Z,Dress 1,14 Storm,"warmer, ""3 s"" slower"');
    const h = notesHtml(s);
    expect(h).toContain('<h2>Dress 1</h2>');
    expect(h).toContain('SL side &lt;b&gt;');
    expect(h).not.toContain('<b>');
  });
});
