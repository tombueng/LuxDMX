// "Import a fixture file": GDTF (.gdtf), QLC+ (.qxf) or an Open Fixture Library JSON (.json),
// whatever the user downloaded from a manufacturer or made in another tool.
import type { FixtureType } from '../model/types';
import { mendFixtureType } from '../model/mend';
import { fromGdtf } from './gdtf';
import { fromQxf } from './qxf';
import { fromOfl } from './ofl';
import { FILE_LIMITS, tooBig } from '../store/zipLimits';

// A converter's result, mended as every fixture type from outside is (model/mend.ts
// mendFixtureType: safe defaults, sizes, at least one mode with channels). A converter that trips
// over the file says it in words, never as a JavaScript error (R34-12); `notes`: what was put right.
export function readFixture(make: () => FixtureType, file: string, kind: string, notes?: string[]): FixtureType {
  let raw: FixtureType;
  try { raw = make(); } catch (e) { throw new Error(`${file}: ${said(e, kind)}`); }
  const n: string[] = [];
  const t = mendFixtureType(raw, n);
  if (!t) throw new Error(`${file}: ${n.join('; ') || `no light in this ${kind} file can be used`}`);
  notes?.push(...n);
  return t;
}
// (our own errors say what's wrong already; the engine's own (a TypeError from a field that isn't
// where it should be) don't mean anything to anybody)
function said(e: unknown, kind: string): string {
  const raw = e instanceof TypeError || e instanceof RangeError || e instanceof ReferenceError || e instanceof SyntaxError || !(e instanceof Error);
  return raw ? `this ${kind} file has something in it that isn't where a fixture file has it (damaged, or written by a tool that does it its own way), so it can't be read` : e.message;
}

// An Open Fixture Library file that only points at another light ("redirectTo": a rebrand, or the
// light renamed): its key ("stage-right/stage-wash-7x10w-led-moving-head"), for the library to load
export class FixtureRedirect extends Error {
  constructor(readonly to: string, readonly name: string, readonly reason?: string) {
    super(`this file only points to another light in the Open Fixture Library (${to}), it has no channels of its own`);
  }
}

export async function importFixtureFile(file: File, notes?: string[]): Promise<FixtureType> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.gdtf')) {
    if (file.size > FILE_LIMITS.gdtf) throw new Error(`${file.name}: ${tooBig(file.size, FILE_LIMITS.gdtf, 'a GDTF file')}`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    return readFixture(() => fromGdtf(bytes, file.name), file.name, 'GDTF', notes);
  }
  if (file.size > FILE_LIMITS.fixture) throw new Error(`${file.name}: ${tooBig(file.size, FILE_LIMITS.fixture, 'a fixture file')}`);
  const text = await file.text();
  if (name.endsWith('.qxf') || text.trimStart().startsWith('<')) return readFixture(() => fromQxf(text, file.name), file.name, 'QLC+', notes);
  let j: { name?: string; modes?: unknown };
  try { j = JSON.parse(text); } catch { throw new Error('not a fixture file (GDTF, QLC+ .qxf or Open Fixture Library .json)'); }
  // (an Open Fixture Library redirect: the light under another name, it says which one it is, R44-6)
  const to = (j as { redirectTo?: unknown } | null)?.redirectTo;
  if (typeof to === 'string' && to.includes('/')) throw new FixtureRedirect(to, typeof j.name === 'string' ? j.name : file.name, (j as { reason?: string }).reason);
  if (!j || typeof j !== 'object' || typeof j.name !== 'string' || !Array.isArray(j.modes)) throw new Error('this JSON is not an Open Fixture Library fixture');
  const key = `user/${file.name.replace(/\.json$/i, '')}`;
  return readFixture(() => ({ ...fromOfl(key, j, 'Imported'), source: 'user', ref: file.name }), file.name, 'Open Fixture Library', notes);
}
