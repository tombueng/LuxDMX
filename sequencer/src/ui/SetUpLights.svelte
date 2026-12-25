<script lang="ts">
  import { setUpLook } from './setUpLook';
  // Set up lights: from "it's patched" to "they all do the same", one short step after the other, on
  // the real lights and on the picture. Every step can be opened any time and changed later:
  //   1 does it light up   2 how they hang   3 which way they turn (heads)
  //   4 pointed at marks (heads; model/lineUp.ts works out the rest)   5 how big the beam is
  //   6 all together: one spot, round the stage, an effect
  // What's tried lies over cues, effects and the programmer (app.settingUp: a circle that runs doesn't
  // move a head that's being steered; Blind, Blackout and the masters apply) and is gone when this closes. Machines, smoke and winches aren't in here.
  import { onDestroy, onMount, untrack } from 'svelte';
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import DipSwitch from './DipSwitch.svelte';
  import SetUpPlan from './SetUpPlan.svelte';
  import SetUpBeam from './SetUpBeam.svelte';
  import FixtureSetupGroup from './FixtureSetupGroup.svelte';
  import { app, newId } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { groundAt, roomFor, worldToPlan, type Rot, type V3 } from '../stage3d/geometry';
  import { calMarks, DIR_LABEL, dirOf, frontOf, frontsFor, marksOf, mirrorRot, motors, mountOf, mountRot, MOUNTS, opticsOf, otherSide, placeFor, placeOf, pointOf, pointRot, POINTS, rigFixtureOf, upOf, withFront, type Dir, type MountId, type PanTilt, type PlaceRule, type PointId } from '../model/fixtureSetup';
  import { beamNow, fromHere, fromWire, makeMarkPresets, marksSeen, movedSince, poolOf, refreshMarkPresets, seeMark, sendTo, standingOf, unseeMark, workOut, type Rig } from '../model/lineUp';
  import { stageMoveOf, turnMove } from '../engine/stageMoves';
  import type { Fixture, Resolved, StageMark } from '../model/types';

  let { ids, onclose }: { ids: string[]; onclose: () => void } = $props();
  const kind = (x: string) => app.kinds[x] ?? 'other';
  const lights = $derived(ids.map((x) => app.show.fixtures.find((f) => f.id === x)).filter((f): f is Fixture => !!f && kind(f.id) !== 'fog' && kind(f.id) !== 'sfx' && kind(f.id) !== 'laser'));
  $effect(() => { if (!lights.length) onclose(); });
  const heads = $derived(lights.filter((f) => kind(f.id) === 'mover'));
  const room = $derived(roomFor(app.show.settings.stage3d));
  const marks = $derived(app.show.settings.marks?.length ? app.show.settings.marks : calMarks(room));
  const front = $derived(room.deck.x > 0 ? room.deck.z1 : room.zc + room.D / 2);
  const rig = $derived<Rig>({ fixtures: app.show.fixtures, typeOf: (id) => app.types.get(app.show.fixtures.find((f) => f.id === id)?.typeId ?? ''), kindOf: (id) => app.kinds[id] ?? 'other', room, marks });
  const r2 = (v: number) => Math.round(v * 100) / 100 + 0;
  const num = (e: Event) => (e.target as HTMLInputElement).valueAsNumber;
  const HOME: PanTilt = { pan: 0.5, tilt: 0.5 };
  // (the looks aim by where a head hangs and how it turns: they follow it. Every aim seen while
  // this is open counts as the old one: an undo in here brings one back)
  const aims = [untrack(() => app.aimsNow())];
  const changed = () => { const now = app.aimsNow(), last = JSON.stringify(aims[aims.length - 1]); if (JSON.stringify(now) !== last) { app.reaim(aims); aims.push(now); if (aims.length > 60) aims.splice(1, 1); } app.markDirty(0); };

  // (opened again for the same lights or some of them: where it was left)
  const was = untrack(() => { const w = ui.setUpWas; return w && w.show === app.showId && ids.every((x) => w.ids.includes(x)) ? w : null; });

  // ---- the steps
  type Step = 'light' | 'hang' | 'turn' | 'marks' | 'beam' | 'together';
  const STEPS = $derived(([['light', 'Light up'], ['hang', 'How they hang'], ['turn', 'Which way they turn'], ['marks', 'Point at marks'], ['beam', 'Beam size'], ['together', 'Try together']] as [Step, string][]).filter(([s]) => heads.length || (s !== 'turn' && s !== 'marks' && s !== 'together')));
  let step = $state<Step>(untrack(() => ui.setUpStep ?? was?.step ?? 'light'));
  // (what's done, not what was looked at: the green numbers)
  let done = $state<Record<string, boolean>>({ ...(was?.done ?? {}) });
  const isDone = (s: Step) => (s === 'light' ? lights.every((f) => lit[f.id]) : s === 'marks' ? heads.length > 0 && good === heads.length : s === 'turn' ? !!done.turn || heads.every((f) => marksSeen(f, marks).length > 1) : !!done[s]);
  let panel = $state<HTMLDivElement>(), row = $state<HTMLUListElement>();
  // (one row on a phone: the light it's about stays in view)
  $effect(() => { const i = list.findIndex((f) => f.id === cur?.id), el = row?.children[i] as HTMLElement | undefined; if (row && el) row.scrollLeft = el.offsetLeft - row.offsetLeft - row.clientWidth / 2 + el.clientWidth / 2; });
  const stepAt = $derived(STEPS.findIndex(([s]) => s === step));
  function go(s: Step, f?: Fixture) {
    if (s === 'hang') kindsSeen = [];
    step = s; stopPlay(); said = null; spot = undefined;
    if (f) hi = f.id;
    // (from its top: on a phone the next step opened with its picture scrolled away)
    const body = panel?.closest('.body'); if (body) body.scrollTop = 0;
  }
  // (on to the next step, from the first light again; the keyboard goes along)
  let kindsSeen = $state<string[]>([]);
  function next() {
    if (otherKind && cur) { kindsSeen = [...kindsSeen, isHead(cur) ? 'h' : 'p']; hi = otherKind.id; who = 'all'; return; }
    if (step === 'hang') done = { ...done, hang: true };
    const n = STEPS[stepAt + 1];
    if (!n) return onclose();
    const set = n[0] === 'turn' || n[0] === 'marks' || n[0] === 'together' ? heads : lights;
    go(n[0], n[0] === 'marks' ? (set.find((f) => standings.get(f.id)?.level !== 'good') ?? set[0]) : set[0]);
    toPanel();
  }
  const toPanel = () => setTimeout(() => panel?.focus({ preventScroll: true }), 0);
  function tabKeys(e: KeyboardEvent) {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, n = STEPS[(stepAt + d + STEPS.length) % STEPS.length];
    if (!d) return;
    e.preventDefault(); e.stopPropagation(); go(n[0]);
    setTimeout(() => panel?.closest('.su')?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus(), 0);
  }
  $effect(() => { if (stepAt < 0) step = 'light'; });

  // ---- which light
  let hi = $state(untrack(() => ids[0]));
  const only = $derived(step === 'turn' || step === 'marks' || step === 'together');
  const list = $derived(only ? heads : lights);
  const cur = $derived(list.find((f) => f.id === hi) ?? list[0]);
  const isHead = (f: Fixture | undefined) => !!f && kind(f.id) === 'mover';
  const otherKind = $derived(step === 'hang' && cur ? lights.find((f) => isHead(f) !== isHead(cur) && !kindsSeen.includes(isHead(f) ? 'h' : 'p')) : undefined);

  // ---- where each one points (a cue's pan and tilt)
  let pt = $state<Record<string, PanTilt>>({});
  const at = (id: string) => pt[id] ?? HOME;
  const seenOn = (f: Fixture, m: string) => (f.lined?.seen[m] && !movedSince(f, rig) ? fromWire(f, f.lined.seen[m]) : undefined);
  function point(spot: V3, which: Fixture[] = heads) {
    const n = { ...pt };
    for (const f of which) { const v = sendTo(f, rig, spot, at(f.id)); if (v) n[f.id] = v; }
    pt = n;
  }

  // ---- on the real lights
  let real = $state(false), solo = $state(true), zoomAt = $state<number | null>(null), blink = $state(true);
  const litNow = (id: string) => (step === 'light' ? (id === cur?.id && blink ? 1 : 0) : step === 'together' || step === 'turn' || step === 'hang' ? 1 : (step === 'beam' || solo) ? (id === cur?.id ? 1 : 0) : 1);
  const hasZoom = (x: string) => !!app.modeOf(x)?.channels.some((c) => c.attr === 'zoom');
  $effect(() => {
    if (!real) { app.settingUp = null; return; }
    app.settingUp = Object.fromEntries(lights.map((f) => {
      const v = setUpLook(app.caps(f.id), litNow(f.id), isHead(f) ? at(f.id) : {});
      if (zoomAt !== null && step === 'beam' && hasZoom(f.id)) v.zoom = zoomAt;
      return [f.id, v];
    }));
  });
  // why nothing would be seen on the real ones
  const dark = $derived<{ text: string; go?: string; run?: () => unknown } | null>(!real ? null
    : !app.bridges.some((b) => b.state === 'ready') ? { text: 'No box is connected: nothing reaches the lights.' }
    : app.output === 'blind' ? { text: 'Blind: nothing goes out yet.', go: 'Go on stage', run: () => app.askOnStage() }
    : app.blackout ? { text: 'Blackout is on: they all stay dark.', go: 'End it', run: () => (app.blackout = false) }
    : lights.some((f) => app.show.groups.some((g) => (app.groupMasters[g.id] ?? 1) < 0.05 && g.fixtures.includes(f.id))) ? { text: 'The master of one of their groups is down (Console): those stay dark.', go: 'Bring it up', run: () => { const m = { ...app.groupMasters }; for (const g of app.show.groups) if ((m[g.id] ?? 1) < 0.05 && lights.some((f) => g.fixtures.includes(f.id))) delete m[g.id]; app.groupMasters = m; } }
    : app.grandMaster < 0.05 ? { text: 'The grand master is down: they all stay dark.', go: 'Bring it up', run: () => (app.grandMaster = 1) } : null);
  // (Undo in here goes back to where it opened, not further)
  onMount(() => { ui.untoast(''); app.holdUndoHere(); });
  onDestroy(() => { app.settingUp = null; app.undoFloor = null; stopPlay(); ui.setUpWas = { show: app.showId, ids: [...ids], step, lit: $state.snapshot(lit), done: $state.snapshot(done) }; ui.setUpStep = null; });
  // (blind nothing would blink: asked right here, and No leaves it as it was)
  async function blinkIt() {
    if (app.output === 'blind' && app.bridges.some((b) => b.state === 'ready') && !(await app.askOnStage())) return;
    real = true; toPanel();
  }
  // (one of them blinks: that's the one asked about)
  $effect(() => { if (step !== 'light') return; const h = setInterval(() => (blink = !blink), 700); return () => { clearInterval(h); blink = true; }; });

  // ---- 1: does it light up
  let trouble = $state<'' | 'dark' | 'other' | 'odd'>('');
  let lit = $state<Record<string, boolean>>(untrack(() => (ui.setUpWas?.show === app.showId ? { ...ui.setUpWas.lit } : {})));
  function works() { if (!cur) return; lit = { ...lit, [cur.id]: true }; trouble = ''; const n = lights.find((f) => !lit[f.id]); if (n) hi = n.id; else next(); }
  const channelsOf = (f: Fixture) => app.modeOf(f.id)?.channels.length ?? 1;

  // ---- 2: how they hang
  const place = $derived(cur ? placeOf(cur, kind(cur.id), room) : undefined);
  const mount = $derived(place && isHead(cur) ? mountOf(place.rot) : undefined), facing = $derived(place && isHead(cur) ? dirOf(frontOf(place.rot)) : undefined);
  const pointing = $derived(place && cur && !isHead(cur) ? pointOf(place.p, place.rot, room) : undefined);
  const alike = $derived(lights.filter((f) => isHead(f) === isHead(cur)));
  // for all of them, some picked from the list, or one
  let who = $state<'all' | 'some' | 'one'>('all'), some = $state<string[]>([]);
  const them = $derived(who === 'one' && cur ? [cur] : who === 'some' ? alike.filter((f) => some.includes(f.id)) : alike);
  const pickSome = (test: (i: number) => boolean) => { who = 'some'; some = alike.filter((_, i) => test(i)).map((f) => f.id); if (cur && !some.includes(cur.id) && some[0]) hi = some[0]; };
  function pickOne(f: Fixture) {
    if (step !== 'hang' || who !== 'some') { hi = f.id; return; }
    if (isHead(f) !== isHead(cur)) { some = [f.id]; hi = f.id; return; }
    some = some.includes(f.id) ? some.filter((x) => x !== f.id) : [...some, f.id];
    if (some.includes(f.id)) hi = f.id;
  }
  function turn(rot: Rot | ((p: V3, now: Rot) => Rot), rule: PlaceRule, skip: (f: Fixture) => boolean = () => false) {
    if (!cur || !place) return;
    // (the ones that are like that already stay exactly where they are)
    const which = them.filter((f) => !skip(f));
    if (!which.length) return;
    app.checkpoint();
    for (const f of which) {
      const a = placeOf(f, kind(f.id), room), to = placeFor(rule, a.p, room);
      f.rot = typeof rot === 'function' ? rot(to, a.rot) : f.id !== cur.id && otherSide(place.p.x, a.p.x) ? mirrorRot(rot) : { ...rot };
      if (rule !== 'keep') f.p3 = to;
    }
    changed();
  }
  const setMount = (m: MountId) => place && turn(mountRot(m, place.rot), MOUNTS.find((x) => x.id === m)!.place, (f) => mountOf(placeOf(f, kind(f.id), room).rot) === m);
  function setPoint(p: PointId) {
    const rule = POINTS.find((x) => x.id === p)!.place;
    if (place) turn(p === 'stage' ? (q, now) => pointRot(p, q, now, room) : pointRot(p, place.p, place.rot, room), rule, (f) => { const a = placeOf(f, kind(f.id), room); return pointOf(a.p, a.rot, room) === p; });
  }
  function setPlace(k: 'x' | 'y' | 'z', v: number) {
    if (!cur || !place || !Number.isFinite(v)) return;
    app.checkpoint();
    const p = { ...place.p, [k]: k === 'z' ? r2(front - v) : r2(v) };
    cur.p3 = p; cur.rot ??= { ...place.rot };
    const pl = worldToPlan(p.x, p.z, room); cur.x = pl.x; cur.y = pl.y;
    changed();
  }
  // (measured with a tape: the marks then only have to find the direction)
  let sure = $state(untrack(() => ids.some((x) => app.show.fixtures.find((f) => f.id === x)?.lined?.sure)));
  function setSure(on: boolean) {
    sure = on;
    const had = heads.filter((f) => f.lined);
    if (!had.length) return;
    app.checkpoint();
    for (const f of had) { if (on) f.lined!.sure = true; else delete f.lined!.sure; if (!movedSince(f, rig)) workOut(f, rig); }
    after(had);
  }

  // ---- 3: which way they turn
  // First where their fronts are (tilted out a little, they lean that way): taken for a mirrored pan,
  // a light hung the wrong way round made everything after it worse. Then pan alone can be the other way.
  let axis = $state<'lean' | 'pan'>('lean');
  const byMarks = (f: Fixture) => marksSeen(f, marks).length > 0;
  const onSide = $derived(heads.some((f) => Math.abs(upOf(placeOf(f, kind(f.id), room).rot).y) < 0.5));
  $effect(() => {
    if (step !== 'turn') return;
    const a = axis;
    let out = true;
    // (as the motors have it: swapped and inverted lights swing the same)
    const swing = () => untrack(() => { pt = { ...pt, ...Object.fromEntries(heads.map((f) => [f.id, fromWire(f, { pan: a === 'pan' && out ? 0.6 : 0.5, tilt: a === 'lean' && !out ? 0.55 : 0.64 })])) }; out = !out; });
    swing();
    const h = setInterval(swing, 1800);
    return () => clearInterval(h);
  });
  // a quarter turn of its front, the way round it hangs
  function quarter(f: Fixture) {
    app.checkpoint();
    const now = placeOf(f, kind(f.id), room), up = upOf(now.rot), can = frontsFor(up), at = dirOf(frontOf(now.rot));
    const ring = (['audience', 'left', 'back', 'right', 'down', 'up'] as Dir[]).filter((d) => can.includes(d)), order = ring.length === 4 && Math.abs(up.y) < 0.5 ? [ring[0], ring[2], ring[1], ring[3]] : ring;
    f.p3 ??= { ...now.p };
    f.rot = withFront(now.rot, order[((at ? order.indexOf(at) : -1) + 1) % order.length] ?? can[0]);
    changed();
  }
  function flip(f: Fixture) {
    app.checkpoint();
    if (f.panReversed) delete f.panReversed; else f.panReversed = true;
    if (f.lined) { if (f.panReversed) f.lined.rev = true; else delete f.lined.rev; if (!movedSince(f, rig)) workOut(f, rig); }
    after([f]);
  }
  async function mixedUp() {
    if (!cur) return;
    const f = cur, same = app.show.fixtures.filter((g) => g.typeId === f.typeId && g.mode === f.mode), chs = app.modeOf(f.id)?.channels;
    // (swapped in its settings: that's what is wrong then)
    if (f.swapPanTilt) {
      const swapped = same.filter((g) => g.swapPanTilt);
      if (!(await ui.confirm('Not swapped after all?', `"Pan and tilt swapped" is on for ${swapped.length > 1 ? `${swapped.length} lights of this type` : f.name}. Without it they turn the way the show means it.`, 'Switch it off', false))) return;
      app.checkpoint(); for (const g of swapped) delete g.swapPanTilt; changed(); return;
    }
    if (!chs || !(await ui.confirm('Pan and tilt the other way round?', `The show takes ${f.name}'s pan channel for its tilt then, and the other way round${same.length > 1 ? `, for all ${same.length} lights of this type` : ''}.`, 'Yes, swap them', false))) return;
    const to = { pan: 'tilt', tilt: 'pan', panRotation: 'tiltRotation', tiltRotation: 'panRotation' } as unknown as Record<string, 'pan'>;
    app.toastUndo(app.changeChannels(f.id, ($state.snapshot(chs) as typeof chs).map((c) => (to[c.attr] ? { ...c, attr: to[c.attr], name: c.name.replace(/\b(pan|tilt)\b/i, (w) => (/pan/i.test(w) ? 'Tilt' : 'Pan')) } : c)), false));
  }

  // ---- 4: the marks
  const standings = $derived(new Map(heads.map((f) => [f.id, standingOf(f, rig)])));
  const stand = $derived(cur ? standings.get(cur.id) : undefined);
  let mk = $state(''), tape = $state(false);
  const mark = $derived(marks.find((m) => m.id === mk) ?? marks[0]);
  const good = $derived(heads.filter((f) => standings.get(f.id)?.level === 'good').length);
  const cm = (m: number) => (m < 0.095 ? `${Math.max(1, Math.round(m * 100))} cm` : m < 1 ? `${Math.round(m * 20) * 5} cm` : m < 9 ? `${Math.round(m * 2) / 2} m` : 'several metres');
  const badge = (f: Fixture) => { const s = standings.get(f.id); return !s || s.level === 'none' ? 'not yet' : s.moved ? 'moved since' : `± ${cm(s.off)}`; };
  // (a new mark: every head to where the show thinks it is, or where it was steered to before)
  function aimAll() { if (!mark) return; const n = { ...pt }; for (const f of heads) { const v = seenOn(f, mark.id) ?? sendTo(f, rig, mark.p, at(f.id)); if (v) n[f.id] = v; } pt = n; }
  $effect(() => { if (step !== 'marks') return; void [mark?.id, mark?.p.x, mark?.p.y, mark?.p.z]; untrack(aimAll); });
  const copyMarks = () => JSON.parse(JSON.stringify($state.snapshot(marks))) as StageMark[];
  // (a mark moved: everybody seen on it is worked out again)
  function after(which: Fixture[]) { refreshMarkPresets(app.show.presets, which.map((f) => f.id), { ...rig, marks }); changed(); app.engine.refresh(); }
  function setMarks(to: StageMark[], redo = true) {
    app.checkpoint();
    app.show.settings.marks = to;
    if (redo) { const all = app.show.fixtures.filter((f) => f.lined && kind(f.id) === 'mover' && !movedSince(f, rig)); for (const f of all) workOut(f, { ...rig, marks: app.show.settings.marks }); after(app.show.fixtures.filter((f) => kind(f.id) === 'mover')); }
    else changed();
  }
  function editMark(i: number, k: 'across' | 'back' | 'height' | 'name', v: number | string) {
    const n = copyMarks(), m = n[i];
    if (!m) return;
    if (k === 'name') m.name = String(v).trim() || m.name;
    else if (typeof v === 'number' && Number.isFinite(v)) { if (k === 'across') m.p.x = r2(v); else if (k === 'back') m.p.z = r2(front - v); else m.p.y = r2(v); } else return;
    setMarks(n);
  }
  let moving = $state<{ id: string; x: number; z: number } | null>(null);
  function dragMark(id: string, x: number, z: number, done: boolean) {
    if (!done) { moving = { id, x, z }; return; }
    moving = null;
    const n = copyMarks(), m = n.find((q) => q.id === id);
    if (m) { m.p.x = r2(x); m.p.z = r2(z); if (m.p.y === groundAt(m.p.x, m.p.z, room) || m.p.y <= 1.2) m.p.y = groundAt(x, z, room); setMarks(n); }
  }
  const shownMarks = $derived(moving ? marks.map((m) => (m.id === moving!.id ? { ...m, p: { ...m.p, x: moving!.x, z: moving!.z } } : m)) : marks);
  function corners() {
    const n = copyMarks(), c: Record<string, [number, number]> = { fl: [-room.deck.x, room.deck.z1], fr: [room.deck.x, room.deck.z1], bl: [-room.deck.x, room.deck.z0], br: [room.deck.x, room.deck.z0] };
    const base = calMarks(room).map((m) => (c[m.id] ? { ...m, p: { x: c[m.id][0], y: m.p.y, z: c[m.id][1] } } : m));
    setMarks([...base, ...n.filter((m) => !base.some((b) => b.id === m.id))]);
  }
  // (true only while the marks are as they were when it was said: an Undo takes it back too)
  let said = $state<{ text: string; key: string } | null>(null);
  const seenKey = () => heads.map((f) => Object.keys(f.lined?.seen ?? {}).length).join();
  const say = (text: string) => (said = { text, key: seenKey() });
  let sky = '';
  const moved = $derived(heads.filter((f) => standings.get(f.id)?.moved));
  // where to go on: the next head that isn't on this mark; when all are, the mark that helps most
  function onMark() {
    if (!cur || !mark || moved.includes(cur)) return;
    const onto = mark, b = pivot(cur), up = b.from.y > onto.p.y + 0.5 ? b.dir.y > -0.05 : b.from.y < onto.p.y - 0.5 && b.dir.y < 0.05;
    if (up && sky !== cur.id + onto.id) { sky = cur.id + onto.id; say(`${cur.name}'s beam doesn't go down to ${onto.name} by what the show knows. Steer it there first (Tilt below). It really is there? Press once more.`); nums = true; return; }
    sky = '';
    app.checkpoint();
    if (!app.show.settings.marks?.length) app.show.settings.marks = copyMarks();
    const done = cur;
    seeMark(done, { ...rig, marks: app.show.settings.marks! }, mark.id, { ...at(done.id) });
    if (sure && done.lined && !done.lined.sure) { done.lined.sure = true; workOut(done, rig); }
    after([done]);
    const s = standingOf(done, rig), left = heads.filter((f) => !marksSeen(f, marks).includes(onto.id));
    if (s.bad && s.n >= 4) { say(`${done.name}: something doesn't fit on ${marks.find((m) => m.id === s.bad)?.name}. Steer it there once more, or check where that mark really is.`); return; }
    if (left.length) { hi = left[0].id; const v = sendTo(left[0], rig, onto.p, at(left[0].id)); if (v) pt = { ...pt, [left[0].id]: v }; say(`${done.name} on ${onto.name}: ${s.level === 'good' ? 'good' : `about ${cm(s.off)} off elsewhere`}. Now ${left[0].name}.`); return; }
    const worst = heads.map((f) => ({ f, s: standingOf(f, rig) })).sort((a, b) => b.s.off - a.s.off)[0];
    if (worst.s.next) { mk = worst.s.next; hi = heads[0].id; }
    say(worst.s.level === 'good' ? `Done: ${heads.length === 1 ? `${done.name} hits` : `all ${heads.length} hit`} any spot within ${cm(worst.s.off)}. Try them together, or go on for more.`
      : worst.s.next ? `${heads.length > 1 ? 'All on' : 'On'} ${onto.name}. Now ${marks.find((m) => m.id === worst.s.next)?.name}: it helps most.` : `On ${onto.name}. Another mark somewhere else (Where the marks are…) makes it better.`);
  }
  function forget(f: Fixture, m?: string) {
    app.checkpoint();
    if (m) unseeMark(f, rig, m); else for (const x of Object.keys(f.lined?.seen ?? {})) unseeMark(f, rig, x);
    after([f]);
  }
  function putRight(fs: Fixture[], keep: boolean) { app.checkpoint(); for (const f of fs) fromHere(f, rig, keep); after(fs); aimAll(); }
  function presets() {
    app.checkpoint();
    if (!app.show.settings.marks?.length) app.show.settings.marks = copyMarks();
    const n = makeMarkPresets(app.show.presets, heads, rig, () => newId('p'));
    changed(); app.engine.refresh();
    app.toastUndo(`${n} position preset${n === 1 ? '' : 's'}, one per mark: cues that use them follow when you line a head up again`);
  }

  // ---- steering: the circle on the floor, pushed about in metres as it's seen from the audience (or
  // from the stage); pan and tilt by number for the rest
  let by = $state(0.2), fromStage = $state(false), nums = $state(false);
  const floorAt = $derived(step === 'marks' || step === 'beam' ? (mark?.p.y ?? 0) : room.deck.x > 0 ? 1.2 : 0);
  const pivot = (f: Fixture) => beamNow(f, rig, at(f.id));
  function push(dx: number, dz: number) {
    if (!cur || !isHead(cur)) return;
    const b = pivot(cur), hit = poolOf(b.from, b.dir, 1, floorAt, 3);
    if (!hit || hit.far > 60) { say('Its beam doesn\'t meet the floor: use pan and tilt below until it does.'); nums = true; return; }
    const v = sendTo(cur, rig, { x: hit.at.x + dx, y: floorAt, z: hit.at.z + dz }, at(cur.id));
    if (v) pt = { ...pt, [cur.id]: v };
  }
  const go1 = (x: number, y: number, k = 1) => { const s = fromStage ? -1 : 1; push(x * by * k * s, -y * by * k * s); };
  function nudge(dp: number, dt: number) {
    if (!cur) return;
    const o = opticsOf(cur, app.types.get(cur.typeId)), v = at(cur.id), pr = Math.abs(cur.swapPanTilt ? o.tiltDeg : o.panDeg), tr = Math.abs(cur.swapPanTilt ? o.panDeg : o.tiltDeg), c = (x: number) => Math.max(0, Math.min(1, x));
    pt = { ...pt, [cur.id]: { pan: c(v.pan + dp / pr), tilt: c(v.tilt + dt / tr) } };
  }
  function setPct(k: 'pan' | 'tilt', v: number) { if (cur && Number.isFinite(v)) pt = { ...pt, [cur.id]: { ...at(cur.id), [k]: Math.max(0, Math.min(1, v / 100)) } }; }
  function keys(e: KeyboardEvent) {
    if (step !== 'marks' && step !== 'beam') return;
    const el = e.target as HTMLElement;
    if (/INPUT|SELECT|TEXTAREA/.test(el.tagName) || el.getAttribute('role') === 'tab') return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, -1], ArrowUp: [0, 1] }[e.key];
    if (d) { e.preventDefault(); go1(d[0], d[1], e.shiftKey ? 5 : 1); }
  }

  // ---- 6: together
  let play = $state<'' | 'round' | 'circle' | 'pan' | 'tilt'>(''), spot = $state<V3 | undefined>();
  let timer = 0;
  function stopPlay() { clearInterval(timer); play = ''; }
  function allAt(p: V3) { stopPlay(); done = { ...done, together: true }; spot = p; point(p); }
  function parallel() { stopPlay(); spot = undefined; const n = { ...pt }, d = { x: 0, y: -0.5, z: 1 }; for (const f of heads) { const b = beamNow(f, rig, HOME).from, v = sendTo(f, rig, { x: b.x + d.x * 500, y: b.y + d.y * 500, z: b.z + d.z * 500 }, at(f.id)); if (v) n[f.id] = v; } pt = n; }
  function run(p: 'round' | 'circle' | 'pan' | 'tilt') {
    const was = play; stopPlay();
    if (was === p) return;
    const t0 = performance.now();
    if (p !== 'round') parallel();
    const base = { ...$state.snapshot(pt) } as Record<string, PanTilt>;
    play = p; done = { ...done, together: true };
    timer = window.setInterval(() => {
      const a = ((performance.now() - t0) / 6000) * 2 * Math.PI;
      if (p === 'round') { const s = { x: Math.sin(a) * room.W * 0.32, y: floorAt, z: room.zc + Math.cos(a) * room.D * 0.32 }; spot = s; point(s); return; }
      spot = undefined;
      // (the move an effect of that name makes, the way effects are set to run now)
      const dp = p === 'tilt' ? 0 : 0.06 * Math.sin(a), dt = p === 'pan' ? 0 : 0.1 * (p === 'tilt' ? Math.sin(a) : Math.cos(a)), n = { ...pt };
      for (const f of heads) {
        const b = base[f.id] ?? HOME, m = app.show.settings.stageMoves ? turnMove(stageMoveOf(f, app.types.get(f.typeId)), b.pan, b.tilt, dp, dt) : { pan: dp, tilt: dt }, c = (x: number) => Math.max(0, Math.min(1, x));
        n[f.id] = { pan: c(b.pan + m.pan), tilt: c(b.tilt + m.tilt) };
      }
      pt = n;
    }, 50);
  }
  function setStage(on: boolean) { app.checkpoint(); if (on) app.show.settings.stageMoves = true; else delete app.show.settings.stageMoves; changed(); app.engine.refresh(); }
  function fix(f: Fixture) { const s = standingOf(f, rig); if (s.next) mk = s.next; go('marks', f); }

  // ---- the pictures
  const degOf = (f: Fixture): number => { const b = f.beamDeg ?? app.types.get(f.typeId)?.physical?.beamDeg; if (!b) return isHead(f) ? 12 : 25; return zoomAt !== null && step === 'beam' ? b[zoomAt] : b[0]; };
  const beamOf = (f: Fixture) => { if (isHead(f)) return pivot(f); const p = placeOf(f, kind(f.id), room); return { from: p.p, dir: upOf(p.rot) }; };
  const planLights = $derived(lights.map((f) => { const b = beamOf(f), fl = floorAt; return { id: f.id, name: f.name, p: isHead(f) ? b.from : placeOf(f, kind(f.id), room).p, cur: f.id === cur?.id, good: standings.get(f.id)?.level === 'good', pool: poolOf(b.from, b.dir, degOf(f), fl), lit: step !== 'light' && litNow(f.id) > 0 }; }));
  let view = $state<'plan' | '3d' | ''>('');          // (as picked; else the one that suits the step)
  const is3d = $derived((view || (step === 'light' || step === 'hang' || step === 'turn' ? '3d' : 'plan')) === '3d');
  const drawn = $derived(is3d ? lights.map((f) => rigFixtureOf(f, app.modeOf(f.id), kind(f.id), app.types.get(f.typeId), room)) : []);
  const values = $derived.by(() => { const v: Record<string, Resolved> = {}; if (is3d) for (const f of lights) v[f.id] = { intensity: litNow(f.id), color: { r: 1, g: 1, b: 1 }, ...(isHead(f) ? motors(f, at(f.id)) : {}), ...(zoomAt !== null && step === 'beam' && hasZoom(f.id) ? { zoom: zoomAt } : {}) }; return v; });
  const DIR_SHORT: Record<Dir, string> = { audience: 'the audience', back: 'the back', left: 'the left', right: 'the right', up: 'the top', down: 'the floor' };
  const title = $derived(lights.length === 1 ? `Set up ${lights[0].name}` : `Set up ${lights.length} lights`);
</script>

<svelte:window onkeydown={keys} />

<Modal {title} {onclose} wide xl>
  <div class="su" bind:this={panel} tabindex="-1">
    <div class="steps" role="tablist" aria-label="Steps">
      {#each STEPS as [s, label], i (s)}
        <button role="tab" aria-selected={s === step} class:on={s === step} class:been={isDone(s)} tabindex={s === step ? 0 : -1} onkeydown={tabKeys} onclick={() => { go(s); toPanel(); }}><span class="n">{i + 1}</span>{label}{#if isDone(s)}<span class="vh">, done</span>{/if}</button>
      {/each}
    </div>
    <div class="bar">
      <label class="real" class:on={real}><input type="checkbox" bind:checked={real} /> On the real lights</label>
      {#if dark}<span class="note" role="status">{dark.text}{#if dark.go}{' '}<button class="ghost link" onclick={dark.run}>{dark.go}</button>{/if}</span>
      {:else if real}<span class="faint small">Cues and effects leave these lights alone until you close this.</span>
      {:else}<span class="faint small">Switch this on and the real ones do what the picture does.</span>{/if}
    </div>

    <div class="cols">
      <div class="pic">
        <div class="seg small2" role="group" aria-label="Picture"><button class:on={is3d} aria-pressed={is3d} onclick={() => (view = '3d')}>3D</button><button class:on={!is3d} aria-pressed={!is3d} onclick={() => (view = 'plan')}>From above</button></div>
        {#if is3d && cur}
          <div class="p3box">{#await import('./FixtureSetup3D.svelte')}<p class="faint">Building the picture…</p>{:then M}<M.default lights={drawn} {values} focus={cur.id} {room} marks={step === 'marks' ? marks.map((m) => ({ p: m.p, on: m.id === mark?.id })) : []} />{:catch}<p class="faint">No 3D picture here.</p>{/await}</div>
        {:else}
          <SetUpPlan {room} {front} marks={shownMarks} markOn={step === 'marks' || step === 'beam' ? mark?.id : undefined} lights={planLights} {spot}
            onmark={(id) => { const m = marks.find((q) => q.id === id); if (step === 'together' && m) allAt(m.p); else mk = id; }}
            onmove={step === 'marks' && tape ? dragMark : undefined}
            onpush={step === 'marks' || (step === 'beam' && isHead(cur)) ? push : undefined}
            onspot={step === 'together' ? (x, z) => allAt({ x, y: groundAt(x, z, room), z }) : undefined} />
        {/if}
        {#if step === 'marks' && cur && mark}<p class="now" aria-hidden="true">{cur.name} → {mark.name}</p>{/if}
        {#if list.length > 1}
          <ul class="heads" aria-label="Lights" bind:this={row}>
            {#each list as f (f.id)}
              <li><button aria-pressed={who === 'some' && step === 'hang' ? some.includes(f.id) : f.id === cur?.id} class:on={who === 'some' && step === 'hang' ? some.includes(f.id) : f.id === cur?.id} onclick={() => pickOne(f)}>
                {#if step === 'light'}{#if lit[f.id]}<Icon name="check" size={13} />{/if}{:else if isHead(f)}<i class="dot {standings.get(f.id)?.level}"></i>{/if}
                <span>{f.name}</span>{#if step === 'marks' || step === 'together'}<small>{badge(f)}</small>{/if}</button></li>
            {/each}
          </ul>
        {/if}
      </div>

      <div class="do" role="tabpanel" aria-label={STEPS[stepAt]?.[1]}>
        {#if step === 'light' && cur}
          <h3>Is {cur.name} blinking?</h3>
          <p class="faint">{real ? 'White, on and off, the others dark.' : 'One after the other blinks, the others stay dark: so you know which is which, and that each has the right address.'}</p>
          {#if !real}<div class="row"><button class="primary" onclick={blinkIt}>Blink it on the stage</button><button class="ghost" onclick={next}>Skip: the lights aren't here</button></div>
          {:else}<div class="row">
            <button class="primary" onclick={works}>Yes{lights.length > 1 && lights.some((f) => f.id !== cur!.id && !lit[f.id]) ? ', next one' : ''}</button>
            <button class:on={trouble === 'dark'} onclick={() => (trouble = 'dark')}>No, it's dark</button>
            {#if lights.length > 1}<button class:on={trouble === 'other'} onclick={() => (trouble = 'other')}>Another one is</button>{/if}
            <button class:on={trouble === 'odd'} onclick={() => (trouble = 'odd')}>It does something odd</button>
          </div>{/if}
          {#if trouble && real}
            <div class="box" role="status">
              {#if trouble === 'odd'}
                <p>Its channels aren't what the show thinks. On its display pick the mode with <b>{channelsOf(cur)} channel{channelsOf(cur) === 1 ? '' : 's'}</b> ({cur.mode}), or set the mode it has in the show.</p>
                <div class="row"><button onclick={() => { const id = cur!.id; onclose(); ui.patchTab = 'channels'; ui.patch = id; }}>Its modes and channels…</button></div>
              {:else}
                <p>{trouble === 'other' ? 'The two have each other\'s address.' : 'Nearly always it\'s the address.'} {cur.name} has to be set to <b class="big">{cur.address}</b>, on the output with universe {cur.universe}.</p>
                <DipSwitch address={cur.address} />
                {#if trouble === 'dark'}<ul class="tips"><li>Is it on, and set to DMX (not to sound, auto or slave)?</li><li>Is the box connected and on stage (top right)?</li><li>Does the light before it in the cable work? Then it's the cable between them.</li></ul>{/if}
                <div class="row"><button onclick={() => { const id = cur!.id; onclose(); ui.patchTab = 'patch'; ui.patch = id; }}>Change its address in the show…</button></div>
              {/if}
            </div>
          {/if}

        {:else if step === 'hang' && cur && place}
          <h3>How do they hang?</h3>
          <p class="faint">Roughly is enough{heads.length ? ': the marks put it right later' : ''}. It's what the 3D stage shows.</p>
          {#if alike.length > 1}<div class="seg" role="group" aria-label="For"><button class:on={who === 'all'} aria-pressed={who === 'all'} onclick={() => (who = 'all')}>All {alike.length}{lights.length > alike.length ? (isHead(cur) ? ' heads' : ' others') : ''}</button>{#if alike.length > 2}<button class:on={who === 'some'} aria-pressed={who === 'some'} onclick={() => { who = 'some'; some = [cur!.id]; }}>Some of them…</button>{/if}<button class:on={who === 'one'} aria-pressed={who === 'one'} onclick={() => (who = 'one')}>Only {cur.name}</button></div>
            {#if who === 'some'}<div class="line"><span class="faint small">{them.length} picked. Tap them under the picture, or</span><span class="seg"><button onclick={() => pickSome((i) => i < alike.length / 2)}>First half</button><button onclick={() => pickSome((i) => i >= alike.length / 2)}>Second half</button><button onclick={() => pickSome((i) => i % 2 === 0)}>Every other one</button></span></div>{/if}{/if}
          {#if isHead(cur)}
            <div class="seg" role="group" aria-label="How it is mounted">{#each MOUNTS as m (m.id)}<button aria-pressed={mount === m.id} class:on={mount === m.id} title={m.hint} onclick={() => setMount(m.id)}>{m.label}</button>{/each}</div>
            <label class="inl">Its display faces <select aria-label="Its front faces" value={facing ?? ''} onchange={(e) => turn(withFront(place!.rot, (e.target as HTMLSelectElement).value as Dir), 'keep')}>{#if !facing}<option value="">turned</option>{/if}{#each frontsFor(upOf(place.rot)) as d (d)}<option value={d}>{DIR_LABEL[d]}</option>{/each}</select></label>
          {:else}
            <div class="seg" role="group" aria-label="Where it points">{#each POINTS as p (p.id)}<button aria-pressed={pointing === p.id} class:on={pointing === p.id} title={p.hint} onclick={() => setPoint(p.id)}>{p.label}</button>{/each}</div>
          {/if}
          {#if who !== 'one' && them.length > 1}<FixtureSetupGroup ids={them.map((f) => f.id)} {room} marks={marksOf(room)} />{/if}
          <details open={who === 'one' || alike.length === 1}><summary>{cur.name} in metres</summary>
            <div class="nums">
              <label>Across <input type="number" step="0.1" value={r2(place.p.x)} aria-label="Across from the middle" onchange={(e) => setPlace('x', num(e))} /></label>
              <label>Back from the front edge <input type="number" step="0.1" value={r2(front - place.p.z)} aria-label="Back from the front edge" onchange={(e) => setPlace('z', num(e))} /></label>
              <label>Up from the floor <input type="number" step="0.1" value={r2(place.p.y)} aria-label="Up from the floor" onchange={(e) => setPlace('y', num(e))} /></label>
            </div>
            <p class="faint small">Across: from the middle, as the audience sees it, minus is left. Up: to the clamp or its base.</p></details>
          {#if heads.length}<label class="ck"><input type="checkbox" checked={sure} onchange={(e) => setSure((e.target as HTMLInputElement).checked)} /> These places are measured with a tape (then fewer marks do)</label>{/if}

        {:else if step === 'turn' && cur}
          {#if axis === 'lean'}
            <h3>They nod to one side</h3>
            <p>Does each real beam nod to <b>the same side as on the picture</b>? Tap the ones that don't until the picture is right: every tap turns one by a quarter.</p>
            <div class="chips" role="group" aria-label="Turn one by a quarter">{#each heads as f (f.id)}{@const d = dirOf(frontOf(placeOf(f, kind(f.id), room).rot))}<button disabled={byMarks(f)} title={byMarks(f) ? 'Lined up on marks already: they know better' : ''} onclick={() => { hi = f.id; quarter(f); }}>{f.name} <small>{byMarks(f) ? 'by its marks' : d ? `to ${DIR_SHORT[d]}` : 'turned'}</small></button>{/each}</div>
            <div class="row"><button class="primary" onclick={() => { axis = 'pan'; toPanel(); }}>The same on all of them</button><button onclick={mixedUp}>They swing sideways instead</button></div>
          {:else}
            <h3>They swing sideways and back</h3>
            <p>Which way does each beam go first? Tap the ones that go <b>the other way</b> than on the picture.{#if onSide} (One on its side swings up and down instead.){/if}</p>
            <div class="chips" role="group" aria-label="These go the other way">{#each heads as f (f.id)}<button aria-pressed={!!f.panReversed} class:on={f.panReversed} disabled={byMarks(f)} title={byMarks(f) ? 'Lined up on marks already: they know better' : ''} onclick={() => { hi = f.id; flip(f); }}>{f.name}{f.panReversed ? ' ⟲' : ''}{#if byMarks(f)} <small>by its marks</small>{/if}</button>{/each}</div>
            <div class="row"><button class="primary" onclick={() => { done = { ...done, turn: true }; axis = 'lean'; pt = {}; next(); }}>The same on all of them, on to the marks</button><button class="ghost" onclick={() => (axis = 'lean')}>Back to the nodding</button></div>
          {/if}

        {:else if step === 'marks' && cur && mark}
          {#if !heads.some((f) => f.lined) || tape}
            <div class="box">
              <p>Put a cross of tape on the real stage for each mark, or use its corners. <b>Two marks already help a lot, four make it exact.</b></p>
              {#if tape}
                <table class="marks" aria-label="The marks"><thead><tr><th>#</th><th>Name</th><th title="Metres right of the middle, seen from the audience (left is minus)">Across m</th><th title="Metres back from the stage's front edge">Back m</th><th title="Metres above the floor of the room">Up m</th><th></th></tr></thead><tbody>
                  {#each marks as m, i (m.id)}<tr class:on={m.id === mark.id}><td>{i + 1}</td>
                    <td><input value={m.name} aria-label="Mark {i + 1} name" onchange={(e) => editMark(i, 'name', (e.target as HTMLInputElement).value)} /></td>
                    <td><input type="number" step="0.05" value={m.p.x} aria-label="Mark {i + 1} across" onchange={(e) => editMark(i, 'across', num(e))} /></td>
                    <td><input type="number" step="0.05" value={r2(front - m.p.z)} aria-label="Mark {i + 1} back from the front" onchange={(e) => editMark(i, 'back', num(e))} /></td>
                    <td><input type="number" step="0.05" value={r2(m.p.y)} aria-label="Mark {i + 1} height" onchange={(e) => editMark(i, 'height', num(e))} /></td>
                    <td><button class="ghost x" aria-label="Remove mark {i + 1}" disabled={marks.length < 2} onclick={() => setMarks(copyMarks().filter((_, k) => k !== i))}>×</button></td></tr>{/each}
                </tbody></table>
                <div class="row"><button onclick={() => setMarks([...copyMarks(), { id: newId('m'), name: `Mark ${marks.length + 1}`, p: { x: 0, y: groundAt(0, room.zc, room), z: r2(room.zc) } }], false)}>+ Mark</button>
                  {#if room.deck.x > 0}<button onclick={corners}>The stage's corners</button>{/if}<button class="ghost" onclick={() => setMarks(calMarks(room))}>The suggestion again</button><button class="ghost" onclick={() => (tape = false)}>Done</button></div>
                <p class="faint small">Or drag them on the picture from above. A mark moved later puts every light right that was steered onto it.</p>
              {:else}
                <p class="faint small">{mark.name}: {r2(Math.abs(mark.p.x))} m {mark.p.x < 0 ? 'left' : 'right'} of the middle (seen from the audience), {r2(front - mark.p.z)} m back from the front edge. <button class="ghost link" onclick={() => (tape = true)}>Where the marks are…</button></p>
              {/if}
            </div>
          {/if}
          <div class="seg" role="group" aria-label="Mark">{#each marks as m, i (m.id)}<button aria-pressed={m.id === mark.id} class:on={m.id === mark.id} onclick={() => { mk = m.id; said = null; }}>{i + 1} {m.name}{#if marksSeen(cur, marks).includes(m.id)} ✓{/if}</button>{/each}</div>
          <h3>Push {cur.name}'s circle onto {mark.name}</h3>
          <p class="faint small">{solo ? 'The middle of the circle on the cross.' : ''} Drag it on the picture, use the arrow keys (Shift: five times as far), or:</p>
          <div class="steer">
            <div class="pad" role="group" aria-label="Push the circle">
              <button class="u" onclick={() => go1(0, 1)} aria-label={fromStage ? 'Towards the audience' : 'Towards the back'}>▲</button><button class="l" onclick={() => go1(-1, 0)} aria-label="Left">◀</button><button class="r" onclick={() => go1(1, 0)} aria-label="Right">▶</button><button class="d" onclick={() => go1(0, -1)} aria-label={fromStage ? 'Towards the back' : 'Towards the audience'}>▼</button>
            </div>
            <div class="col">
              <label class="inl">by <select bind:value={by} aria-label="Step"><option value={0.05}>5 cm</option><option value={0.2}>20 cm</option><option value={1}>1 m</option></select></label>
              <label class="inl">I'm looking <select value={fromStage ? 's' : 'a'} aria-label="Looking from" onchange={(e) => (fromStage = (e.target as HTMLSelectElement).value === 's')}><option value="a">from the audience</option><option value="s">from the stage</option></select></label>
              <label class="ck"><input type="checkbox" bind:checked={solo} /> the others dark</label>
            </div>
          </div>
          <details bind:open={nums}><summary>Pan and tilt by number</summary>
            <div class="row"><button onclick={() => nudge(-1, 0)}>Pan −</button><button onclick={() => nudge(1, 0)}>Pan +</button><button onclick={() => nudge(0, -1)}>Tilt −</button><button onclick={() => nudge(0, 1)}>Tilt +</button><span class="faint small">1° each</span></div>
            <div class="nums two"><label>Pan % <input type="number" step="0.1" min="0" max="100" aria-label="Pan %" value={r2(at(cur.id).pan * 100)} onchange={(e) => setPct('pan', num(e))} /></label><label>Tilt % <input type="number" step="0.1" min="0" max="100" aria-label="Tilt %" value={r2(at(cur.id).tilt * 100)} onchange={(e) => setPct('tilt', num(e))} /></label></div></details>
          <button class="primary wide" onclick={onMark} disabled={!!stand?.moved}>It's on {mark.name}</button>
          {#if said && said.key === seenKey()}<p class="said" role="status">{said.text}</p>{/if}
          {#if stand?.moved}
            <div class="box"><p>{cur.name} was moved in the show since it was lined up. Did the real one move too?</p><div class="row"><button onclick={() => putRight([cur!], false)}>Yes, start it again</button><button onclick={() => putRight([cur!], true)}>No, keep its marks</button></div>
              {#if moved.length > 1}<div class="row"><span class="faint small">All {moved.length} that were moved:</span><button onclick={() => putRight(moved, false)}>Start them again</button><button onclick={() => putRight(moved, true)}>Keep their marks</button></div>{/if}</div>
          {:else if stand && stand.n}
            <p class="faint small">{cur.name}: {stand.n} mark{stand.n === 1 ? '' : 's'}, {stand.n < 3 ? 'should come' : 'comes'} within about {cm(stand.off)} of any spot{stand.level === 'good' ? '.' : stand.next ? `; ${marks.find((m) => m.id === stand!.next)?.name} helps most next.` : '.'}
              {#if stand.odd}<b>It points as if it hung quite differently from what the show said: worth a look.</b>{/if}
              {#if cur.lined?.range}Its pan goes {cur.panDeg}° and its tilt {cur.tiltDeg}°: measured by its marks.{/if}
              {#if marksSeen(cur, marks).includes(mark.id)}<button class="ghost link" onclick={() => forget(cur!, mark.id)}>Forget {mark.name}</button> · {/if}<button class="ghost link" onclick={() => forget(cur!)}>Start {cur.name} again</button></p>
          {/if}
          {#if heads.some((f) => f.lined) && !tape}<div class="row"><button class="ghost" onclick={() => (tape = true)}>Where the marks are…</button><button class="ghost" onclick={presets}>Make position presets of the marks</button></div>{/if}

        {:else if step === 'beam' && cur}
          <SetUpBeam f={cur} {rig} {lights} {mark} {marks} head={isHead(cur)} hasZoom={hasZoom(cur.id)} from={beamOf(cur)} floor={floorAt} at={at(cur.id)} deg={cur.beamDeg ?? app.types.get(cur.typeId)?.physical?.beamDeg} own={!!cur.beamDeg}
            bind:zoomAt onmark={(id) => { mk = id; const m = marks.find((q) => q.id === id); if (m && cur) point(m.p, [cur]); }} onpush={(x, y) => go1(x, y)} bind:by onpoint={(v) => (pt = { ...pt, [cur!.id]: v })} />

        {:else if step === 'together' && cur}
          <h3>All on one spot</h3>
          <p class="faint">Click anywhere on the picture from above: they all go there. Every circle on the same place? Then they're right.</p>
          <div class="seg" role="group" aria-label="All at a mark">{#each marks as m (m.id)}<button onclick={() => allAt(m.p)}>{m.name}</button>{/each}</div>
          <h3>All the same move</h3>
          <div class="seg" role="group" aria-label="Moves"><button class:on={play === 'round'} aria-pressed={play === 'round'} onclick={() => run('round')}>Follow a spot round the stage</button><button onclick={parallel}>All parallel</button><button class:on={play === 'circle'} aria-pressed={play === 'circle'} onclick={() => run('circle')}>Circle</button><button class:on={play === 'pan'} aria-pressed={play === 'pan'} onclick={() => run('pan')}>Side to side</button><button class:on={play === 'tilt'} aria-pressed={play === 'tilt'} onclick={() => run('tilt')}>Up and down</button></div>
          <label class="ck strong"><input type="checkbox" checked={!!app.show.settings.stageMoves} onchange={(e) => setStage((e.target as HTMLInputElement).checked)} /> Effects move every head the same way</label>
          <p class="faint small">{app.show.settings.stageMoves ? 'On: left is left and up is up for every head, however it hangs and however far it turns. Inverted heads stay mirrored.' : 'Off: an effect turns each head by a part of its own range. Heads that hang differently go different ways.'} For the whole show.</p>
          <h3>One of them is off?</h3>
          <div class="chips" role="group" aria-label="Put one right">{#each heads as f (f.id)}<button onclick={() => fix(f)}>{f.name} <small>{badge(f)}</small></button>{/each}</div>
          <p class="faint small">Puts that one on a mark again. Everything that uses the marks' presets follows.</p>
        {/if}
      </div>
    </div>

    <div class="foot">
      <button class="ghost" onclick={() => go(STEPS[stepAt - 1][0])} disabled={stepAt <= 0}>Back</button>
      <span class="grow"></span>
      <button class="ghost" onclick={() => { const id = cur?.id; onclose(); if (id) { ui.patchTab = 'mounting'; ui.patch = id; } }}>Every setting of {cur?.name}…</button>
      <button class:primary={step === 'hang' || step === 'beam' || step === 'together' || (step === 'marks' && good === heads.length)} onclick={next}>{otherKind ? `Next: the ${isHead(otherKind) ? 'moving heads' : 'other lights'}` : stepAt === STEPS.length - 1 ? 'Done' : `Next: ${STEPS[stepAt + 1]?.[1]}`}</button>
    </div>
  </div>
</Modal>

<style>
  .now { display: none; }
  .vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } .su:focus { outline: none; } .line { display: flex; gap: .4rem; flex-wrap: wrap; align-items: center; } button:disabled { opacity: .55; }
  .su { display: flex; flex-direction: column; gap: .7rem; }
  .steps { display: flex; gap: .25rem; flex-wrap: wrap; border-bottom: 1px solid var(--line); padding-bottom: .5rem; }
  .steps button { display: inline-flex; gap: .4rem; align-items: center; padding: .3rem .7rem .3rem .35rem; background: none; border-color: transparent; color: var(--muted); font-size: .88rem; }
  .steps button.on { color: var(--text); border-color: var(--orange); }
  .n { width: 1.5rem; height: 1.5rem; border-radius: 50%; display: grid; place-items: center; background: var(--panel2); font-size: .8rem; font-weight: 700; }
  .steps .on .n { background: var(--orange); color: var(--on-orange); } .steps .been:not(.on) .n { background: var(--green); color: var(--on-green); }
  .bar { display: flex; gap: .4rem .9rem; align-items: center; flex-wrap: wrap; }
  .real { display: inline-flex; gap: .45rem; align-items: center; padding: .3rem .7rem; border: 1px solid var(--line2); border-radius: 999px; font-weight: 600; font-size: .9rem; cursor: pointer; } .real.on { border-color: var(--orange); color: var(--orange); }
  .cols { display: grid; grid-template-columns: minmax(250px, 1.15fr) minmax(280px, 1fr); gap: 1.1rem; align-items: start; }
  @media (max-width: 800px) and (orientation: portrait), (max-width: 620px) { .cols { display: flex; flex-direction: column; align-items: stretch; } }
  .pic { display: flex; flex-direction: column; gap: .45rem; min-width: 0; position: sticky; top: 0; }
  /* (narrow: the picture stays at the top while the buttons under it are used) */
  @media (max-width: 800px) and (orientation: portrait), (max-width: 620px) { .now { display: block; font-weight: 600; } .pic { z-index: 2; background: var(--panel); padding-bottom: .4rem; border-bottom: 1px solid var(--line); } .pic :global(.plan) { max-height: 27vh; } .p3box.p3box { height: 27vh; } .p3box :global(.p3) { min-height: 0; } .heads.heads { flex-wrap: nowrap; max-height: none; } .heads button { white-space: nowrap; } }
  .p3box { height: min(380px, 46vh); display: flex; } .p3box > :global(.p3) { flex: 1; } .p3box p { margin: auto; } .p3box :global(.p3) { min-height: 0; }
  .heads, .chips { list-style: none; margin: 0; padding: 0; display: flex; gap: .25rem; flex-wrap: wrap; max-height: 9.5rem; overflow: auto; }
  .heads button, .chips button { display: inline-flex; gap: .35rem; align-items: center; padding: .25rem .6rem; font-size: .85rem; } .heads small, .chips small { color: var(--muted); }
  .heads button.on, .seg button.on { background: var(--orange); color: var(--on-orange); border-color: var(--orange); } .heads button.on small { color: var(--on-orange); }
  .chips button.on { border-color: var(--orange); color: var(--orange); }
  .dot { width: .55rem; height: .55rem; border-radius: 50%; background: var(--line2); } .dot.rough { background: var(--orange); } .heads .on .dot { outline: 1px solid #1a1000; } .dot.good { background: var(--green); }
  .do { display: flex; flex-direction: column; gap: .6rem; align-items: flex-start; min-width: 0; }
  h3 { margin: 0; font-size: 1.05rem; } p { margin: 0; font-size: .92rem; } .small { font-size: .82rem; }
  .row { display: flex; gap: .4rem; flex-wrap: wrap; align-items: center; } .row button.on { border-color: var(--orange); }
  .seg { display: flex; gap: .25rem; flex-wrap: wrap; } .seg button { padding: .25rem .6rem; font-size: .85rem; } .small2 { align-self: flex-end; } .small2 button { padding: .1rem .5rem; font-size: .78rem; }
  .box { border: 1px solid var(--line2); border-radius: var(--radius); padding: .6rem .7rem; display: flex; flex-direction: column; gap: .5rem; width: 100%; box-sizing: border-box; }
  .big { font-size: 1.4em; } .tips { margin: 0; padding-left: 1.1rem; font-size: .88rem; }
  .steer { display: flex; gap: 1rem; align-items: center; flex-wrap: wrap; } .col { display: flex; flex-direction: column; gap: .35rem; }
  .pad { display: grid; grid-template: "a u b" 2.6rem "l c r" 2.6rem "e d f" 2.6rem / 2.6rem 2.6rem 2.6rem; gap: .2rem; } .pad button { padding: 0; font-size: 1.1rem; } .u { grid-area: u; } .d { grid-area: d; } .l { grid-area: l; } .r { grid-area: r; }
  .primary.wide { font-size: 1rem; padding: .55rem 1.1rem; }
  .inl, .ck { display: flex; gap: .4rem; align-items: center; font-size: .88rem; flex-wrap: wrap; } .inl { color: var(--muted); } .inl select { color: var(--text); } .strong { font-weight: 600; }
  .nums { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .5rem; margin-top: .4rem; } .nums.two { grid-template-columns: repeat(2, minmax(0, 1fr)); } .nums label { display: flex; flex-direction: column; justify-content: flex-end; gap: .2rem; font-size: .8rem; color: var(--muted); } .nums input { min-width: 0; width: 100%; color: var(--text); box-sizing: border-box; }
  details { width: 100%; font-size: .88rem; } summary { cursor: pointer; color: var(--muted); } details > .row { margin-top: .4rem; }
  .marks { width: 100%; border-collapse: collapse; font-size: .82rem; } .marks th { text-align: left; color: var(--muted); font-weight: 600; } .marks td { padding: .1rem .15rem; } .marks input { width: 100%; min-width: 0; box-sizing: border-box; } .marks tr.on td:first-child { color: var(--orange); font-weight: 700; }
  .x { border: 0; background: none; color: var(--muted); padding: 0 .3rem; min-width: 0; }
  .said { color: var(--green); font-weight: 600; } .note { color: var(--orange); font-size: .88rem; }
  .link { padding: 0; color: var(--accent); text-decoration: underline; font-size: inherit; min-height: 0; min-width: 0; border: 0; background: none; }
  .foot { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; border-top: 1px solid var(--line); padding-top: .6rem; } .grow { flex: 1; }
</style>
