// The show as text, made from pieces that each stay text until something in them changes (R46-1,
// R46-5). JSON.stringify of the live show goes through Svelte's proxies: on a 5 MB rig (173 lights
// in 300 cues) that's half a second, after every click (to find out whether anything changed) and
// once more for the output thread. Here every piece (a top-level part of the show, a cue list's own
// fields, each cue) is a derived value of its own text: it's made again only when something it read
// was written, so an unchanged show costs a walk over the pieces' dependencies (a few ms), and an
// edit costs the pieces it touched. The text is exactly JSON.stringify(show) (showText.test.ts).
//
// The output thread gets the pieces themselves (parts()): the ones it doesn't have yet, by id, and
// how they fit together; it parses only those and keeps the rest of its copy as it was.
//
// (Svelte's own `derived` and `get` from its internals, not `$derived`: a `$derived` made while an
// effect runs belongs to that effect, and once that effect is gone it keeps its old value for good.
// A piece can be made at any moment (a checkpoint from inside an effect), so its owner is set to
// none. Svelte is pinned to one version in package.json; showText.test.ts fails if this changes.)
import { derived, get, untrack } from 'svelte/internal/client';
import type { Show } from '../model/types';

interface Signal { parent: unknown }
interface Piece { id: number; d: Signal; sent?: string }
let nextId = 1;
// (the text in a box of its own each time: a piece made again with the same text still counts as
// new for Svelte, or it would be made again at every read until its text really changed)
function piece(fn: () => string | undefined): Piece {
  const d = (derived as (f: () => { v: string | undefined }) => Signal)(() => ({ v: fn() }));
  d.parent = null;
  return { id: nextId++, d };
}
const val = (p: Piece) => (get as (s: Signal) => { v: string | undefined })(p.d).v;

import type { ListLayout, ShowParts } from '../output/showParts';

type Obj = Record<string, unknown>;
export class ShowText {
  private top = new Map<string, Piece>();
  private fields = new WeakMap<object, Map<string, Piece>>();
  private cues = new WeakMap<object, Piece>();
  // the pieces the thread holds (the ones in the last parts()): it drops the rest, so a piece that
  // comes back into the show later (a cue moved out and in again) goes to it again
  private held = new Set<number>();
  constructor(private show: () => Show) {}

  // the show's text, as JSON.stringify(show) would make it (the same string as last time when no
  // piece and nothing in how they fit changed: comparing it with the last save's is then instant)
  private segs: string[] = [];
  private last = '';
  text(): string {
    return untrack(() => {
      const segs: string[] = [];
      this.walk(null, segs);
      const was = this.segs;
      if (segs.length !== was.length || segs.some((x, i) => x !== was[i])) { this.segs = segs; this.last = segs.join(''); }
      return this.last;
    });
  }
  // the pieces the thread doesn't have yet (changed or new since the last call), and the layout
  parts(): ShowParts {
    return untrack(() => {
      const out: ShowParts = { layout: [], parts: [], all: [] };
      this.walk(out, []);
      this.held = new Set(out.all);
      return out;
    });
  }

  // a cue's text (from its piece: made again only when the cue changed)
  cueText(c: object): string {
    return untrack(() => val(this.cue(c)) ?? 'null');
  }
  // Is this thing of the live show (a cue, a top-level part, a list's field) `plain` to the letter?
  // From its piece's text, no walk through the proxies; false when it has no piece of its own.
  same(o: object, plain: object): boolean {
    return untrack(() => {
      const h = this.objs.get(o), p = this.cues.get(o) ?? (h && h.now() === o ? h.p : undefined);
      if (!p) return false;
      const v = val(p);
      return v !== undefined && v.length > 0 && v === JSON.stringify(plain);
    });
  }
  // (each piece by the thing it's the text of, while that's what it holds)
  private objs = new WeakMap<object, { p: Piece; now: () => unknown }>();
  private own(p: Piece, v: unknown, now: () => unknown) { if (v && typeof v === 'object') this.objs.set(v, { p, now }); }

  // The thread was given the whole show as text (a show opened, the start): every piece goes to it
  // again with the next parts()
  sentWhole() { this.held.clear(); }
  // The pieces made ahead, a few at a time between frames (R46-9): a show just opened has none, and
  // the first text of a 5 MB show made them all at once (600 ms, the page frozen at the start and
  // when a show opens). Its text is known then (made from the plain show, before it's a $state), so
  // nothing waits for them; a text asked for meanwhile makes the rest itself.
  private warmJob = 0;
  warm(sliceMs = 6, gapMs = 16) {
    const job = ++this.warmJob, todo: (() => unknown)[] = [];
    untrack(() => {
      const s = this.show() as unknown as Obj;
      for (const k of Object.keys(s)) {
        if (k !== 'cueLists' || !Array.isArray(s.cueLists)) { todo.push(() => val(this.topPiece(k))); continue; }
        for (const l of s.cueLists as Obj[]) {
          if (l === null || typeof l !== 'object' || Array.isArray(l)) continue;
          for (const lk of Object.keys(l)) {
            if (lk === 'cues' && Array.isArray(l.cues)) { for (const c of l.cues as unknown[]) if (c !== null && typeof c === 'object') todo.push(() => val(this.cue(c))); }
            else todo.push(() => val(this.field(l, lk)));
          }
        }
      }
    });
    let i = 0;
    const step = () => {
      if (job !== this.warmJob) return;
      const t = performance.now();
      untrack(() => { while (i < todo.length && performance.now() - t < sliceMs) todo[i++](); });
      if (i < todo.length) setTimeout(step, gapMs);
    };
    setTimeout(step, 0);
    return () => i >= todo.length;
  }
  private topPiece(k: string): Piece {
    let p = this.top.get(k);
    if (!p) { p = piece(() => JSON.stringify((this.show() as unknown as Obj)[k])); this.top.set(k, p); }
    return p;
  }

  private field(o: object, k: string): Piece {
    let m = this.fields.get(o);
    if (!m) { m = new Map(); this.fields.set(o, m); }
    let p = m.get(k);
    if (!p) { p = piece(() => JSON.stringify((o as Obj)[k])); m.set(k, p); }
    return p;
  }
  private cue(c: object): Piece {
    let p = this.cues.get(c);
    if (!p) { p = piece(() => JSON.stringify(c)); this.cues.set(c, p); }
    return p;
  }
  // (out: also note the pieces for the thread)
  private note(p: Piece, v: string, out: ShowParts | null) {
    if (!out) return;
    out.all.push(p.id);
    if (p.sent !== v || !this.held.has(p.id)) { p.sent = v; out.parts.push([p.id, v]); }
  }
  // the show as text in segments (pushed onto `o`), and for the thread its pieces (out)
  private walk(out: ShowParts | null, o: string[]) {
    const s = this.show() as unknown as Obj;
    let first = true;
    o.push('{');
    for (const k of Object.keys(s)) {
      if (k === 'cueLists' && Array.isArray(s.cueLists)) {
        const lists: ListLayout[] = [], ls = s.cueLists as Obj[];
        o.push(first ? '"cueLists":[' : ',"cueLists":['); first = false;
        for (let i = 0; i < ls.length; i++) {
          if (i) o.push(',');
          const l = ls[i];
          if (l === null || typeof l !== 'object' || Array.isArray(l)) { o.push(JSON.stringify(l) ?? 'null'); lists.push([]); continue; }
          const lay: ListLayout = [];
          let lf = true;
          o.push('{');
          for (const lk of Object.keys(l)) {
            if (lk === 'cues' && Array.isArray(l.cues)) {
              const cs = l.cues as unknown[], ids: number[] = [];
              o.push(lf ? '"cues":[' : ',"cues":['); lf = false;
              for (let j = 0; j < cs.length; j++) {
                if (j) o.push(',');
                const c = cs[j];
                if (c === null || typeof c !== 'object') { o.push(JSON.stringify(c) ?? 'null'); continue; }
                const p = this.cue(c), v = val(p) ?? 'null';
                this.note(p, v, out); ids.push(p.id); o.push(v);
              }
              o.push(']'); lay.push(['cues', ids]);
              continue;
            }
            const p = this.field(l, lk), v = val(p);
            if (v === undefined) continue;
            this.own(p, l[lk], () => l[lk]);
            this.note(p, v, out); lay.push([lk, p.id]);
            o.push(`${lf ? '' : ','}${JSON.stringify(lk)}:`, v); lf = false;
          }
          o.push('}'); lists.push(lay);
        }
        o.push(']');
        out?.layout.push(['cueLists', lists]);
        continue;
      }
      const p = this.topPiece(k), v = val(p);
      if (v === undefined) continue;
      this.own(p, s[k], () => (this.show() as unknown as Obj)[k]);
      this.note(p, v, out); out?.layout.push([k, p.id]);
      o.push(`${first ? '' : ','}${JSON.stringify(k)}:`, v); first = false;
    }
    o.push('}');
  }
}
