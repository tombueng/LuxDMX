// The live page a show gets before anyone designs one: built from what's in the show, the way you'd
// lay it out on a busking console. Looks of the first list as big buttons, the effect machines
// (confetti, flames...) as one-tap shots, every other list as a toggle, effects as toggles, fog with
// a hard maximum, then the masters.
import type { CueList, Page, Preset, Show, Widget } from '../model/types';
import { caps, isFogTimer, isLooks, isPlay, kindOf, modeOf, typeMap } from '../model/library';
import { songsOf } from '../model/timeline';
import { isMachine } from '../model/safety';

// Keys: the number row plays the looks (Shift with it the 11th to the 20th, R45-3), the letter rows
// the lists and effects. P, M, K and J are a busker's on every Live page (R45-4): P the Autopilot, M
// follow the music (♪), K keep what's on stage as a look, J the Strobe in the lights' own colours;
// B, H, W and N were taken before (Blackout, Hold, what's on stage in Words, Tap).
const NUM = [...'1234567890'], ROW1 = [...'qwertyuio'], ROW2 = [...'asdfgl'], ROW3 = [...'zxc'];
/** the keys of the looks in order: 1 to 0, then Shift+1 to Shift+0 (written ⇧1 … ⇧0, matched by the key's place, not its symbol),
 *  then with ` held (the key left of 1, by its place too) 1 to 0 and Shift+1 to Shift+0 (`1 … `0, `⇧1 … `⇧0: the 21st to the 40th, R49-8) */
export const LOOK_KEYS = [...NUM, ...NUM.map((d) => `⇧${d}`), ...NUM.map((d) => `\`${d}`), ...NUM.map((d) => `\`⇧${d}`)];
/** the By hand page's keys for its first row (R45-4): its colours on the Q row, its positions on the A row */
export const MIX_COLOR_KEYS = [...'qwertyuio'], MIX_POS_KEYS = [...'asdfgl'];

type ListLike = Pick<CueList, 'cues'>;
// (a machine's own programs, built-in effects and colour programs, count as firing it)
// Is every key of every light in every cue `ok`, and at least one `want`? Stops at the first that
// isn't: a list of looks on a big rig isn't walked whole (it was, several times over, on every
// change: a tenth of a second for 320 lights and 40 cues).
function onlyKeys(l: ListLike, ok: (k: string) => boolean, want: (k: string) => boolean, machine?: (fid: string) => boolean): boolean {
  let wanted = false;
  for (const c of l.cues)
    for (const [fid, v] of Object.entries(c.values))
      for (const k0 of Object.keys(v)) {
        const k = machine && (k0 === 'effectMacro' || k0 === 'colorMacro') && machine(fid) ? 'flame' : k0;
        if (!ok(k)) return false;
        if (want(k)) wanted = true;
      }
  return wanted;
}
const MACHINE = ['confetti', 'bubbles', 'flame', 'sparks', 'co2'];
// A list that only fires effect machines (a confetti shot, a few seconds of flames): a button that
// fires it, not a look or an on/off. Its cue ends by itself (a wait and the list's end), so a tap
// is a shot, never a machine left running.
export function isMachineList(l: ListLike, machine?: (fid: string) => boolean): boolean {
  return onlyKeys(l, (k) => MACHINE.includes(k) || k === 'fan', (k) => MACHINE.includes(k), machine);
}
// A list that only fogs or hazes (a fog timer, haze for the night with its fan): it lives with the fog.
const fogOnly = (l: ListLike) => isFogTimer(l) || onlyKeys(l, (k) => k === 'fog' || k === 'haze' || k === 'fan', (k) => k === 'fog' || k === 'haze');

// `go`: the list GO plays, when it's been picked (Live's GO bar): the page is built for that one,
// not the first (a play's list on Live said "Show" while GO played "The Play")
export function buskingPage(show: Show, go = '') {
  const w: Widget[] = [];
  const types = typeMap(show);
  const isM = (fid: string) => { const f = show.fixtures.find((x) => x.id === fid); return !!f && isMachine(modeOf(types.get(f.typeId), f.mode)); };
  // the main looks: the first list that isn't a fog timer or a machine's shot (one made before any
  // look mustn't be it)
  const fits = (l: CueList) => !isFogTimer(l) && !isMachineList(l, isM);
  // (none picked: a list run as a play before the looks made for the room, as GO does: app.liveList)
  const main = show.cueLists.find((l) => l.id === go && fits(l)) ?? show.cueLists.find((l) => fits(l) && isPlay(l)) ?? show.cueLists.find(fits);
  const machines = show.cueLists.filter((l) => l !== main && isMachineList(l, isM));
  const others = show.cueLists.filter((l) => l !== main && !machines.includes(l));
  // A play (standby notes or follow-ons, or the list says so): the page shows the whole list the
  // way a play is run, and leaves out the DJ's things (blinder, drop, tempo).
  const play = !!main && isPlay(main);
  // A song on the timeline (or a set of them): the band's buttons first and big, Play / pause and
  // Next song, then Next part; their keys take none of the others' (a pedal or a MIDI pad is one
  // Learn away)
  // (a band without backing tracks has a set list of names and an order: two songs are a set too)
  if (songsOf(show).length > 1 || songsOf(show).some((t) => t.items.length || t.audio || t.demo)) {
    w.push({ id: 'h-set', type: 'label', label: 'Set list' });
    w.push({ id: 'song-play', type: 'song', do: 'play', size: 2, key: ',' }, { id: 'song-next', type: 'song', do: 'next', size: 2, key: '.' },
      { id: 'song-part', type: 'song', do: 'part', key: '-' }, { id: 'song-hold', type: 'song', do: 'hold', key: '=' });
  }
  // A DJ's show: the autopilot first, one tap and the looks follow the music (R35-4); never on by
  // itself, the tap starts it. Any page of looks has it (R45-4), on P: a DJ's big, with its Energy,
  // first; others after the looks (not in a quiet room: nothing changes by itself in a service)
  const auto = !!main && !play && main.cues.length > 1;
  if (auto && show.settings.autopilot) {
    w.push({ id: 'h-auto', type: 'label', label: 'Autopilot' });
    w.push({ id: 'autopilot', type: 'special', do: 'autopilot', size: 2, key: 'p' }, { id: 'energy', type: 'special', do: 'energy' });
  }
  if (main) {
    if (!play) w.push({ id: 'h-looks', type: 'label', label: main.name });   // (the list panel has its own)
    // GO, Back and Release for it live in the strip at the top of the live view.
    // a play: the whole list (no number keys anywhere: a stray key mid-show mustn't jump it);
    // moods for busking: a button each, with keys
    if (play) w.push({ id: `cues-${main.id}`, type: 'cuelist', list: main.id });
    else main.cues.slice(0, LOOKS_PER_PAGE).forEach((c, i) => w.push({ id: `cue-${c.id}`, type: 'cue', list: main.id, cue: c.id, ...(i < LOOK_KEYS.length ? { key: LOOK_KEYS[i] } : {}) }));
    // (more than a page holds: the rest on the next pages, Looks 2..., buskingPages; said here, under them)
    if (!play && main.cues.length > LOOKS_PER_PAGE) w.push({ id: 'h-more', type: 'label', label: moreOn(main.cues.length - LOOKS_PER_PAGE) });
    if (auto && !show.settings.autopilot && !show.settings.quiet) w.push({ id: 'autopilot', type: 'special', do: 'autopilot', key: 'p' });
  }
  // The big moments: a tap fires the machine for the few seconds its cue says (and a tap while it
  // runs stops it; one you recorded yourself that never ends goes off again the same way).
  if (machines.length) {
    w.push({ id: 'h-machines', type: 'label', label: 'Effect machines' });
    for (const l of machines) w.push({ id: `sfx-${l.id}`, type: 'list', list: l.id, action: 'toggle' });
  }
  // A list that only switches fog or haze (a fog timer) belongs with the fog, not with the cue lists.
  const timers = others.filter(fogOnly), lists = others.filter((l) => !fogOnly(l));
  if (lists.length) {
    w.push({ id: 'h-lists', type: 'label', label: 'Cue lists' });
    // a list over the others (house lights) steps with GO and Back: a toggle would fade it out
    let k = 0;
    for (const l of lists) {
      if ((l.priority ?? 'normal') === 'high') {
        w.push({ id: `go-${l.id}`, type: 'list', list: l.id, action: 'go', ...(play ? {} : { key: ROW1[k++] }) });
        w.push({ id: `back-${l.id}`, type: 'list', list: l.id, action: 'back' });
      } else w.push({ id: `tog-${l.id}`, type: 'list', list: l.id, action: 'toggle', ...(play ? {} : { key: ROW1[k++] }) });
    }
  }
  if (show.effects.length) {
    w.push({ id: 'h-fx', type: 'label', label: 'Effects' });
    // (a play: no letters either, an a or a q brushed mid-scene started an effect or the Looks)
    show.effects.forEach((e, i) => w.push({ id: `fx-${e.id}`, type: 'effect', effect: e.id, action: 'toggle', ...(play ? {} : { key: ROW2[i] }) }));
    w.push({ id: 'stopfx', type: 'special', do: 'stopEffects', label: 'Stop effects' });
  }
  const fog = show.fixtures.filter((f) => caps(modeOf(types.get(f.typeId), f.mode)).fog).map((f) => f.id);
  const isHazer = (id: string) => { const f = show.fixtures.find((x) => x.id === id); return !!f && caps(modeOf(types.get(f.typeId), f.mode)).hazer; };
  const hazes = (l: CueList, id: string) => l.cues.some((c) => typeof c.values[id]?.haze === 'number' && (c.values[id].haze as number) > 0);
  if (fog.length || (!play && show.groups.length) || timers.length || (!play && show.fixtures.length > 1)) {
    w.push({ id: 'h-sfx', type: 'label', label: 'Flash and fog' });
    // A flash button per group (a strobe group strobes while held).
    // (by its name, or by what's in it: a group of strobes called "Front" strobes too)
    const strobes = (g: (typeof show.groups)[number]) => /strobe/i.test(g.name) || (g.fixtures.length > 0 && g.fixtures.every((id) => { const f = show.fixtures.find((x) => x.id === id); return !!f && kindOf(modeOf(types.get(f.typeId), f.mode)) === 'strobe'; }));
    // (past the fourth: the row's letters no effect took, from the end; the fifth group had no key, review 17)
    const flashKeys = [...ROW3, ...ROW2.slice(show.effects.length).reverse()];
    // (a quiet room, a service: nothing that strobes, whites out or fogs on a key, where a brushed
    // key mid-prayer sets it off; ' sat right next to Enter. Buttons still, to press on purpose, review 28)
    const quiet = !!show.settings.quiet;
    // (a group of only lasers or machines has nothing to flash: a laser runs from its own button, R35-1)
    const kindIn = (id: string) => { const f = show.fixtures.find((x) => x.id === id); return f ? kindOf(modeOf(types.get(f.typeId), f.mode)) : 'other'; };
    const flashes = (g: (typeof show.groups)[number]) => !(g.fixtures.length > 0 && g.fixtures.every((id) => ['laser', 'sfx'].includes(kindIn(id))));
    if (!play) show.groups.forEach((g, i) => flashes(g) && w.push({ id: `flash-${g.id}`, type: 'group', group: g.id, level: 1, ...(strobes(g) ? { strobe: 0.8 } : {}), ...(flashKeys[i] && !(quiet && strobes(g)) ? { key: flashKeys[i] } : {}) }));
    // A fog machine fogs while held, in bursts. A hazer is a hazer (R35-5): Haze on or off at a level
    // for the night, and its fader; not when a list of the show already hazes it (a template's
    // "Haze", the toggle below).
    const fogM = fog.filter((id) => !isHazer(id)), hz = fog.filter(isHazer).filter((id) => !timers.some((l) => hazes(l, id)));
    if (fogM.length) w.push({ id: 'fog', type: 'fog', fixtures: fogM, level: 1, burst: 3, max: 10, label: 'Fog', ...(play ? {} : { key: 'v' }) });
    if (hz.length) w.push({ id: 'haze', type: 'special', do: 'haze', ...(play || fogM.length ? {} : { key: 'v' }) }, { id: 'haze-level', type: 'fader', target: 'haze' });
    // the DJ's big moments: everything white, and white + strobe + fog, while held
    if (!play && show.fixtures.length > 1) w.push({ id: 'blinder', type: 'special', do: 'blinder', label: show.groups.some((g) => /blind/i.test(g.name)) ? 'All white' : 'Blinder', ...(quiet ? { hold: true as const } : { key: ';' }) });   // (a Blinder group has a button by that name right there)
    // (every light can strobe now: one with no strobe channel blinks its level)
    if (!play && show.fixtures.length > 1) w.push({ id: 'drop', type: 'special', do: 'drop', label: 'Drop', ...(quiet ? { hold: true as const } : { key: "'" }) });
    // (a strobe that keeps the look's colours, R45-12: the Drop's is white)
    if (!play && show.fixtures.length > 1) w.push({ id: 'strobe', type: 'special', do: 'strobe', label: 'Strobe', ...(quiet ? { hold: true as const } : { key: 'j' }) });
    timers.forEach((l) => w.push({ id: `tog-${l.id}`, type: 'list', list: l.id, action: 'toggle' }));
  }
  w.push({ id: 'h-masters', type: 'label', label: 'Masters' });
  // (a machine's shot has no level worth a fader)
  for (const l of show.cueLists) if (!machines.includes(l)) w.push({ id: `lvl-${l.id}`, type: 'fader', target: 'list', ref: l.id });
  w.push({ id: 'gm', type: 'fader', target: 'grand', label: 'Grand master' });
  if (!play) w.push({ id: 'bpm', type: 'fader', target: 'bpm', label: 'Tempo' });
  // (ride the effects with the song: every one faster or bigger, review 17)
  if (!play && show.effects.length) w.push({ id: 'fx-speed', type: 'fader', target: 'fxSpeed', label: 'FX speed' }, { id: 'fx-size', type: 'fader', target: 'fxSize', label: 'FX size' });
  // (a play: the stage going dark by a brush of the tablet is the worst thing; they want holding)
  w.push({ id: 'fade', type: 'special', do: 'fadeOut', label: 'Fade out', ...(play ? { hold: true as const } : {}) });    // the end of a song: everything to black over 5 s
  if (!play) w.push({ id: 'tap', type: 'special', do: 'tap', label: 'Tap', key: 'n' });
  // (where the 1 is: pressed on the first beat of a bar, Auto GO's bars count from it)
  if (!play) w.push({ id: 'one', type: 'special', do: 'one', label: 'The 1', key: '/' });
  w.push({ id: 'relall', type: 'special', do: 'releaseAll', label: 'Release all', ...(play ? { hold: true as const } : {}) });
  return { id: 'busking', name: 'Main', widgets: w };     // not "Live": that's the mode it's in
}

// How many looks a page holds (a page of 200 buttons is no use on a tablet). The rest go on the
// next pages, "Looks 2", "Looks 3"..., never left out.
export const LOOKS_PER_PAGE = 48;
const moreOn = (n: number) => `${n} more look${n === 1 ? '' : 's'} on "Looks 2"${n > LOOKS_PER_PAGE ? ' and after' : ''}`;
// The generated Live pages: the main one, and the looks past the first 48 on pages of their own
export function buskingPages(show: Show, go = ''): Page[] {
  const main = buskingPage(show, go);
  return [main, ...spillPages(show, main, (n) => `busking-${n}`, true)];
}
// The looks of a page past the first LOOKS_PER_PAGE (its own, built with every look), on pages of
// their own: "Looks 2", "Looks 3"..., each under its list's name, no keys (the number keys are the
// first page's; a key pressed on these plays it there, as a desk's fixed buttons). `all`: the
// main list's looks are cut short on `p` (buskingPage), so they're taken from the show.
export function spillPages(show: Show, p: Page, idOf: (n: number) => string, all = false): Page[] {
  let over: Extract<Widget, { type: 'cue' }>[];
  if (all) {
    const w = p.widgets.find((x): x is Extract<Widget, { type: 'cue' }> => x.type === 'cue');
    const l = w && show.cueLists.find((x) => x.id === w.list);
    over = (l?.cues.slice(LOOKS_PER_PAGE) ?? []).map((c) => ({ id: `cue-${c.id}`, type: 'cue', list: l!.id, cue: c.id }));
  } else {
    over = p.widgets.filter((x): x is Extract<Widget, { type: 'cue' }> => x.type === 'cue').slice(LOOKS_PER_PAGE).map(({ key: _k, ...rest }) => rest);
  }
  const out: Page[] = [];
  for (let i = 0; i < over.length; i += LOOKS_PER_PAGE) {
    const n = out.length + 2, id = idOf(n), w: Widget[] = [];
    let list = '';
    for (const c of over.slice(i, i + LOOKS_PER_PAGE)) {
      if (c.list !== list) { list = c.list; w.push({ id: `${id}-h-${list}`, type: 'label', label: show.cueLists.find((l) => l.id === list)?.name ?? 'Looks' }); }
      w.push(c);
    }
    out.push({ id, name: `Looks ${n}`, widgets: w, ...(p.go === false ? { go: false as const } : {}) });
  }
  return out;
}
// The staff page (looksPage, picked with keepLooks) cut to LOOKS_PER_PAGE, the rest after it
export function looksPages(show: Show, p: Page, idOf: (n: number) => string): Page[] {
  const more = spillPages(show, p, idOf);
  if (!more.length) return [p];
  let n = 0;
  const first = { ...p, widgets: p.widgets.filter((w) => w.type !== 'cue' || n++ < LOOKS_PER_PAGE) };
  // (a heading left with nothing under it on the first page goes)
  first.widgets = first.widgets.filter((w, i, a) => w.type !== 'label' || (a[i + 1] && a[i + 1].type !== 'label'));
  return [first, ...more];
}

// A page for staff: the looks of the main list and nothing else (no masters, no flashes, no fog, no
// Release all). Blackout and GO stay in the strip above it; locking it is one tap more.
// The staff page with only the looks ticked (the church's three, not the ten starters and Party):
// the number keys again from 1 on what's left, a list's heading only while it has a look under it.
export function keepLooks(p: Page, keep: ReadonlySet<string>): Page {
  const out: Widget[] = [];
  let k = 0, head: Widget | null = null;
  for (const w of p.widgets) {
    if (w.type === 'label') { head = w; continue; }
    if (w.type === 'cue' && !keep.has(w.cue)) continue;
    if (head) { out.push(head); head = null; }
    if (w.type === 'cue') { const { key: _k, ...rest } = w; out.push(k < LOOK_KEYS.length ? { ...rest, key: LOOK_KEYS[k] } : rest); k++; }
    else out.push(w);
  }
  return { ...p, widgets: out };
}
export function looksPage(show: Show, id: string): Page {
  const w: Widget[] = [];
  const main = show.cueLists.find((l) => !isFogTimer(l) && !isMachineList(l));
  if (main && isPlay(main)) return { id, name: main.name, widgets: [{ id: `${id}-cues`, type: 'cuelist', list: main.id }] };
  // every list of looks (the church's and the hall's), each under its name when there are several;
  // not the fog timers or the machines' shots, not a list over the others (house lights) or a play
  const lists = show.cueLists.filter((l) => !isFogTimer(l) && !fogOnly(l) && !isMachineList(l) && isLooks(l) && (l.priority ?? 'normal') !== 'high' && l.cues.length);
  let k = 0;
  for (const l of lists) {
    if (lists.length > 1) w.push({ id: `${id}-h-${l.id}`, type: 'label', label: l.name });
    for (const c of l.cues) { w.push({ id: `${id}-${c.id}`, type: 'cue', list: l.id, cue: c.id, ...(k < LOOK_KEYS.length ? { key: LOOK_KEYS[k] } : {}) }); k++; }
  }
  return { id, name: 'Looks', widgets: w, go: false };   // tapped, not stepped (no GO into "All off")
}

// Twelve colours at most, the whites among them: the first ten had no white, warm white or pink
// (dinner, and the first dance). Of the rest the neighbours go first (orange beside amber, deep blue).
function whitesToo(all: Preset[]): Preset[] {
  const spare = ['pc-cool-white', 'pc-deep-blue', 'pc-orange', 'pc-yellow'], out = [...all];
  for (const id of spare) if (out.length > 12) { const i = out.findIndex((p) => p.id === id && p.auto); if (i >= 0) out.splice(i, 1); }
  return out.slice(0, 12);
}

// A page to play by hand: for each group its colours, its positions and its effects, its level in
// front. Tapped over whatever look is on; tapped again they let go. `can`: what a light can do.
export function mixPage(show: Show, id: string, can: (fixture: string) => { color: boolean; position: boolean; lamp: boolean }): Page {
  const w: Widget[] = [], colours = whitesToo(show.presets.filter((p) => p.kind === 'color')), positions = show.presets.filter((p) => p.kind === 'position').slice(0, 8);
  // (the first row gets keys, R45-4: its colours on the Q row, its positions on the A row)
  let keyed = false;
  const row = (key: string, name: string, group: string | undefined, ids: string[]) => {
    const lamps = ids.map(can).filter((c) => c.lamp);
    const cs = lamps.some((c) => c.color) ? colours : [], ps = lamps.some((c) => c.position) ? positions : [], fx = group ? show.effects.filter((e) => e.group === group).slice(0, 6) : [];
    if (!cs.length && !ps.length && !fx.length) return;
    const keys = !keyed;
    keyed = true;
    w.push({ id: `${id}-${key}-h`, type: 'label', label: name });
    if (group) w.push({ id: `${id}-${key}-l`, type: 'fader', target: 'group', ref: group });
    cs.forEach((p, i) => w.push({ id: `${id}-${key}-${p.id}`, type: 'preset', preset: p.id, ...(group ? { group } : {}), ...(keys && MIX_COLOR_KEYS[i] ? { key: MIX_COLOR_KEYS[i] } : {}) }));
    ps.forEach((p, i) => w.push({ id: `${id}-${key}-${p.id}`, type: 'preset', preset: p.id, ...(group ? { group } : {}), ...(keys && MIX_POS_KEYS[i] ? { key: MIX_POS_KEYS[i] } : {}) }));
    for (const e of fx) w.push({ id: `${id}-${key}-${e.id}`, type: 'effect', effect: e.id, action: 'toggle' });
  };
  for (const g of show.groups.filter((g) => !g.cells?.length).slice(0, 12)) row(g.id, g.name, g.id, g.fixtures);
  if (!w.length) row('all', 'All lights', undefined, show.fixtures.map((f) => f.id));
  return { id, name: 'By hand', widgets: w };
}
