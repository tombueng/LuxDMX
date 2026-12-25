// Fixture types as a file of their own (R34-8): one or several of My fixtures, for a colleague ("here's
// my Stairville type, 7 ch mode") or another browser. `<name>.luxdmx-types.json`:
//   { "format": "luxdmx-types", "version": 1, "types": [ FixtureType, ... ] }
// The types are the same objects a show's `fixtureTypes` holds (FORMAT.md). Read back, each one is
// mended as every type from outside is (model/mend.ts): what can't be used is left out, said.
import type { FixtureType } from '../model/types';
import { mendFixtureType } from '../model/mend';

export const TYPES_FORMAT = 'luxdmx-types';
export function typesFileText(types: FixtureType[]): string {
  return JSON.stringify({ format: TYPES_FORMAT, version: 1, types }, null, 2);
}
export const isTypesFile = (j: unknown): boolean => !!j && typeof j === 'object' && (j as { format?: unknown }).format === TYPES_FORMAT;
// The types in such a file, mended; `notes`: what was put right or left out. Throws, saying why, for
// anything else (a newer version of the file is read as far as it goes).
export function readTypesFile(text: string, notes: string[] = []): FixtureType[] {
  let j: { format?: unknown; types?: unknown };
  try { j = JSON.parse(text); } catch { throw new Error("it isn't readable JSON"); }
  if (!isTypesFile(j)) throw new Error("it isn't a LuxDMX fixture types file");
  if (!Array.isArray(j.types)) throw new Error('it has no list of types');
  const out: FixtureType[] = [], seen = new Set<string>();
  let lost = 0;
  for (const x of j.types.slice(0, 2000)) {
    const t = mendFixtureType(x, notes);
    if (!t || seen.has(t.id) || t.source === 'generic') { lost++; continue; }
    seen.add(t.id); out.push(t);
  }
  if (lost) notes.push(`${lost} of its types couldn't be used, left out`);
  return out;
}
