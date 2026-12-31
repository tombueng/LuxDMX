<script lang="ts">
  // Several lights patched together: a universe for all of them, addresses one after the other from
  // a start, names numbered. What's left empty stays as it is. Opened from a light's menu (or
  // Enter) with more than one selected. The plan (model/repatch.ts) is what Patch them does: the
  // order they're numbered in (said, and picked here, R46-8), the next universe when they don't
  // fit (R46-3), and the overlap with other lights, universe only too (R46-2).
  import Modal from './Modal.svelte';
  import { app } from '../app.svelte';
  import { runsSaid, type RepatchOrder } from '../model/repatch';

  let { ids, onclose }: { ids: string[]; onclose: () => void } = $props();
  const list = $derived(app.show.fixtures.filter((f) => ids.includes(f.id)));
  const width = (id: string) => (modeOpt && type ? type.modes.find((m) => m.name === modeOpt)?.channels.length : undefined) ?? app.modeOf(id)?.channels.length ?? 1;
  const unis = $derived([...new Set(list.map((f) => f.universe))]);
  let universe = $state<number | null>(null);
  let start = $state<number | null>(null);
  let gap = $state(0);
  let name = $state('');
  let order = $state<RepatchOrder>('list');
  // R57-9: another mode for all of them, when they're one type ('' : each keeps its own)
  const type = $derived(list.length && list.every((f) => f.typeId === list[0].typeId) ? app.types.get(list[0].typeId) : undefined);
  const modes = $derived(type && type.modes.length > 1 ? type.modes : []);
  const modesNow = $derived([...new Set(list.map((f) => f.mode))]);
  let mode = $state('');
  const modeOpt = $derived(mode && modes.some((m) => m.name === mode) && !(modesNow.length === 1 && modesNow[0] === mode) ? mode : undefined);
  // (picked in another order than the list's: worth offering; Ctrl+A picks in list order)
  const pickedDiffers = $derived(list.some((f, i) => ids.filter((id) => list.some((x) => x.id === id))[i] !== f.id));
  const uni = $derived(universe ?? (unis.length === 1 ? unis[0] : null));
  const total = $derived(list.reduce((n, f) => n + width(f.id), 0) + gap * Math.max(0, list.length - 1));
  const plan = $derived(app.repatchPlan(ids, { universe: universe ?? undefined, start: start ?? undefined, gap, name: name.trim() || undefined, order, mode: modeOpt }));
  const free = $derived(uni === null ? -1 : app.show.fixtures.filter((x) => !ids.includes(x.id) && x.universe === uni && !x.absent).reduce((e, x) => Math.max(e, x.address - 1 + width(x.id)), 0) + 1);
  const can = $derived((universe !== null || !!start || !!name.trim() || !!modeOpt) && !plan.error);
  const orderSaid: Record<RepatchOrder, string> = { list: 'as they are in the list', picked: 'in the order you picked them', stage: 'left to right on the stage' };
  const firstLast = $derived(plan.moves.length > 1 ? `${list.find((f) => f.id === plan.moves[0].id)?.name} first, ${list.find((f) => f.id === plan.moves[plan.moves.length - 1].id)?.name} last` : '');
  function apply() {
    if (!can) return;
    const into = modeOpt;            // (read before: once they're in it, it's the mode they have)
    const done = app.repatch(ids, { universe: universe ?? undefined, start: start ?? undefined, gap, name: name.trim() || undefined, order, overlap: true, mode: into });
    if (done.error) return;
    const where = start ? ` from ${start}` : '';
    const on = universe !== null || start ? ` on universe ${done.runs[0]?.universe ?? uni}${done.runs.length > 1 ? ` to ${done.runs[done.runs.length - 1].universe}` : ''}` : '';
    const overlap = done.clashing ? `. ${done.clashing} of them share channels with other lights${done.clash.length ? ` (${done.clash.slice(0, 2).join(', ')}${done.clash.length > 2 ? ` and ${done.clash.length - 2} more` : ''})` : ''}: marked in the list` : '';
    // (a mode change: what it did to the looks too, channels set by number with no match)
    app.toastUndo(`Patched ${list.length} lights${where}${on}${into ? `, mode ${into}` : ''}${overlap}${done.said ? `. ${done.said}` : ''}`);
    onclose();
  }
  const num = (e: Event) => { const v = (e.target as HTMLInputElement).valueAsNumber; return Number.isFinite(v) ? Math.round(v) : null; };
</script>

<Modal title="Patch {list.length} lights" {onclose}>
  <form class="pm" onsubmit={(e) => { e.preventDefault(); apply(); }}>
    <p class="faint">{list.slice(0, 3).map((f) => f.name).join(', ')}{list.length > 3 ? ` and ${list.length - 3} more` : ''}. Left empty: stays as it is.</p>
    <label>Universe <input type="number" min="0" max="32767" placeholder={unis.length === 1 ? String(unis[0]) : 'several'} value={universe ?? ''} aria-label="Universe for all"
      oninput={(e) => (universe = num(e))} /></label>
    <label>Start address <input type="number" min="1" max="512" placeholder={free > 0 && free <= 512 ? `next free: ${free}` : ''} value={start ?? ''} aria-label="Start address"
      oninput={(e) => (start = num(e))} /></label>
    <label>Gap between them <input type="number" min="0" max="64" value={gap} aria-label="Gap between them" oninput={(e) => (gap = Math.max(0, num(e) ?? 0))} /></label>
    {#if modes.length}
      <label>Mode <select bind:value={mode} aria-label="Mode for all">
        <option value="">{modesNow.length === 1 ? `${modesNow[0]}, as now` : 'each keeps its own'}</option>
        {#each modes as m (m.name)}<option value={m.name}>{m.name} ({m.channels.length} ch)</option>{/each}
      </select></label>
    {/if}
    <label>Names <input placeholder="keep their names" bind:value={name} aria-label="Names" /></label>
    <label class="wide">Numbered <select bind:value={order} aria-label="Numbered in the order">
      <option value="list">{orderSaid.list}</option>
      <option value="picked">{orderSaid.picked}{pickedDiffers ? '' : ' (the same here)'}</option>
      <option value="stage">{orderSaid.stage}</option>
    </select></label>
    {#if start || name.trim()}<p class="faint wide">Addresses and names go {orderSaid[order]}{firstLast ? `: ${firstLast}` : ''}.</p>{/if}
    {#if plan.error}<p class="err wide" role="status">{plan.error}: nothing changes.</p>
    {:else if start}
      <p class="wide" role="status">{list.length} lights, {total} channels: {runsSaid(plan.runs)}{name.trim() ? `, named ${name.trim()} 1 to ${name.trim()} ${list.length}` : ''}.</p>
      {#if plan.runs.length > 1}<p class="faint wide">They don't all fit before 512: the rest go on to the next universe, whole lights, after what's patched there.</p>{/if}
    {:else if universe !== null}
      <p class="wide" role="status">Each keeps its own address, on universe {universe}{modeOpt ? `, in ${modeOpt}` : ''}.</p>
    {:else if modeOpt}
      <p class="wide" role="status">Each keeps its own address, in {modeOpt}: {total} channels{plan.clashing ? '' : ', no overlap'}.</p>
    {/if}
    {#if !plan.error && plan.past.length}<p class="err wide" role="status">{plan.past.length === 1 ? `${plan.past[0]} runs` : `${plan.past.length} of them run`} past 512, the end of the universe: those channels go nowhere.</p>{/if}
    {#if !plan.error && plan.clashing}<p class="err wide" role="status">{#if plan.clash.length}Shares channels with {plan.clash.slice(0, 4).join(', ')}{plan.clash.length > 4 ? ` and ${plan.clash.length - 4} more` : ''}.{:else}Some of them would share channels with each other.{/if}
      {#if free > 0 && free <= 512 && free !== start}<button type="button" class="ghost link" onclick={() => (start = free)}>Start at {free}, the next free one</button>{/if}</p>{/if}
    <div class="row end wide"><button type="button" onclick={onclose}>Cancel</button><button type="submit" class="primary" disabled={!can}>{plan.clashing ? 'Patch them anyway' : 'Patch them'}</button></div>
  </form>
</Modal>

<style>
  .pm { display: grid; grid-template-columns: 1fr 1fr; gap: .7rem .9rem; min-width: min(460px, 86vw); }
  .pm > p { grid-column: 1 / -1; margin: 0; }
  .pm label { display: flex; flex-direction: column; gap: .3rem; color: var(--muted); }
  .wide { grid-column: 1 / -1; }
  .err { color: var(--pink); }
  .link { color: var(--accent); padding: 0 .2rem; }
  @media (max-width: 560px) { .pm { grid-template-columns: 1fr; } }
</style>
