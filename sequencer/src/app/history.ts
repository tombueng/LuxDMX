// Undo history: the show's text at each step, kept as small patches between neighbouring steps
// instead of a whole copy each (R30-10). One step is "the text that was there" for the stretch that
// changed: the part before and the part after are the same in both, so only the middle is kept.
// A cue's fade changed in a 500 KB play is a few bytes, not 500 KB; a renumbered list is that list.
//
// `top` is the show's text as it is now (the app's lastSnap). Every undo patch turns the text above
// it into the one below: undos[n-1] turns `top` into the step before, undos[n-2] turns that into
// the one before it, and so on. Redo patches go the other way, from `top` up. A step is always
// brought back by applying one patch to the text it was made from, so it's byte for byte the text
// that was there (the randomized round trip in history.test.ts checks that).
//
// The text changing without a step (a lock saved quietly, a show settled as it opens) moves `top`
// with retop(): the step below is made again against the new text, so undo still lands on exactly
// the text it was before.

// One changed stretch: in the text it applies to, `cut` characters from `at` are replaced by `old`
export interface Hunk { at: number; cut: number; old: string }
// A step: its stretches, in order, none overlapping (positions in the text the patch applies to)
export type Patch = Hunk[];

// (a patch's cost: its text, and a little for each object)
const cost = (p: Patch) => p.reduce((n, h) => n + h.old.length + 32, 16);

// how many characters `a` and `b` have in common from `i` and `j` on (or back from them, `back`)
function same(a: string, i: number, b: string, j: number, n: number, back = false): number {
  let k = 0;
  // (in blocks first: comparing slices runs in native code, the 500 KB start of a big play is quick)
  for (let B = 4096; B >= 1; B >>= 4) {
    if (back) while (k + B <= n && a.slice(i - k - B, i - k) === b.slice(j - k - B, j - k)) k += B;
    else while (k + B <= n && a.slice(i + k, i + k + B) === b.slice(j + k, j + k + B)) k += B;
  }
  return k;
}

// The patch that turns `from` into `to`. First the common start and end; when what's left is big
// (two cues far apart changed in one step, a light deleted with the cues that used it), the middle
// is split at each object with an id (a cue, a light, a preset...) and only the ones that differ are
// kept, each trimmed to the characters that differ.
const SPLIT = '{"id":"';
export function diffText(from: string, to: string): Patch {
  const n = Math.min(from.length, to.length);
  const a = same(from, 0, to, 0, n), b = same(from, from.length, to, to.length, n - a, true);
  const f = from.slice(a, from.length - b), t = to.slice(a, to.length - b);
  if (!f && !t) return [];
  if (f.length < 4096 || t.length < 4096) return [{ at: a, cut: f.length, old: t }];
  const fa = f.split(SPLIT), ta = t.split(SPLIT);
  for (let i = 1; i < fa.length; i++) fa[i] = SPLIT + fa[i];
  for (let i = 1; i < ta.length; i++) ta[i] = SPLIT + ta[i];
  const pairs = matches(fa, ta, 400);
  if (!pairs) return [{ at: a, cut: f.length, old: t }];
  // (where each piece starts in its text)
  const fo = [0], to_ = [0];
  for (const x of fa) fo.push(fo[fo.length - 1] + x.length);
  for (const x of ta) to_.push(to_[to_.length - 1] + x.length);
  const out: Patch = [];
  let pi = 0, pj = 0;
  const gap = (i: number, j: number) => {
    if (i === pi && j === pj) return;
    const s0 = fo[pi], s1 = fo[i], d0 = to_[pj], d1 = to_[j];
    // (the pieces that differ, trimmed to what differs in them)
    const m = Math.min(s1 - s0, d1 - d0), x = same(f, s0, t, d0, m), y = same(f, s1, t, d1, m - x, true);
    if (s1 - s0 - x - y > 0 || d1 - d0 - x - y > 0) out.push({ at: a + s0 + x, cut: s1 - s0 - x - y, old: t.slice(d0 + x, d1 - y) });
  };
  for (const [i, j] of pairs) { gap(i, j); pi = i + 1; pj = j + 1; }
  gap(fa.length, ta.length);
  return out;
}
// Which pieces of `a` and `b` stay (index pairs, in order), by Myers' diff; null when more than
// `limit` pieces differ (then one stretch is simpler)
function matches(a: string[], b: string[], limit: number): [number, number][] | null {
  const n = a.length, m = b.length, off = limit + 1;
  const v = new Int32Array(2 * limit + 3), trace: Int32Array[] = [];
  for (let d = 0; d <= limit; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[k - 1 + off] < v[k + 1 + off]) ? v[k + 1 + off] : v[k - 1 + off] + 1, y = x - k;
      while (x < n && y < m && a[x] === b[y]) { x++; y++; }
      v[k + off] = x;
      if (x >= n && y >= m) {
        // (back from the end: the diagonal runs are the pieces that stay)
        const keep: [number, number][] = [];
        let cx = n, cy = m;
        for (let e = d; e > 0; e--) {
          const w = trace[e], ck = cx - cy;
          const pk = ck === -e || (ck !== e && w[ck - 1 + off] < w[ck + 1 + off]) ? ck + 1 : ck - 1;
          const px = w[pk + off], py = px - pk;
          const sx = pk === ck + 1 ? px : px + 1, sy = pk === ck + 1 ? py + 1 : py;
          while (cx > sx && cy > sy) keep.push([--cx, --cy]);
          cx = px; cy = py;
        }
        while (cx > 0 && cy > 0) keep.push([--cx, --cy]);
        return keep.reverse();
      }
    }
  }
  return null;
}
export function applyPatch(text: string, p: Patch): string {
  if (p.length === 1) return text.slice(0, p[0].at) + p[0].old + text.slice(p[0].at + p[0].cut);
  const parts: string[] = [];
  let i = 0;
  for (const h of p) { parts.push(text.slice(i, h.at), h.old); i = h.at + h.cut; }
  parts.push(text.slice(i));
  return parts.join('');
}

// What survives a reload of this tab (sessionStorage), see save()/load()
export interface KeptUndo { id: string; top: number; hash?: string; meta?: string; v?: 2; steps: Patch[] | string[]; fv?: string }

// A short fingerprint of the text the kept steps go back from (a show changed since in another tab
// mustn't get them: they'd patch the wrong text)
export function hashText(s: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193); h2 = Math.imul(h2 ^ c, 0x5bd1e995) ^ (h2 >>> 13); }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + ':' + s.length;
}

export class History {
  top = '';
  private undos: Patch[] = [];
  private redos: Patch[] = [];
  // What each step was, where the thing that made it said so (R61-F1: a guest's tempo kept into a
  // step, the phone rules): side by side with the steps, '' for none. Undo says it when the
  // difference between the two texts alone doesn't (model/diff.ts: "a change"). Not kept over a reload.
  private notes: string[] = [];
  private redoNotes: string[] = [];
  /** the note of the step the last move() went over ('' none) */
  moved = '';
  private undoBytes = 0;
  constructor(readonly depth: number, readonly cap: number) {}

  get undoDepth() { return this.undos.length; }
  get redoDepth() { return this.redos.length; }
  // what the undo steps cost in memory (their text)
  get bytes() { return this.undoBytes; }

  // Start afresh from this text (another show, a demo set up)
  reset(top: string) { this.top = top; this.undos = []; this.redos = []; this.notes = []; this.redoNotes = []; this.undoBytes = 0; }
  /** what the newest undo step did, added to its note (a guest's tempo kept into it, say) */
  note(what: string) {
    const i = this.undos.length - 1;
    if (i < 0 || !what) return;
    const had = this.notes[i] ?? '';
    if (!had.split(', ').includes(what)) this.notes[i] = had ? `${had}, ${what}` : what;
  }
  /** the note of the step one undo (or redo) would go over */
  peekNote(redo = false) { return (redo ? this.redoNotes : this.notes).at(-1) ?? ''; }

  // A change: `next` is the show now, the text before it becomes an undo step. Redo is gone.
  push(next: string, note = '') {
    if (next === this.top) return;
    const p = diffText(next, this.top);
    this.undos.push(p); this.notes.push(note); this.undoBytes += cost(p);
    this.redos = []; this.redoNotes = [];
    this.top = next;
    this.trim();
  }
  // (the oldest go first: past the depth, or past the memory cap; a few always stay)
  private trim() {
    let drop = 0;
    while (this.undos.length - drop > this.depth || (this.undoBytes > this.cap && this.undos.length - drop > 5)) this.undoBytes -= cost(this.undos[drop++]);
    if (drop) { this.undos.splice(0, drop); this.notes.splice(0, drop); }
  }

  // The text changed without a step (`top` is wrong now): the steps next to it are made again
  // against the new text, so they still bring back the text they did
  retop(next: string) {
    if (next === this.top) return;
    const was = this.top;
    for (const st of [this.undos, this.redos]) {
      const p = st.pop();
      if (!p) continue;
      const q = diffText(next, applyPatch(was, p));
      if (st === this.undos) this.undoBytes += cost(q) - cost(p);
      st.push(q);
    }
    this.top = next;
  }

  // Every text it can bring back, undo side then redo side (what they name is still in use: a song
  // file isn't freed while an Undo would bring it back, R33-10)
  *texts(): Generator<string> {
    for (const st of [this.undos, this.redos]) { let t = this.top; for (let i = st.length - 1; i >= 0; i--) { t = applyPatch(t, st[i]); yield t; } }
  }
  // The text one step back (or forward), without going there
  peek(redo = false): string | undefined {
    const p = (redo ? this.redos : this.undos).at(-1);
    return p ? applyPatch(this.top, p) : undefined;
  }
  // One step back (or forward): `top` is that step's text now, and the way back is on the other side
  move(redo = false): string | undefined {
    const from = redo ? this.redos : this.undos, to = redo ? this.undos : this.redos;
    const p = from.pop();
    if (!p) return undefined;
    const nf = redo ? this.redoNotes : this.notes, nt = redo ? this.notes : this.redoNotes;
    this.moved = nf.pop() ?? '';
    nt.push(this.moved);
    if (!redo) this.undoBytes -= cost(p);
    const prev = applyPatch(this.top, p), q = diffText(prev, this.top);
    to.push(q);
    if (redo) this.undoBytes += cost(q);
    this.top = prev;
    if (redo) this.trim();
    return prev;
  }
  // That move taken back, and its step dropped (a step that turned out to be no step): `top` is
  // what it was, and the next step on that side goes from there
  unmove(redo = false) {
    const from = redo ? this.redos : this.undos, to = redo ? this.undos : this.redos;
    const q = to.pop();
    if (!q) return;
    (redo ? this.notes : this.redoNotes).pop();
    if (redo) this.undoBytes -= cost(q);
    const back = applyPatch(this.top, q), r = from.pop();
    if (r) {
      const further = diffText(back, applyPatch(this.top, r));
      if (!redo) this.undoBytes += cost(further) - cost(r);
      from.push(further);
    }
    this.top = back;
  }
  // The top two undo steps made one (a take's presses: undo goes back past all of them at once)
  foldTo(depth: number) {
    while (this.undos.length > Math.max(depth, 1)) {
      const a = this.undos.pop()!, b = this.undos.pop()!;
      const na = this.notes.pop() ?? '', nb = this.notes.pop() ?? '';
      const p = diffText(this.top, applyPatch(applyPatch(this.top, a), b));
      this.undoBytes += cost(p) - cost(a) - cost(b);
      this.undos.push(p); this.notes.push(nb); this.note(na);
    }
  }

  // The newest steps to keep over a reload: as many as fit in `budget` characters, at most `max`
  kept(budget: number, max: number): Patch[] {
    const out: Patch[] = [];
    let bytes = 0;
    for (let i = this.undos.length - 1; i >= 0 && out.length < max; i--) { bytes += cost(this.undos[i]); if (bytes > budget) break; out.push(this.undos[i]); }
    return out.reverse();
  }
  // Steps kept over a reload, back again (newest last). Whole texts from before patches: each made
  // into a patch against the one after it.
  restore(steps: Patch[] | string[]) {
    this.undos = []; this.redos = []; this.notes = []; this.redoNotes = []; this.undoBytes = 0;
    if (typeof steps[0] === 'string') {
      const t = steps as string[];
      for (let i = 0; i < t.length; i++) { const p = diffText(i + 1 < t.length ? t[i + 1] : this.top, t[i]); this.undos.push(p); this.undoBytes += cost(p); }
    } else {
      // (one that isn't a patch breaks the chain below it: none of them, then)
      const ok = (steps as Patch[]).every((p) => Array.isArray(p) && p.every((h) => h && Number.isInteger(h.at) && Number.isInteger(h.cut) && h.at >= 0 && h.cut >= 0 && typeof h.old === 'string'));
      if (ok) for (const p of steps as Patch[]) { this.undos.push(p); this.undoBytes += cost(p); }
    }
    this.notes = this.undos.map(() => '');
    this.trim();
  }
}
