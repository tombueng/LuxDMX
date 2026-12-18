<script lang="ts">
  // Which looks Auto GO goes through: ticked one by one, or the calm ones, the big ones, all of them
  // in one tap (dinner, then the party, without a list of their own for each).
  import Modal from './Modal.svelte';
  import { app } from '../app.svelte';
  import { autoCount } from '../model/autoGo';
  import { cueNumber } from '../model/cuenum';
  import { machines } from './risk';
  import { looksFor } from '../content/lightSong';

  let { onclose }: { onclose: () => void } = $props();
  const list = $derived(app.liveList);
  const lamps = $derived(app.show.fixtures.filter((f) => app.kinds[f.id] !== 'fog' && app.kinds[f.id] !== 'sfx').length);
  // quiet to big; what isn't a look (all off, smoke, machines) is in neither half
  const sorted = $derived(list ? looksFor(app.show, list, lamps, machines(app.show)).map((c) => c.id) : []);
  const calm = $derived(sorted.slice(0, Math.ceil(sorted.length / 2))), big = $derived(sorted.slice(Math.floor(sorted.length / 2)));
  const on = $derived(list ? autoCount(list) : 0);
  function set(want: (id: string) => boolean) {
    if (!list) return;
    app.checkpoint();
    for (const c of list.cues) if (want(c.id)) delete c.auto; else c.auto = false;
    app.markDirty(0);
  }
</script>

<Modal title="Looks for Auto GO" {onclose}>
  {#if list}
    <div class="al">
      <p class="faint">Auto GO goes through the ticked ones, round and round. The GO button still plays every look in turn.</p>
      <div class="row">
        <button onclick={() => set(() => true)}>All</button>
        {#if sorted.length > 3}
          <button onclick={() => set((id) => calm.includes(id))} title="The quieter half: less light, nothing that moves much">The calm ones</button>
          <button onclick={() => set((id) => big.includes(id))} title="The bigger half: more light, more going on">The big ones</button>
        {/if}
      </div>
      <div class="all" role="group" aria-label="Looks of {list.name}">
        {#each list.cues as c, i (c.id)}
          <label><input type="checkbox" checked={c.auto !== false} onchange={(e) => { const v = (e.target as HTMLInputElement).checked; set((id) => (id === c.id ? v : list.cues.find((x) => x.id === id)!.auto !== false)); }} /> <span class="faint">{cueNumber(list, i)}.</span> {c.name}</label>
        {/each}
      </div>
      {#if on < 2}<p class="warn" role="status">{on ? 'With one look ticked it stays on that one.' : 'None ticked: Auto GO does nothing.'}</p>{/if}
      <div class="row end"><button class="primary" onclick={onclose}>Done</button></div>
    </div>
  {/if}
</Modal>

<style>
  .al { display: flex; flex-direction: column; gap: .7rem; width: min(420px, 100%); } .al p { margin: 0; }
  .all { display: flex; flex-direction: column; max-height: 50vh; overflow-y: auto; border: 1px solid var(--line); border-radius: var(--radius-s); }
  .all label { display: flex; align-items: center; gap: .5rem; padding: .35rem .6rem; min-height: 2.2rem; } .all label + label { border-top: 1px solid var(--line); }
  .warn { color: var(--orange); }
</style>
