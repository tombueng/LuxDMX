<script lang="ts">
  // What a swap said in a message (the Patch tab's type or mode, a venue), opened from its What to
  // check: the same lines as Replace's done screen, each about some cues with Show them (round 60,
  // R58-1). Show them closes it.
  import Modal from './Modal.svelte';
  import SwapReport from './SwapReport.svelte';
  import type { SwapLine } from '../model/swapFit';

  let { said, onclose }: { said: { lines: SwapLine[]; made: string; stage: boolean }; onclose: () => void } = $props();
</script>

<Modal title="What to check" {onclose}>
  <SwapReport {said} onshow={onclose} />
  <div class="row"><button onclick={onclose}>Close</button></div>
</Modal>

<style>
  .row { display: flex; justify-content: flex-end; margin-top: .6rem; }
</style>
