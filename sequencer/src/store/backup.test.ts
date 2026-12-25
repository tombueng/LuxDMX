import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { isBackup, makeBackup, readBackup, restoreShows, type BackupShow, type Clash } from './backup';

const show = (id: string, name: string, extra = ''): BackupShow => ({ id, name, json: JSON.stringify({ meta: { name }, extra }) });

describe('backup of every show', () => {
  it('round trip: each show by its id, two of one name both kept, My fixtures along', () => {
    const b = makeBackup({ shows: [show('s1', 'Bar'), show('s2', 'Bar'), show('s3', 'Wedding / big')], types: [{ id: 't1', manufacturer: 'Me', model: 'Par', modes: [{ name: '1ch', channels: [{ name: 'Dim', attr: 'intensity' }] }] } as never] }, '2026-12-21T10:00:00Z');
    expect(isBackup(b)).toBe(true);
    const r = readBackup(b);
    expect(r.shows.map((s) => [s.id, s.name])).toEqual([['s1', 'Bar'], ['s2', 'Bar'], ['s3', 'Wedding / big']]);
    expect(JSON.parse(r.shows[2].json).meta.name).toBe('Wedding / big');
    expect(r.types.map((t) => t.id)).toEqual(['t1']);
    expect(r.made).toBe('2026-12-21T10:00:00Z');
  });
  it('not a backup: said what it is (a show with its songs, any other zip, a broken file)', () => {
    const bundle = zipSync({ 'manifest.json': strToU8('{"format":"luxdmx-bundle"}'), 'show.luxdmx.json': strToU8('{}') });
    expect(isBackup(bundle)).toBe(false);
    expect(() => readBackup(bundle)).toThrow(/one show with its songs/);
    expect(() => readBackup(zipSync({ 'a.txt': strToU8('x') }))).toThrow(/not a LuxDMX backup/);
    expect(() => readBackup(new Uint8Array([1, 2, 3]))).toThrow(/damaged/);
    expect(isBackup(new Uint8Array([1, 2, 3]))).toBe(false);
  });
});

describe('putting a backup back', () => {
  const run = async (answer: Clash, opts: { same?: boolean } = {}) => {
    const written: [string, string][] = [], asked: string[] = [];
    let n = 0;
    const r = await restoreShows([show('s1', 'Bar', 'old'), show('s9', 'Gig'), show('s5', 'Wedding')], {
      have: [{ id: 's1', name: 'Bar' }, { id: 's7', name: 'Wedding' }],
      same: async () => !!opts.same,
      ask: async (s) => { asked.push(s.name); return answer; },
      write: async (id, s) => { written.push([id, s.name]); },
      newId: () => `new${++n}`,
    });
    return { r, written, asked };
  };
  it('a show not here comes in as it is; one here (by id, or by name) is asked about first', async () => {
    const { r, written, asked } = await run('skip');
    expect(asked).toEqual(['Bar', 'Wedding']);
    expect(written).toEqual([['s9', 'Gig']]);                    // nothing here written over without a yes
    expect(r).toMatchObject({ added: ['Gig'], skipped: ['Bar', 'Wedding'] });
  });
  it('Replace it: in the place of the one here (the same id, or the show of that name)', async () => {
    const { written } = await run('replace');
    expect(written).toEqual([['s1', 'Bar'], ['s9', 'Gig'], ['s7', 'Wedding']]);
  });
  it('Keep both: the backup\'s as a copy of its own, the one here untouched', async () => {
    const { written, r } = await run('both');
    expect(written).toEqual([['new1', 'Bar (from the backup)'], ['s9', 'Gig'], ['new2', 'Wedding (from the backup)']]);
    expect(r.copies).toEqual(['Bar', 'Wedding']);
  });
  it('the same show as here: no question, nothing written', async () => {
    const { asked, r } = await run('replace', { same: true });
    expect(asked).toEqual(['Wedding']);                          // (Bar is the same; Wedding is another show of that name)
    expect(r.same).toEqual(['Bar']);
  });
});
