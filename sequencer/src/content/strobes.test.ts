// A strobe one look lights doesn't go on through the next one in the DJ template.
import { describe, expect, it } from 'vitest';
import { ALL_TEMPLATES } from './ringMatrix';
import { partialOf } from '../model/partial';
import { kindOf, modeOf, typeMap } from '../model/library';

describe('the templates', () => {
  it('no look leaves a strobe flashing from the one before', () => {
    for (const t of ALL_TEMPLATES) {
      const s = t.build(), types = typeMap(s), kind = new Map(s.fixtures.map((f) => [f.id, kindOf(modeOf(types.get(f.typeId), f.mode))]));
      for (const l of s.cueLists) expect([...partialOf(s, l, (id) => kind.get(id) === 'strobe').keys()], `${t.name}: ${l.name}`).toEqual([]);
    }
  });
});
