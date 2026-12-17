<script lang="ts">
  // The picture matched to the real light (the Mounting tab): its beam measured with a tape (how far
  // it is, how wide the circle), and how bright it is next to another light, by eye. What it works
  // out goes to the pictures only; the lights are driven through the Mounting tab's own test.
  import { angleOf, cleanBright, matchFull, widthAt } from '../model/beamMatch';
  import type { Fixture } from '../model/types';

  let { f, deg, hasZoom, n, others, lvl = $bindable(), zoomAt = $bindable(), other = $bindable(), otherLvl = $bindable(), real = $bindable(), on = $bindable(), ongive }:
    { f: Fixture; deg?: [number, number]; hasZoom: boolean; n: number; others: Fixture[]; lvl: number; zoomAt: number | null; other: string; otherLvl: number; real: boolean; on: boolean;
      ongive: (k: 'beamDeg' | 'bright', v: Fixture['beamDeg'] | Fixture['bright']) => void } = $props();

  let open = $state<'' | 'beam' | 'bright'>('');
  function show(what: 'beam' | 'bright') {
    open = open === what ? '' : what;
    lvl = 1; other = ''; otherLvl = 1; on = true;
    zoomAt = open === 'beam' && hasZoom ? 0 : null;
  }
  // ---- the beam
  let far = $state<number | undefined>(), w0 = $state<number | undefined>(), w1 = $state<number | undefined>();
  const a0 = $derived(angleOf(far ?? 0, w0 ?? 0)), a1 = $derived(hasZoom ? angleOf(far ?? 0, w1 ?? 0) : a0);
  let said = $state('');
  function takeBeam() {
    if (a0 === undefined || a1 === undefined) return;
    ongive('beamDeg', [a0, a1]);
    said = `${a0 === a1 ? `${a0}°` : `${Math.min(a0, a1)}° to ${Math.max(a0, a1)}°`} now${a0 > a1 ? ', and its zoom closes the beam as it goes up' : ''}${n > 1 ? `, for all ${n}` : ''}.`;
  }
  // ---- how bright
  const ref = $derived(others.find((x) => x.id === other));
  function same() {
    const full = matchFull(f.bright, lvl, ref?.bright, otherLvl);
    if (!ref || full === undefined) return;
    ongive('bright', cleanBright({ ...f.bright, full }));
    said = `${f.name} is drawn ${full === 1 ? 'as bright as it comes' : `${full} times as bright as it comes`}${n > 1 ? `, like the other ${n - 1}` : ''}.`;
  }
  const setB = (p: Partial<NonNullable<Fixture['bright']>>) => ongive('bright', cleanBright({ ...f.bright, ...p }));
  const pct = (v: number) => `${Math.round(v * 100)} %`;
</script>

<div class="line">
  <button aria-expanded={open === 'beam'} class:on={open === 'beam'} onclick={() => show('beam')}>Measure it…</button>
  <button aria-expanded={open === 'bright'} class:on={open === 'bright'} onclick={() => show('bright')}>Match how bright it is…</button>
</div>
{#if open}
  <label class="ck"><input type="checkbox" bind:checked={real} /> On the real light{other ? 's' : ''}</label>
{/if}
{#if open === 'beam'}
  <div class="box" role="group" aria-label="Measure the beam">
    <p class="small">Point it square at a wall. Measure from its lens to the wall, then how wide the bright circle is (to where it's about half as bright as in its middle).</p>
    <label class="inl">From the lens to the wall <input type="number" min="0.2" step="0.1" bind:value={far} aria-label="Distance to the wall in metres" /> m</label>
    {#if hasZoom}
      <div class="line"><button class:on={zoomAt === 0} onclick={() => (zoomAt = 0)}>Zoom to 0 %</button>
        <label class="inl">circle <input type="number" min="0.02" step="0.05" bind:value={w0} aria-label="Circle at zoom 0 % in metres" /> m {#if a0}<b>{a0}°</b>{/if}</label></div>
      <div class="line"><button class:on={zoomAt === 1} onclick={() => (zoomAt = 1)}>Zoom to 100 %</button>
        <label class="inl">circle <input type="number" min="0.02" step="0.05" bind:value={w1} aria-label="Circle at zoom 100 % in metres" /> m {#if a1}<b>{a1}°</b>{/if}</label></div>
    {:else}
      <label class="inl">The circle is <input type="number" min="0.02" step="0.05" bind:value={w0} aria-label="Circle in metres" /> m wide {#if a0}<b>{a0}°</b>{/if}</label>
    {/if}
    {#if deg && far}<p class="faint small">As it's set now it would be {widthAt(deg[0], far)} m{deg[1] !== deg[0] ? ` at zoom 0 % and ${widthAt(deg[1], far)} m at 100 %` : ''}.</p>{/if}
    <button class="primary" onclick={takeBeam} disabled={a0 === undefined || a1 === undefined}>Use it{n > 1 ? ` for all ${n}` : ''}</button>
  </div>
{:else if open === 'bright'}
  <div class="box" role="group" aria-label="Match how bright it is">
    <p class="small">Two lights side by side on a white wall, about the same distance away. Dim the brighter one until both look the same, then say so. Start with one light everything else is compared to.</p>
    <label class="inl">Compare with <select bind:value={other} aria-label="Compare with"><option value="">pick a light</option>{#each others as o (o.id)}<option value={o.id}>{o.name}</option>{/each}</select></label>
    <label class="sl"><span>{f.name}</span><input type="range" min="0.02" max="1" step="0.01" bind:value={lvl} aria-label="{f.name} level" /><b>{pct(lvl)}</b></label>
    {#if ref}
      <label class="sl"><span>{ref.name}</span><input type="range" min="0.02" max="1" step="0.01" bind:value={otherLvl} aria-label="{ref.name} level" /><b>{pct(otherLvl)}</b></label>
      <button class="primary" onclick={same}>They look the same</button>
    {/if}
    <hr />
    <label class="sl" title="1: as it comes"><span>At full</span><input type="range" min="0.05" max="4" step="0.05" value={f.bright?.full ?? 1} aria-label="How bright at full" onchange={(e) => setB({ full: (e.target as HTMLInputElement).valueAsNumber })} /><b>× {f.bright?.full ?? 1}</b></label>
    <label class="sl" title="How bright it looks at 50 %, next to full. A real LED light is often brighter there than you'd think, a halogen lamp darker."><span>At 50 %</span><input type="range" min="0.05" max="0.95" step="0.01" value={f.bright?.half ?? 0.5} aria-label="How bright at 50 %" onchange={(e) => setB({ half: (e.target as HTMLInputElement).valueAsNumber })} /><b>{pct(f.bright?.half ?? 0.5)}</b></label>
    <div class="line"><button onclick={() => (lvl = 1)}>Show full</button><button onclick={() => (lvl = 0.5)}>Show 50 %</button>
      {#if f.bright}<button class="ghost" onclick={() => ongive('bright', undefined)}>As it comes</button>{/if}</div>
    <p class="faint small">For the 3D pictures only: the real lights get the same values as before.</p>
  </div>
{/if}
{#if said && open}<p class="small" role="status">{said}</p>{/if}

<style>
  .line { display: flex; gap: .4rem; flex-wrap: wrap; align-items: center; }
  button.on { border-color: var(--orange); }
  .box { border: 1px solid var(--line2); border-radius: var(--radius); padding: .5rem .6rem; display: flex; flex-direction: column; gap: .45rem; align-items: flex-start; }
  .small { margin: 0; font-size: .82rem; }
  .inl { display: flex; gap: .35rem; align-items: center; font-size: .88rem; color: var(--muted); } .inl input { width: 5em; }
  .sl { display: grid; grid-template-columns: 7rem 1fr 3.6rem; gap: .5rem; align-items: center; width: 100%; font-size: .88rem; } .sl input { accent-color: var(--orange); min-width: 0; }
  .sl span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); }
  .ck { display: flex; align-items: center; gap: .4rem; font-size: .88rem; }
  hr { width: 100%; border: 0; border-top: 1px solid var(--line2); margin: .1rem 0; }
</style>
