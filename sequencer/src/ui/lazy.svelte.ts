// A part of the app that isn't needed for the first screen (a view, a big dialog), fetched the first
// time it's wanted or in a quiet moment before that (R37-7): the start fetches and runs only what
// the first screen shows. Once fetched it stays, so the second time it opens at once; offline it
// comes from the service worker's copy (public/sw.js keeps every file of the build).
// <Lazy of={part} ...props /> shows it, or a small "Loading…" while it comes (ui/Lazy.svelte).
import type { Component } from 'svelte';
import { load } from '../perf/load.svelte';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = Component<any>;
export interface Part {
  readonly component: Any | null;
  readonly failed: boolean;
  // fetch it now (the first look, a quiet moment, Try again); resolves when it's there or failed
  load(): Promise<void>;
}
const all: Part[] = [];
export function lazy(fetch: () => Promise<{ default: Any }>): Part {
  let component = $state.raw<Any | null>(null), failed = $state(false), on: Promise<void> | null = null;
  const part: Part = {
    get component() { return component; },
    get failed() { return failed; },
    load() {
      if (component) return Promise.resolve();
      // (a failed fetch, offline before the copy was kept: tried again the next time it's wanted)
      on ??= fetch().then((m) => { component = m.default; failed = false; }, () => { failed = true; on = null; });
      return on;
    },
  };
  all.push(part);
  return part;
}

// In quiet moments after the start, the parts not fetched yet, one at a time: the first open of a
// dialog is as quick as before, and nothing of it is in the way of the start.
// R52-5: only when the page is really idle (an idle callback with time left in it, and the page not
// busy by the load chip), never forced by a timeout: on a weak computer the demo playing never left
// the page idle, and the timeout ran one part's code every 5 s through the first minutes. After
// WARM_LATE the rest come anyway, one every few seconds, for offline and quick dialogs later.
const WARM_LATE = 3 * 60_000, IDLE_MS = 8;
let warming = false;
export function warmParts(delayMs = 4000, late = WARM_LATE) {
  if (warming || typeof window === 'undefined') return;
  warming = true;
  const t0 = performance.now();
  const quiet = () => load.cpu < 60 && load.blocked < 25;
  const idle = (f: () => void) => {
    const ric = window.requestIdleCallback?.bind(window);
    if (!ric) { window.setTimeout(() => (quiet() || performance.now() - t0 > late ? f() : idle(f)), 1000); return; }
    const left = late - (performance.now() - t0);
    if (left <= 0) { ric(f, { timeout: 5000 }); return; }
    // (a short idle moment, or a busy page: looked at again at the next idle moment, a second on;
    // never idle at all: it runs out at WARM_LATE, and from then on they come anyway)
    ric((d) => { if (d.didTimeout || (d.timeRemaining() >= IDLE_MS && quiet())) f(); else window.setTimeout(() => idle(f), 1000); }, { timeout: Math.max(1000, left) });
  };
  const next = () => { const p = all.find((x) => !x.component && !x.failed); if (p) void p.load().then(() => idle(next)); };
  window.setTimeout(() => idle(next), delayMs);
}
