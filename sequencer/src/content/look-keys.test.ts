// Keys for 40 looks (R49-8): 1 to 0, Shift with them, then ` held with them, and with Shift too
import { describe, expect, it } from 'vitest';
import { LOOK_KEYS } from './busking';
import { keyOf } from '../app/pageFor';

describe('look keys', () => {
  it('forty keys, each once, by the key\'s place', () => {
    expect(LOOK_KEYS).toHaveLength(40);
    expect(new Set(LOOK_KEYS).size).toBe(40);
    expect(LOOK_KEYS.slice(0, 2)).toEqual(['1', '2']);
    expect(LOOK_KEYS[10]).toBe('⇧1'); expect(LOOK_KEYS[20]).toBe('`1'); expect(LOOK_KEYS[39]).toBe('`⇧0');
    expect(keyOf('`⇧3')({ id: 'x', type: 'cue', list: 'L', cue: 'c', key: '`⇧3' } as never)).toBe(true);
  });
});
