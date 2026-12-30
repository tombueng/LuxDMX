// The fixture library: the Open Fixture Library (652 fixtures and 13 other names for some of them, MIT) and QLC+'s library (1781,
// Apache-2.0), searched together from two small indexes shipped with the app (public/ofl,
// public/qlc, built by scripts/). Picking one fetches that single fixture at the pinned commit and
// converts it; the show then keeps its own copy, so nothing depends on the network afterwards, and
// the browser keeps the definition too (offline at the next venue: FIXTURE_CACHE below).
import type { FixtureType } from '../model/types';
import { fromOfl, oflUrl } from '../import/ofl';
import { fromQxf, qlcUrl } from '../import/qxf';
// (reading a fixture file, every format's code with it, comes when a light is picked, not at the start, R52-5)
const reader = () => import('../import/file').then((m) => m.readFixture);

export interface Entry {
  source: 'ofl' | 'qlc';
  key: string;
  name: string;
  manufacturer: string;
  categories?: string[];
  modes?: [string, number, number?][];     // name, channels, its RDM personality (when known)
  rdm?: [number, number];                  // its RDM maker (ESTA) and model ids (when known)
  alt?: Entry;            // the same fixture in the other library (search results only)
  // another name for a light in the library (an OFL redirect, R44-6): `key` is the light it is, this
  // its own key, `same` that light's maker and name, `why` the library's reason
  via?: { key: string; same: string; why?: string };
}
// what a tile says about an entry that is another name for a light
export const viaSaid = (e: Entry) => (!e.via ? '' : e.via.why === 'FixtureRenamed' ? `now called ${e.via.same}` : `same light as ${e.via.same}`);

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
    ...ofl.fixtures.map((f: { k: string; n: string; m: string; c: string[]; modes: [string, number, number?][]; r?: [number, number]; to?: string; tn?: string; why?: string }) =>
      ({ source: 'ofl', key: f.to ?? f.k, name: f.n, manufacturer: f.m, categories: f.c, modes: f.modes, ...(f.r ? { rdm: f.r } : {}),
        ...(f.to ? { via: { key: f.k, same: f.tn ?? f.to, ...(f.why ? { why: f.why } : {}) } } : {}) })),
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
// Words people use for a kind of light that the libraries call something else (R44-5): an uplight
// is a battery PAR or a wash, a bar a batten or a strip. A word matches itself or one of these.
const SYNONYMS: Record<string, string[]> = {
  uplight: ['par', 'wash', 'battery', 'akku'], uplighter: ['par', 'wash', 'battery', 'akku'], akku: ['battery'], battery: ['akku'],
  bar: ['batten', 'strip'], batten: ['bar', 'strip'], strip: ['bar', 'batten', 'tube'], tube: ['strip', 'bar'],
  wash: ['par'], fog: ['smoke'], smoke: ['fog'], mover: ['moving'], movinghead: ['moving'], strobe: ['flash'], flash: ['strobe'],
  derby: ['flower'], flower: ['derby'], blinder: ['audience'], spotlight: ['spot'], hazer: ['haze'],
};
// A set of colour letters, in any order ("RGBWA+UV" is the "RGBAW+UV" of another maker): the letters
// sorted, UV said apart. Undefined: not one.
function colourKey(t: string): string | undefined {
  const m = /^([rgbwa]{3,6})(uv)?$/.exec(t);
  if (!m || new Set(m[1]).size !== m[1].length) return undefined;
  return [...m[1]].sort().join('') + (m[2] ? '+uv' : '');
}
// a haystack's colour sets, also the one written "rgbaw uv" (the "+" is a space after norm)
function colourKeys(toks: string[]): Set<string> {
  const out = new Set<string>();
  toks.forEach((t, i) => { const k = colourKey(t); if (k) out.add(k); if (k && !k.endsWith('+uv') && toks[i + 1] === 'uv') out.add(`${k}+uv`); });
  return out;
}
// how a word matches an entry: 3 itself, 2 a colour set in another order, 1 another word for it
// (or one letter off, `fuzzy`), 0 not at all
function wordHit(w: string, hay: string, toks: string[], colours: Set<string>, fuzzy: boolean): number {
  if (hay.includes(w)) return 3;
  const k = colourKey(w);
  if (k && (colours.has(k) || (k.endsWith('+uv') && colours.has(k.slice(0, -3))))) return 2;
  if (SYNONYMS[w]?.some((x) => toks.includes(x))) return 1;
  if (fuzzy && toks.some((t) => nearly(w, t))) return 1;
  return 0;
}
// what a search found, and when not every word could be matched, the words left out (said with the hits)
export interface Found { hits: Entry[]; dropped: string[]; of: number }
// Every word: the light names it (or says it another way, or one letter off). Nothing found for all
// of them: nothing (ModelFinder says "none by that name"); Add fixtures asks searchFor, which goes on.
export function search(all: Entry[], query: string, limit = 60): Entry[] { return searchFor(all, query, limit, false).hits; }
function wordsOf(query: string): string[] {
  // ("rgbwa uv": one colour set, as the haystack has it)
  const words: string[] = [];
  for (const w of norm(query).split(' ').filter(Boolean)) { const p = words[words.length - 1]; if (w === 'uv' && p && colourKey(p) && !p.endsWith('uv')) words[words.length - 1] = `${p}uv`; else words.push(w); }
  return words;
}
export function searchFor(all: Entry[], query: string, limit = 60, partly = true): Found {
  const words = wordsOf(query);
  if (!words.length) return { hits: [], dropped: [], of: 0 };
  const first = searchWith(all, words, limit, false);
  if (first.length) return { hits: first, dropped: [], of: words.length };
  // (nothing found: once more, a typo forgiven, "Stairvile par" finds the Stairville ones, review 15)
  const fuzzy = searchWith(all, words, limit, true);
  if (fuzzy.length || !partly || words.length < 2) return { hits: fuzzy, dropped: [], of: words.length };
  // Still nothing for all of them (R44-5). A word no light has at all ("zzz") is left out; then, when
  // still nothing has all the others ("sonicpulse battery bar": no SonicPulse says battery), the
  // words of the light that has the rarest of them (a model name says more than "bar"). The words
  // left out are said with the hits.
  const got = new Map<Entry, number[]>(), df = words.map(() => 0);
  for (const e of all) {
    const { hay, toks, colours } = hayOf(e);
    const g = words.map((w) => wordHit(w, hay, toks, colours, true));
    if (!g.some((x) => x > 0)) continue;
    got.set(e, g);
    g.forEach((x, i) => { if (x > 0) df[i]++; });
  }
  const some = words.filter((_, i) => df[i] > 0);
  if (!some.length) return { hits: [], dropped: [], of: words.length };
  let use = some;
  if (some.length < words.length) {
    const r = searchWith(all, some, limit, true);
    if (r.length) return { hits: r, dropped: words.filter((w) => !some.includes(w)), of: words.length };
  }
  // (each word weighs by how rare it is; the best light's words are the search)
  const idf = df.map((n) => (n ? Math.log(1 + all.length / n) : 0));
  let best = -1;
  for (const [, g] of got) {
    const w = g.reduce((a, x, i) => a + (x > 0 ? (x / 3) * idf[i] : 0), 0);
    if (w > best) { best = w; use = words.filter((_, i) => g[i] > 0); }
  }
  if (use.length < 2 && words.length > 2) return { hits: [], dropped: [], of: words.length };
  const hits = searchWith(all, use, limit, true);
  return { hits, dropped: hits.length ? words.filter((w) => !use.includes(w)) : [], of: words.length };
}
const hays = new WeakMap<Entry, { hay: string; toks: string[]; colours: Set<string> }>();
function hayOf(e: Entry) {
  let h = hays.get(e);
  if (!h) {
    const m0 = norm(e.manufacturer), alias = MAKER_ALIAS.find(([re]) => re.test(m0))?.[1];
    const hay = norm(`${e.manufacturer} ${e.name}`) + (alias ? ` ${alias}` : ''), toks = hay.split(' ');
    h = { hay, toks, colours: colourKeys(toks) };
    hays.set(e, h);
  }
  return h;
}
function searchWith(all: Entry[], words: string[], limit: number, fuzzy: boolean): Entry[] {
  const scored: [number, Entry][] = [];
  for (const e of all) {
    const { hay, toks, colours } = hayOf(e);
    const got = words.map((w) => wordHit(w, hay, toks, colours, fuzzy));
    if (got.some((x) => x === 0)) continue;
    const name = norm(e.name);
    let score = 0;
    if (name === words.join(' ')) score -= 100;
    if (name.startsWith(words[words.length - 1])) score -= 10;
    // (a whole word first, the maker most of all: "robe" is Robe before Robert Juliat, and a strobe,
    // which only has it inside a word, comes last; another word for it after the word itself)
    const maker = norm(e.manufacturer).split(' ');
    words.forEach((w, i) => {
      if (got[i] < 3) score += got[i] === 2 ? -15 : 5;
      else if (maker.includes(w)) score -= 30;
      else if (toks.includes(w)) score -= 20;
      else if (toks.some((t) => t.startsWith(w))) score -= 8;
      else score += 15;
    });
    if (e.source === 'ofl') score -= 1;            // richer descriptions: show them first on a tie
    if (e.via) score += 2;                         // (the light under its own name before another name for it)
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
    return (await reader())(() => fromOfl(e.key, j, e.manufacturer), what, 'Open Fixture Library');
  }
  const r = await libFetch(qlcUrl(e.key, commits.qlc || undefined), what);
  if (!r.ok) throw new Error(`couldn't load ${what} (${r.status})`);
  const x = await r.text();
  return (await reader())(() => ({ ...fromQxf(x, e.key), id: `qlc:${e.key}` }), what, 'QLC+');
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
