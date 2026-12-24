import { describe, expect, it } from 'vitest';
import { colourName, ColourName, colourSaid, coloursSaid, colourWords, colourMix } from './colourName';

const hex = (h: string) => { const n = parseInt(h.slice(1), 16); return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 }; };

describe('colour names', () => {
  it('every swatch is called by its own name', () => {
    for (const [name, h] of [['red', '#ff0000'], ['orange', '#ff7300'], ['amber', '#ffa61a'], ['yellow', '#ffe600'], ['green', '#00ff00'],
      ['cyan', '#00ffff'], ['blue', '#0000ff'], ['deep blue', '#1a0099'], ['purple', '#9900ff'], ['magenta', '#ff00ff'],
      ['pink', '#ff4d99'], ['warm white', '#ffbf73'], ['white', '#ffffff'], ['cool white', '#d6e6ff']]) expect(colourName(hex(h))).toBe(name);
  });
  it('near a swatch is that swatch; washed out towards white is pale', () => {
    expect(colourName(hex('#f01010'))).toBe('red');
    expect(colourName(hex('#2000a0'))).toBe('deep blue');
    expect(colourName({ r: 0.6, g: 0.6, b: 1 })).toBe('pale blue');
    expect(colourName({ r: 1, g: 0.55, b: 0.55 })).toBe('pale red');
  });
  it('brightness is the intensity: a dim colour keeps its name, nearly black says dark, none says black', () => {
    expect(colourName({ r: 0.5, g: 0, b: 0 })).toBe('red');
    expect(colourName({ r: 0.1, g: 0, b: 0 })).toBe('dark red');
    expect(colourName({ r: 0, g: 0, b: 0 })).toBe('black');
    expect(colourName(undefined)).toBe('');
  });
  it('with a capital, with the numbers, several at once', () => {
    expect(ColourName(hex('#ffa61a'))).toBe('Amber');
    expect(colourSaid({ r: 1, g: 0.65, b: 0.1 })).toBe('Amber (red 100 %, green 65 %, blue 10 %)');
    expect(colourSaid(undefined)).toBe('none');
    expect(coloursSaid([hex('#0000ff'), hex('#0000ff')])).toBe('blue');
    expect(coloursSaid([hex('#0000ff'), hex('#ff0000')])).toBe('blue and red');
    expect(coloursSaid([hex('#0000ff'), hex('#ff0000'), hex('#00ff00'), hex('#ffffff')])).toBe('blue, red and 2 more');
    expect(coloursSaid([])).toBe('');
  });
});

describe('a colour as a cue keeps it', () => {
  const presets = [{ id: 'a', name: 'Amber', values: { color: hex('#ffa61a') } }, { id: 'n', name: 'Night', values: { color: hex('#1a0099') } }, { id: 'x', name: 'Odd', values: {} }];
  it('a colour, a preset that says it, a preset that doesn\'t, nothing', () => {
    expect(colourWords(hex('#0000ff'), presets)).toBe('blue');
    expect(colourWords({ preset: 'a' }, presets)).toBe('amber');
    expect(colourWords({ preset: 'n' }, presets)).toBe('Night (deep blue)');
    expect(colourWords({ preset: 'x' }, presets)).toBe('Odd');
    expect(colourWords({ preset: 'gone' }, presets)).toBe('a colour preset');
    expect(colourWords(undefined, presets)).toBe('');
  });
});

describe('a look\'s colours', () => {
  it('one colour, mostly one, a mix, none', () => {
    const b = hex('#1a0099'), a = hex('#ffa61a'), r = hex('#ff0000');
    expect(colourMix([b, b])).toBe('deep blue');
    expect(colourMix([a, a, a, b])).toBe('mostly amber');
    expect(colourMix([a, b, r])).toBe('amber, deep blue and red');
    expect(colourMix([undefined, { r: 0, g: 0, b: 0 }])).toBe('');
  });
});
