<script lang="ts">
  // Find a light by its maker and model in the fixture libraries: a search field and what it found.
  // `take` gets the light's channels once they're here and says why not, if it can't be used.
  import { fetchType, loadCatalog, search, type Entry } from '../library/catalog';
  import type { FixtureType } from '../model/types';
  import { onMount } from 'svelte';
  // `start`: what's in the field to begin with (a missing type's library key, R50-6), looked up at once
  let { label, could = () => true, take, onclose, instead, start = '' }: {
    label: string; could?: (e: Entry) => boolean; take: (t: FixtureType) => string | void; onclose: () => void; instead: string; start?: string } = $props();
  // svelte-ignore state_referenced_locally
  let query = $state(start), found = $state<Entry[]>([]), err = $state(''), busy = $state(false);
  let all: Entry[] | null = null;
  const says = (e: Entry) => { const n = [...new Set(e.modes?.map((m) => m[1]) ?? [])].sort((a, b) => a - b); return n.length ? `${n.join(', ')} channels` : ''; };
  const focus = (el: HTMLElement) => { el.focus(); };
  async function find() {
    err = '';
    const q = query.trim();
    try { all ??= await loadCatalog(); if (q !== query.trim()) return; found = q.length > 1 ? search(all.filter(could), q, 8) : []; if (q.length > 1 && !found.length) err = `None by that name. ${instead}`; }
    catch { err = `The fixture library didn't load. ${instead}`; }
  }
  onMount(() => { if (start) void find(); });
  async function pick(e: Entry) {
    busy = true; err = '';
    try { const why = take(await fetchType(e)); if (why) err = why; else onclose(); }
    catch { err = `${e.name} couldn't be fetched. Are you online?`; } finally { busy = false; }
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="find" onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onclose(); } }}>
  <input type="search" use:focus bind:value={query} oninput={find} placeholder="Maker and model, as on the light" aria-label={label} />
  {#each found as e (e.source + e.key)}<button class="hit" disabled={busy} onclick={() => pick(e)}><b>{e.name}</b> <span class="faint">{e.manufacturer}{says(e) ? ` · ${says(e)}` : ''}</span></button>{/each}
  {#if err}<p class="faint" role="status">{err}</p>{/if}
</div>

<style>
  .find { grid-column: 1 / -1; display: flex; flex-direction: column; align-items: stretch; gap: .25rem; font-size: .86rem; width: 100%; }
  .hit { text-align: left; } p { margin: 0; }
  @media (pointer: coarse) { input:not([type=checkbox]), .hit { min-height: 44px !important; } }
</style>
