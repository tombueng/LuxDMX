<script lang="ts">
  import { radios } from './radios';
  // How big the beam is, the way that suits: both edges of its circle put on the tape (no measuring at
  // all), how wide the circle is in metres, or by eye against the picture. For every light of its type.
  import { app } from '../app.svelte';
  import { typeLabel } from '../model/library';
  import { edgeAngle, poolOf, type Rig } from '../model/lineUp';
  import { angleOf, widthAt } from '../model/beamMatch';
  import type { PanTilt } from '../model/fixtureSetup';
  import type { V3 } from '../stage3d/geometry';
  import type { Fixture, StageMark } from '../model/types';

  let { f, rig, lights, mark, marks, head, hasZoom, from, floor, at, deg, own, zoomAt = $bindable(), by = $bindable(), onmark, onpush, onpoint }: {
    f: Fixture; rig: Rig; lights: Fixture[]; mark: StageMark; marks: StageMark[]; head: boolean; hasZoom: boolean; from: { from: V3; dir: V3 }; floor: number; at: PanTilt;
    deg?: [number, number]; own: boolean; zoomAt: number | null; by: number; onmark: (id: string) => void; onpush: (x: number, y: number) => void; onpoint: (v: PanTilt) => void } = $props();

  const alike = $derived(lights.filter((g) => g.typeId === f.typeId));
  const end = $derived((hasZoom ? zoomAt ?? 0 : 0) as 0 | 1);
  const now = $derived(deg?.[end] ?? (head ? 12 : 25));
  const pool = $derived(poolOf(from.from, from.dir, now, floor));
  let way = $state<'edges' | 'wide' | 'eye'>('eye');
  $effect.pre(() => { way = head ? 'edges' : 'wide'; });
  $effect(() => { if (hasZoom && zoomAt === null) zoomAt = 0; return () => { zoomAt = null; }; });
  let said = $state('');
  function give(v: number, tell = true) {
    const d = Math.max(0.5, Math.min(170, Math.round(v * 10) / 10));
    app.checkpoint();
    for (const g of alike) {
      const b: [number, number] = [...(g.beamDeg ?? deg ?? [d, d])];
      if (hasZoom) b[end] = d; else b[0] = b[1] = d;
      g.beamDeg = b;
    }
    app.markDirty(0);
    if (tell) said = `${d}°${hasZoom ? ` with the zoom at ${end * 100} %` : ''}${alike.length > 1 ? `, for all ${alike.length} of them` : ''}.${hasZoom && end === 0 ? ' Now the other end of the zoom.' : ''}`;
  }
  // ---- both edges
  let one = $state<PanTilt | null>(null);
  $effect(() => { void [f.id, end, mark.id]; one = null; });
  function edge() {
    if (!one) { one = { ...at }; said = ''; return; }
    const d = edgeAngle(f, rig, one, at);
    one = null;
    if (d === undefined) { said = 'That\'s the same place twice: the first edge on the cross, then the one across from it.'; return; }
    give(d);
  }
  // ---- how wide
  let wide = $state<number | undefined>(), far = $state<number | undefined>();
  const dist = $derived(far ?? (pool ? Math.round(pool.far * 10) / 10 : undefined));
  const worked = $derived(angleOf(dist ?? 0, wide ?? 0));
  const size = (m: number) => (m < 0.35 ? 'a dinner plate' : m < 0.7 ? 'a car wheel' : m < 1.2 ? 'a café table' : m < 2.1 ? 'arms stretched out' : m < 3.5 ? 'a double bed and a bit' : 'a small car or more');
</script>

<h3>How big is {f.name}'s beam?</h3>
<p class="faint small">{own ? `Set to ${now}°.` : deg ? `Its data sheet says ${now}°.` : `Nobody has said yet: the pictures guess ${now}°.`} {pool ? `On the floor there it's about ${widthAt(now, pool.far)} m across (${size(widthAt(now, pool.far))}).` : ''}{alike.length > 1 ? ` For all ${alike.length} ${typeLabel(app.types.get(f.typeId)!)}.` : ''}</p>
{#if hasZoom}<div class="seg" role="group" aria-label="Zoom"><button class:on={end === 0} aria-pressed={end === 0} onclick={() => (zoomAt = 0)}>Zoom at 0 %</button><button class:on={end === 1} aria-pressed={end === 1} onclick={() => (zoomAt = 1)}>Zoom at 100 %</button></div>{/if}
<div class="seg" role="radiogroup" use:radios aria-label="Find out by">
  {#if head}<button role="radio" aria-checked={way === 'edges'} class:on={way === 'edges'} onclick={() => (way = 'edges')}>Its edges on a mark</button>{/if}
  <button role="radio" aria-checked={way === 'wide'} class:on={way === 'wide'} onclick={() => (way = 'wide')}>How wide the circle is</button>
  <button role="radio" aria-checked={way === 'eye'} class:on={way === 'eye'} onclick={() => (way = 'eye')}>By eye</button>
</div>
{#if head}<div class="line"><span class="faint small">Send it to</span><span class="seg">{#each marks as m (m.id)}<button onclick={() => onmark(m.id)}>{m.name}</button>{/each}</span></div>{/if}

{#if way === 'edges' && head}
  <div class="box">
    <p>{one ? 'Now push it across until the opposite edge is on the cross.' : 'Push the circle sideways until one edge is right on the cross. No tape measure needed.'}</p>
    <div class="line"><button onclick={() => onpush(-1, 0)} aria-label="Left">◀</button><button onclick={() => onpush(1, 0)} aria-label="Right">▶</button>
      <label class="inl">by <select bind:value={by} aria-label="Step"><option value={0.05}>5 cm</option><option value={0.2}>20 cm</option><option value={1}>1 m</option></select></label></div>
    <div class="line"><button class="primary" onclick={edge}>{one ? 'The other edge is on it' : 'One edge is on it'}</button>{#if one}<button class="ghost" onclick={() => { if (one) onpoint(one); one = null; }}>Start again</button>{/if}</div>
    <p class="faint small">The edge is where it's about half as bright as in the middle.</p>
  </div>
{:else if way === 'wide'}
  <div class="box">
    <p>Measure the bright circle where it lands{pool && Math.abs(from.dir.y) < 0.9 ? ': it\'s an oval, take the short way across' : ''}.</p>
    <label class="inl">The circle is <input type="number" min="0.02" step="0.05" bind:value={wide} aria-label="Circle in metres" /> m wide</label>
    <label class="inl">from the lens it's <input type="number" min="0.2" step="0.1" value={dist ?? ''} aria-label="Distance in metres" onchange={(e) => { const v = (e.target as HTMLInputElement).valueAsNumber; far = v > 0 ? v : undefined; }} /> m{pool && far === undefined ? ' (from where it hangs in the show)' : ''}</label>
    <button class="primary" disabled={worked === undefined} onclick={() => give(worked!)}>{worked === undefined ? 'Use it' : `That's ${worked}°, use it`}</button>
  </div>
{:else}
  <div class="box">
    <p>Move it until the picture's circle is as big as the real one.</p>
    <label class="sl"><input type="range" min="1" max="90" step="0.5" value={now} aria-label="Beam angle" oninput={(e) => { const v = (e.target as HTMLInputElement).valueAsNumber; for (const g of alike) { const b: [number, number] = [...(g.beamDeg ?? deg ?? [v, v])]; if (hasZoom) b[end] = v; else b[0] = b[1] = v; g.beamDeg = b; } }} onchange={() => { app.markDirty(0); }} /><b>{now}°</b></label>
    {#if pool}<p class="faint small">{widthAt(now, pool.far)} m across where it lands.</p>{/if}
  </div>
{/if}
{#if said}<p class="said" role="status">{said}</p>{/if}
<p class="faint small">For the pictures only. {own ? '' : ''}{#if own}<button class="ghost link" onclick={() => { app.checkpoint(); for (const g of alike) delete g.beamDeg; app.markDirty(0); said = ''; }}>Back to its data sheet</button>{/if}</p>

<style>
  h3 { margin: 0; font-size: 1.05rem; } p { margin: 0; font-size: .92rem; } .small { font-size: .82rem; }
  .seg { display: flex; gap: .25rem; flex-wrap: wrap; } .seg button { padding: .25rem .6rem; font-size: .85rem; } .seg button.on { background: var(--orange); color: var(--on-orange); border-color: var(--orange); }
  .line { display: flex; gap: .4rem; flex-wrap: wrap; align-items: center; }
  .box { border: 1px solid var(--line2); border-radius: var(--radius); padding: .6rem .7rem; display: flex; flex-direction: column; gap: .5rem; align-items: flex-start; width: 100%; box-sizing: border-box; }
  .inl { display: flex; gap: .35rem; align-items: center; font-size: .9rem; flex-wrap: wrap; } .inl input { width: 5.5em; }
  .sl { display: flex; gap: .6rem; align-items: center; width: 100%; } .sl input { flex: 1; accent-color: var(--orange); }
  .said { color: var(--green); font-weight: 600; } .link { padding: 0; color: var(--accent); text-decoration: underline; font-size: inherit; min-height: 0; min-width: 0; border: 0; background: none; }
</style>
