<script lang="ts">
  // Several lights placed and turned together (the Mounting tab, set up for more than one): in a row,
  // an arc, a circle or a column on a truss or on the floor, pointed at one place, fanned out, heads
  // in mirrored pairs. The sums: model/groupMount.ts.
  import { untrack } from 'svelte';
  import { app } from '../app.svelte';
  import { boardReach, placeOf, rigFixtureOf, sideOf, type Mark } from '../model/fixtureSetup';
  import { faceAll, fanAll, placeGroup, placeNow, pointAll, type GroupPlace, type GroupShape, type Placed } from '../model/groupMount';
  import { TRUSS_HANG, worldToPlan, type Room, type Rot } from '../stage3d/geometry';
  import type { Fixture } from '../model/types';

  let { ids, room, marks }: { ids: string[]; room: Room; marks: Mark[] } = $props();
  const kind = (x: string) => app.kinds[x] ?? 'other';
  // (in the order of the fixture list, whatever order they were picked in)
  const list = $derived(app.show.fixtures.filter((f) => ids.includes(f.id)));
  const placed = $derived<Placed[]>(list.map((f) => ({ id: f.id, ...placeOf(f, kind(f.id), room) })));
  // a light whose beam goes where it's turned: a PAR, a fresnel, a strobe; a bar or a panel keeps its turn
  const fixed = $derived(list.every((f) => kind(f.id) !== 'mover' && kind(f.id) !== 'bar' && !app.modeOf(f.id)?.layout));
  const heads = $derived(list.every((f) => kind(f.id) === 'mover'));

  let g = $state<GroupPlace>(untrack(() => placeNow(placed, room)));
  // (another set of lights: from where those are)
  // (or moved by something else meanwhile, hung then standing, an Undo: from where they are now)
  const whereKey = () => ids.join() + JSON.stringify(placed.map((l) => l.p));
  let was = untrack(whereKey);
  $effect(() => { const k = whereKey(); if (k !== was) { was = k; untrack(() => { g = { ...placeNow(placed, room), order: g.order }; }); } });
  const onKey = $derived(g.on === 'ground' ? 'ground' : 'truss' in g.on ? `t${g.on.truss}` : 'y');
  function setOn(k: string) {
    if (k === 'ground') g.on = 'ground';
    else if (k === 'y') g.on = { y: Math.round((placed[0]?.p.y ?? 3) * 10) / 10 };
    else { const i = +k.slice(1); g.on = { truss: i }; g.z = room.truss[i].z; }
    put();
  }
  const trussName = (i: number) => { const n = room.truss.length; return `${n === 1 ? 'The truss' : i === 0 ? 'The back truss' : i === n - 1 ? 'The front truss' : n === 3 ? 'The middle truss' : `Truss ${i + 1} from the back`} (${Math.round(room.truss[i].y * 10) / 10} m up)`; };
  const SHAPES: [GroupShape, string, string][] = [['row', 'In a row', 'Across the stage'], ['arc', 'In an arc', 'Its ends towards the audience'], ['circle', 'In a circle', 'Round a place on the stage'], ['column', 'In a column', 'One above the other']];
  // (placed or turned anew, the heads' beams stay on their spots or go with them, as after a drag)
  const snapNow = () => $state.snapshot(list) as Fixture[];
  function put() {
    const at = placeGroup(placed, $state.snapshot(g) as GroupPlace, room), before = snapNow();
    app.checkpoint();
    for (const f of list) {
      const p = at.get(f.id)!;
      f.rot ??= { ...placed.find((l) => l.id === f.id)!.rot };
      // (a ring or a matrix stands on its lower edge, and hangs by its top)
      const r = rigFixtureOf(f, app.modeOf(f.id), kind(f.id), app.types.get(f.typeId), room);
      if (r.shape && r.size && (g.on === 'ground' || 'truss' in g.on)) {
        const reach = boardReach(r.shape, r.size, f.rot);
        p.y = Math.round((p.y + (g.on === 'ground' ? reach.below : TRUSS_HANG - 0.08 - reach.above)) * 1000) / 1000;
      }
      f.p3 = p; const pl = worldToPlan(p.x, p.z, room); f.x = pl.x; f.y = pl.y;
    }
    app.markDirty(0);
    app.lightsMoved(before);
    was = whereKey();
  }
  function num(k: 'x' | 'z' | 'width' | 'y', e: Event) {
    const v = (e.target as HTMLInputElement).valueAsNumber;
    if (!Number.isFinite(v)) return;
    if (k === 'y') g.on = { y: Math.max(0, v) }; else g[k] = k === 'width' ? Math.max(0, v) : v;
    put();
  }
  function turnTo(m: Map<string, Rot>) {
    const before = snapNow();
    app.checkpoint();
    for (const f of list) { f.p3 ??= { ...placed.find((l) => l.id === f.id)!.p }; f.rot = { ...m.get(f.id)! }; }
    app.markDirty(0);
    app.lightsMoved(before);
  }
  // all of them at one place: a fixed light's beam goes there, a head's front faces it
  const towards = (m: Mark) => turnTo(fixed ? pointAll(placed, m.p) : faceAll(placed, m.p));
  // fanned from how the middle one is turned (kept while the number is changed: 20 then 30 is 30)
  let fan = $state(0), base: Rot | undefined, fanned = '';
  function fanOut(v: number) {
    if (!Number.isFinite(v)) return;
    fan = Math.max(-180, Math.min(180, v));
    const s = [...placed].sort((a, b) => a.p.x - b.p.x), key = JSON.stringify(placed.map((l) => l.rot));
    if (!base || key !== fanned) base = { ...s[Math.floor((s.length - 1) / 2)].rot };
    turnTo(fanAll(placed, base, fan, fixed));
    fanned = JSON.stringify(list.map((f) => f.rot));
  }
  function alike() { fan = 0; base = undefined; const s = [...placed].sort((a, b) => a.p.x - b.p.x)[Math.floor((placed.length - 1) / 2)]; turnTo(new Map(placed.map((l) => [l.id, { ...s.rot }]))); }
  // heads on the right half pan the other way: one pan value opens and closes the pair
  const pairs = $derived(heads && placed.some((l) => sideOf(l.p.x) > 0) && list.every((f) => !!f.invertPan === (sideOf(placed.find((l) => l.id === f.id)!.p.x) > 0)));
  function setPairs(on: boolean) {
    app.checkpoint();
    for (const f of list) { if (on && sideOf(placed.find((l) => l.id === f.id)!.p.x) > 0) f.invertPan = true; else delete f.invertPan; }
    app.markDirty(0);
  }
  const r1 = (v: number) => Math.round(v * 10) / 10 + 0;
</script>

<section aria-label="The whole group">
  <h3>All {list.length} together</h3>
  <div class="seg" role="group" aria-label="Their shape">
    {#each SHAPES as [k, l, tip] (k)}<button aria-pressed={g.shape === k} class:on={g.shape === k} title={tip} onclick={() => { g.shape = k; if (k !== 'row' && g.width < 1) g.width = 2; put(); }}>{l}</button>{/each}
  </div>
  <div class="line">
    <label class="inl">On <select value={onKey} aria-label="On" onchange={(e) => setOn((e.target as HTMLSelectElement).value)}>
      {#each room.truss as _, i (i)}<option value="t{i}">{trussName(i)}</option>{/each}
      <option value="ground">The stage or the floor</option><option value="y">A height of…</option></select></label>
    {#if typeof g.on === 'object' && 'y' in g.on}<label class="inl"><input type="number" min="0" step="0.1" value={g.on.y} aria-label="Height of the group" onchange={(e) => num('y', e)} /> m</label>{/if}
  </div>
  <div class="angles">
    <label title="From the first to the last">{g.shape === 'circle' ? 'Across m' : g.shape === 'column' ? 'Tall m' : 'Width m'}<input type="number" min="0" step="0.5" value={r1(g.width)} aria-label="Width of the group" onchange={(e) => num('width', e)} /></label>
    <label title="The group's middle, across the stage: 0 is the middle of the stage, minus is left seen from the audience">Middle m<input type="number" step="0.5" value={r1(g.x)} aria-label="Middle of the group" onchange={(e) => num('x', e)} /></label>
    <label title="Towards the audience (plus) or the back (minus); a row on a truss is on the truss">Depth m<input type="number" step="0.5" value={r1(g.z)} disabled={typeof g.on === 'object' && 'truss' in g.on && (g.shape === 'row' || g.shape === 'column')} aria-label="Depth of the group" onchange={(e) => num('z', e)} /></label>
  </div>
  <label class="inl">From left to right <select bind:value={g.order} aria-label="Order" onchange={put}><option value="now">as they are now</option><option value="list">as in the fixture list</option></select></label>
  <div class="line">
    <span class="muted">{fixed ? 'All pointed at' : heads ? 'All fronts towards' : 'All turned towards'}</span>
    <span class="seg">{#each marks as m (m.id)}<button onclick={() => towards(m)} title={m.where}>{m.label}</button>{/each}</span>
  </div>
  <div class="line">
    <label class="inl" title="The middle one stays as it is, the outermost turn outwards by this much (minus: inwards), the ones between their share">Fan out <input type="number" step="5" min="-180" max="180" value={fan} aria-label="Fan out by degrees" onchange={(e) => fanOut((e.target as HTMLInputElement).valueAsNumber)} />°</label>
    <button onclick={alike} title="Every one turned like the middle one">All parallel</button>
  </div>
  {#if heads}<label class="ck" title="Pan is inverted on the right half of the stage: one pan value moves both sides towards each other or apart"><input type="checkbox" checked={pairs} onchange={(e) => setPairs((e.target as HTMLInputElement).checked)} /> Mirrored pairs: the right side pans the other way</label>{/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: .45rem; border: 1px solid var(--line2); border-radius: var(--radius); padding: .6rem .7rem; }
  h3 { margin: 0; font-size: .82rem; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
  .seg { display: inline-flex; gap: .25rem; flex-wrap: wrap; } .seg button, .line button { padding: .25rem .6rem; font-size: .85rem; }
  .seg button.on { background: var(--orange); color: var(--on-orange); border-color: var(--orange); }
  .line { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; } .muted { color: var(--muted); font-size: .85rem; }
  .inl { display: inline-flex; gap: .35rem; align-items: center; color: var(--muted); font-size: .85rem; } .inl input { width: 4.8em; } .inl select { color: var(--text); }
  .angles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .5rem; }
  .angles label { display: flex; flex-direction: column; gap: .2rem; color: var(--muted); font-size: .8rem; } .angles input { width: 100%; min-width: 0; color: var(--text); }
  .ck { display: flex; align-items: center; gap: .4rem; font-size: .88rem; }
</style>
