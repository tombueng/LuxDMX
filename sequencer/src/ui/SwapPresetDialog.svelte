<script lang="ts">
  // Swap a preset for another in the cues (R55-4): "cues 10 to 30 use Cyan instead of Blue, the
  // rest stay Blue". Every cue, the picked cards, or a run of cue numbers in a list; for a colour
  // also the plain colours like it (the wheel blues next to a palette's). Says what it will change
  // before it does; one undo step.
  import Modal from './Modal.svelte';
  import NumField from './NumField.svelte';
  import { app } from '../app.svelte';
  import { sayEdit } from './recorded';
  import { untrack } from 'svelte';
  import { swapPresets } from '../model/colourPresets';
  import { cueNum } from '../model/cuenum';
  import type { Show } from '../model/types';

  let { id, onclose }: { id: string; onclose: () => void } = $props();
  const pid = untrack(() => id);
  const from = $derived(app.show.presets.find((p) => p.id === pid));
  const others = $derived(app.show.presets.filter((p) => p.id !== pid && p.kind === from?.kind));
  let to = $state(untrack(() => app.show.presets.find((p) => p.id !== pid && p.kind === app.show.presets.find((x) => x.id === pid)?.kind)?.id ?? ''));
  const list = app.list ?? app.liveList ?? app.show.cueLists[0];
  const picked = untrack(() => app.cueSel.filter((c) => list?.cues.some((q) => q.id === c)));
  let scope = $state<'all' | 'picked' | 'run'>(picked.length > 1 ? 'picked' : 'all');
  let a = $state<number | undefined>(1), b = $state<number | undefined>(list?.cues.length ?? 1);
  let plain = $state(false);
  const only = $derived.by((): string[] | undefined => {
    if (scope === 'all') return undefined;
    if (scope === 'picked') return picked;
    if (!list || a === undefined || b === undefined) return [];
    const lo = Math.min(a, b), hi = Math.max(a, b);
    return list.cues.filter((_, i) => cueNum(list, i) >= lo - 1e-9 && cueNum(list, i) <= hi + 1e-9).map((q) => q.id);
  });
  // (the show copied once while it's open, not on every choice: a big show is megabytes)
  const snap = $derived($state.snapshot(app.show) as Show);
  const would = $derived(to ? swapPresets(snap, pid, to, { only: only ? new Set(only) : undefined, plain }) : undefined);
  const plainToo = $derived(from?.kind === 'color' && to ? swapPresets(snap, pid, to, { only: only ? new Set(only) : undefined, plain: true }).plain : 0);
  const n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`;
  function swap() {
    const r = app.swapPreset(pid, to, { only, plain });
    sayEdit(r);
    if (r.ok) onclose();
  }
</script>

{#if from}
  <Modal title="Swap {from.name} for another preset" {onclose}>
    {#if !others.length}
      <p class="muted">There's no other {from.kind === 'color' ? 'colour' : from.kind} preset to swap it for yet.</p>
    {:else}
      <label>Instead of {from.name}, use <select bind:value={to} aria-label="Swap it for">
        {#each others as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</select></label>
      <fieldset class="scope">
        <legend class="muted">In which cues</legend>
        <label><input type="radio" bind:group={scope} value="all" /> Every cue</label>
        <label><input type="radio" bind:group={scope} value="picked" disabled={!picked.length} /> The picked cues ({picked.length})</label>
        {#if list}
          <label class="run"><input type="radio" bind:group={scope} value="run" /> Cues
            <NumField value={a} min={0} max={99999} step={1} label="From cue" width="4em" onset={(v) => { a = v; scope = 'run'; }} /> to
            <NumField value={b} min={0} max={99999} step={1} label="To cue" width="4em" onset={(v) => { b = v; scope = 'run'; }} /> in {list.name}</label>
        {/if}
      </fieldset>
      {#if from.kind === 'color'}
        <label class="ck"><input type="checkbox" bind:checked={plain} /> And the plain colours like it ({plainToo}: a wheel colour within 20° of its hue)</label>
      {/if}
      <p class="muted" role="status" data-said="swap">{would && (would.refs || would.plain) ? `${n(would.cues, 'cue')} change: ${n(would.lights, 'light')}${would.plain ? `, ${would.plain} of them plain colours` : ''}. The others keep ${from.name}.` : `No cue ${scope === 'all' ? '' : 'of those '}uses ${from.name}.`}</p>
      <div class="row end">
        <button type="button" onclick={onclose}>Cancel</button>
        <button class="primary" onclick={swap} disabled={!would || (!would.refs && !would.plain)}>Swap</button>
      </div>
    {/if}
  </Modal>
{/if}

<style>
  .scope { border: 0; padding: 0; margin: .5rem 0; display: flex; flex-direction: column; gap: .3rem; }
  .run { display: flex; align-items: center; gap: .3rem; flex-wrap: wrap; }
  .ck { display: flex; gap: .4rem; align-items: center; }
  .end { justify-content: flex-end; gap: .4rem; }
</style>
