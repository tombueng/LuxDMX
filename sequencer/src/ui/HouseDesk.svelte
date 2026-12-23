<script lang="ts">
  // Next to a house desk (R27-6): per universe the show's sACN priority, and which channels it leaves
  // to the house desk (none, the channels from one up, or the whole universe). What the box can and
  // can't do with that is in the GUIDE ("Next to a house desk").
  import Modal from './Modal.svelte';
  import { app } from '../app.svelte';
  import { DEFAULT_PRIO } from '../output/wire';

  let { onclose }: { onclose: () => void } = $props();
  const unis = $derived(app.universesUsed.length ? app.universesUsed : [0]);
  const prio = (u: number) => app.show.outputs.priority?.[u];
  const yieldAt = (u: number) => app.show.outputs.yield?.[u];
  const how = (u: number) => { const y = yieldAt(u); return y === undefined ? 'none' : y <= 1 ? 'all' : 'from'; };
  // the first channel after our last light on that universe (what "from" starts at)
  function above(u: number): number {
    let last = 0;
    for (const f of app.show.fixtures) if (!f.absent && f.universe === u) last = Math.max(last, f.address + (app.modeOf(f.id)?.channels.length ?? 1) - 1);
    return Math.min(512, last + 1);
  }
  const num = (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); return v === '' ? undefined : Number(v); };
  const clash = $derived(app.onDeskChannels);
</script>

<Modal title="Next to a house desk" {onclose}>
  <p class="muted">The house desk keeps the house lights, you play your own. Give each universe your sACN priority and say what's the house desk's. Best by far: a universe of your own, nobody else on it.</p>
  <table class="hd">
    <thead><tr><th>Universe</th><th title="sACN priority, 1 to 200. Higher wins on a box or node that merges by priority; the house desk usually sends 100">Priority</th><th>The house desk has</th></tr></thead>
    <tbody>
      {#each unis as u (u)}
        <tr data-uni={u}>
          <td>{u} <span class="faint">(sACN {u + 1})</span></td>
          <td><input type="number" min="1" max="200" step="1" value={prio(u) ?? ''} placeholder={String(DEFAULT_PRIO)} aria-label="Priority of universe {u}" onchange={(e) => app.setPriority(u, num(e))} /></td>
          <td class="how">
            <select value={how(u)} aria-label="What the house desk has on universe {u}" onchange={(e) => { const v = (e.target as HTMLSelectElement).value; app.setYield(u, v === 'none' ? undefined : v === 'all' ? 1 : above(u)); }}>
              <option value="none">nothing: we send it all</option>
              <option value="from">the channels from…</option>
              <option value="all">all of it: we send nothing</option>
            </select>
            {#if how(u) === 'from'}<input type="number" min="2" max="512" step="1" value={yieldAt(u)} aria-label="First channel the house desk has on universe {u}" onchange={(e) => app.setYield(u, num(e) ?? undefined)} /> <span class="faint">up</span>{/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
  {#if clash.length}<p class="warn" role="status">{clash.length === 1 ? `${clash[0].name} is` : `${clash.length} of your lights (${clash.slice(0, 3).map((c) => c.name).join(', ')}${clash.length > 3 ? '…' : ''}) are`} on channels the house desk has: nothing goes out to {clash.length === 1 ? 'it' : 'them'}.</p>{/if}
  <ul class="faint small">
    <li><b>Priority</b> counts where the box (or a node) merges by priority: the higher one gets the universe, the lower waits. On a box set to HTP two sources with the same priority mix channel by channel, the highest value wins.</li>
    <li><b>The channels from…</b> sends only the channels below that one. A box in HTP leaves the rest to the house desk; in LTP the newest frame wins the whole universe, so the house desk's frames and ours would take turns. Use HTP there.</li>
    <li><b>All of it</b> sends nothing on that universe: the box lets go of us after 4 seconds and the house desk has it to itself.</li>
    <li>A house desk can't have channels in the middle of a universe you send to (that would need the box to merge channel by channel, which its firmware can't yet). Heads never share a universe well: HTP would mix their pan and tilt.</li>
  </ul>
  <div class="row end"><button class="primary" onclick={onclose}>Done</button></div>
</Modal>

<style>
  .hd { width: 100%; border-collapse: collapse; margin: .4rem 0; }
  .hd th, .hd td { text-align: left; padding: .25rem .35rem; border-bottom: 1px solid var(--line); }
  .hd input[type=number] { width: 5rem; }
  .how { display: flex; gap: .35rem; align-items: center; flex-wrap: wrap; }
  .warn { color: var(--orange); }
  .small { font-size: .85rem; }
  ul { padding-left: 1.1rem; display: grid; gap: .25rem; }
</style>
