// The fixture library: the Open Fixture Library (652 fixtures, MIT) and QLC+'s library (1781,
// Apache-2.0), searched together from two small indexes shipped with the app (public/ofl,
// public/qlc, built by scripts/). Picking one fetches that single fixture at the pinned commit and
// converts it; the show then keeps its own copy, so nothing depends on the network afterwards, and
// the browser keeps the definition too (offline at the next venue: FIXTURE_CACHE below).
import type { FixtureType } from '../model/types';
import { fromOfl, oflUrl } from '../import/ofl';
import { fromQxf, qlcUrl } from '../import/qxf';
import { readFixture } from '../import/file';

export interface Entry {
  source: 'ofl' | 'qlc';
  key: string;
  name: string;
  manufacturer: string;
  categories?: string[];
  modes?: [string, number, number?][];     // name, channels, its RDM personality (when known)
  rdm?: [number, number];                  // its RDM maker (ESTA) and model ids (when known)
  alt?: Entry;            // the same fixture in the other library (search results only)
}

let entries: Entry[] | null = null;
let commits = { ofl: '', qlc: '' };

export async function loadCatalog(base = import.meta.env.BASE_URL): Promise<Entry[]> {
  if (entries) return entries;
  const [ofl, qlc] = await Promise.all([
    fetch(`${base}ofl/index.json`).then((r) => r.json()),
    fetch(`${base}qlc/index.json`).then((r) => r.json()),
  ]);
  commits = { ofl: ofl.commit, qlc: qlc.commit };
  entries = [
    ...ofl.fixtures.map((f: { k: string; n: string; m: string; c: string[]; modes: [string, number, number?][]; r?: [number, number] }) =>
      ({ source: 'ofl', key: f.k, name: f.n, manufacturer: f.m, categories: f.c, modes: f.modes, ...(f.r ? { rdm: f.r } : {}) })),
    ...qlc.fixtures.map((f: { k: string; n: string; m: string }) => ({ source: 'qlc', key: f.k, name: f.n, manufacturer: f.m })),
  ];
  return entries;
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();

// Every word has to match somewhere in "manufacturer model"; exact model hits come first.
// Makers people call by another name ("ADJ" for American DJ), and spelled with or without a space.
const MAKER_ALIAS: [RegExp, string][] = [[/^american dj$/, 'adj'], [/^chauvet( dj)?$/, 'chauvet dj'], [/^u ?king$/, 'uking u king'],
  [/^beam ?z( pro)?$/, 'beamz beam z'], [/^fun generation$/, 'fungeneration'], [/^elation( professional)?$/, 'elation pro'], [/^clay ?paky$/, 'claypaky clay paky']];
// one letter off (a typo, "Stairvile"): only for words of 4 letters and more
function nearly(w: string, t: string): boolean {
  if (w.length < 4 || Math.abs(w.length - t.length) > 1) return false;
  let i = 0, j = 0, miss = 0;
  while (i < w.length && j < t.length) {
    if (w[i] === t[j]) { i++; j++; continue; }
    if (++miss > 1) return false;
    if (w.length > t.length) i++; else if (t.length > w.length) j++; else { i++; j++; }
  }
  return miss + (w.length - i) + (t.length - j) <= 1;
}
export function search(all: Entry[], query: string, limit = 60): Entry[] {
  const words = norm(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  const first = searchWith(all, words, limit, false);
  // (nothing found: once more, a typo forgiven, "Stairvile par" finds the Stairville ones, review 15)
  return first.length ? first : searchWith(all, words, limit, true);
}
function searchWith(all: Entry[], words: string[], limit: number, fuzzy: boolean): Entry[] {
  const scored: [number, Entry][] = [];
  for (const e of all) {
    const m0 = norm(e.manufacturer), alias = MAKER_ALIAS.find(([re]) => re.test(m0))?.[1];
    const hay = norm(`${e.manufacturer} ${e.name}`) + (alias ? ` ${alias}` : '');
    const toks = fuzzy ? hay.split(' ') : [];
    if (!words.every((w) => hay.includes(w) || (fuzzy && toks.some((t) => nearly(w, t))))) continue;
    const name = norm(e.name);
    let score = 0;
    if (name === words.join(' ')) score -= 100;
    if (name.startsWith(words[words.length - 1])) score -= 10;
    // (a whole word first, the maker most of all: "robe" is Robe before Robert Juliat, and a strobe,
    // which only has it inside a word, comes last)
    const tokens = hay.split(' '), maker = norm(e.manufacturer).split(' ');
    for (const w of words) {
      if (maker.includes(w)) score -= 30;
      else if (tokens.includes(w)) score -= 20;
      else if (tokens.some((t) => t.startsWith(w))) score -= 8;
      else score += 15;
    }
    if (e.source === 'ofl') score -= 1;            // richer descriptions: show them first on a tie
    scored.push([score + hay.length / 100, e]);
  }
  // A fixture in both libraries shows once: the Open Fixture Library one (it says more per mode),
  // with the other one at hand as `alt`.
  const seen = new Map<string, Entry>(), out: Entry[] = [];
  for (const [, e] of scored.sort((a, b) => a[0] - b[0])) {
    const k = `${norm(e.manufacturer).replace(/ /g, '')}|${norm(e.name).replace(/ /g, '')}`;
    const first = seen.get(k);
    if (first) { first.alt ??= e; continue; }
    if (out.length >= limit) continue;
    const copy = { ...e };
    seen.set(k, copy);
    out.push(copy);
  }
  return out;
}

// What people search for most, for an empty search box.
export const POPULAR_MAKERS = ['Cameo', 'Eurolite', 'Stairville', 'American DJ', 'Chauvet', 'Showtec', 'Varytec', 'beamZ', 'Martin', 'Robe', 'Clay Paky', 'Elation'];

// A QLC+ library fixture by manufacturer and model, as a QLC+ workspace names it.
export async function findQlc(manufacturer: string, model: string): Promise<FixtureType | undefined> {
  const n = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const e = (await loadCatalog()).find((x) => x.source === 'qlc' && n(x.manufacturer) === n(manufacturer) && n(x.name) === n(model));
  return e ? fetchType(e) : undefined;
}

// Fixture definitions once fetched are kept in the browser (Cache Storage, shared with the service
// worker, public/sw.js, and kept over updates), so a light picked at home is there at a venue without
// internet. Pinned to a commit, a definition never changes: the kept copy first. (A newer app pinned
// to a newer commit: without a network, the copy of an older commit does.)
export const FIXTURE_CACHE = 'luxdmx-fixtures';
const store = () => (typeof caches !== 'undefined' ? caches.open(FIXTURE_CACHE).catch(() => null) : Promise.resolve(null));
// where a kept file's fixture is, whatever the commit: "ofl:cameo/flat-pro-18", "qlc:Cameo-Flat-Pro-18.qxf"
function keyOfUrl(url: string): string | null {
  const o = /\/open-fixture-library@[^/]+\/fixtures\/(.+)\.json$/.exec(url);
  if (o) return `ofl:${decodeURIComponent(o[1])}`;
  const q = /\/qlcplus\/[^/]+\/resources\/fixtures\/(.+)$/.exec(url);
  return q ? `qlc:${decodeURIComponent(q[1])}` : null;
}
// The library fixtures this browser has kept ("ofl:<key>", "qlc:<key>"): the ones that work offline
export async function keptFixtures(): Promise<Set<string>> {
  const c = await store(), out = new Set<string>();
  if (c) for (const r of await c.keys().catch(() => [] as Request[])) { const k = keyOfUrl(r.url); if (k) out.add(k); }
  return out;
}
// The library couldn't be reached the last time it was asked (a venue's Wi-Fi without internet says
// it's online, navigator.onLine can't tell): treated as offline until it answers again
let unreachable = false;
export const isOffline = () => unreachable || (typeof navigator !== 'undefined' && navigator.onLine === false);
export const sawOnline = () => { unreachable = false; };
// how long a library file gets before it's given up (a Wi-Fi without internet hangs, it doesn't fail)
export const LIB_PATIENCE_MS = 8000;
async function timedFetch(url: string): Promise<Response> {
  const ab = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = ab ? setTimeout(() => ab.abort(), LIB_PATIENCE_MS) : 0;
  try { return await fetch(url, ab ? { signal: ab.signal } : undefined); } finally { clearTimeout(t); }
}
async function libFetch(url: string, what: string): Promise<Response> {
  const c = await store(), hit = await c?.match(url).catch(() => undefined);
  if (hit) return hit;
  let r: Response;
  try { r = await timedFetch(url); unreachable = false; } catch (x) {
    unreachable = true;
    // no network: a copy of it from another commit, else said plainly
    const want = keyOfUrl(url);
    for (const k of (await c?.keys().catch(() => [] as Request[])) ?? []) if (keyOfUrl(k.url) === want) { const old = await c!.match(k); if (old) return old; }
    throw new Error(`${what} wasn't picked before on this browser, and the library can't be reached (offline?): it needs the internet once`);
  }
  if (r.ok && c) await c.put(url, r.clone()).catch(() => { /* the cache is full or blocked: it just isn't kept for offline */ });
  return r;
}
const urlOf = (e: Entry) => (e.source === 'ofl' ? oflUrl(e.key, commits.ofl || undefined) : qlcUrl(e.key, commits.qlc || undefined));
// Getting ready at home: these library fixtures come down into this browser now, so their first pick
// at a venue without internet comes from here. The ones kept already are skipped. A few at a time;
// `step` after each. How many are kept now, and how many couldn't come down.
export async function keepForOffline(list: Entry[], step?: (done: number, of: number) => void): Promise<{ kept: number; failed: number }> {
  const have = await keptFixtures(), todo = list.filter((e) => !have.has(`${e.source}:${e.key}`));
  let done = 0, failed = 0, i = 0;
  const one = async () => {
    while (i < todo.length) {
      const e = todo[i++];
      if (unreachable && done > 0) { failed++; step?.(++done, todo.length); continue; }    // (no internet after all: the rest neither)
      try { const r = await libFetch(urlOf(e), `${e.manufacturer} ${e.name}`); if (!r.ok) failed++; } catch { failed++; }
      step?.(++done, todo.length);
    }
  };
  await Promise.all([one(), one(), one(), one()]);
  return { kept: list.length - failed, failed };
}

export async function fetchType(e: Entry): Promise<FixtureType> {
  const what = `${e.manufacturer} ${e.name}`;
  // (mended as every type from outside is, also when it comes from this browser's cache: safe
  // defaults, sizes, a mode with channels; a file it can't read said in words, R34-3 / R34-12)
  if (e.source === 'ofl') {
    const r = await libFetch(oflUrl(e.key, commits.ofl || undefined), what);
    if (!r.ok) throw new Error(`couldn't load ${what} (${r.status})`);
    const j = await r.json().catch(() => { throw new Error(`${what}: the library sent something that isn't a fixture file`); });
    return readFixture(() => fromOfl(e.key, j, e.manufacturer), what, 'Open Fixture Library');
  }
  const r = await libFetch(qlcUrl(e.key, commits.qlc || undefined), what);
  if (!r.ok) throw new Error(`couldn't load ${what} (${r.status})`);
  const x = await r.text();
  return readFixture(() => ({ ...fromQxf(x, e.key), id: `qlc:${e.key}` }), what, 'QLC+');
}

// A fixture by maker and model as another program names it (an MVR file's "Maker@Model"): the same
// maker and model in either library (the Open Fixture Library first), else the best search hit whose
// model is that name exactly. Nothing near enough: undefined (the caller picks a generic type).
export async function findFixture(manufacturer: string, model: string): Promise<FixtureType | undefined> {
  const n = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
  const all = await loadCatalog();
  const same = all.filter((x) => n(x.manufacturer) === n(manufacturer) && n(x.name) === n(model)).sort((a, b) => (a.source === 'ofl' ? -1 : 0) - (b.source === 'ofl' ? -1 : 0))[0]
    ?? search(all, `${manufacturer} ${model}`, 10).find((x) => n(x.name) === n(model));
  return same ? fetchType(same) : undefined;
}
