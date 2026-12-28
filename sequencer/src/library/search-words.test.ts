// R44-5 / R44-6: the library search with the real index (public/ofl, public/qlc): a word that the
// library says another way (uplight), colour letters in another order (RGBWA+UV = RGBAW+UV), words
// no light has all of (said which were left out), and a light under the name on its box (a redirect).
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import { searchFor, viaSaid, type Entry } from './catalog';

const ofl = JSON.parse(fs.readFileSync('public/ofl/index.json', 'utf8'));
const qlc = JSON.parse(fs.readFileSync('public/qlc/index.json', 'utf8'));
const all: Entry[] = [
  ...ofl.fixtures.map((f: any) => ({ source: 'ofl', key: f.to ?? f.k, name: f.n, manufacturer: f.m, categories: f.c, modes: f.modes, ...(f.to ? { via: { key: f.k, same: f.tn, why: f.why } } : {}) })),
  ...qlc.fixtures.map((f: any) => ({ source: 'qlc', key: f.k, name: f.n, manufacturer: f.m })),
];
const names = (q: string, n = 8) => searchFor(all, q).hits.slice(0, n).map((e) => `${e.manufacturer} ${e.name}`);

describe('library search (R44-5)', () => {
  test('an uplight is a battery PAR: "shehds battery uplight" and "shehds uplight" find the SHEHDS battery PAR', () => {
    for (const q of ['shehds battery uplight', 'shehds uplight']) {
      const f = searchFor(all, q);
      expect(f.hits.map((e) => e.name)).toContain('PAR Light Battery 6x18W RGBAW+UV');
    }
  });
  test('colour letters in any order: "rgbwa+uv" and "rgbwauv" find the RGBAW+UV one', () => {
    expect(names('shehds rgbwa+uv', 20)).toContain('Shehds PAR Light Battery 6x18W RGBAW+UV');
    expect(names('shehds rgbwauv', 20)).toContain('Shehds PAR Light Battery 6x18W RGBAW+UV');
    expect(names('rgbwa+uv', 60).length).toBeGreaterThan(0);
  });
  test('words no light has all of: the ones with the most, and the word left out is said', () => {
    const f = searchFor(all, 'sonicpulse battery bar');
    expect(f.hits.map((e) => e.name)).toContain('SonicPulse LED Bar 10');
    expect(f.dropped).toEqual(['battery']);
    const g = searchFor(all, 'stairville battery bar');
    expect(g.hits.length).toBeGreaterThan(0);
    expect(g.hits.every((e) => /stairville/i.test(e.manufacturer))).toBe(true);
    // (Stairville has a battery light, the BEL4: the rarer two words win, "bar" is the one left out)
    expect(g.hits.map((e) => e.name)).toContain('BEL4 - Battery Event Light 4x15W');
    expect(g.dropped).toEqual(['bar']);
  });
  test('a plain search is as it was: every word, nothing dropped', () => {
    const f = searchFor(all, 'cameo flat pro 18');
    expect(f.dropped).toEqual([]);
    expect(f.hits[0].name).toMatch(/flat pro 18/i);
  });
  test('nonsense stays nothing (no light for one word of three)', () => {
    expect(searchFor(all, 'qqqq zzzz xxyyzz').hits).toEqual([]);
  });
});

describe('another name for a light (R44-6)', () => {
  test('"lixada mini moving head" finds the Lixada name of the Stage Right Stage Wash, said so, its key the light it is', () => {
    const hits = searchFor(all, 'lixada mini moving head').hits;
    const e = hits.find((x) => x.name === 'Mini Moving Head RGBW' && x.manufacturer === 'Lixada');
    expect(e).toBeDefined();
    expect(e!.key).toBe('stage-right/stage-wash-7x10w-led-moving-head');
    expect(e!.via?.key).toBe('lixada/mini-moving-head-rgbw');
    expect(viaSaid(e!)).toBe('same light as Stage Right Stage Wash 7x10W LED Moving Head');
  });
  test('the index counts a matrix mode as the light does (SonicPulse LED Bar 10: 39 channels)', () => {
    const bar = ofl.fixtures.find((f: any) => f.k === 'stairville/sonicpulse-led-bar-10');
    expect(bar.modes.find((m: any) => m[0] === '39-channel')[1]).toBe(39);
  });
});
