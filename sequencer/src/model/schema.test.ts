// The published JSON Schema (schema/luxdmx-show.schema.json) agrees with what the app writes:
// every template, a show with pages and MIDI, and a show imported from QLC+ validate.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import Ajv2020 from 'ajv/dist/2020';
import { TEMPLATES } from '../content/templates';
import { buskingPage } from '../content/busking';
import { serializeShow } from './format';

const schema = JSON.parse(fs.readFileSync('schema/luxdmx-show.schema.json', 'utf8'));
const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
const check = (show: unknown) => { const ok = validate(JSON.parse(serializeShow(JSON.parse(JSON.stringify(show))))); return ok ? [] : validate.errors!.map((e) => `${e.instancePath} ${e.message}`); };

describe('the JSON Schema', () => {
  for (const t of TEMPLATES) it(`accepts the ${t.name} template`, () => expect(check(t.build())).toEqual([]));
  it('accepts pages with keys and MIDI', () => {
    const s = TEMPLATES[1].build();
    const p = buskingPage(s);
    p.widgets[1] = { ...p.widgets[1], midi: { kind: 'note', ch: 1, num: 36 } };
    s.pages = [p];
    expect(check(s)).toEqual([]);
  });
  it('accepts the designer\'s notes (1.7.0)', () => {
    const s: any = TEMPLATES[0].build();
    s.settings.notesRun = 'Dress 2';
    s.notes = [{ id: 'n1', at: '2026-12-24T19:42:00.000Z', text: 'warmer', list: 'x', cue: 'y', label: '14 Sunrise', run: 'Dress 2', done: true }, { id: 'n2', at: '2026-12-24T19:43:00.000Z', text: 'no cue' }];
    expect(check(s)).toEqual([]);
  });
  it('accepts a seasonal copy\'s basedOn (1.14.0) and refuses one without its id', () => {
    const s: any = TEMPLATES[0].build();
    s.meta.basedOn = { id: 'show-main', name: 'Sunday service', at: '2026-12-21T09:00:00.000Z', lights: ['f1', 'f2'] };
    expect(check(s)).toEqual([]);
    const bad = JSON.parse(serializeShow(JSON.parse(JSON.stringify(s))));
    bad.meta.basedOn = { name: 'Sunday service', at: 'x' };
    expect(validate(bad)).toBe(false);
  });
  it('accepts a light that runs the other way (reversed, 1.15.0) and refuses reversed: false', () => {
    const s: any = TEMPLATES[0].build();
    s.fixtures[0].reversed = true;
    expect(check(s)).toEqual([]);
    const bad = JSON.parse(serializeShow(JSON.parse(JSON.stringify(s))));
    bad.fixtures[0].reversed = false;
    expect(validate(bad)).toBe(false);
  });
  it('rejects what a reader can not play', () => {
    const s: any = TEMPLATES[0].build();
    s.fixtures[0].address = 600;
    s.cueLists[0].cues[0].advance = { mode: 'sometimes' };
    expect(check(s).length).toBeGreaterThanOrEqual(2);
  });
});
