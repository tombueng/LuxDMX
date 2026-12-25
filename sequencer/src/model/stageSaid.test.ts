import { describe, expect, it } from 'vitest';
import { stageSaid } from './stageSaid';

const fx = (id: string, name: string, num?: number) => ({ id, name, typeId: 'gen-rgb', mode: '', universe: 0, address: 1, x: 0, y: 0, ...(num ? { num } : {}) }) as any;
const amber = { r: 1, g: 0.65, b: 0.1 }, blue = { r: 0, g: 0.1, b: 1 };

describe('what\'s on stage, in words (R36-7)', () => {
  const lights = [fx('a', 'Front 1', 1), fx('b', 'Front 2', 2), fx('c', 'Front 3', 3), fx('d', 'Back 1', 4), fx('e', 'Back 2', 5), fx('s', 'Special', 9), fx('t', 'Practical', 10)];
  const groups = [{ id: 'g1', name: 'Front', fixtures: ['a', 'b', 'c'] }, { id: 'g2', name: 'Back', fixtures: ['d', 'e'] }, { id: 'g3', name: 'All RGB', fixtures: ['a', 'b', 'c', 'd', 'e', 's', 't'], auto: true }] as any;
  it('by group, levels in tens, colours by name, then the rest', () => {
    const drawn = { a: { intensity: 0.71, color: amber }, b: { intensity: 0.69, color: amber }, c: { intensity: 0.7, color: amber }, d: { intensity: 0.3, color: blue }, s: { intensity: 1, color: blue } } as any;
    expect(stageSaid(lights, groups, drawn)).toEqual({
      head: '5 of 7 lights on, amber and deep blue',
      lines: ['Front: all 3 on, at about 70 %, amber', 'Back: 1 of 2 on, at about 30 %, deep blue', 'All RGB: 1 of 2 on, at full, deep blue'],
    });
  });
  it('lights in no group by number and name; what\'s off; effects; blackout; dark', () => {
    const drawn = { a: { intensity: 0.2, color: amber }, b: { intensity: 0.9, color: amber }, s: { intensity: 0.5 } } as any;
    const r = stageSaid(lights, groups.slice(0, 2), drawn, { effects: ['Flicker'] });
    expect(r.lines).toEqual(['Front: 2 of 3 on, 20 % to 90 %, amber', 'Also on: 9 Special at about 50 %', 'Off: Back, 1 other light', 'Effects running: Flicker']);
    expect(stageSaid(lights, [], {} as any).head).toBe('The stage is dark');
    expect(stageSaid(lights, groups, drawn, { blackout: true }).head).toBe('Blackout: the stage is dark (without it: 3 of 7 lights on, amber)');
    expect(stageSaid([], [], {}).head).toBe('No lights in the show yet');
    const many = Array.from({ length: 12 }, (_, i) => fx(`m${i}`, `M${i}`));
    expect(stageSaid(many, [], Object.fromEntries(many.map((f) => [f.id, { intensity: 1 }])), { max: 2 }).lines).toEqual(['On: M0 at full; M1 at full; and 10 more']);
  });
});
