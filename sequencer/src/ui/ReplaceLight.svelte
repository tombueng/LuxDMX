<script lang="ts">
  // A light broke (or a better one came): another one in its place. Only this light changes. It
  // keeps its name, its place and what it does in every look; the others stay at their addresses,
  // so nobody has to set anything on them in the middle of a show.
  import Modal from './Modal.svelte';
  import DipSwitch from './DipSwitch.svelte';
  import ModelFinder from './ModelFinder.svelte';
  import { app } from '../app.svelte';
  import { bestMode, modeOf, typeLabel } from '../model/library';
  import { sharesChannels, widthOfMissing } from '../model/pixelLayout';
  import type { FixtureType } from '../model/types';
  import type { SwapLine } from '../model/swapFit';
  import SwapReport from './SwapReport.svelte';
  import { setThemUp } from './actions';
  import { onDestroy, untrack } from 'svelte';

  let { id, onclose }: { id: string; onclose: () => void } = $props();
  const f = $derived(app.show.fixtures.find((x) => x.id === id));
  $effect(() => { if (!f) onclose(); });
  const was = untrack(() => ({ typeId: f?.typeId ?? '', mode: f?.mode ?? '', address: f?.address ?? 1, channels: f ? app.modeOf(f.id)?.channels.length ?? widthOfMissing(f.mode) : 1 }));
  // R50-6: its type isn't in this show (a file that doesn't carry it): a type to pick, and a library
  // key looked up in the library to begin with
  const missing = untrack(() => !!f && !app.types.get(f.typeId)), libKey = missing && was.typeId.startsWith('ofl:') ? was.typeId.slice(4).replace(/[/_-]+/g, ' ').trim() : '';
  let found = $state.raw<FixtureType | null>(null), typeId = $state(was.typeId), mode = $state(was.mode), typed = $state<number | null>(null);
  let finding = $state(!!libKey), done = $state(false);
  let said = $state.raw<{ lines: SwapLine[]; made: string; stage: boolean } | undefined>(undefined);
  const types = $derived([...app.types.values()].sort((a, b) => Number(a.source === 'generic') - Number(b.source === 'generic')));
  const t = $derived(found?.id === typeId ? found : app.types.get(typeId));
  const m = $derived(t && modeOf(t, mode)), n = $derived(m?.channels.length ?? 1);
  function pickType(v: string) { typeId = v; const x = found?.id === v ? found : app.types.get(v); mode = x ? bestMode(x).name : ''; typed = null; }
  function take(x: FixtureType) { found = x; pickType(x.id); }
  // the same address when it fits there; or the next free one
  const runsInto = (a: number) => (f ? app.show.fixtures.filter((x) => x.id !== id && sharesChannels({ ...f, address: a }, m, x, app.modeOf(x.id))) : []);
  const inWay = $derived(runsInto(was.address)), past = $derived(was.address + n - 1 > 512);
  const free = $derived(f ? app.nextFree(f.universe, n) : -1);
  const suggested = $derived(!inWay.length && !past ? was.address : free);
  const address = $derived(typed ?? suggested);
  const clash = $derived(address > 0 ? runsInto(address) : []);
  const good = $derived(!!t && address >= 1 && address + n - 1 <= 512 && !clash.length);
  function put() {
    if (!t || !good) return;
    said = app.replaceLight(id, t, mode, address, true);
    done = true;
  }
  // ---- does it light up
  let lit = $state(false), before = { sel: [] as string[], hl: false };
  function light(on: boolean) {
    if (on === lit) return;
    if (on) { before = { sel: [...app.selected], hl: app.highlight }; app.selected = [id]; app.highlight = true; }
    else { app.highlight = before.hl; app.selected = before.sel.filter((x) => app.show.fixtures.some((g) => g.id === x)); }
    lit = on;
  }
  onDestroy(() => light(false));
</script>

{#if f}
  <Modal title="Another light for {f.name}" {onclose} dock={done}>
    <div class="rl">
      {#if !done}
        {#if missing}<p role="status">Its type, <b>{was.typeId}</b>, isn't in this show, so it stays dark. Pick what it is: it keeps its address and what it does in the looks.</p>{/if}
        <p class="faint">It takes over the name, the place and what {f.name} does in every look. The other lights stay as they are.</p>
        <label>The new light is <select value={typeId} aria-label="The new light" onchange={(e) => pickType((e.target as HTMLSelectElement).value)}>
          {#if missing}<option value={was.typeId} disabled>Pick a type…</option>{/if}
          {#if found && !app.types.has(found.id)}<option value={found.id}>{typeLabel(found)}</option>{/if}
          {#each types as x (x.id)}<option value={x.id}>{x.id === was.typeId ? `The same: ${typeLabel(x)}` : typeLabel(x)}</option>{/each}</select></label>
        {#if finding}
          <ModelFinder label="Find the new light" {take} onclose={() => (finding = false)} instead="Take one with the same number of channels from the list." start={libKey} />
        {:else}<button class="ghost link" onclick={() => (finding = true)}>Not in the list? Find my model</button>{/if}
        {#if t && t.modes.length > 1}
          <label>Mode, as set on the light <select bind:value={mode} aria-label="Mode of the new light" onchange={() => (typed = null)}>{#each t.modes as x (x.name)}<option value={x.name}>{x.name} ({x.channels.length} ch)</option>{/each}</select></label>
        {/if}
        <label>Its address <span class="ad"><input type="number" min="1" max="512" value={address > 0 ? address : ''} aria-label="Address of the new light"
          onchange={(e) => { const v = (e.target as HTMLInputElement).valueAsNumber; typed = v >= 1 && v <= 512 ? Math.round(v) : null; (e.target as HTMLInputElement).value = address > 0 ? String(address) : ''; }} />
          <span class="faint">{n > 1 ? `uses ${address} to ${address + n - 1}` : 'one channel'}</span></span></label>
        <p role="status" class:err={!good}>
          {#if address < 1}Universe {f.universe} has no {n} channels in a row left. Set the new light to a mode with fewer channels.
          {:else if clash.length}There it runs into {clash.map((x) => x.name).slice(0, 3).join(', ')}{clash.length > 3 ? ` and ${clash.length - 3} more` : ''}. {free > 0 ? `${free} is free.` : ''}
          {:else if address + n - 1 > 512}It runs past 512, the end of the universe.
          {:else if address === was.address}The same address as before{n < was.channels ? ', and it needs fewer channels' : ''}.
          {:else if typed === null}It needs {n} channels, the old one {was.channels}: at {was.address} it would run {inWay.length ? `into ${inWay[0].name}` : 'past 512'}, so it gets {address}, which is free.{/if}</p>
        <div class="row end"><button onclick={onclose}>Cancel</button><button class="primary" disabled={!good} onclick={put}>Put it in its place</button></div>
      {:else}
        <p>Set the new light to <b>address {f.address}</b>{#if t && t.modes.length > 1}, mode <b>{f.mode}</b>{/if}, and plug it in where the old one was.</p>
        <DipSwitch address={f.address} />
        <SwapReport {said} onshow={onclose} />
        {#if app.output !== 'live'}<p class="faint">You're blind: the lights don't get anything now.</p>
        {:else if !app.caps(id).fog && app.kinds[id] !== 'sfx' && app.kinds[id] !== 'laser'}<button class:on={lit} aria-pressed={lit} onclick={() => light(!lit)}>{lit ? 'Stop' : 'Does it light up? Full white'}</button>{/if}
        {#if app.kinds[id] === 'mover'}<p class="faint">A head never hangs quite like the old one: <button class="ghost link" onclick={() => { light(false); onclose(); setThemUp([id], 'marks'); }}>line it up on marks</button>, and it points where the others do.</p>{/if}
        <div class="row end"><button onclick={() => { light(false); app.undo(); onclose(); }}>Undo</button><button class="primary" onclick={onclose}>Done</button></div>
      {/if}
    </div>
  </Modal>
{/if}

<style>
  .rl { display: flex; flex-direction: column; gap: .7rem; width: min(430px, 100%); }
  .rl p { margin: 0; }
  label { display: flex; flex-direction: column; gap: .25rem; color: var(--muted); font-size: .86rem; min-width: 0; }
  label select { width: 100%; min-width: 0; color: var(--text); }
  .ad { display: flex; align-items: center; gap: .5rem; } .ad input { width: 5.5em; }
  .link { align-self: flex-start; }
</style>
