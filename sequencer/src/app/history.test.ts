// The undo history keeps patches, not whole texts: every step must still come back byte for byte.
// A model with whole copies runs next to it through random edits, undos, redos, quiet changes
// (retop) and folds, and they must agree at every point.
import { describe, expect, it } from 'vitest';
import { History, applyPatch, diffText, hashText } from './history';

// a small deterministic random (the same run every time; the seed is in the failure message)
function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }

function show(r: () => number, cues = 60) {
  return { meta: { name: 'Play' }, fixtures: Array.from({ length: 20 }, (_, i) => ({ id: 'f' + i, name: 'L' + i, address: i * 8 + 1 })),
    cueLists: [{ id: 'Q', cues: Array.from({ length: cues }, (_, c) => ({ id: 'c' + c, name: 'Cue ' + c, fade: Math.round(r() * 10),
      values: Object.fromEntries(Array.from({ length: 20 }, (_, i) => ['f' + i, { intensity: Math.round(r() * 100) / 100, color: { r: r() > 0.5 ? 1 : 0, g: 0.5, b: 0 } }])) })) }] };
}
type S = ReturnType<typeof show>;
function edit(s: S, r: () => number) {
  const q = s.cueLists[0].cues, pick = () => q[Math.floor(r() * q.length)];
  const k = Math.floor(r() * 8);
  if (k === 0 && q.length) pick().fade = Math.round(r() * 100) / 10;
  else if (k === 1 && q.length) pick().name = 'Ü' + Math.floor(r() * 1000) + (r() > 0.5 ? '😀' : '');
  else if (k === 2 && q.length > 2) q.splice(Math.floor(r() * q.length), 1);
  else if (k === 3) q.splice(Math.floor(r() * q.length), 0, { ...JSON.parse(JSON.stringify(q[0] ?? show(r, 1).cueLists[0].cues[0])), id: 'n' + Math.floor(r() * 1e6) });
  else if (k === 4 && q.length > 1) { const a = pick(), b = pick(); a.fade = 1; b.fade = 2; a.values.f3 = { intensity: r(), color: { r: 0, g: 0, b: 1 } }; }
  else if (k === 5) s.fixtures[Math.floor(r() * s.fixtures.length)].name = 'X' + r();
  else if (k === 6 && q.length > 3) q.reverse();
  else for (const c of q) if (r() < 0.2) c.fade += 1;
}

describe('patches', () => {
  it('diff then apply gives the text back, both ways, also for a far-apart change', () => {
    const r = rng(7);
    for (let n = 0; n < 200; n++) {
      const a = show(r), b = JSON.parse(JSON.stringify(a));
      edit(b, r); edit(b, r);
      const A = JSON.stringify(a), B = JSON.stringify(b);
      expect(applyPatch(A, diffText(A, B))).toBe(B);
      expect(applyPatch(B, diffText(B, A))).toBe(A);
    }
    expect(diffText('abc', 'abc')).toEqual([]);
    expect(applyPatch('', diffText('', 'x'))).toBe('x');
  });
  it('two cues far apart changed in a big text: two small stretches, not the whole middle', () => {
    const r = rng(3), a = show(r, 150), b = JSON.parse(JSON.stringify(a));
    b.cueLists[0].cues[2].fade = 99; b.cueLists[0].cues[140].fade = 98;
    const A = JSON.stringify(a), p = diffText(A, JSON.stringify(b));
    expect(p.length).toBe(2);
    expect(p.reduce((n, h) => n + h.old.length, 0)).toBeLessThan(20);
    expect(A.length).toBeGreaterThan(100_000);
  });
  it('the fingerprint tells texts apart', () => {
    expect(hashText('{"a":1}')).not.toBe(hashText('{"a":2}'));
    expect(hashText('x')).toBe(hashText('x'));
  });
});

describe('history against whole copies', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) it(`random run ${seed}: every step is byte-identical`, () => {
    const r = rng(seed);
    let s = show(r);
    const h = new History(1000, 1e9);
    h.reset(JSON.stringify(s));
    // the model: whole texts
    let undo: string[] = [], redo: string[] = [], top = h.top;
    const check = (what: string) => {
      expect(h.top, `${what} seed ${seed}`).toBe(top);
      expect(h.undoDepth).toBe(undo.length); expect(h.redoDepth).toBe(redo.length);
      expect(h.peek()).toBe(undo.at(-1)); expect(h.peek(true)).toBe(redo.at(-1));
    };
    for (let i = 0; i < 400; i++) {
      const k = r();
      if (k < 0.45) {
        edit(s, r);
        const t = JSON.stringify(s);
        h.push(t);
        if (t !== top) { undo.push(top); redo = []; top = t; }
        check('push');
      } else if (k < 0.65 && undo.length) {
        const back = h.move(false)!;
        redo.push(top); top = undo.pop()!;
        expect(back).toBe(top); s = JSON.parse(top); check('undo');
      } else if (k < 0.8 && redo.length) {
        const fwd = h.move(true)!;
        undo.push(top); top = redo.pop()!;
        expect(fwd).toBe(top); s = JSON.parse(top); check('redo');
      } else if (k < 0.87) {
        // the text changed without a step (a quiet save): undo still goes back to what was below
        edit(s, r);
        top = JSON.stringify(s); h.retop(top); check('retop');
      } else if (k < 0.93 && undo.length) {
        // a move then dropped: as if the step was never there
        h.move(false); h.unmove(false);
        undo.pop(); check('unmove');
      } else if (undo.length > 2) {
        h.foldTo(undo.length - 1);
        undo.splice(undo.length - 1, 1); check('fold');
      }
    }
    // and all the way back, then all the way forward
    while (undo.length) { redo.push(top); top = undo.pop()!; expect(h.move(false)).toBe(top); }
    while (redo.length) { undo.push(top); top = redo.pop()!; expect(h.move(true)).toBe(top); }
    check('end');
  });

  it('kept steps come back over a "reload"; old whole-text steps too', () => {
    const r = rng(11), s = show(r), h = new History(1000, 1e9);
    h.reset(JSON.stringify(s));
    const texts = [h.top];
    for (let i = 0; i < 30; i++) { edit(s, r); h.push(JSON.stringify(s)); if (h.top !== texts.at(-1)) texts.push(h.top); }
    const kept = JSON.parse(JSON.stringify(h.kept(1e9, 300)));
    const h2 = new History(1000, 1e9);
    h2.top = h.top; h2.restore(kept);
    for (let i = texts.length - 2; i >= 0; i--) expect(h2.move(false)).toBe(texts[i]);
    // (from before patches: whole texts, oldest first)
    const h3 = new History(1000, 1e9);
    h3.top = texts.at(-1)!; h3.restore(texts.slice(0, -1));
    for (let i = texts.length - 2; i >= 0; i--) expect(h3.move(false)).toBe(texts[i]);
    // (a broken one: none of them)
    const h4 = new History(1000, 1e9);
    h4.top = 'x'; h4.restore([[{ at: -1, cut: 0, old: '' }]] as never);
    expect(h4.undoDepth).toBe(0);
  });

  it('depth and memory caps drop the oldest', () => {
    const h = new History(10, 1e9);
    h.reset('0');
    for (let i = 1; i <= 25; i++) h.push(String(i));
    expect(h.undoDepth).toBe(10);
    for (let i = 24; i >= 15; i--) expect(h.move(false)).toBe(String(i));
    expect(h.move(false)).toBeUndefined();
    const m = new History(1000, 2000);
    m.reset('');
    for (let i = 0; i < 40; i++) m.push(String.fromCharCode(65 + (i % 26)).repeat(200));
    expect(m.bytes).toBeLessThanOrEqual(2000 + 300);
    expect(m.undoDepth).toBeGreaterThanOrEqual(5);
  });
});

// R61-F1: what a step was, where its maker said so: it goes with the step to the redo side and back,
// is dropped with it, and two steps folded into one keep both
describe('History: a step\'s note', () => {
  it('travels with its step', () => {
    const h = new History(10, 1e6);
    h.reset('a');
    h.push('ab', 'first');
    h.push('abc');
    h.note('tempo 200 BPM from a guest\'s iPhone');
    h.note('tempo 200 BPM from a guest\'s iPhone');
    expect(h.peekNote()).toBe('tempo 200 BPM from a guest\'s iPhone');
    expect(h.move()).toBe('ab');
    expect(h.moved).toBe('tempo 200 BPM from a guest\'s iPhone');
    expect(h.peekNote(true)).toBe('tempo 200 BPM from a guest\'s iPhone');
    h.move(true);
    expect(h.peekNote()).toBe('tempo 200 BPM from a guest\'s iPhone');
    h.foldTo(1);
    expect(h.peekNote()).toBe('first, tempo 200 BPM from a guest\'s iPhone');
    h.push('abcd');
    expect(h.peekNote()).toBe('');
    // (a step that was no step: dropped with its note, the one below it next)
    h.move(); h.unmove();
    expect(h.undoDepth).toBe(1);
    expect(h.peekNote()).toBe('first, tempo 200 BPM from a guest\'s iPhone');
    expect(h.peekNote(true)).toBe('');
  });
});
