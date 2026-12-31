// For app-level unit tests (happy-dom): a fresh `app` (the singleton in app.svelte.ts) with its
// 40 Hz clock switched off, so the test drives tick() itself, and a fake box that records what
// would go out. Tests: `// @vitest-environment happy-dom`, then `const { app, sent, tick } = await freshApp()`.
import { vi } from 'vitest';
import type { Show } from './model/types';
import type { app as theApp } from './app.svelte';

// The app as the tests get it. Every public member is there by its real name, so a member that's
// renamed or taken away fails `npm run check` in the tests too, not only when they run. The values
// are loose (a test builds a cue or a widget from a plain object, and doesn't null-check what it just
// put in). The private parts tests reach into are listed here by name: when one of those changes,
// this list is where to look (and the tests that use it).
type Loose<T> = { -readonly [K in keyof T]: any };
// (tick and frame by their shape: one frame each, no count; app.tick(2) was one frame in a test)
type Reached = 'publish' | 'listener' | 'midiClock' | 'uiN' | 'pbAt' | 'pbSaved' | 'savePlayback' | 'applyPlayback' | 'saveUndo'
  | 'lastGo' | 'moments' | 'songAt' | 'firesMachines';
export type App = Loose<typeof theApp> & { [K in Reached]: any } & { tick(): void; frame(): void };
// (for a function that takes the real app: runCommand, widgetFace...)
export const real = (app: App) => app as unknown as typeof theApp;

export interface Sent { uni: number; data: number[] }
let lastApp: App | undefined;

// `output`: whether this browser sends to the stage ('live', as most tests need) or is blind
// `worker`: a Worker class of the test's own (replay-pure: the real output thread in the same realm)
export async function freshApp(opts: { keepStorage?: boolean; output?: 'live' | 'blind'; worker?: unknown } = {}) {
  // no Worker: the app falls back to setInterval; stub both so nothing ticks on its own
  (globalThis as any).Worker = opts.worker ?? class { onmessage: unknown; onerror: unknown; terminate() {} postMessage() {} };
  // (a "reload": the app before writes what it had waiting, as its pagehide does, or as a crashed tab
  // had done a moment after its last save: the write comes after the next frame, app.persist)
  // (a test of its own: the last test's app doesn't write into this one's storage a moment later)
  if (opts.keepStorage) await lastApp?.flushSave?.();
  else if (lastApp) { clearTimeout(lastApp.saveSoon); lastApp.saveSoon = undefined; lastApp.pendingSave = null; }
  vi.resetModules();
  if (!opts.keepStorage) { localStorage.clear(); sessionStorage.clear(); }
  if (!opts.keepStorage || opts.output) sessionStorage.setItem('luxdmx.seq.output', opts.output ?? 'live');   // (this tab's; see app.output)
  const realSetInterval = globalThis.setInterval;
  (globalThis as any).setInterval = (fn: () => void, ms: number) => (ms === 25 ? 0 : realSetInterval(fn, ms));
  const mod = await import('./app.svelte');
  (globalThis as any).setInterval = realSetInterval;
  const app = mod.app as unknown as App;
  lastApp = app;
  await app.init();
  const sent: Sent[] = [];
  const box = { state: 'ready', host: 'box', pixels: [] as number[], wants: (_uni: number) => true, reaches(uni: number) { return this.wants(uni); }, send: (uni: number, data: Uint8Array) => sent.push({ uni, data: [...data.slice(0, 16)] }), relay() {}, close() {}, open() {}, lostAt: 0, outputs: [] };
  app.bridges = [box];
  const tick = (n = 1) => { for (let i = 0; i < n; i++) app.tick(); };
  return { app, sent, tick, mod };
}

// Two dimmers at 1 and 2, a fog machine at 3 (universe 0); a list of two moods.
export function smallShow(app: App) {
  const s: Show = app.show;
  s.fixtures.push(
    { id: 'p1', name: 'P1', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.2, y: 0.2 } as any,
    { id: 'p2', name: 'P2', typeId: 'gen-dimmer', mode: '', universe: 0, address: 2, x: 0.4, y: 0.2 } as any,
    { id: 'fg', name: 'Fog', typeId: 'gen-fog', mode: '', universe: 0, address: 3, x: 0.6, y: 0.2 } as any,
  );
  s.cueLists.push({ id: 'L', name: 'Moods', end: 'stop', cues: [
    { id: 'c1', name: 'Warm', values: { p1: { intensity: 1 }, p2: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'c2', name: 'Late', values: { p1: { intensity: 0.5 }, p2: { intensity: 0.2 } }, fade: 0, advance: { mode: 'manual' } },
  ] } as any);
  app.checkpoint();
}

// Web Locks for two "tabs" in one test (happy-dom has none): one lock manager, exclusive locks,
// ifAvailable, granted a moment later like the real one. `as(tab)` says who asks next;
// `releaseAll(tab)` is that tab being closed.
export function installLocks() {
  const held = new Map<string, { owner: string; release: () => void }>();
  let owner = 'tab-1';
  const locks = {
    request(name: string, opts: { ifAvailable?: boolean } | ((l: unknown) => unknown), cb?: (l: { name: string } | null) => unknown) {
      const fn = (typeof opts === 'function' ? opts : cb)!, o = typeof opts === 'function' ? {} : opts, me = owner;
      return Promise.resolve().then(async () => {
        if (held.has(name)) { if (o.ifAvailable) return fn(null); throw new Error('queued requests: not in this stand-in'); }
        let release!: () => void;
        const gone = new Promise<void>((r) => (release = r));
        held.set(name, { owner: me, release });
        try { await Promise.race([Promise.resolve(fn({ name })), gone]); } finally { if (held.get(name)?.owner === me) held.delete(name); }
      });
    },
    query: async () => ({ held: [...held.keys()].map((name) => ({ name })) }),
  };
  Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
  return {
    held,
    as(o: string) { owner = o; },
    releaseAll(o: string) { for (const [k, h] of [...held]) if (h.owner === o) { held.delete(k); h.release(); } },
    uninstall() { delete (navigator as any).locks; },
  };
}
export const settle = async (n = 10) => { for (let i = 0; i < n; i++) await Promise.resolve(); };
