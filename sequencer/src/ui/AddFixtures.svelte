<script lang="ts">
  // Adding lights. One dialog: a search box over the built-in types AND the fixture libraries
  // (2400+ from the Open Fixture Library and QLC+), live as you type; what it finds and the
  // built-in types as tiles, each with its light playing what it can do (FixturePreview: the 3D
  // stage's own models); the one picked big on the right with its modes and channels, how many,
  // where, and Add. A file, your own type, a ring or a matrix: the buttons under the search box.
  import Term from './Term.svelte';
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import FixturePreview from './FixturePreview.svelte';
  import FixtureEditor from './FixtureEditor.svelte';
  import { app, newId } from '../app.svelte';
  import { nextGroupNumber } from '../model/groupnum';
  import { surfaceFromPlan } from '../model/surfaceFromPlan';
  import { perPixel, pxPerUniChoices, spansOf } from '../model/pixelLayout';
  import PixelShapeMaker from './PixelShapeMaker.svelte';
  import { DEFAULT_UNIVERSE, isPyro } from '../model/pyro';
  import { GENERIC, KIND_LABEL, bestMode, caps, kindOf, lightName, modeOf, typeLabel } from '../model/library';
  import { fetchType, isOffline, keepForOffline, keptFixtures, loadCatalog, POPULAR_MAKERS, sawOnline, searchFor, viaSaid, type Entry } from '../library/catalog';
  import { ATTR_LABEL } from './attrs';
  import { FixtureRedirect, importFixtureFile } from '../import/file';
  import { ui } from './ui.svelte';
  import { setThemUp } from './actions';
  import type { FixtureType } from '../model/types';
  import { isPixelType } from '../model/ledCurve';
  import { firstDmx, onPixel, pixelRun, uniRanges, wrongPort } from '../model/portCheck';
  import type { FixtureKind } from '../model/library';

  let { onclose }: { onclose: () => void } = $props();
  const BLURB: Record<string, string> = {
    'gen-dimmer': 'One channel: a dimmer pack, a bulb, house lights.',
    'gen-rgb': 'Red, green, blue. Brightness comes from the colours.',
    'gen-drgb': 'Dimmer first, then RGB. The most common cheap PAR.',
    'gen-rgbd': 'RGB first, then the dimmer.',
    'gen-rgbw': 'RGB plus a white LED for real white.',
    'gen-drgbw': 'Dimmer, RGB and white.',
    'gen-drgbws': 'Dimmer, RGBW and a strobe channel.',
    'gen-rgba': 'RGB plus amber, for warmer colours.',
    'gen-drgbwauvs': 'The 6-in-1 PAR: RGBW, amber, UV, strobe.',
    'gen-cct': 'Dimmer and colour temperature.',
    'gen-wwcw': 'Warm and cool white LEDs.',
    'gen-strobe': 'Dimmer and strobe rate.',
    'gen-fog': 'One channel: fog output.',
    'gen-hazer': 'Haze and fan.',
    'gen-mover8': 'Pan, tilt, dimmer, RGB, strobe, speed.',
    'gen-mover16': 'Fine pan/tilt for smooth moves, RGBW.',
    'gen-drgbsms': 'Dimmer, RGB, strobe, a built-in mode and its speed.',
    'gen-drgbwsms': 'Dimmer, RGBW, strobe, a built-in mode and its speed.',
    'gen-haze1': 'One channel: haze output.',
    'gen-blinder2': 'Two lamps on one dimmer: the audience blinder.',
    'gen-confetti': 'Fires once. Only while the machines are armed.',
    'gen-bubbles': 'Bubbles and the fan that blows them.',
    'gen-flame': 'Fires a flame. Only while the machines are armed.',
    'gen-sparks': 'Cold sparks. Only while the machines are armed.',
    'gen-co2': 'A CO2 jet. Only while the machines are armed.',
    'gen-wash': 'An RGBW wash with zoom, 16-bit pan and tilt.',
    'gen-spotgobo': 'Gobos turning either way, a prism, zoom, focus.',
    'gen-endless': 'Pan and tilt that turn round and round.',
    'gen-roll': 'A third axis: the head turns round its own beam.',
    'gen-headbar4': 'Four heads in a row, each tilting on its own.',
    'gen-winch': 'Height, speed, motion enable: moves only while armed.',
    'gen-profile': 'Two gobo wheels, animation wheel, prisms, iris, frost.',
  };
  // (a pixel strip: what its pixels are and how many channels each takes)
  const stripBlurb = (t: FixtureType) => (t.id.startsWith('gen-strip') ? `One light, ${t.id.endsWith('w') ? '4 channels a pixel (RGBW)' : '3 channels a pixel (RGB)'}, drawn cell by cell.`
    : t.id.startsWith('gen-bar') ? 'A batten of RGB cells: one colour each, or chases along it.' : undefined);
  // the most added in one go (the 512-head promise, R39-7: it was 96, cut without a word)
  const MAX_ADD = 512;
  let typeId = $state('gen-drgb');
  // several strips or bars at once (R39-10): as they come on the plan, a wall standing side by side,
  // or one above the other; how far apart (cm); one surface for the effects (R39-5)
  let lay = $state<'plan' | 'wall' | 'rows'>('plan'), apart = $state(30), asSurface = $state(true);
  // pixels the controller takes a universe (R39-11): as many as fit unless said
  let ppu = $state(0);
  let count = $state(4), universe = $state(0), name = $state('PAR'), mode = $state('');
  let address = $state<number | null>(null);   // empty = next free
  let make = $state(false), shapeMaker = $state(false);
  let err = $state('');
  let fileInput = $state<HTMLInputElement>();

  // ---- the libraries: their index comes once (a few hundred kB), a fixture when it's picked
  let all = $state.raw<Entry[]>([]);
  let libErr = $state('');
  loadCatalog().then((e) => (all = e)).catch(() => (libErr = "Couldn't load the fixture library index (offline?). The built-in types are all here."));
  let q = $state('');
  const query = $derived(q.trim());
  // a library fixture once it has come down, by entry (its tile then plays the real thing)
  let fetched = $state.raw<Record<string, FixtureType>>({});
  const ek = (e: Entry) => `${e.source}:${e.key}`;
  // Offline (a venue without internet): the library fixtures this browser kept from before work, the
  // others can't come down. Said up front, and those tiles say so, instead of failing after the pick.
  let online = $state(!isOffline());
  let kept = $state.raw<Set<string>>(new Set());
  // (the cache can't be read: no tile says kept, which is what offline then finds out anyway; said in the console)
  const lookKept = () => keptFixtures().then((k) => (kept = k)).catch((e) => console.warn('LuxDMX: could not look at the kept library fixtures', e));
  void lookKept();
  $effect(() => {
    const on = () => { sawOnline(); online = true; }, off = () => { online = false; void lookKept(); };
    addEventListener('online', on); addEventListener('offline', off);
    return () => { removeEventListener('online', on); removeEventListener('offline', off); };
  });
  const keptOne = (e: Entry) => (fetched[ek(e)] || kept.has(ek(e)) ? e : e.alt && (fetched[ek(e.alt)] || kept.has(ek(e.alt))) ? e.alt : null);
  const away = (e: Entry) => !online && !keptOne(e);
  // (offline: the kept ones first)
  // (nothing has every word: the ones with the most, and the words left out, said over them, R44-5)
  const searched = $derived(query ? searchFor(all, q, 48) : { hits: [] as Entry[], dropped: [] as string[], of: 0 });
  const found = $derived(searched.hits);
  const results = $derived(online ? found : [...found.filter((e) => !away(e)), ...found.filter(away)]);
  let libType = $state.raw<FixtureType | null>(null);     // the library one picked (in the show once added)
  let chosen = $state.raw<Entry | null>(null);
  let loading = $state.raw<Entry | null>(null);
  let pickNo = 0, countWhenIn = false;
  async function choose(e: Entry) {
    const no = ++pickNo;
    libErr = ''; err = ''; loading = e; chosen = e;
    // (offline, only the other library's copy of it kept: that one)
    const use = online ? e : keptOne(e) ?? e;
    try {
      const t = fetched[ek(use)] ?? await fetchType(use);
      if (no !== pickNo) return;
      fetched = { ...fetched, [ek(use)]: t, [ek(e)]: t };
      if (!kept.has(ek(use))) void lookKept();
      libType = t;
      pick(t.id, t);
      if (countWhenIn) { countWhenIn = false; toCount(); }
    } catch (x) {
      // (the library didn't answer: a Wi-Fi without internet says it's online. From now on it's
      // treated as offline here, the tiles that can't come down say so)
      if (isOffline()) { online = false; void lookKept(); }
      if (no === pickNo) libErr = (x as Error).message + (/offline/.test((x as Error).message) ? '' : ' (needs an internet connection the first time)');
    }
    if (no === pickNo) loading = null;
  }
  // Getting ready at home: the library lights found come down into this browser now, so they can be
  // picked at a venue without internet (each one picked is kept anyway, this does it for all found)
  const unkept = $derived(online ? results.filter((e) => !keptOne(e)) : []);
  // (offline: the ones not kept can't be picked now; said as a count, not as "all kept", R44-11)
  const awayN = $derived(online ? 0 : results.filter(away).length);
  let keeping = $state<{ done: number; of: number } | null>(null);
  async function keepThese() {
    const list = unkept;
    if (!list.length || keeping) return;
    keeping = { done: 0, of: list.length };
    const r = await keepForOffline(list, (done, of) => (keeping = { done, of }));
    keeping = null;
    await lookKept();
    if (isOffline()) online = false;
    ui.toast(r.failed ? `Kept ${list.length - r.failed} of ${list.length} for offline; ${r.failed} couldn't come down (no internet?)` : `Kept ${list.length} for offline: picked at a venue without internet, they come from this browser`, 6000);
  }
  // a library tile before its fixture has come down: a built-in one of its kind plays for it
  const STAND_IN: [RegExp, string][] = [
    [/moving head.*wash|wash.*moving head/i, 'gen-wash'], [/moving head|spot|beam|profile/i, 'gen-spotgobo'], [/scanner/i, 'gen-mover8'],
    [/matrix|pixel|led bar|batten/i, 'gen-bar12'], [/blinder/i, 'gen-blinder2'], [/strobe/i, 'gen-strobe'], [/hazer|haze/i, 'gen-hazer'], [/smoke|fog/i, 'gen-fog'],
    [/dimmer/i, 'gen-dimmer'], [/color changer|colour|par|wash/i, 'gen-drgbw'],
  ];
  const generic = (id: string) => GENERIC.find((t) => t.id === id)!;
  function standIn(e: Entry): FixtureType {
    // (its category first: an "IP Spot" that's a colour changer isn't a moving head)
    const cats = (e.categories ?? []).join(' ');
    return generic((cats && STAND_IN.find(([re]) => re.test(cats))?.[1]) || STAND_IN.find(([re]) => re.test(e.name))?.[1] || 'gen-drgb');
  }
  // what a library entry says about itself, short
  const modesSaid = (e: Entry) => (e.modes?.length ? `${e.modes.length} mode${e.modes.length > 1 ? 's' : ''}, ${Math.min(...e.modes.map((m) => m[1]))}${e.modes.length > 1 && Math.max(...e.modes.map((m) => m[1])) !== Math.min(...e.modes.map((m) => m[1])) ? `-${Math.max(...e.modes.map((m) => m[1]))}` : ''} ch` : '');

  // ---- the built-in and this show's types, and mine from other shows
  const type = $derived(app.types.get(typeId) ?? app.myTypes.find((t) => t.id === typeId) ?? (libType?.id === typeId ? libType : undefined));
  $effect(() => { if (type && !type.modes.some((m) => m.name === mode)) mode = type.modes[0]?.name ?? ''; });
  const width = $derived(modeOf(type, mode)?.channels.length ?? 1);
  const nextFree = $derived(app.nextFree(universe, width));
  const wideSpans = $derived(spansOf({ universe: 0, address: 1, pxPerUni: ppu || undefined }, modeOf(type, mode)).length);
  // a light along a line (a strip, a bar: cells, no ring or matrix): several can go up together
  const lineLight = $derived(!!type && kindOf(modeOf(type, mode)) === 'bar' && !modeOf(type, mode)?.layout);
  // ---- what the box plays where (R39-4): a pixel light goes on its pixel port, a DMX light on a DMX output
  const boxU = $derived((void app.bridgeRev, app.boxUnis()));
  const px = $derived(isPixelType(type, modeOf(type, mode)));
  const ppuChoices = $derived(px ? pxPerUniChoices(modeOf(type, mode), modeOf(type, mode)?.layout) : []);
  // where these would go (each wide one on its own run of universes; smaller ones after what's
  // there, on over the next universes as they fill)
  const planned = $derived.by(() => {
    const u = Math.max(0, universe | 0), n = Math.max(1, Math.min(MAX_ADD, count | 0));
    if (wideSpans > 1) {
      // (from the first free ones at or after it, as Add places them)
      let at = u; while (at < u + 64000 && !app.universesFree(at, wideSpans)) at++;
      return Array.from({ length: n * wideSpans }, (_, k) => at + k);
    }
    if (width > 512 || width < 1) return [u];
    const from = address && address > 0 ? address : Math.max(1, nextFree);
    const first = Math.max(0, Math.floor((513 - from) / width)), per = Math.max(1, Math.floor(512 / width));
    const more = Math.max(0, n - first), unis = 1 + Math.ceil(more / per);
    return Array.from({ length: unis }, (_, k) => u + k);
  });
  const wrong = $derived(wrongPort(px, planned, boxU));
  // the box's first pixel port universes with room for them; for a DMX light its first DMX output
  const freeFor = (u: number, n: number) => (n > 1 || width > 512 ? app.universesFree(u, n) : app.nextFree(u, width) > 0);
  const better = $derived(!boxU ? undefined : px ? pixelRun(boxU, Math.max(1, wideSpans), freeFor) : firstDmx(boxU));
  const portName = $derived((void app.bridgeRev, app.bridges.find((b) => b.state === 'ready' && (b.outputs.length || b.pixels.length))?.name || 'the box'));
  // Lights already on the channels these would take (a template's PARs on 1-24, say).
  const overlaps = $derived.by(() => {
    if (!address || address < 1 || width > 512) return [] as string[];
    const a0 = address, a1 = address + count * width - 1;
    // (the others by where their channels really are: a big matrix runs on over universes, whole pixels each)
    return app.show.fixtures.filter((f) => !f.absent && spansOf(f, app.modeOf(f.id)).some((s) => s.universe === universe && s.at < a1 && a0 - 1 < s.at + s.count)).map((f) => f.name);
  });
  // (only types that can be drawn and added: one broken type, from a backup or an old store, kept this
  // dialog from opening at all, R34-3. Everything is mended on the way in; this is the last guard)
  const usable = (t: FixtureType) => !!t && Array.isArray(t.modes) && t.modes.length > 0 && t.modes.every((m) => m && Array.isArray(m.channels));
  const allTypes = $derived([...GENERIC.filter((t) => !t.id.startsWith('gen-bar') || t.id === 'gen-bar8' || t.id === 'gen-bar12'), ...app.show.fixtureTypes.filter(usable)]);
  // rings and matrices in a row of their own: down in a long list nobody finds them
  const shapeTypes = $derived(allTypes.filter((t) => t.modes[0]?.layout));
  const shownTypes = $derived(allTypes.filter((t) => !t.modes[0]?.layout));
  // My fixtures from other shows (the ones this show has already are listed with the rest).
  const mine = $derived(app.myTypes.filter((t) => usable(t) && !app.show.fixtureTypes.some((x) => x.id === t.id)));
  // the built-in ones a search finds ("generic moving head", "gobo", "strobe"): by their name, what
  // they are and their channels, at the start of a word ("robe" isn't a strobe)
  const builtIn = $derived.by(() => {
    // (split like the text it's matched with: "6-in-1" is 6, in, 1, and a digit alone counts)
    const words = query.toLowerCase().replace(/\bgeneric\b/g, '').replace(/[^a-z0-9]+/g, ' ').split(/\s+/).filter((w) => w.length > 1 || /\d/.test(w));
    if (!words.length) return [];
    return [...allTypes, ...mine].filter((t) => {
      const m = modeOf(t, ''), k = kindOf(m);
      const text = ` ${typeLabel(t)} ${KIND_LABEL[k]} ${BLURB[t.id] ?? ''} ${m?.channels.map((c) => c.attr).join(' ')}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
      return words.every((w) => text.includes(' ' + w));
    }).slice(0, 8);
  });

  // a search shows other lights than the one picked before it: nothing to add until one of them is
  // picked (it said "Add 4 × PAR" under 30 lasers, and the big button added PARs)
  const hidden = $derived(!!query && !builtIn.some((t) => t.id === typeId) && !(libType?.id === typeId && !!chosen && results.some((e) => ek(e) === ek(chosen!) || (!!e.alt && ek(e.alt) === ek(chosen!)))));

  // The coloured dots on a type card: what light it makes, and whether it moves.
  const DOT: Record<string, [string, string]> = {
    intensity: ['#d7dde6', 'dimmer'], red: ['#ff3b3b', 'red'], green: ['#3bff5c', 'green'], blue: ['#3b6bff', 'blue'],
    white: ['#ffffff', 'white'], amber: ['#ffae2b', 'amber'], uv: ['#9a5bff', 'UV'], cyan: ['#00e5ff', 'cyan'], magenta: ['#ff3bd8', 'magenta'],
    yellow: ['#fff23b', 'yellow'], warmWhite: ['#ffc98a', 'warm white'], coolWhite: ['#d8ecff', 'cool white'], colorWheel: ['conic-gradient(red,yellow,lime,cyan,blue,magenta,red)', 'colour wheel'],
  };
  const dots = (t: FixtureType) => {
    const attrs = new Set(modeOf(t, '')?.channels.map((c) => c.attr));
    return Object.entries(DOT).filter(([a]) => attrs.has(a as never)).map(([, d]) => d);
  };
  // what it can do, as a few words (the tile's chips; the preview says the rest)
  const CAN: [string, string][] = [['pan', 'pan/tilt'], ['gobo', 'gobos'], ['prism', 'prism'], ['zoom', 'zoom'], ['strobe', 'strobe'], ['colorWheel', 'colour wheel'], ['animation', 'animation'], ['iris', 'iris'], ['frost', 'frost'], ['hoist', 'hoist']];
  const can = (t: FixtureType) => { const a = new Set(modeOf(t, '')?.channels.map((c) => c.attr)); return CAN.filter(([x]) => a.has(x as never)).map(([, w]) => w).slice(0, 4); };
  // a ring or a matrix: how it's laid out, so you can tell which is yours
  const shapeBlurb = (t: FixtureType) => {
    const l = t.modes[0]?.layout;
    if (!l) return undefined;
    if (l.kind === 'matrix') {
      const corner = { tl: 'top left', tr: 'top right', bl: 'bottom left', br: 'bottom right' }[l.from ?? 'tl'];
      return `Data in at the ${corner}, ${l.zigzag ? 'in a zigzag ' : ''}along the ${l.vertical ? 'columns' : 'rows'}. Wired or hung differently? Its LEDs tab turns it, mirrors it, or finds the wiring on the real one.`;
    }
    return l.rings.length > 1 ? `Rings of ${l.rings.join(', ')}, data in at the rim. Common as a round AliExpress disc.` : 'One light with a shape, so effects can draw on it.';
  };
  const blurbOf = (t: FixtureType) => BLURB[t.id] ?? shapeBlurb(t) ?? stripBlurb(t) ?? `${t.modes.length} mode${t.modes.length > 1 ? 's' : ''}, from ${t.source === 'ofl' ? 'the Open Fixture Library' : t.source === 'qxf' ? 'QLC+' : t.source === 'gdtf' ? 'a GDTF file' : 'your own'}.`;
  // (a ring, a disc or a matrix said "Pixel bar": its layout says what it is)
  function kindTitle(t: FixtureType, k: FixtureKind) {
    const lay = modeOf(t, '')?.layout;
    return !lay ? KIND_LABEL[k] : lay.kind === 'matrix' ? 'Pixel matrix' : lay.rings.length > 1 ? 'Pixel disc' : 'Pixel ring';
  }
  // The keyboard: arrows move between the tiles (by where they are), Enter or Space picks one and
  // goes on to How many (it took some 60 Tabs to get from a type to Add)
  function cardKey(e: KeyboardEvent) {
    const here0 = e.currentTarget as HTMLElement;
    const cards = () => [...here0.closest('[role=dialog]')!.querySelectorAll<HTMLElement>('.tcard')].filter((b) => b.offsetParent);
    // (Home and End: the first and the last card)
    if (e.key === 'Home' || e.key === 'End') { const c = cards(); e.preventDefault(); (e.key === 'Home' ? c[0] : c[c.length - 1])?.focus(); return; }
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d) return;
    e.preventDefault();
    const c = (b: HTMLElement) => { const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    const from = c(here0);
    let best: HTMLElement | undefined, bd = Infinity;
    for (const b of cards()) {
      if (b === here0) continue;
      const p = c(b), along = (p.x - from.x) * d[0] + (p.y - from.y) * d[1];
      if (along <= 4) continue;
      const dist = along + 3 * Math.abs((p.x - from.x) * d[1] - (p.y - from.y) * d[0]);
      if (dist < bd) { bd = dist; best = b; }
    }
    // (up from the first row: back to the search box)
    if (!best && d[1] === -1) { searchBox?.focus(); return; }
    best?.focus();
  }
  let searchBox = $state<HTMLInputElement>();
  const toCount = () => setTimeout(() => { const el = document.querySelector<HTMLInputElement>('[role=dialog] input[aria-label="How many"]'); el?.focus(); el?.select(); });
  function pick(id: string, given?: FixtureType) {
    typeId = id;
    err = '';                                   // (another type picked: an old problem doesn't stand over it)
    likePick = null;
    if (!given) { libType = null; chosen = null; }
    const t = given ?? app.types.get(id) ?? app.myTypes.find((x) => x.id === id);
    const k = kindOf(modeOf(t, ''));
    name = lightName(t);
    // (a mode with a dimmer, as Replace and My lights pick: the first is often the short one, no fades)
    if (given) mode = bestMode(given).name ?? '';
    // People own PARs in fours, heads in pairs, and one fog machine.
    count = k === 'fog' || k === 'sfx' || k === 'laser' || k === 'strobe' ? 1 : k === 'mover' ? 2 : k === 'bar' ? 2 : 4;
    // (strips go up as a wall unless asked otherwise; a batten of cells lies on the plan as before)
    lay = t?.id.startsWith('gen-strip') ? 'wall' : 'plan'; ppu = 0;
    // a ring or a matrix: one, called what it is
    const shape = modeOf(t, '')?.layout;
    if (shape) { count = 1; if (t?.source === 'generic') name = shape.kind === 'matrix' ? 'Matrix' : shape.rings.length > 1 ? 'Disc' : 'Ring'; }
    // a pyro node: one, on a universe of its own (100 by default, Art-Net 100 / sACN 101), never in
    // the lights' universe (model/pyro.ts DEFAULT_UNIVERSE)
    // (named with its number from the start, "OpenFireworks 1", R47-10)
    if (isPyro(modeOf(t, ''))) {
      count = 1; universe = DEFAULT_UNIVERSE; address = null;
      const n = Math.max(0, ...app.show.fixtures.map((f) => Number(/^OpenFireworks (\d+)$/.exec(f.name)?.[1] ?? 0)));
      name = `OpenFireworks ${n + 1}`;
      return;
    }
    // (the box said where its pixel port is: a pixel light goes there, the first free universes on
    // it; a DMX light picked after one leaves the pixel port for a DMX output, R39-4)
    const u = app.boxUnis(), m = modeOf(t, given ? mode : '');
    if (u && t) {
      const isPx = isPixelType(t, m), w = m?.channels.length ?? 1, need = spansOf({ universe: 0, address: 1 }, m).length;
      const free = (x: number, n: number) => (n > 1 || w > 512 ? app.universesFree(x, n) : app.nextFree(x, w) > 0);
      if (isPx) { const r = pixelRun(u, Math.max(1, need), free); if (r !== undefined) { universe = r; address = null; } }
      else if (onPixel(u, universe | 0)) { const d = firstDmx(u); if (d !== undefined) { universe = d; address = null; } }
    }
  }
  // the search box: Down into the tiles, Enter takes the first one found (Enter again: How many)
  function searchKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); document.querySelector<HTMLElement>('[role=dialog] .tcard')?.focus(); return; }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    // (the first tile you see: the built-in ones come first, a library hit only when none fits; it
    // took the library's, a hazer from a maker instead of the Hazer shown first)
    const b = builtIn[0], r = results[0];
    if (b && b.id === typeId) return toCount();
    if (r && chosen && (chosen === r || chosen === r.alt || chosen.key === r.key)) {
      if (!loading && libType) return toCount();
      countWhenIn = true; return;                                      // (still coming down: How many once it's in)
    }
    // (one Enter, every time: picked and on to How many; the second time round it only picked, and the
    // count went into the search)
    if (b) { pick(b.id); return toCount(); }
    if (r) return void choose(r);
  }
  // In the looks: new lights can do what one that's there does (a template's looks with your own
  // lights). Offered when there are looks; a light of the same type first, then of the same kind.
  const hasLooks = $derived(app.show.cueLists.some((l) => l.cues.length));
  const likes = $derived.by(() => {
    if (!hasLooks || !type) return [];
    const k = kindOf(modeOf(type, mode)), c = caps(modeOf(type, mode));
    const inLooks = (id: string) => app.show.cueLists.some((l) => l.cues.some((q) => q.values[id]));
    const score = (f: { id: string; typeId: string; universe: number }) => {
      if (!inLooks(f.id)) return 0;
      if (f.typeId === typeId) return f.universe === universe ? 3 : 2.5;
      const m = app.modeOf(f.id);
      return kindOf(m) === k ? 2 : !!caps(m).color === !!c.color && k !== 'fog' && kindOf(m) !== 'fog' ? 1 : 0;
    };
    return app.show.fixtures.map((f) => ({ f, s: score(f) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  });
  const LIKE_GROUPS = [['The same light', 2.5, 9], ['The same kind', 2, 2.5], ['Others', 0, 2]] as const;
  const manyUnis = $derived(new Set(app.show.fixtures.map((f) => f.universe)).size > 1);
  // null: the suggestion, a light of the same type or kind on the same universe (a different kind,
  // or lights on another universe, the hall's bars next to the church's PARs: offered, not chosen)
  let likePick = $state<string | null>(null);
  const like = $derived(likePick ?? (likes[0] && likes[0].s >= 2 && likes[0].f.universe === universe ? likes[0].f.id : ''));
  // (a group of them, for one tap later: not when they join the groups of the light they're like)
  let grouped = $state(true);
  // On channels another light has: the button says so ("Add anyway") and only a click on it adds;
  // Enter in a field points at the note instead (a doubled dimmer is fine, an accident isn't)
  let nudge = $state(0);
  async function add(anyway = false) {
    if (overlaps.length && !anyway) { nudge++; return; }
    // (pixel data onto a DMX line while the box has a pixel port for it: asked first, with where it
    // belongs. A box without one may feed a DMX pixel decoder on purpose: said, not asked)
    if (px && wrong.length && boxU?.pixel.size && !(await ui.confirm(`Put pixel data on ${portName}'s DMX output?`,
      `Universe ${uniRanges(wrong)} ${wrong.length > 1 ? 'go' : 'goes'} out of ${portName}'s DMX output${wrong.length > 1 ? 's' : ''}. Every DMX light on ${wrong.length > 1 ? 'those lines' : 'that line'} gets the LED colours as its channels: they flash, move, a fog machine or a strobe can go off.${better !== undefined ? ` The pixel port plays universe ${better}.` : ''}`, 'Add it there anyway', true))) return;
    err = '';
    const my = app.myTypes.find((t) => t.id === typeId);
    let id = typeId;
    if (my && !app.show.fixtureTypes.some((t) => t.id === typeId)) id = app.addType(my);
    else if (libType && libType.id === typeId && !app.show.fixtureTypes.some((t) => t.id === typeId)) id = app.addType(libType);
    const before = app.show.fixtures.length;
    const want = Math.max(1, Math.min(MAX_ADD, count | 0)), u = Math.max(0, universe | 0);
    const laid = lineLight && want > 1 && lay !== 'plan' ? lay : undefined;
    err = app.addFixtures(id, mode, want, u, name.trim() || 'Fixture', address && address > 0 ? address : undefined, { pxPerUni: ppu || undefined, lay: laid, gap: Math.max(1, apart | 0) / 100 });
    // (with no address typed, the ones that don't fit go on the next universe, as the dialog said:
    // 2 of 4 went in and the rest silently didn't, review 15; addFixtures does that itself now)
    const n = app.show.fixtures.length - before;
    const per = new Map<number, number>();
    for (const f of app.show.fixtures.slice(before)) per.set(f.universe, (per.get(f.universe) ?? 0) + 1);
    const split = per.size > 1 && wideSpans <= 1 ? ` (${[...per].map(([x, k]) => `${k} on universe ${x}`).join(', ')})` : '';
    if (n) {
      app.selected = app.show.fixtures.slice(before).map((f) => f.id);
      const src = like ? app.show.fixtures.find((f) => f.id === like) : undefined;
      const cues = src ? app.playAlong(app.selected, src.id) : 0;
      if (grouped && n > 1 && !cues) {
        const called = name.trim() || 'Fixture', g = app.show.groups.find((x) => x.name === called);
        if (g) g.fixtures = [...g.fixtures, ...app.selected]; else app.show.groups.push({ id: newId('g'), name: called, fixtures: [...app.selected], num: nextGroupNumber(app.show.groups) });
        // (put up together: one surface, laid out from where they now hang, R39-5)
        const made = g ?? app.show.groups[app.show.groups.length - 1];
        if (laid && asSurface) made.surface = { at: surfaceFromPlan(app.show, made, (x) => app.modeOf(x)) };
      }
      // (a lamp's aim and setup; never for a pyro node, which gets the way to fire it instead, R47-10)
      const addedLamps = app.selected.filter((x) => app.kinds[x] !== 'fog' && app.kinds[x] !== 'sfx' && app.kinds[x] !== 'laser' && !isPyro(app.modeOf(x)));
      const pyroAdded = app.selected.some((x) => isPyro(app.modeOf(x)));
      ui.toast(cues ? `Added ${n} × ${name}. In your ${cues} look${cues === 1 ? '' : 's'} they do what ${src!.name} does (Ctrl+Z takes it back)` : `Added ${n} × ${name}${split}${n < want ? `; ${want - n} didn't fit` : ''}`, 8000, addedLamps.length ? { label: n > 1 ? 'Set them up' : 'Set it up', run: () => setThemUp(addedLamps) } : pyroAdded ? { label: 'How to fire it', run: () => (ui.modal = 'pyro') } : undefined);
      onclose();
      // (the keyboard goes on in the fixture list, the new lights selected there: Ctrl+A, the
      // arrows; the button that opened this may be gone, "Add your first lights")
      setTimeout(() => document.querySelector<HTMLElement>('.fl .olist')?.focus({ preventScroll: true }));
    }
  }
  async function file() {
    const f = fileInput?.files?.[0];
    if (fileInput) fileInput.value = '';
    if (!f) return;
    err = '';                                   // (the last file's problem isn't this one's)
    const notes: string[] = [];
    try {
      const t = await importFixtureFile(f, notes);
      // (R57-8: a corrected file for a type this show uses: offered in its place, not as "(2)" next to it)
      const old = app.olderType(t);
      const how = old ? await ui.choose(`${typeLabel(old)} in this show is older`, `${f.name} has other channels or modes than the ${typeLabel(old)} your lights use. In its place, every light of it gets the new one and keeps what it does in the looks (one Undo).`, 'Use the new one here', 'Add it next to it') : null;
      if (old && how === null) return;
      if (how === 'ok') { ui.toast(app.useNewType(t), 8000, { label: 'Undo', run: () => app.undo() }); pick(old!.id); }
      else pick(app.addType(t));
    } catch (e) {
      // (a redirect: the light it points to, from the library; offline from this browser if it was kept)
      if (e instanceof FixtureRedirect) {
        const to = all.find((x) => x.source === 'ofl' && x.key === e.to && !x.via);
        if (to) { ui.toast(`${f.name} points to ${to.manufacturer} ${to.name} (${e.reason === 'FixtureRenamed' ? 'the same light, renamed' : 'the same light under another name'}): that one is picked`, 8000); await choose(to); return; }
      }
      // (the light picked before isn't what this file was: no "Add 4 × PAR" left over it, R44-6)
      typeId = ''; libType = null; chosen = null;
      err = (e as Error).message; return;
    }
    if (notes.length) ui.toast(`${f.name}, put right: ${notes.slice(0, 3).join('; ')}${notes.length > 3 ? '; …' : ''}`, 10000);
  }
  // the tile under the pointer or the keyboard plays at full speed
  let hot = $state('');
  // (from the gallery's Add: that light picked)
  if (ui.addType) { const id = ui.addType; ui.addType = null; queueMicrotask(() => pick(id)); }
  const picked = $derived(modeOf(type, mode));
</script>

{#snippet typeCard(t: FixtureType, mineToo = false)}
  {@const k = kindOf(modeOf(t, ''))}
  <div class="tw">
    <button class="tcard" class:cur={t.id === typeId} onclick={(e) => { pick(t.id); if (e.detail === 0) toCount(); }} onkeydown={cardKey} title={kindTitle(t, k)} aria-pressed={t.id === typeId} data-type={t.id}
            onpointerenter={() => (hot = t.id)} onpointerleave={() => { if (hot === t.id) hot = ''; }} onfocus={() => (hot = t.id)} onblur={() => { if (hot === t.id) hot = ''; }}>
      <span class="pvbox"><FixturePreview type={t} hover={hot === t.id} /><span class="kind">{kindTitle(t, k)}</span></span>
      <span class="tt"><b>{t.source === 'generic' ? t.model : typeLabel(t)}</b>
        <span class="faint">{blurbOf(t)}</span></span>
      <span class="foot">
        <span class="chip">{modeOf(t, '')?.channels.length} ch</span>
        {#each can(t) as w (w)}<span class="chip can">{w}</span>{/each}
        <span class="dots">{#each dots(t) as [c, title] (title)}<span class="dot" style="background:{c}" {title}></span>{/each}</span>
      </span>
    </button>
    {#if mineToo}<button class="ghost forget" title="Forget it in this browser (shows that use it keep their copy)" aria-label="Forget {typeLabel(t)}" onclick={() => app.forgetMyType(t.id)}><Icon name="close" size={12} /></button>{/if}
  </div>
{/snippet}

{#snippet libCard(e: Entry)}
  {@const real = fetched[ek(e)]}
  {@const on = !!chosen && !!libType && (chosen === e || chosen === e.alt || chosen.key === e.key) && typeId === libType.id}
  <div class="tw">
    <button class="tcard lib" class:cur={on} class:busy={loading === e} class:away={away(e)} disabled={away(e)} title={away(e) ? "Offline: this one wasn't picked before on this browser, it needs the internet once" : undefined} onclick={(ev) => { void choose(e).then(() => { if (ev.detail === 0) toCount(); }); }} onkeydown={cardKey} aria-pressed={on} data-entry={ek(e)}
            onpointerenter={() => (hot = ek(e))} onpointerleave={() => { if (hot === ek(e)) hot = ''; }} onfocus={() => (hot = ek(e))} onblur={() => { if (hot === ek(e)) hot = ''; }}>
      <span class="pvbox"><FixturePreview type={real ?? standIn(e)} hover={hot === ek(e)} />
        <span class="kind">{e.categories?.[0] ?? 'Fixture'}</span>
        {#if !real}<span class="stand" title="A built-in one of its kind plays until this one has come down (pick it)">like this</span>{/if}
        {#if loading === e}<span class="stand">loading…</span>{/if}</span>
      <span class="tt"><span class="man">{e.manufacturer}</span><b>{e.name}</b>{#if e.via}<span class="faint via">{viaSaid(e)}</span>{/if}</span>
      <span class="foot">
        {#if away(e)}<span class="chip">needs internet</span>{/if}
        {#if modesSaid(e)}<span class="chip">{modesSaid(e)}</span>{/if}
        <span class="src {e.source}">{e.source === 'ofl' ? 'OFL' : 'QLC+'}</span>{#if e.alt}<span class="src {e.alt.source}">{e.alt.source === 'ofl' ? 'OFL' : 'QLC+'}</span>{/if}
        {#if real}{#each can(real) as w (w)}<span class="chip can">{w}</span>{/each}{/if}
      </span>
    </button>
  </div>
{/snippet}

{#if make}<FixtureEditor onclose={() => (make = false)} onsaved={(id, _maps, tried) => { pick(id); if (tried) { universe = tried.universe; address = tried.address; count = 1; } }} />
{:else if shapeMaker}<PixelShapeMaker onclose={() => (shapeMaker = false)} onsaved={(id) => pick(id)} />
{:else}
<Modal title="Add fixtures" {onclose} wide xl top>
  <div class="cols">
    <div class="main">
      <div class="search">
        <Icon name="search" size={18} />
        <!-- svelte-ignore a11y_autofocus (the dialog is for finding a light: the box is where it starts) -->
        <input type="search" bind:this={searchBox} bind:value={q} onkeydown={searchKey} autofocus aria-label="Search fixtures"
               placeholder="A maker, a model, or what it is: 'cameo flat', 'robin spot', 'moving head', 'gobo'" />
        <span class="n">{all.length ? `${all.length + allTypes.length} fixtures` : libErr ? '' : 'loading…'}</span>
      </div>
      <div class="row sources">
        <button onclick={() => fileInput?.click()}><Icon name="upload" />GDTF / QLC+ / OFL file…</button>
        <button onclick={() => (make = true)}><Icon name="wizard" />Make my own…</button>
        <button onclick={() => (shapeMaker = true)}><Icon name="sun" />Ring, matrix or strip…</button>
        <button class="ghost" onclick={() => (ui.modal = 'gallery')}><Icon name="image" />What the 3D stage draws</button>
        <input type="file" accept=".gdtf,.qxf,.json" bind:this={fileInput} onchange={file} hidden />
      </div>
      {#if !online}<p class="offline" role="status">Offline: only lights picked before and the generic ones. (Getting ready at home: search your lights while online and press Keep these for offline, or pick each once. They're kept in this browser.){#if typeof navigator === 'undefined' || navigator.onLine !== false} <button class="ghost link" onclick={() => { sawOnline(); online = true; }} title="The library didn't answer before: try it again">Try the internet again</button>{/if}</p>{/if}
      {#if libErr}<p class="err">{libErr}</p>{/if}

      {#if query}
        <!-- found: the built-in ones first (nothing to download), then the libraries' -->
        {#if builtIn.length}
          <h3 class="mh">Built in <span class="faint">(no download)</span></h3>
          <div class="types builtin">{#each builtIn as t (t.id)}{@render typeCard(t)}{/each}</div>
        {/if}
        {#if results.length}
          <h3 class="mh">From the libraries <span class="faint">({results.length}{results.length === 48 ? '+' : ''} found; Open Fixture Library and QLC+)</span>
            {#if keeping}<span class="keepn" role="status">Keeping for offline… {keeping.done}/{keeping.of}</span>
            {:else if unkept.length}<button class="ghost keepoff" onclick={keepThese} title="Bring these {unkept.length} down into this browser now, so they can be picked at a venue without internet">Keep {unkept.length === 1 ? 'this one' : `these ${unkept.length}`} for offline</button>
            {:else if !online && awayN}<span class="keepn faint">{awayN === results.length ? (awayN === 1 ? 'needs the internet once' : 'these need the internet once') : `${awayN} of these need the internet once`}</span>
            {:else}<span class="keepn faint">all kept for offline</span>{/if}</h3>
          {#if searched.dropped.length}<p class="muted partly" role="status">Nothing has all {searched.of} words. These have {searched.of - searched.dropped.length} of them, without "{searched.dropped.join('", "')}".</p>{/if}
          <div class="types results">{#each results as e (ek(e) + (e.via ? `~${e.via.key}` : ''))}{@render libCard(e)}{/each}</div>
        {:else if all.length && !builtIn.length}
          <p class="muted none">Nothing found for "{query}". Not every fixture is in a library: <button onclick={() => (make = true)}>Make my own…</button> makes one from its manual's channel table.</p>
        {/if}
      {:else}
        <p class="hint">Not sure which it is? The channel table in the manual ("CH1 dimmer, CH2 red…") tells you. Or type its maker:</p>
        <div class="makers">{#each POPULAR_MAKERS as m (m)}<button class="sm" onclick={() => { q = m + ' '; searchBox?.focus(); }}>{m}</button>{/each}</div>
        {#if app.brokenTypes.length}
          <p class="warn broken" role="status">{app.brokenTypes.length === 1 ? `"${app.brokenTypes[0].name}" in My fixtures is broken` : `${app.brokenTypes.length} fixture types in My fixtures are broken`} (from a damaged backup or file) and can't be used. <button class="sm" onclick={() => app.forgetBrokenTypes()}>Forget {app.brokenTypes.length === 1 ? 'it' : 'them'}</button></p>
        {/if}
        {#if mine.length}
          <h3 class="mh">My fixtures <span class="faint">(made or imported before, kept in this browser)</span> <button class="ghost link sm" onclick={() => (ui.modal = 'myFixtures')}>Manage…</button></h3>
          <div class="types mine">{#each mine as t (t.id)}{@render typeCard(t, true)}{/each}</div>
        {/if}
        <!-- (the usual lights first: dimmers, PARs, heads; the pixel rings and matrices after them) -->
        <h3 class="mh">{mine.length ? "Generic and this show's" : 'Generic lights'} <span class="faint">(PARs, dimmers, heads, bars, machines)</span></h3>
        <div class="types">{#each shownTypes as t (t.id)}{@render typeCard(t)}{/each}</div>
        <h3 class="mh">LED rings and matrices <span class="faint">(WS2812: one light with a shape)</span></h3>
        <div class="types shapes">{#each shapeTypes as t (t.id)}{@render typeCard(t)}{/each}</div>
      {/if}
      <p class="faint credit">Libraries: Open Fixture Library (MIT) and QLC+ (Apache 2.0). The previews are the 3D stage's own lights.</p>
    </div>

    <!-- svelte-ignore a11y_no_static_element_interactions (Enter in any of its fields adds, as in a form) -->
    <div class="side" data-source={libType && typeId === libType.id && chosen ? chosen.source : undefined} onkeydown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && type) { e.preventDefault(); add(); } }}>
      {#if type}<div class="bigpv"><FixturePreview {type} {mode} hover /></div>{/if}
      <h2>{type ? typeLabel(type) : ''}</h2>
      {#if libType && typeId === libType.id && chosen?.alt}
        <p class="faint small2">Both libraries have this one; this is the {chosen.source === 'ofl' ? 'Open Fixture Library' : 'QLC+'} one{chosen.source === 'ofl' ? ' (usually more detailed)' : ''}.
          <button class="ghost link" onclick={() => choose(chosen!.alt!)}>Use the {chosen.alt.source === 'qlc' ? 'QLC+' : 'OFL'} definition instead</button></p>
      {/if}
      {#if type && type.modes.length > 1}
        <label><Term t="Mode" /> <select bind:value={mode} aria-label="Mode">{#each type.modes as m (m.name)}<option value={m.name}>{m.name} ({m.channels.length} ch)</option>{/each}</select></label>
      {/if}
      {#if picked && type?.source !== 'generic'}
        <details class="chd" open={picked.channels.length <= 40}>
          <summary>Its {picked.channels.length} channels <span class="faint">(compare with the manual)</span></summary>
          <ol class="chs">{#each picked.channels as c, i (i)}{@const what = c.fine ? 'fine' : ATTR_LABEL[c.attr] ?? c.attr}<li><span class="n">{i + 1}</span>{c.name}{#if what.toLowerCase() !== c.name.toLowerCase()}<span class="faint">{what}</span>{/if}</li>{/each}</ol>
        </details>
      {/if}
      <label>How many <input type="number" min="1" max={MAX_ADD} bind:value={count} aria-label="How many" /></label>
      {#if count > MAX_ADD}<p class="err" role="status">At most {MAX_ADD} at once: Add puts in {MAX_ADD}, then add the rest.</p>{/if}
      {#if lineLight && count > 1}
        <!-- (several strips: a wall standing side by side, or stacked, instead of flat in rows on the plan, R39-10) -->
        <label>Put them up <select bind:value={lay} aria-label="Put them up">
          <option value="wall">side by side, standing (a wall)</option>
          <option value="rows">one above the other, lying across</option>
          <option value="plan">on the plan as usual</option>
        </select></label>
        {#if lay !== 'plan'}<label>Apart <span class="addr"><input type="number" min="1" max="500" bind:value={apart} aria-label="Apart (cm)" /> cm</span></label>{/if}
      {/if}
      <label>Name <input bind:value={name} aria-label="Name" /></label>
      <label title="The universe number of your LuxDMX output, counted from 0 as Art-Net does. sACN counts from 1: this is sACN universe {(universe || 0) + 1}">Universe <input type="number" min="0" max="32767" bind:value={universe} aria-label="Universe" /> <span class="faint sacn">sACN {(universe || 0) + 1}</span></label>
      {#if ppuChoices.length}
        <label title="How many pixels your controller takes on each universe before it goes on to the next. A LuxDMX pixel port and most controllers take as many as fit (170 RGB, 128 RGBW).">Pixels a universe
          <select aria-label="Pixels a universe" value={String(ppu || Math.floor(512 / perPixel(modeOf(type, mode))))} onchange={(e) => { const v = +(e.target as HTMLSelectElement).value; ppu = v === Math.floor(512 / perPixel(modeOf(type, mode))) ? 0 : v; }}>
            {#each ppuChoices as c (c.n)}<option value={String(c.n)}>{c.label}</option>{/each}
          </select></label>
      {/if}
      {#if width > 512 || wideSpans > 1}
        <p class="faint">{width > 512 && !ppu ? 'Too big for one universe' : `${ppu} pixels a universe`}, so each runs on over the next ones ({wideSpans} universes, whole pixels on each), from the first free ones at or after universe {universe}. Set your box's pixel port to the same universe.</p>
      {:else}
      <label>Start address <input type="number" min="1" max="512" bind:value={address} aria-label="Start address" placeholder={nextFree > 0 ? `next free: ${nextFree}` : 'universe full'} /></label>
      {#if address && address > 0 && address + count * width - 1 > 512}
        <!-- (a universe ends at 512: said before Add, with where they'd fit) -->
        <p class="err" role="status">{address} to {address + count * width - 1} runs past 512, the last channel of a universe. Start at {Math.max(1, 513 - count * width)} at most, or put them on universe {universe + 1}.
          <button class="ghost link" onclick={() => (address = Math.max(1, 513 - count * width))}>Start at {Math.max(1, 513 - count * width)}</button></p>
      {:else}
      <p class="faint">{address && address > 0 ? `${address} to ${address + count * width - 1}.` : nextFree > 0 && wideSpans <= 1 && nextFree + count * width - 1 > 512 ? `Only ${Math.floor((513 - nextFree) / width)} fit from ${nextFree}${universe ? ` on universe ${universe}` : ''}; the other ${count - Math.floor((513 - nextFree) / width)} go on universe ${(universe | 0) + 1}.` : nextFree > 0 ? `They get ${nextFree} to ${nextFree + count * width - 1}${universe ? ` on universe ${universe}` : ''}.` : `Universe ${universe} is full.`}
        {count} × {width} channels = {count * width}.</p>
      {/if}
      {/if}
      {#if wrong.length}
        <!-- (the wrong kind of port: pixel data on a DMX line, a DMX light where only LEDs listen; R39-4) -->
        <p class="err" role="alert" data-testid="wrong-port">{#if px}Universe {uniRanges(wrong)} {wrong.length > 1 ? 'are' : 'is'} {portName}'s DMX output{wrong.length > 1 ? 's' : ''}: pixel data there makes every DMX light on {wrong.length > 1 ? 'those lines' : 'that line'} flash and move (a fog machine or a strobe too).{boxU?.pixel.size ? ` Its pixel port plays universe ${uniRanges([...boxU.pixel])}.` : ' It has no pixel port set up (fine if the strip hangs on a DMX pixel decoder).'}
          {:else}Universe {uniRanges(wrong)} {wrong.length > 1 ? 'are' : 'is'} {portName}'s pixel port, not a DMX output: a DMX light there gets nothing.{boxU?.dmx.size ? ` Its DMX output${boxU.dmx.size > 1 ? 's play' : ' plays'} universe ${uniRanges([...boxU.dmx])}.` : ''}{/if}
          {#if better !== undefined}<button class="ghost link" onclick={() => { universe = better!; address = null; }}>Use universe {better}</button>{/if}</p>
      {/if}
      {#if overlaps.length}
        {#key nudge}<p class="err" class:nudge={nudge > 0} role="status">These would share channels with {overlaps.length > 4 ? `${overlaps.slice(0, 4).join(', ')} and ${overlaps.length - 4} more` : overlaps.join(', ')}.
          {#if nextFree > 0}<button class="ghost link" onclick={() => (address = nextFree)}>Use {nextFree}, the next free one</button>{/if}
          Or remove those lights first (they may be a template's).</p>{/key}
      {/if}
      {#if hasLooks}
        <label title="New lights are dark in the looks you have until you set them. Here they can do what one of your lights does in every look.">In the looks
          <select value={like} onchange={(e) => (likePick = (e.target as HTMLSelectElement).value)} aria-label="In the looks">
            <option value="">not yet (dark until you set them)</option>
            <!-- by how alike they are; the universe when the rig has more than one (the hall's bars vs the church's PARs) -->
            {#each LIKE_GROUPS as [label, lo, hi] (label)}
              {@const some = likes.filter((x) => x.s >= lo && x.s < hi)}
              {#if some.length}<optgroup {label}>{#each some as { f } (f.id)}<option value={f.id}>like {f.name}{manyUnis ? ` (universe ${f.universe})` : ''}</option>{/each}</optgroup>{/if}
            {/each}
          </select></label>
        <p class="faint small">{like ? 'They get its part in every look, its groups and effects.' : 'Your looks leave them dark until you set them.'}</p>
      {/if}
      {#if count > 1 && !like}<label class="gr"><input type="checkbox" bind:checked={grouped} /> Make them a group</label>{/if}
      {#if count > 1 && !like && grouped && lineLight && lay !== 'plan'}<label class="gr" title="Text, pictures and the pixel shows on the group run across all of them, not on each alone (the group's menu changes it)"><input type="checkbox" bind:checked={asSurface} /> …one surface for the effects</label>{/if}
      {#if err}<p class="err">{err}</p>{/if}
      <!-- (a long name ends in … inside the button, the whole of it on hover) -->
      {#if hidden}<button class="primary big" disabled title="Pick one of the lights found"><Icon name="plus" /><span class="what">Pick one of them first</span></button>
      {:else}<button class="primary big" class:anyway={overlaps.length > 0} onclick={() => add(true)} title={overlaps.length ? `Add ${count} × ${name} on channels other lights have` : `Add ${count} × ${name}`} disabled={!type}><Icon name="plus" /><span class="what">{overlaps.length ? `Add anyway, sharing channels` : `Add ${count} × ${name}`}</span></button>{/if}
    </div>
  </div>
</Modal>
{/if}

<style>
  .cols { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 1.1rem; }
  .main { min-width: 0; }
  .search { display: flex; align-items: center; gap: .5rem; padding: .15rem .7rem; border: 1px solid var(--line2); border-radius: var(--radius); background: var(--bg2); position: sticky; top: 0; z-index: 2; color: var(--muted); }
  .search:focus-within { border-color: var(--accent); }
  .search input { flex: 1; min-width: 0; border: 0; background: transparent; font-size: 1rem; padding: .55rem 0; outline: none; box-shadow: none; }
  .search .n { font-size: .8rem; color: var(--faint); white-space: nowrap; }
  .sources { margin: .55rem 0 .2rem; flex-wrap: wrap; gap: .35rem; }
  .hint { margin: .4rem 0 .2rem; font-size: .84rem; color: var(--muted); }
  .makers { display: flex; flex-wrap: wrap; gap: .3rem; }
  .makers .sm { padding: .25rem .65rem; font-size: .84rem; border-radius: 999px; }
  .mh { font-size: .84rem; margin: .9rem 0 .2rem; color: var(--text); font-weight: 600; }
  /* (one scroll for the whole list, the dialog's; the Add panel stays in view beside it) */
  .types { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr)); gap: .55rem; margin-top: .4rem; }
  .tw { position: relative; display: grid; }
  .tcard { display: flex; flex-direction: column; align-items: stretch; justify-content: flex-start; text-align: left; white-space: normal; padding: 0; gap: 0; overflow: hidden;
           border-radius: var(--radius); background: var(--panel2); min-height: 0; }
  .tcard:hover { border-color: var(--line2); }
  .tcard.cur { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
  .tcard.busy { opacity: .75; }
  .pvbox { position: relative; display: block; aspect-ratio: 16 / 10; background: #07090d; border-bottom: 1px solid var(--line); }
  .kind { position: absolute; left: .4rem; top: .35rem; font-size: .68rem; letter-spacing: .02em; padding: .05rem .4rem; border-radius: 999px; background: #000a; color: var(--muted); }
  .stand { position: absolute; right: .4rem; bottom: .35rem; font-size: .66rem; padding: .05rem .4rem; border-radius: 999px; background: #000a; color: var(--faint); }
  .tt { display: flex; flex-direction: column; gap: .15rem; padding: .45rem .55rem .2rem; flex: 1; }
  .tt b { font-size: .9rem; color: var(--text); line-height: 1.25; }
  .tt .faint { font-size: .78rem; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .man { font-size: .74rem; color: var(--muted); }
  .partly { margin: .1rem 0 .45rem; font-size: .85rem; }
  .foot { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem; padding: .2rem .55rem .5rem; }
  .foot .chip { font-size: .7rem; padding: 0 .35rem; }
  .chip.can { color: var(--cyan); border-color: color-mix(in srgb, var(--cyan) 30%, transparent); background: color-mix(in srgb, var(--cyan) 8%, transparent); }
  .dots { display: flex; gap: 2px; flex-wrap: wrap; margin-left: auto; }
  .dot { width: 8px; height: 8px; border-radius: 50%; border: 1px solid #0006; }
  .src { font-size: .7rem; border-radius: 4px; padding: 0 .3rem; }
  .src.ofl { background: #3a8ef333; color: var(--blue-ink, #8ab8ff); } .src.qlc { background: #45d85c22; color: var(--green); }
  .forget { position: absolute; top: 4px; right: 4px; padding: .15rem; background: #000a; border-radius: 50%; }
  .none { margin: .8rem 0; }
  .credit { font-size: .74rem; margin: 1rem 0 0; }

  .side { display: flex; flex-direction: column; gap: .45rem; position: sticky; top: 0; align-self: start; }
  .side h2 { margin: .1rem 0 0; font-size: 1rem; }
  .bigpv { aspect-ratio: 16 / 10; border-radius: var(--radius); overflow: hidden; border: 1px solid var(--line2); background: #07090d; }
  .side label.gr { flex-direction: row; align-items: center; gap: .4rem; }
  .side label { display: flex; flex-direction: column; gap: .15rem; color: var(--muted); font-size: .85rem; }
  .big { padding: .6rem; max-width: 100%; min-width: 0; font-size: .95rem; }
  .big .what { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
  .chd summary { cursor: pointer; font-size: .84rem; color: var(--muted); }
  .chs { list-style: none; margin: .3rem 0 0; padding: 0; max-height: 26vh; overflow: auto; font-size: .8rem; }
  .chs li { display: flex; gap: .4rem; align-items: baseline; padding: .05rem 0; }
  .chs .n { width: 1.6rem; text-align: right; color: var(--faint); font-variant-numeric: tabular-nums; flex: none; }
  .chs .faint { margin-left: auto; font-size: .74rem; }
  .small2 { font-size: .8rem; margin: 0; }
  /* Phones: the settings and the Add button first, the types below. */
  @media (max-width: 760px) { .cols { grid-template-columns: 1fr; } .side { order: -1; position: static; } .bigpv { display: none; } .types { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); } }
  .link { padding: 0; color: var(--accent); text-decoration: underline; font-size: inherit; min-height: 0; min-width: 0; }
  .small { font-size: .78rem; margin: -.25rem 0 0; }
  .err { color: var(--pink); }
  .broken { color: var(--pink); margin: 6px 0; }
  .keepoff, .keepn { margin-left: .6rem; font-size: .8rem; font-weight: 400; }
  .offline { margin: .4rem 0; padding: .45rem .7rem; border-radius: 8px; background: color-mix(in srgb, var(--orange) 14%, transparent); }
  .tcard.away { opacity: .45; cursor: not-allowed; }
  .anyway { background: var(--pink); border-color: var(--pink); }
  .nudge { animation: nudge .35s ease-out 2; }
  @keyframes nudge { 50% { transform: translateX(4px); } }
</style>
