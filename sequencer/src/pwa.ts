// The installed app keeps itself up to date: it looks for a new version at the start, every half
// hour and when it comes back to the front (or the network does). A new version is fetched in the
// background by its service worker (public/sw.js) and waits; the app lets it take over by itself, no
// question asked, at a quiet moment: nothing playing, the show saved, nobody at the keys for a while.
// Never in the middle of a show: then it waits, and the next start is on the new version anyway.
// After the reload a short note says it was updated.
//
// Stay on this version (R27-11, the ⋯ menu): nothing goes in by itself until it's let in again or
// Update now is pressed, not after a restart either. The service worker sees it in a cache of its own
// (HOLD_CACHE) and turns a new version down while it's there (public/sw.js), so the copy that runs
// keeps serving the app; the app looks at the new sw.js itself to say which version is out.
import { HOLD_UPDATES, UPDATED_FROM } from './store/kept';

export const BUILD: string = import.meta.env.VITE_BUILD ?? 'dev';
export const LOOK_EVERY_MS = 30 * 60_000;
// nobody at the keys for this long before a reload (a dialog half filled in mustn't vanish)
const IDLE_MS = 90_000;
const RETRY_MS = 15_000;          // not quiet yet: looked at again this much later

// When an update may be put in: `quiet` (the app: nothing playing or held, the show saved), and
// nobody busy with the app (hidden, or no key or click for a while).
export function readyToUpdate(quiet: boolean, hidden: boolean, sinceInput: number, idleMs = IDLE_MS): boolean {
  return quiet && (hidden || sinceInput >= idleMs);
}

// Another tab playing (not quiet, app.svelte.ts answers on the tabs' channel): an update put in by
// this one would throw away the files the playing tab still loads, offline at a venue the 3D stage
// and the crowd sounds went with them (review 16). No channel: as if none plays.
export function otherTabPlays(wait = 300): Promise<boolean> {
  let ch: BroadcastChannel;
  try { ch = new BroadcastChannel('luxdmx-sequencer'); } catch { return Promise.resolve(false); }
  const ask = Math.random().toString(36).slice(2);
  return new Promise((done) => {
    const end = (v: boolean) => { clearTimeout(t); ch.close(); done(v); };
    const t = setTimeout(() => end(false), wait);
    ch.onmessage = (e) => { if (e.data?.playsFor === ask) end(true); };
    ch.postMessage({ anyPlaying: ask });
  });
}

export const HOLD_CACHE = 'luxdmx-hold';
// the marker the service worker reads (caches are the only storage both see)
export async function markHold(on: boolean) {
  try { if (on) await (await caches.open(HOLD_CACHE)).put('./hold', new Response('1')); else await caches.delete(HOLD_CACHE); } catch { /* no caches: no worker either */ }
}
// the build a service worker's text is for
export const buildIn = (sw: string) => /const BUILD = (['"])(.*?)\1;/.exec(sw)?.[2];

// `ready`: a newer version is out while staying on this one (its build, '' when it isn't known)
export interface Updates { quiet: () => boolean; said: (text: string) => void; ready?: (build: string) => void }
let control: { now: () => Promise<string>; waiting: () => boolean } | undefined;
// Stay on this version, or not; what it means, in words. (A version fetched before it was switched
// on already waits in the browser: it goes in once every window of the app is closed, the browser
// has no way to turn it away, so that's said.)
export async function holdUpdates(on: boolean): Promise<string> {
  HOLD_UPDATES.set(on);
  await markHold(on);
  if (!on) return 'Updates come by themselves again, at a quiet moment';
  return control?.waiting()
    ? `Staying on ${BUILD}. A newer version was already fetched: it goes in once every window of the app is closed. Keep it open, or Update now and stay on that one`
    : `Staying on ${BUILD}: no update goes in until you say so (Update now, or switch this off)`;
}
// Update now, asked for (also while staying on this version): fetched and put in at once when
// nothing plays; what happened, in words
export const updateNow = (): Promise<string> => control?.now() ?? Promise.resolve('Updates come with the installed app (not in development)');
export function keepUpToDate(app: Updates) {
  if (!('serviceWorker' in navigator)) return;
  // (after an update's reload: say so, once)
  const was = UPDATED_FROM.get();
  if (was) { UPDATED_FROM.remove(); if (was !== BUILD) setTimeout(() => app.said(`Updated to the newest version (${BUILD}).`), 1500); }
  let lastInput = Date.now();
  for (const ev of ['pointerdown', 'keydown', 'wheel']) addEventListener(ev, () => { lastInput = Date.now(); }, { capture: true, passive: true });
  // (the e2e's own pace: an update put in at once when it's quiet, looked at again sooner than every
  // 15 s while it waits, and how many times it waited, so a test sees it did instead of sleeping)
  type Knobs = { __luxdmxUpdateIdleMs?: number; __luxdmxUpdateRetryMs?: number; __luxdmxUpdateWaits?: number };
  // (only in a build for tests, VITE_EXPOSE=1 as offline.spec builds it: a real build has none of them, R37-12)
  const knobs: Knobs = import.meta.env.DEV || import.meta.env.VITE_EXPOSE === '1' ? (window as unknown as Knobs) : {};
  const idleMs = () => knobs.__luxdmxUpdateIdleMs ?? IDLE_MS;
  let reloading = false, timer: ReturnType<typeof setTimeout> | undefined;
  const held = () => HOLD_UPDATES.get();
  void markHold(held());
  // (registered once the page has loaded and settled: on a first visit the worker fetches every file
  // of the build to keep for offline, and that mustn't compete with the start, R37-7)
  const settled = new Promise<void>((done) => {
    const idle = () => (window.requestIdleCallback ? window.requestIdleCallback(() => done(), { timeout: 3000 }) : setTimeout(done, 1000));
    if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true });
  });
  settled.then(() => navigator.serviceWorker.register('./sw.js')).then((reg) => {
    // (staying on this version: only asked which one is out, nothing fetched for it)
    const peek = () => fetch('./sw.js', { cache: 'no-store' }).then((r) => r.text()).then((t) => { const b = buildIn(t); if (b && b !== BUILD) app.ready?.(b); }).catch(() => { /* offline or server down: asked again on the next look */ });
    const look = () => { if (navigator.onLine === false) return; if (held()) { void peek(); return; } reg.update().catch(() => { /* offline or server down: the next look tries again */ }); };
    setInterval(look, LOOK_EVERY_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
    addEventListener('online', look);
    // a new version waiting: in at the first quiet moment
    const waitAgain = () => { knobs.__luxdmxUpdateWaits = (knobs.__luxdmxUpdateWaits ?? 0) + 1; timer = setTimeout(tryIn, knobs.__luxdmxUpdateRetryMs ?? RETRY_MS); };
    const tryIn = async () => {
      clearTimeout(timer);
      const w = reg.waiting;
      if (!w || reloading) return;
      if (!navigator.serviceWorker.controller) return;        // (the very first install: nothing to replace)
      if (held() && !asked) { app.ready?.(''); return; }      // (staying on this version: it waits to be let in)
      if (!readyToUpdate(app.quiet(), document.hidden, Date.now() - lastInput, idleMs()) || await otherTabPlays()) { waitAgain(); return; }
      if (reloading || reg.waiting !== w) return;
      reloading = true;
      UPDATED_FROM.set(BUILD);
      w.postMessage('take-over');
    };
    let asked = false;
    control = {
      waiting: () => !!reg.waiting,
      async now() {
        // (a save still on its way, a click's own: a moment for it)
        for (let i = 0; i < 20 && !app.quiet(); i++) await new Promise((r) => setTimeout(r, 250));
        if (!app.quiet()) return 'Not while the show plays: it goes in when nothing plays or is held. Try again after the show';
        if (navigator.onLine === false) return 'No network here: update when there is one';
        asked = true;
        await markHold(false);
        try { await reg.update(); } catch { /* offline, or the server's down */ }
        for (let i = 0; i < 120 && !reg.waiting && reg.installing; i++) await new Promise((r) => setTimeout(r, 500));
        if (!reg.waiting) { asked = false; await markHold(held()); return `This is the newest version (${BUILD})`; }
        if (!app.quiet()) { asked = false; await markHold(held()); return 'Not while the show plays: it goes in when nothing plays or is held. Try again after the show'; }
        reloading = true;
        UPDATED_FROM.set(BUILD);
        reg.waiting.postMessage('take-over');
        return 'Updating: the page reloads';
      },
    };
    const watch = (sw: ServiceWorker | null) => { sw?.addEventListener('statechange', () => { if (sw.state === 'installed') void tryIn(); }); };
    if (reg.waiting) void tryIn();
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) location.reload(); });
  }).catch(() => { /* no service worker here (a private window, a blocked one): the app runs, just not offline */ });
}
