<script lang="ts">
  // Which looks Auto GO goes through: ticked one by one, or the calm ones, the big ones, all of them
  // in one tap (dinner, then the party, without a list of their own for each).
  import Modal from './Modal.svelte';
  import { app } from '../app.svelte';
  import { autoCount } from '../model/autoGo';
  import { cueNumber } from '../model/cuenum';
  import { machines } from './risk';
  import { looksFor } from '../content/lightSong';
  import type { Cue } from '../model/types';
  import type { Energy } from '../model/autoGo';

  let { onclose }: { onclose: () => void } = $props();
  const list = $derived(app.liveList);
  const lamps = $derived(app.show.fixtures.filter((f) => app.kinds[f.id] !== 'fog' && app.kinds[f.id] !== 'sfx' && app.kinds[f.id] !== 'laser').length);
  // quiet to big; what isn't a look (all off, smoke, machines) is in neither half
  const sorted = $derived(list ? looksFor(app.show, list, lamps, machines(app.show)).map((c) => c.id) : []);
  const calm = $derived(sorted.slice(0, Math.ceil(sorted.length / 2))), big = $derived(sorted.slice(Math.floor(sorted.length / 2)));
  const on = $derived(list ? autoCount(list) : 0);
  // by the energy: each look's (its own, or by how big it is: the quiet third calm, the big third big)
  const energyOf = $derived(list ? app.energyOf(list) : () => undefined);
  function setEnergy(c: Cue, v: string) {
    app.checkpoint();
    const auto = list ? app.energyOf(list)({ ...c, energy: undefined }) : undefined;
    if (v === auto || v === '') delete c.energy; else c.energy = v as Energy;
    app.markDirty(0);
  }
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
          <div class="lk"><label><input type="checkbox" checked={c.auto !== false} onchange={(e) => { const v = (e.target as HTMLInputElement).checked; set((id) => (id === c.id ? v : list.cues.find((x) => x.id === id)!.auto !== false)); }} /> <span class="faint">{cueNumber(list, i)}.</span> {c.name}</label>
            {#if app.autoEnergy || app.autoMood}<select value={energyOf(c) ?? ''} onchange={(e) => setEnergy(c, (e.target as HTMLSelectElement).value)} aria-label="Energy of {c.name}" title="When the music is like this, Auto GO picks it"><option value="">never by the energy</option><option value="calm">calm</option><option value="medium">medium</option><option value="big">big</option></select>{/if}</div>
        {/each}
      </div>
      {#if app.autoEnergy || app.autoMood}
        <p class="faint">By the energy: calm looks in a breakdown, medium ones in the groove and the build, big ones from the drop on. Each look's energy is set by how big it is; change it here.</p>
        <label class="hit"><input type="checkbox" checked={app.autoHit} onchange={(e) => (app.autoHit = (e.target as HTMLInputElement).checked)} /> On a drop, the Drop's hit too for a bar (white, strobe{app.show.fixtures.some((f) => app.caps(f.id).fog) ? ', fog' : ''}: within the strobe and fog limits)</label>
      {/if}
      {#if on < 2}<p class="warn" role="status">{on ? 'With one look ticked it stays on that one.' : 'None ticked: Auto GO does nothing.'}</p>{/if}
      <div class="row end"><button class="primary" onclick={onclose}>Done</button></div>
    </div>
  {/if}
</Modal>

<style>
  .al { display: flex; flex-direction: column; gap: .7rem; width: min(420px, 100%); } .al p { margin: 0; }
  .all { display: flex; flex-direction: column; max-height: 50vh; overflow-y: auto; border: 1px solid var(--line); border-radius: var(--radius-s); }
  .all .lk { display: flex; align-items: center; gap: .4rem; padding-right: .4rem; } .all .lk + .lk { border-top: 1px solid var(--line); }
  .all label { display: flex; align-items: center; gap: .5rem; padding: .35rem .6rem; min-height: 2.2rem; flex: 1; min-width: 0; }
  .all select { width: auto; font-size: .8rem; }
  .hit { display: flex; gap: .5rem; align-items: flex-start; font-size: .88rem; }
  .warn { color: var(--orange); }
</style>
