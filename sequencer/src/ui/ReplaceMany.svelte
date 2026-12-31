<script lang="ts">
  // Several lights swapped for another model at once: the design was made with generic profiles and
  // the venue has four of a real one. One pick, the addresses worked out (each keeps its own where the
  // new one fits, or all in a row from one address), one Undo. Names, places and looks stay.
  import Modal from './Modal.svelte';
  import ModelFinder from './ModelFinder.svelte';
  import { app } from '../app.svelte';
  import { bestMode, modeOf, typeLabel } from '../model/library';
  import { planAddresses } from '../model/replacePlan';
  import type { FixtureType } from '../model/types';
  import type { SwapLine } from '../model/swapFit';
  import SwapReport from './SwapReport.svelte';
  import { untrack } from 'svelte';

  let { ids, onclose }: { ids: string[]; onclose: () => void } = $props();
  const lights = $derived(app.show.fixtures.filter((f) => ids.includes(f.id)));
  $effect(() => { if (!lights.length) onclose(); });
  const first = untrack(() => app.show.fixtures.find((f) => ids.includes(f.id)));
  let found = $state.raw<FixtureType | null>(null), typeId = $state(first?.typeId ?? ''), mode = $state(first?.mode ?? '');
  let finding = $state(false), inRow = $state(false), from = $state(untrack(() => first?.address ?? 1)), done = $state<Record<string, number> | null>(null);
  // R57-9: all of them onto another universe in the same step (empty: each stays on its own)
  let universe = $state<number | null>(null);
  let said = $state.raw<{ lines: SwapLine[]; made: string; stage: boolean } | undefined>(undefined);
  const types = $derived([...app.types.values()].sort((a, b) => Number(a.source === 'generic') - Number(b.source === 'generic')));
  const t = $derived(found?.id === typeId ? found : app.types.get(typeId));
  const n = $derived((t && modeOf(t, mode)?.channels.length) || 1);
  function pickType(v: string) { typeId = v; const x = found?.id === v ? found : app.types.get(v); mode = x ? bestMode(x).name : ''; }
  function take(x: FixtureType) { found = x; pickType(x.id); }
  const plan = $derived(planAddresses(
    lights.map((f) => ({ id: f.id, universe: universe ?? f.universe, address: f.address })),
    app.show.fixtures.filter((f) => !ids.includes(f.id)).map((f) => ({ universe: f.universe, address: f.address, channels: app.modeOf(f.id)?.channels.length ?? 1, absent: !!f.absent })),
    n, inRow ? from : undefined));
  const missing = $derived(lights.filter((f) => !(plan[f.id] > 0)));
  const moved = $derived(lights.filter((f) => plan[f.id] > 0 && plan[f.id] !== f.address).length);
  function put() {
    if (!t || missing.length) return;
    const at = { ...plan };
    said = app.replaceLights(at, t, mode, { universe: universe ?? undefined, quiet: true });
    done = at;
  }
</script>

<Modal title="Replace {lights.length} lights" {onclose}>
  <div class="rm">
    {#if !done}
      <p class="faint">One model for all of them. Each keeps its name, its place and what it does in every look; the other lights stay as they are.</p>
      <label>The new light is <select value={typeId} aria-label="The new light" onchange={(e) => pickType((e.target as HTMLSelectElement).value)}>
        {#if found && !app.types.has(found.id)}<option value={found.id}>{typeLabel(found)}</option>{/if}
        {#each types as x (x.id)}<option value={x.id}>{typeLabel(x)}</option>{/each}</select></label>
      {#if finding}
        <ModelFinder label="Find the new light" {take} onclose={() => (finding = false)} instead="Take one with the same number of channels from the list." />
      {:else}<button class="ghost link" onclick={() => (finding = true)}>Not in the list? Find my model</button>{/if}
      {#if t && t.modes.length > 1}
        <label>Mode, as set on the lights <select bind:value={mode} aria-label="Mode of the new lights">{#each t.modes as x (x.name)}<option value={x.name}>{x.name} ({x.channels.length} ch)</option>{/each}</select></label>
      {/if}
      <label>Universe <input type="number" min="0" max="32767" value={universe ?? ''} placeholder={[...new Set(lights.map((f) => f.universe))].length === 1 ? `${lights[0]?.universe}, as now` : 'each its own, as now'} aria-label="Universe for all of them"
        oninput={(e) => { const v = (e.target as HTMLInputElement).valueAsNumber; universe = Number.isFinite(v) && v >= 0 && v <= 32767 ? Math.round(v) : null; }} /></label>
      <div class="seg" role="radiogroup" aria-label="Their addresses">
        <label class="ck"><input type="radio" name="rmaddr" checked={!inRow} onchange={() => (inRow = false)} /> Each keeps its address where it fits</label>
        <label class="ck"><input type="radio" name="rmaddr" checked={inRow} onchange={() => (inRow = true)} /> In a row from
          <input type="number" min="1" max="512" value={from} aria-label="First address" disabled={!inRow} onchange={(e) => { const v = (e.target as HTMLInputElement).valueAsNumber; if (v >= 1 && v <= 512) from = Math.round(v); else (e.target as HTMLInputElement).value = String(from); }} /></label>
      </div>
      <table>
        <thead><tr><th>Light</th><th>Now</th><th>New</th></tr></thead>
        <tbody>{#each lights as f (f.id)}<tr data-light={f.name}><td>{f.name}</td><td>{f.universe}.{f.address}</td><td class:err={!(plan[f.id] > 0)}>{plan[f.id] > 0 ? `${universe !== null && universe !== f.universe ? `${universe}.` : ''}${plan[f.id]}${n > 1 ? ` to ${plan[f.id] + n - 1}` : ''}` : 'no room'}</td></tr>{/each}</tbody>
      </table>
      <p role="status" class:err={!!missing.length}>{missing.length ? `${missing.map((f) => f.name).slice(0, 3).join(', ')}: no ${n} channels in a row left there. A mode with fewer channels, or another start.` : moved ? `${moved} of them get a new address (it needs ${n} channels).` : 'All of them keep their addresses.'}</p>
      <div class="row end"><button onclick={onclose}>Cancel</button><button class="primary" disabled={!t || !!missing.length} onclick={put}>Replace {lights.length}</button></div>
    {:else}
      <p>Set the new lights to these addresses{t && t.modes.length > 1 ? `, mode ${mode}` : ''}{universe !== null ? `, universe ${universe}` : ''}:</p>
      <table><tbody>{#each lights as f (f.id)}<tr><td>{f.name}</td><td><b>{done[f.id]}</b></td></tr>{/each}</tbody></table>
      <SwapReport {said} onshow={onclose} />
      <div class="row end"><button onclick={() => { app.undo(); onclose(); }}>Undo</button><button class="primary" onclick={onclose}>Done</button></div>
    {/if}
  </div>
</Modal>

<style>
  .rm { display: flex; flex-direction: column; gap: .6rem; width: min(460px, 100%); }
  .rm p { margin: 0; }
  label { display: flex; flex-direction: column; gap: .25rem; color: var(--muted); font-size: .86rem; min-width: 0; }
  label.ck { flex-direction: row; align-items: center; gap: .35rem; color: var(--text); }
  label.ck input[type=number] { width: 5em; }
  label select { width: 100%; min-width: 0; color: var(--text); }
  .seg { display: flex; flex-direction: column; gap: .2rem; }
  table { border-collapse: collapse; font-size: .86rem; }
  td, th { padding: .15rem .5rem; text-align: left; border-top: 1px solid var(--line); }
  th { color: var(--muted); font-weight: 500; }
  .err { color: var(--pink); }
  .link { align-self: flex-start; }
</style>
