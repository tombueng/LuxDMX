// @vitest-environment happy-dom
// Round 34, batch B (review 34: a rental company / installer with many shows for many clients):
// R34-11 the patch as a CSV, out and back in (tolerant columns, a preview, one undo step).
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { parseCsv, columnsOf, readPatchCsv, planPatch, patchCsv } from './model/patchCsv';
import { typeMap } from './model/library';
import type { Show } from './model/types';

describe('R34-11 the patch as a spreadsheet', () => {
  it('reads cells the way spreadsheets write them: quotes, a semicolon or tab, a byte-order mark, blank lines', () => {
    expect(parseCsv('\uFEFFName;Address\r\n"Front, left";1\r\n\r\n"say ""hi""";2\n')).toEqual([['Name', 'Address'], ['Front, left', '1'], ['say "hi"', '2']]);
    expect(parseCsv('Name\tUniverse\tDMX\nPar 1\t0\t17')).toEqual([['Name', 'Universe', 'DMX'], ['Par 1', '0', '17']]);
    expect(parseCsv('a,"two\nlines",c')).toEqual([['a', 'two\nlines', 'c']]);
  });
  it('finds the columns by what people call them, in any order', () => {
    expect(columnsOf(['Fixture', 'Manufacturer', 'Model', 'Univ', 'DMX', 'Position'])).toEqual({ name: 0, maker: 1, type: 2, universe: 3, address: 4, groups: 5 });
    expect(columnsOf(['Name', 'Fixture', 'Start address'])).toMatchObject({ name: 0, type: 1, address: 2 });
    expect(readPatchCsv('Colour,Size\nred,3').problem).toMatch(/Name/);
    expect(readPatchCsv('Name,Fun\nP1,yes').problem).toMatch(/headings like/);
    // "1.101" in the address column: universe 1, address 101; a bad number said on its row
    const r = readPatchCsv('Name,Address\nA,1.101\nB,600\nC,x');
    expect(r.rows.map((x) => [x.universe, x.address, x.bad.length])).toEqual([[1, 101, 0], [undefined, undefined, 1], [undefined, undefined, 1]]);
  });
  it('out and in again changes nothing; a changed sheet says what each row does before anything changes', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.groups.push({ id: 'g1', name: 'Front', fixtures: ['p1', 'p2'] });
    const types = (id: string) => typeMap(app.show).get(id);
    const csv = patchCsv(app.show as Show, types);
    expect(csv.split('\r\n')[0]).toBe('No,Name,Maker,Type,Mode,Universe,Address,Groups,Channels');
    expect(csv).toContain('P1,Generic,Dimmer,1 ch,0,1,Front,1');
    const same = app.patchPlan(csv);
    expect(same.items.map((i: any) => i.kind)).toEqual(['same', 'same', 'same']);
    const before = JSON.stringify(app.show);
    // a German sheet: semicolons, its own headings, P2 moved to universe 1, a new PAR, a bad type, a bad address
    const sheet = 'Nr;Name;Typ;Modus;Universum;Adresse;Gruppe\n2;P2;Dimmer;;1;5;Back\n;Wash 1;RGBW;4 ch;0;20;Front, Wash\n;Ghost;Nonexistent 3000;;0;30;\n;Late;Dimmer;;0;512\n;Over;RGBW;;0;510';
    const plan = app.patchPlan(sheet);
    expect(plan.problem).toBe('');
    const by = (n: string) => plan.items.find((i: any) => i.name === n);
    expect(by('P2')).toMatchObject({ kind: 'change', universe: 1, address: 5 });
    expect(by('P2').said).toMatch(/Universe 0 to 1, address 2 to 5, into Back, out of Front/);
    expect(by('Wash 1')).toMatchObject({ kind: 'new', typeId: 'gen-rgbw', universe: 0, address: 20 });
    expect(by('Ghost')).toMatchObject({ kind: 'skip' });
    expect(by('Ghost').said).toMatch(/No type "Nonexistent 3000"/);
    expect(by('Late')).toMatchObject({ kind: 'new', address: 512 });
    expect(by('Over').kind).toBe('skip');
    expect(by('Over').said).toMatch(/run past 512/);
    // nothing changed yet
    expect(JSON.stringify(app.show)).toBe(before);
    const r = app.applyPatchPlan(plan.items);
    expect(r).toEqual({ added: 2, changed: 1 });
    const p2 = app.show.fixtures.find((f: any) => f.id === 'p2');
    expect([p2.universe, p2.address]).toEqual([1, 5]);
    const wash = app.show.fixtures.find((f: any) => f.name === 'Wash 1');
    expect([wash.typeId, wash.mode, wash.universe, wash.address]).toEqual(['gen-rgbw', '4 ch', 0, 20]);
    const g = (n: string) => app.show.groups.find((x: any) => x.name === n)?.fixtures;
    expect(g('Front')).toEqual(['p1', wash.id]);
    expect(g('Back')).toEqual(['p2']);
    expect(g('Wash')).toEqual([wash.id]);
    // one undo step takes it all back
    app.undo();
    expect(app.show.fixtures.map((f: any) => f.id)).toEqual(['p1', 'p2', 'fg']);
    expect(app.show.fixtures.find((f: any) => f.id === 'p2').universe).toBe(0);
    expect(app.show.groups.map((x: any) => x.name)).toEqual(['Front']);
  });
  it('two lights on the same channels are said on the row; a mode that isn\'t there takes the first, said', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const plan = app.patchPlan('Name,Type,Mode,Address\nNew one,Dimmer + RGBW,9 ch,2\nP1,,,1');
    expect(plan.items[0].warn).toMatch(/no mode "9 ch".*shares channels with P2/);
    expect(plan.items[1].kind).toBe('same');
    // a type from My fixtures goes into the show when it's used
    app.myTypes = [{ id: 'user:bar', manufacturer: 'Rent', model: 'Bar 4', source: 'user', modes: [{ name: '4ch', channels: [{ name: 'R', attr: 'red' }, { name: 'G', attr: 'green' }, { name: 'B', attr: 'blue' }, { name: 'D', attr: 'intensity' }] }] }];
    const p = app.patchPlan('Name,Maker,Type,Universe,Address\nBar A,Rent,Bar 4,2,1\nBar B,Other,Bar 4,2,5');
    expect(p.items.map((i: any) => i.kind)).toEqual(['new', 'skip']);
    app.applyPatchPlan(p.items);
    expect(app.show.fixtureTypes.some((t: any) => t.id === 'user:bar')).toBe(true);
    expect(planPatch([], app.show, [])).toEqual([]);
  });
});
