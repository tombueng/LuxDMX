// Builds public/ofl/index.json: every Open Fixture Library fixture (name, manufacturer, categories,
// modes; the RDM manufacturer and model ids and each mode's RDM personality, where the library knows
// them, so a fixture found on the rig with RDM can be patched with its own profile) at one pinned commit. The app searches this offline and fetches a single fixture from
// jsDelivr at the same commit when you add it. OFL data is MIT licensed (see public/ofl/LICENSE).
//
//   node scripts/build-ofl-index.mjs [commit]        (default: current master)
//   node scripts/build-ofl-index.mjs --tests          also refresh test/fixtures/ofl/*.json
//   node scripts/build-ofl-index.mjs --local <dir> <commit>   from a checkout of the library at that commit (no network)
//
// A mode's channel count is the one the light's display says: a matrix insert counted out (the
// Stairville SonicPulse's "39-channel" mode is 7 channels and 8 segments of 4, not 8). A redirect
// (a light sold under another name, "Lixada Mini Moving Head RGBW" is the Stage Right Stage Wash)
// is kept as an entry of its own name pointing at the one it is (`to`, `tn` its maker and name,
// `why` the library's reason), so searching by the name on the box finds it (R44-4, R44-6).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'OpenLightingProject/open-fixture-library';
const TEST_FIXTURES = ['cameo/flat-pro-18', 'showtec/club-par-12-6-rgbwauv', 'eurolite/led-pix-12-hcl', 'robe/robin-600e-spot',
  'clay-paky/sharpy', 'martin/mac-aura', 'stairville/m-fog-1000', 'eurolite/led-kls-801'];

const args = process.argv.slice(2);
const getJson = async (url) => {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': 'luxdmx-sequencer-build' } });
    if (r.ok) return r.json();
    if (r.status === 404) throw new Error(`404 ${url}`);
    await new Promise((res) => setTimeout(res, 1000 * (i + 1)));
  }
  throw new Error(`failed ${url}`);
};

const li = args.indexOf('--local'), local = li >= 0 ? path.resolve(args[li + 1]) : null;
const sha = args.find((a) => /^[0-9a-f]{7,40}$/.test(a)) ?? (local ? null : (await getJson(`https://api.github.com/repos/${REPO}/commits/master`)).sha);
if (!sha) throw new Error('--local needs the commit the checkout is at');
const raw = (p) => `https://raw.githubusercontent.com/${REPO}/${sha}/${p}`;
console.log('OFL commit', sha, local ? `(from ${local})` : '');
const readJson = (p) => (local ? Promise.resolve(JSON.parse(fs.readFileSync(path.join(local, p), 'utf8'))) : getJson(raw(p)));

const keys = local
  ? fs.readdirSync(path.join(local, 'fixtures'), { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap((d) => fs.readdirSync(path.join(local, 'fixtures', d.name)).filter((f) => f.endsWith('.json')).map((f) => `${d.name}/${f.slice(0, -5)}`))
  : (await getJson(`https://api.github.com/repos/${REPO}/git/trees/${sha}?recursive=1`)).tree.map((t) => t.path).filter((p) => /^fixtures\/[^/]+\/[^/]+\.json$/.test(p)).map((p) => p.slice(9, -5));
const mans = await readJson('fixtures/manufacturers.json');

// a mode's channels as the light counts them: a matrix insert is its template channels for every
// pixel (or pixel group) it repeats for
function channelCount(m, j) {
  const mx = j.matrix ?? {};
  const pixels = Array.isArray(mx.pixelKeys) ? mx.pixelKeys.flat(2).filter((k) => typeof k === 'string').length
    : (Array.isArray(mx.pixelCount) ? mx.pixelCount : [1]).reduce((a, b) => a * (b || 1), 1);
  const groups = Object.keys(mx.pixelGroups ?? {}).length;
  let n = 0;
  for (const e of m.channels ?? []) {
    if (e === null || typeof e === 'string') { n++; continue; }
    if (e?.insert !== 'matrixChannels') continue;
    const reps = Array.isArray(e.repeatFor) ? e.repeatFor.length : e.repeatFor === 'eachPixelGroup' ? groups : pixels;
    n += reps * (e.templateChannels?.length ?? 0);
  }
  return n;
}
const entryOf = (key, j) => {
  const man = key.split('/')[0];
  const rdmMan = mans[man]?.rdmId, rdmModel = j.rdm?.modelId;
  return {
    k: key, n: j.name, m: mans[man]?.name ?? man, c: j.categories ?? [],
    modes: (j.modes ?? []).map((m) => (m.rdmPersonalityIndex ? [m.name, channelCount(m, j), m.rdmPersonalityIndex] : [m.name, channelCount(m, j)])),
    ...(Number.isInteger(rdmMan) && Number.isInteger(rdmModel) ? { r: [rdmMan, rdmModel] } : {}),
  };
};

const fixtures = [], files = new Map();
let next = 0;
async function worker() {
  while (next < keys.length) {
    const key = keys[next++];
    files.set(key, await readJson(`fixtures/${key}.json`));
  }
}
await Promise.all(Array.from({ length: 16 }, worker));
let redirects = 0;
for (const [key, j] of files) {
  if (!j.redirectTo) { fixtures.push(entryOf(key, j)); continue; }
  // (a redirect to a redirect: followed to the light itself)
  let to = j.redirectTo, hops = 0;
  while (files.get(to)?.redirectTo && hops++ < 5) to = files.get(to).redirectTo;
  const t = files.get(to);
  if (!t || t.redirectTo) continue;
  const man = key.split('/')[0], target = entryOf(to, t);
  // (the RDM ids stay the light's own: a redirect isn't a second light on the rig)
  delete target.r;
  fixtures.push({ ...target, k: key, n: j.name, m: mans[man]?.name ?? man, to, tn: `${target.m} ${target.n}`, ...(j.reason ? { why: j.reason } : {}) });
  redirects++;
}
fixtures.sort((a, b) => (a.m + a.n).localeCompare(b.m + b.n) || a.k.localeCompare(b.k));

const out = path.join(root, 'public/ofl');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ commit: sha, generated: new Date().toISOString(), fixtures }));
if (!local) fs.writeFileSync(path.join(out, 'LICENSE'), (await (await fetch(raw('LICENSE'))).text()));
console.log(`${fixtures.length} fixtures (${redirects} of them other names for one) -> public/ofl/index.json`);

if (args.includes('--tests')) {
  const dir = path.join(root, 'test/fixtures/ofl');
  fs.mkdirSync(dir, { recursive: true });
  for (const k of TEST_FIXTURES) {
    const j = await readJson(`fixtures/${k}.json`);
    fs.writeFileSync(path.join(dir, k.replace('/', '__') + '.json'), JSON.stringify(j, null, 2));
  }
  console.log(`${TEST_FIXTURES.length} test fixtures -> test/fixtures/ofl/`);
}
