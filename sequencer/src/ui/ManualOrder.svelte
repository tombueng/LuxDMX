<script lang="ts">
  // "My manual's list is different": the channel table from the paper manual, one row per channel
  // (CH1 Red, CH2 Green...), each picked from a short list in plain words. Big enough for a finger.
  // What comes out is a light type of its own (or the built-in one, when the list is one of those).
  import { untrack } from 'svelte';
  import { newId } from '../app.svelte';
  import { DOES, fromManual, keyOf, MAX_ORDER as MAX, twice as twiceOf } from '../model/manualOrder';
  import type { Channel, FixtureType } from '../model/types';

  let { what, name, start, onuse, onclose }: { what: string; name: string; start: Channel[]; onuse: (t: FixtureType) => string | void; onclose: () => void } = $props();

  // (starts from the order picked in the row: most manuals differ from it in one or two places)
  let picks = $state<string[]>(untrack(() => start.length ? start.map(keyOf) : ['intensity', 'red', 'green', 'blue']));
  function more() { if (picks.length < MAX) picks.push('other'); }
  function less() { if (picks.length > 1) picks.pop(); }
  const twice = $derived(twiceOf(picks));
  let err = $state('');

  function use() {
    err = '';
    const t = fromManual($state.snapshot(picks), name, () => newId('user:'));
    if (typeof t === 'string') { err = t; return; }
    const why = onuse(t);
    if (why) err = why; else onclose();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div class="order" role="group" aria-label="The channel list from the manual of the {what}" onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onclose(); } }}>
  <p>Look for the DMX table in the manual (CH1, CH2…) and pick what each channel does. All your {what.toLowerCase()} get this list.</p>
  <ol>
    {#each picks as p, i (i)}
      <li><span class="n">CH{i + 1}</span>
        <select value={p} onchange={(e) => (picks[i] = (e.target as HTMLSelectElement).value)} aria-label="Channel {i + 1} of the {what}">
          {#each DOES as d (d.key)}<option value={d.key}>{d.label}</option>{/each}
        </select></li>
    {/each}
  </ol>
  <div class="cnt">
    <span>{picks.length} channel{picks.length === 1 ? '' : 's'}</span>
    <button onclick={less} disabled={picks.length <= 1} aria-label="One channel less">−</button>
    <button onclick={more} disabled={picks.length >= MAX} aria-label="One channel more">+</button>
  </div>
  {#if twice.length}<p class="note" role="status">{twice.join(' and ')} twice: check the manual's list once more.</p>{/if}
  {#if err}<p class="err" role="alert">{err}</p>{/if}
  <div class="act">
    <button onclick={onclose}>Cancel</button>
    <button class="primary" onclick={use}>Use this list</button>
  </div>
</div>

<style>
  .order { grid-column: 1 / -1; display: flex; flex-direction: column; gap: .45rem; border: 1px solid var(--line2); border-radius: var(--radius); padding: .6rem .7rem; font-size: .9rem; }
  p { margin: 0; }
  ol { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: .35rem .6rem; }
  li { display: flex; align-items: center; gap: .45rem; }
  .n { font-variant-numeric: tabular-nums; font-weight: 650; min-width: 2.6em; }
  select { flex: 1; min-width: 0; min-height: 38px; }
  .cnt { display: flex; align-items: center; gap: .4rem; }
  .cnt button { width: 2.6rem; height: 2.6rem; font-size: 1.2rem; padding: 0; }
  .act { display: flex; gap: .5rem; justify-content: flex-end; flex-wrap: wrap; }
  .note { color: var(--orange); } .err { color: var(--pink); }
  @media (pointer: coarse) { select, .act button { min-height: 44px !important; } .cnt button { width: 44px; height: 44px; } }
</style>
