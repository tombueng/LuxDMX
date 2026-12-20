import { describe, expect, it } from 'vitest';
import { keepLooks } from './busking';

describe('the staff page with only the looks ticked', () => {
  it('keeps those, keys 1.. again, headings only over looks', () => {
    const p = { id: 'p', name: 'Looks', widgets: [
      { id: 'h1', type: 'label', label: 'Starters' },
      { id: 'a', type: 'cue', list: 'L', cue: 'warm', key: '1' }, { id: 'b', type: 'cue', list: 'L', cue: 'party', key: '2' },
      { id: 'h2', type: 'label', label: 'Sunday' },
      { id: 'c', type: 'cue', list: 'S', cue: 'welcome' }, { id: 'd', type: 'cue', list: 'S', cue: 'sermon' },
    ] } as any;
    const out = keepLooks(p, new Set(['welcome', 'sermon']));
    expect(out.widgets.map((w: any) => [w.id, w.key])).toEqual([['h2', undefined], ['c', '1'], ['d', '2']]);
  });
});
