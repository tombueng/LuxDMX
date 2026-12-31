<script lang="ts">
  // What a swap changed (R57-7): the done screen of Replace (one light or several) says what to check
  // in the looks: gobos not on the new light, colours on another wheel slot, channels set by number
  // with no match, positions past its reach, effects that move by range. Nothing to say: nothing shown.
  // A line about some cues has Show them (R57-F1): the cue deck shows only those, the dialog closes
  // (onshow), Show all in the deck brings the rest back.
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import type { SwapLine } from '../model/swapFit';

  let { said, onshow }: { said?: { lines: SwapLine[]; made: string; stage: boolean }; onshow?: () => void } = $props();
  let staged = $state(false);
  const lines = $derived(said ? [...said.lines.map((l) => ({ text: l.text, ids: l.ids })), ...(said.made ? [{ text: said.made, ids: [] as string[] }] : [])] : []);
  function show(l: { text: string; ids: string[] }) {
    ui.cueFilter = { ids: [...l.ids], says: l.text.replace(/ \(\d+ cues?\)$/, ''), show: app.showId };
    app.view = 'program';
    onshow?.();
  }
</script>

{#if lines.length}
  <div class="sr" role="status" aria-label="What to check">
    <b>What to check in the looks</b>
    <ul>{#each lines as l (l.text)}<li>{l.text}{#if l.ids.length}
      <button class="sm ghost" onclick={() => show(l)} aria-label="Show them: {l.text}" title="The cue list shows only these cues; Show all brings the rest back">Show them</button>{/if}</li>{/each}</ul>
    {#if said?.stage}
      {#if staged || app.show.settings.stageMoves}<p class="faint">Effects move by the stage now: the same size on every head.</p>
      {:else}<button onclick={() => { app.moveByStage(); staged = true; }}>Move by the stage</button>{/if}
    {/if}
  </div>
{:else if said}
  <p class="faint" role="status" aria-label="What to check">Every look came over as it was: nothing to check.</p>
{/if}

<style>
  .sr { display: flex; flex-direction: column; gap: .3rem; padding: .5rem .7rem; border: 1px solid var(--orange); border-radius: 6px; font-size: .88rem; }
  .sr ul { margin: 0; padding-left: 1.1rem; }
  .sr > button { align-self: flex-start; }
  .sr li button { margin-left: .4rem; padding: .05rem .5rem; }
  p { margin: 0; }
</style>
