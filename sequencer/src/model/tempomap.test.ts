// Round 33 batch B, the pure parts: a song's tempo per part (R33-7), fades in counts on a song cue
// (R33-8), a typed time (R33-6), the waveform at the zoom's resolution (R33-6), the tap-along
// offset (R33-5), the grid by time for a song without a beat (R33-7).
import { describe, expect, it } from 'vitest';
import { beatAt, bpmAt, nextBeat, playedItems, snapSong, stepBeats, tempoParts, timeOfBeat } from './tempomap';
import { cleanSections, type Timeline } from './timeline';
import { clockFine, parseWhen } from '../timeline/when';
import { lagFromTaps } from '../timeline/offset';
import { SongPeaks, wavePathOf } from '../timeline/peaks';
import { gridOfSong, secondsGrid } from '../timeline/ruler';

// 120 BPM from 0.5 s, the adagio from 16.5 s (bar 9) at 60, back to 120 from 32.5 s
const ballet = (): Timeline => ({ duration: 60, bpm: 120, offset: 0.5, items: [],
  sections: [{ name: 'Intro', at: 0 }, { name: 'Adagio', at: 16.5, bpm: 60 }, { name: 'Coda', at: 32.5, bpm: 120 }] });

describe('a tempo per part (R33-7)', () => {
  it('beats are counted on through the changes; each part at its own tempo', () => {
    const tl = ballet();
    expect(tempoParts(tl).map((p) => [p.at, p.beat, p.bpm])).toEqual([[0.5, 0, 120], [16.5, 32, 60], [32.5, 48, 120]]);
    expect(bpmAt(tl, 10)).toBe(120); expect(bpmAt(tl, 20)).toBe(60); expect(bpmAt(tl, 40)).toBe(120);
    expect(beatAt(tl, 16.5)).toBe(32); expect(beatAt(tl, 18.5)).toBe(34);
    expect(timeOfBeat(tl, 34)).toBe(18.5); expect(timeOfBeat(tl, 50)).toBe(33.5);
    // the same time, the same beat, every time (the determinism rule)
    for (const t of [0, 3.3, 16.49, 16.5, 25, 32.5, 59]) expect(timeOfBeat(tl, beatAt(tl, t)!)!).toBeCloseTo(t, 9);
  });
  it('Snap, the arrows and Next part\'s beat go by the part\'s tempo', () => {
    const tl = ballet();
    expect(snapSong(tl, 18.3)).toBe(18.5);                  // a beat in the adagio is a second
    expect(snapSong(tl, 18.3, 4)).toBe(16.5);               // its bar is 4 s
    expect(stepBeats(tl, 16.5, 1)).toBe(17.5);
    expect(stepBeats(tl, 16.5, -1)).toBe(16);               // back into the 120 part: half a second
    expect(nextBeat(tl, 20.2)).toBe(20.5);
  });
  it('Shift steps a bar from the beat the cue is on, not from a bar line (a show timeline without a song too)', () => {
    const show: Timeline = { duration: 240, bpm: 120, items: [] };     // (what a show without a song has)
    expect(stepBeats(show, 0, 1)).toBe(0.5);
    expect(stepBeats(show, 0.5, 1, 4)).toBe(2.5);                      // beat 1 to beat 5, not back to beat 4
    expect(stepBeats(show, 2.5, -1, 4)).toBe(0.5);
    expect(stepBeats(show, 1.27, 1)).toBe(2);                          // (off the grid: from the nearest beat)
    const tl = ballet();
    expect(stepBeats(tl, 17.5, 1, 4)).toBe(21.5);                      // a bar in the adagio is 4 s
    expect(stepBeats(tl, 15, 1, 4)).toBe(17.5);                        // across the change: 3 beats at 120, 1 at 60
    expect(stepBeats(undefined, 3, 1, 4)).toBe(3.5);                   // no tempo: half a second
  });
  it('a part that starts between two beats starts the grid there, on the nearest whole beat', () => {
    const tl: Timeline = { duration: 30, bpm: 120, offset: 0, items: [], sections: [{ name: 'A', at: 0 }, { name: 'B', at: 4.2, bpm: 90 }] };
    expect(tempoParts(tl)[1]).toEqual({ at: 4.2, beat: 8, bpm: 90 });
  });
  it('a song without a tempo has none: it snaps to a tenth of a second', () => {
    const tl: Timeline = { duration: 30, items: [], audio: { name: 'rubato.wav', duration: 30 } };
    expect(tempoParts(tl)).toEqual([]); expect(bpmAt(tl, 3)).toBeUndefined();
    expect(snapSong(tl, 3.26)).toBe(3.3);
    expect(nextBeat(tl, 3.26)).toBe(3.26);
  });
  it('a file keeps a part\'s tempo; one that is no tempo goes, the part stays', () => {
    expect(cleanSections([{ name: 'A', at: 0 }, { name: 'B', at: 8, bpm: 72 }, { name: 'C', at: 9, bpm: 'fast' }, { name: 'D', at: 10, bpm: 9999 }]))
      .toEqual([{ name: 'A', at: 0 }, { name: 'B', at: 8, bpm: 72 }, { name: 'C', at: 9 }, { name: 'D', at: 10 }]);
  });
});

describe('fades in counts on a song cue (R33-8)', () => {
  it('its seconds at the tempo where it is placed; the same items when nothing fades in counts', () => {
    const tl = ballet();
    tl.items = [{ id: 'a', at: 2, lane: 'list:l', do: { do: 'goto', list: 'l', cue: 'c', fadeBeats: 8, fade: 4 } },
      { id: 'b', at: 20, lane: 'list:l', do: { do: 'goto', list: 'l', cue: 'c', fadeBeats: 8, fade: 4 } },
      { id: 'c', at: 40, lane: 'list:l', do: { do: 'goto', list: 'l', cue: 'c', fade: 1 } }];
    const p = playedItems(tl);
    expect(p.map((i) => i.do)).toEqual([{ do: 'goto', list: 'l', cue: 'c', fade: 4 }, { do: 'goto', list: 'l', cue: 'c', fade: 8 }, tl.items[2].do]);
    expect(p[2]).toBe(tl.items[2]);
    const plain = { ...tl, items: [tl.items[2]] };
    expect(playedItems(plain)).toBe(plain.items);
  });
});

describe('a typed time (R33-6)', () => {
  it('minutes:seconds, seconds, bar.beat through the tempo changes', () => {
    const tl = ballet();
    expect(parseWhen('1:23.45', tl)).toEqual({ t: 83.45 });
    expect(parseWhen('0:05,5', tl)).toEqual({ t: 5.5 });
    expect(parseWhen('12.25s', tl)).toEqual({ t: 12.25 });
    expect(parseWhen('9.1', tl)).toEqual({ t: 16.5 });     // bar 9: the adagio's first beat
    expect(parseWhen('9.3', tl)).toEqual({ t: 18.5 });
    expect(parseWhen('2', tl)).toEqual({ t: 2.5 });
    expect('why' in parseWhen('1:75', tl)).toBe(true);
    expect('why' in parseWhen('3.7', tl)).toBe(true);
    expect('why' in parseWhen('soon', tl)).toBe(true);
    expect(parseWhen('9.3', { bpm: undefined })).toEqual({ why: expect.stringMatching(/no beat/) });
    expect(clockFine(83.456)).toBe('1:23.46'); expect(clockFine(-2.5)).toBe('-0:02.50');
  });
});

describe('the tap-along offset (R33-5)', () => {
  const clicks = Array.from({ length: 20 }, (_, k) => 1000 + k * 800);
  it('the middle of how late the taps came, to 5 ms; a stray tap doesn\'t count', () => {
    const taps = clicks.slice(2, 14).map((c, k) => c + 240 + (k % 3) * 10);
    taps.push(clicks[15] + 620);
    expect(lagFromTaps(clicks, taps)).toEqual({ ms: 250 });
  });
  it('too few or too uneven taps: said why', () => {
    expect(lagFromTaps(clicks, clicks.slice(0, 3).map((c) => c + 200))).toEqual({ why: 'few' });
    expect(lagFromTaps(clicks, clicks.slice(0, 10).map((c, k) => c + (k % 2 ? -100 : 400)))).toEqual({ why: 'uneven' });
  });
  it('earlier taps (the lights should come earlier) are read too', () => {
    expect(lagFromTaps(clicks, clicks.slice(0, 10).map((c) => c - 60))).toEqual({ ms: -60 });
  });
});

describe('the waveform at the zoom\'s resolution (R33-6)', () => {
  // 4 s at 8 kHz, silent but for a click at 2.010 s
  const rate = 8000, d = new Float32Array(rate * 4);
  for (let i = 0; i < 40; i++) d[Math.round(2.01 * rate) + i] = 0.8;
  const buf = { duration: 4, length: d.length, sampleRate: rate, numberOfChannels: 1, getChannelData: () => d };
  it('the finest level puts the hit within a millisecond; coarser levels pooled, one scale for all', () => {
    const p = new SongPeaks(buf);
    const fine = p.level(1024), at = fine.findIndex((v) => v > 0.5);
    expect(Math.abs(at / 1024 - 2.01)).toBeLessThan(0.002);
    expect(Math.max(...fine)).toBe(1);
    const coarse = p.level(16);
    expect(coarse.length).toBe(64); expect(coarse[32]).toBe(1); expect(coarse[31]).toBe(0);
    expect(p.level(16)).toBe(coarse);                       // (kept)
    expect(p.levelFor(2000)).toBe(1024); expect(p.levelFor(50)).toBe(64); expect(p.levelFor(1)).toBe(16);
  });
  it('only the stretch asked for is drawn, from x 0', () => {
    const p = new SongPeaks(buf), path = wavePathOf(p, 2, 2.1, 1000);
    expect(path.startsWith('M0.5 22')).toBe(true);
    expect((path.match(/L/g) ?? []).length).toBeLessThan(2 * 110);
  });
});

describe('the ruler (R33-7)', () => {
  it('a song without a beat: seconds, written as minutes and seconds', () => {
    const g = secondsGrid(65, 10);
    expect(g.filter((x) => x.label).map((x) => x.text)).toEqual(['0:00', '0:05', '0:10', '0:15', '0:20', '0:25', '0:30', '0:35', '0:40', '0:45', '0:50', '0:55', '1:00', '1:05']);
    expect(gridOfSong({ bpm: undefined }, 65, 10)).toEqual(g);
  });
  it('a song with a tempo change: its bars counted on, the bar line at the change', () => {
    const g = gridOfSong(ballet(), 40, 50);
    expect(g.find((x) => x.bar && x.n === 9)?.t).toBe(16.5);
    expect(g.find((x) => x.bar && x.n === 10)?.t).toBe(20.5);
  });
});
