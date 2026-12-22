// @vitest-environment happy-dom
// R21-13a: a library fixture picked once is kept in the browser, so it works offline at the venue.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fetchType, FIXTURE_CACHE, isOffline, keepForOffline, keptFixtures, sawOnline, type Entry } from './catalog';

// Cache Storage, the little of it the app uses (one Map per cache, keyed by URL)
function fakeCaches() {
  const all = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    if (!all.has(name)) all.set(name, new Map());
    const m = all.get(name)!;
    return {
      match: async (u: string | Request) => m.get(typeof u === 'string' ? new URL(u).href : u.url)?.clone(),
      put: async (u: string, r: Response) => { m.set(new URL(u).href, r); },
      keys: async () => [...m.keys()].map((u) => ({ url: u }) as Request),
    };
  };
  return { all, api: { open } };
}
const OFL = readFileSync('test/fixtures/ofl/cameo__flat-pro-18.json', 'utf8');
const flat: Entry = { source: 'ofl', key: 'cameo/flat-pro-18', manufacturer: 'Cameo', name: 'Flat Pro 18' };
const sharpy: Entry = { source: 'qlc', key: 'Clay-Paky-Sharpy.qxf', manufacturer: 'Clay Paky', name: 'Sharpy' };
let c: ReturnType<typeof fakeCaches>, online = true, fetched: string[] = [];

beforeEach(() => {
  c = fakeCaches(); online = true; fetched = [];
  vi.stubGlobal('caches', c.api);
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    if (!online) throw new TypeError('Failed to fetch');
    fetched.push(u);
    if (u.includes('open-fixture-library')) return new Response(OFL, { status: 200 });
    if (u.endsWith('Clay-Paky-Sharpy.qxf')) return new Response(readFileSync('test/fixtures/qxf/Clay-Paky-Sharpy.qxf', 'utf8'), { status: 200 });
    return new Response('', { status: 404 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });
const goOffline = () => { online = false; vi.stubGlobal('navigator', { onLine: false }); };

describe('R21-13a library fixtures kept for offline', () => {
  it('picked once online: kept, and offline the next time it comes from the copy', async () => {
    const t = await fetchType(flat);
    expect(fetched.length).toBe(1);
    expect(await keptFixtures()).toEqual(new Set(['ofl:cameo/flat-pro-18']));
    goOffline();
    const again = await fetchType(flat);
    expect(again.modes.map((m) => m.name)).toEqual(t.modes.map((m) => m.name));
    expect(fetched.length).toBe(1);                         // (no second download either way)
  });
  it('QLC+ ones too', async () => {
    await fetchType(sharpy);
    goOffline();
    expect((await fetchType(sharpy)).modes.length).toBeGreaterThan(0);
    expect((await keptFixtures()).has('qlc:Clay-Paky-Sharpy.qxf')).toBe(true);
  });
  it('online, the copy is used too: a pinned definition never changes', async () => {
    await fetchType(flat); await fetchType(flat);
    expect(fetched.length).toBe(1);
  });
  it('offline and never picked: says so plainly', async () => {
    goOffline();
    await expect(fetchType(flat)).rejects.toThrow(/wasn't picked before.*offline/);
  });
  it('kept under an older commit (the app updated since): offline, that copy does', async () => {
    const old = 'https://cdn.jsdelivr.net/gh/OpenLightingProject/open-fixture-library@0123abc/fixtures/cameo/flat-pro-18.json';
    await (await c.api.open(FIXTURE_CACHE)).put(old, new Response(OFL));
    goOffline();
    expect((await fetchType(flat)).modes.length).toBeGreaterThan(0);
  });
  it('a failed download (404) is not kept', async () => {
    await expect(fetchType({ ...flat, source: 'qlc', key: 'Nope.qxf' })).rejects.toThrow(/404/);
    expect((await keptFixtures()).size).toBe(0);
  });
});

describe('R21-13 getting ready at home: Keep these for offline', () => {
  it('brings the found ones down now: their first pick offline comes from this browser; kept ones are skipped', async () => {
    await fetchType(flat);
    const steps: number[] = [];
    const r = await keepForOffline([flat, sharpy], (done) => steps.push(done));
    expect(r).toEqual({ kept: 2, failed: 0 });
    expect(steps).toEqual([1]);                              // (the Flat Pro was kept already)
    expect(fetched.length).toBe(2);
    goOffline();
    expect((await fetchType(sharpy)).modes.length).toBeGreaterThan(0);
    expect(fetched.length).toBe(2);
  });
  it('no internet after all (a Wi-Fi that says it is online): counted as not kept, and offline from then on until it answers', async () => {
    sawOnline();
    online = false;                                          // (navigator still says online)
    const r = await keepForOffline([flat, sharpy, { ...sharpy, key: 'Other.qxf' }]);
    expect(r.failed).toBe(3);
    expect(isOffline()).toBe(true);
    online = true;
    await fetchType(flat);
    expect(isOffline()).toBe(false);
  });
  it('a library that hangs is given up after a while, not waited on for minutes', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal('fetch', vi.fn((_u: string, o?: { signal?: AbortSignal }) => new Promise((_, no) => o?.signal?.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))))));
      const p = fetchType(flat).catch((x: Error) => x);
      await vi.advanceTimersByTimeAsync(9000);
      expect(String(await p)).toMatch(/can't be reached/);
    } finally { vi.useRealTimers(); }
  });
});
