<script lang="ts">
  // What a swap changed (R57-7): the done screen of Replace (one light or several) says what to check
  // in the looks: gobos not on the new light, colours on another wheel slot, channels set by number
  // with no match, positions past its reach, effects that move by range. Nothing to say: nothing shown.
  import { app } from '../app.svelte';
  import type { SwapLine } from '../model/swapFit';

  let { said }: { said?: { lines: SwapLine[]; made: string; stage: boolean } } = $props();
  let staged = $state(false);
  const lines = $derived(said ? [...said.lines.map((l) => l.text), ...(said.made ? [said.made] : [])] : []);
</script>

{#if lines.length}
  <div class="sr" role="status" aria-label="What to check">
    <b>What to check in the looks</b>
    <ul>{#each lines as l (l)}<li>{l}</li>{/each}</ul>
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
  .sr button { align-self: flex-start; }
  p { margin: 0; }
</style>
