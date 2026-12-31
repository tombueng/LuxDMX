// Move in black is off by default: a show saved before it plays byte for byte as it did (R22-6).
// test/fixtures/shows/theatre-r23.luxdmx.json is the Theatre template as it was saved in round 23,
// before move in black existed. Its play is run through GO by GO, Back, a jump, a GO in the middle
// of a fade, with every DMX frame every 50 ms hashed. GOLDEN is that hash worked out with the code
// from before move in black (commit bb9e4f0). The same run with markMoves: false gives it too.
// (R39-1 moved it once: the cues' effects count from the cue's start now, not from the first frame
// after it. With the effects taken out the hash is the same as before that change.)
// (LUXDMX_GOLDEN=1 writes the show file when it's missing and prints the hash)
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Engine } from './engine';
import type { Show } from '../model/types';

const FILE = resolve(__dirname, '../../test/fixtures/shows/theatre-r23.luxdmx.json');
const GOLDEN = 'd5179042';

async function oldShow(): Promise<Show> {
  if (!existsSync(FILE) && process.env.LUXDMX_GOLDEN) {
    const { TEMPLATES } = await import('../content/templates');
    const s = TEMPLATES.find((t) => t.name === 'Theatre')!.build();
    mkdirSync(dirname(FILE), { recursive: true });
    writeFileSync(FILE, JSON.stringify(s));
  }
  const s = JSON.parse(readFileSync(FILE, 'utf8')) as Show;
  // (recorded with no strobe limit, which a show without the setting had then: kept so, R45-2)
  s.settings.strobeMax ??= 1;
  return s;
}

// FNV-1a over every universe's frame, in order
function run(show: Show): { hash: string; frames: number } {
  let t = 0, h = 0x811c9dc5, frames = 0;
  const e = new Engine(() => show, () => t);
  const play = show.cueLists.find((l) => l.play) ?? show.cueLists[0];
  const step = (secs: number) => {
    for (let k = 0; k < secs * 20; k++) {
      t = Math.round((t + 0.05) * 1000) / 1000;
      const f = e.tick().frames;
      for (const u of [...f.keys()].sort((a, b) => a - b)) {
        h ^= u; h = Math.imul(h, 0x01000193) >>> 0;
        for (const b of f.get(u)!) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
      }
      frames++;
    }
  };
  step(0.5);
  // the whole play, GO by GO, each cue to the end of its fade and a bit
  for (let i = 0; i < play.cues.length; i++) {
    e.go(play.id);
    const c = play.cues[i];
    step(Math.min(12, (c.delay ?? 0) + Math.max(c.fade, c.fadeOut ?? 0, ...Object.values(c.times ?? {}).map(Number)) + 1.5));
  }
  // a jump back, Back, GO in the middle of fades, a jump at 0
  e.jumpTo(play.id, 3); step(3);
  e.back(play.id); step(4);
  e.go(play.id); step(0.4); e.go(play.id); step(0.4); e.go(play.id); step(6);
  e.jumpTo(play.id, Math.min(8, play.cues.length - 1), 0); step(3);
  return { hash: h.toString(16), frames };
}

// (three runs of the whole play, one each: in one test they took 20 s of the 30 a test gets on a
// loaded machine and went past it once, R56-F1. Each is a test of its own with room to spare.)
describe('a show from before move in black', () => {
  it('plays byte for byte as it did (markMoves unset)', async () => {
    const show = await oldShow();
    const a = run(show);
    if (process.env.LUXDMX_GOLDEN) console.log('golden hash', a.hash, a.frames, 'frames');
    expect(a.frames).toBeGreaterThan(1000);
    expect(show.cueLists.some((l) => 'markMoves' in l)).toBe(false);
    expect(a.hash).toBe(GOLDEN);
  }, 90000);
  it('the same with markMoves set to false', async () => {
    const off = await oldShow();
    for (const l of off.cueLists) l.markMoves = false;
    expect(run(off).hash).toBe(GOLDEN);
  }, 90000);
  // (and the run does reach what move in black changes: switched on, the frames differ)
  it('switched on, the frames differ', async () => {
    const on = await oldShow();
    on.cueLists[0].markMoves = true;
    expect(run(on).hash).not.toBe(GOLDEN);
  }, 90000);
});
