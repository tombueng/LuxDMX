import { mount } from 'svelte';
import App from './App.svelte';
import { app } from './app.svelte';
import { ui } from './ui/ui.svelte';
import './style.css';
import { BUILD, keepUpToDate } from './pwa';
import { migrateKept } from './store/kept';
import { engineShift, moveWallClock } from './app/clock';
import { watchInput, watchLongTasks } from './perf/load.svelte';

// Dev builds expose the app state for debugging and the e2e tests' introspection (and the UI's
// state: a module imported again by its path after a hot reload is another copy).
// (VITE_EXPOSE=1: a build for the profiler and the offline e2e, which drive it the same way)
// (the e2e's own handles: the app, the screen's state, and the engine clock, app/clock.ts and e2e/README.md)
if (import.meta.env.DEV || import.meta.env.VITE_EXPOSE === '1') Object.assign(window, { __luxdmx: app, __ui: ui, __luxdmxClock: { skip: (seconds: number) => app.skipClock(seconds), sleep: (seconds: number) => moveWallClock(seconds), get shift() { return engineShift(); } } });

// how long a press takes to show (the load chip says it when it's slow, R35-9)
watchInput();
watchLongTasks();

// every setting kept in the browser in its newest form (store/kept.ts), before anything uses them
migrateKept();
// (which build this is: the update e2e reads it)
document.documentElement.dataset.build = BUILD;
// Offline and installable in the built app, and kept up to date by itself (src/pwa.ts; not in
// development: the dev server reloads by itself).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // (the service worker keeps every file of the build, the 3D stage and the demos too)
  // (staying on this version: the ⋯ menu says which one is out meanwhile)
  keepUpToDate({ quiet: () => app.quietForUpdate(), said: (t) => ui.toast(t, 6000), ready: (b) => { ui.newVersion = b || ui.newVersion || 'a newer one'; } });
}

// The show comes from IndexedDB before the first frame is drawn (a few milliseconds).
// (a start that fails part way still gets the screen up: what failed goes to the console, not nowhere)
// (then the open show's versions: what changed since its normal one is said at the start, R38-8)
// A browser too old for the app (public/too-old.js said so in the page, R42-10): nothing starts,
// the message stays.
const tooOld = (window as Window & { __luxdmxTooOld?: string[] }).__luxdmxTooOld;
// R54-1: and after what was kept is back (a crashed tab reloaded, a cold start: the durable record is
// read first, 0.4 to 0.8 s on a loaded machine). Drawn before that, Live stood there empty and took
// GO, the looks and the faders, which then acted on nothing. Meanwhile a line says what's going on
// when there's something to pick up; the read has a limit (resume.READ_WAIT), so this always ends.
async function whenPickedUp() {
  const target = document.getElementById('app')!;
  let note: HTMLElement | undefined;
  const t = setTimeout(() => {
    if (!app.pickingUpSay) return;
    note = Object.assign(document.createElement('p'), { className: 'picking-up', textContent: 'Picking up where it was…' });
    note.setAttribute('role', 'status');
    target.append(note);
  }, 120);
  await app.resumed.catch(() => {});
  clearTimeout(t); note?.remove();
}
export default tooOld ? Promise.resolve(undefined) : app.init().catch((e) => console.error('LuxDMX: starting up went wrong part way', e)).then(whenPickedUp).then(() => { void app.versions.refresh(); void app.refreshShows().then(() => app.variants.look(true)); return mount(App, { target: document.getElementById('app')! }); });
