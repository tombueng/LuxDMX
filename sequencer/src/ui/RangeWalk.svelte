<script lang="ts">
  // A wheel's or a shutter's values, found on the light itself (the channel wizard): move the slider,
  // say where the next one starts and what it is. Gobos by their picture, colours by their colour.
  import Icon from './Icon.svelte';
  import GoboIcon from './GoboIcon.svelte';
  import { GOBOS, wheelPatterns } from '../stage3d/gobos';
  import { evenRanges, kindFor, startRange } from '../model/typeCheck';
  import type { Channel, ChannelRange } from '../model/types';

  let { ch = $bindable(), level = $bindable() }: { ch: Channel; level: number } = $props();
  const what = $derived(ch.attr === 'shutter' ? 'shutter' : ch.attr === 'intensity' ? 'dimmer' : ch.attr === 'colorWheel' ? 'colour' : 'gobo');
  const rs = $derived(ch.ranges ?? []);
  const icons = $derived(what === 'gobo' ? wheelPatterns(rs.map((r) => r.label)) : []);
  const here = $derived(rs.findIndex((r) => level >= r.from && level <= r.to));
  const put = (next: ChannelRange[]) => (ch = { ...ch, ranges: next });
  const set = (i: number, p: Partial<ChannelRange>) => put(rs.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const SH: [ChannelRange['kind'], string][] = [['open', 'Open'], ['closed', 'Closed'], ['strobe', 'Strobe'], ['other', 'Something else']];
  // a dimmer's (R44-2): 'other' is the part that dims, named so its span is found (model/library.ts)
  const DIM: [ChannelRange['kind'], string, string][] = [['other', 'Dimmer', 'Dims'], ['strobe', 'Strobe', 'Flashes'], ['open', 'Open', 'Full, steady'], ['closed', 'Closed', 'Dark']];
  const kinds = $derived(what === 'dimmer' ? DIM : SH.map(([k, l]): [ChannelRange['kind'], string, string] => [k, l, l]));
  // (a dimmer: where it starts flashing, or goes to full)
  const addAs = (kind: ChannelRange['kind'], label: string) => put(startRange(rs, level, { kind, label }));
  function add() {
    const n = rs.length;
    put(startRange(rs, level, { kind: kindFor(ch.attr), label: what === 'shutter' ? 'Open' : n ? `${what === 'colour' ? 'Colour' : 'Gobo'} ${n}` : 'Open', ...(what === 'colour' ? { color: '#ffffff' } : {}) }));
  }
  const go = (r: ChannelRange) => (level = Math.round((r.from + r.to) / 2));
  let many = $state(8), wide = $state(10);
  function even() { put(evenRanges(many, wide, what === 'colour' ? 'Colour' : 'Gobo').map((r) => (what === 'colour' ? { ...r, color: '#ffffff' } : r))); level = Math.min(255, Math.floor(wide / 2)); }
</script>

<section class="walk" aria-label="Its values">
  <p class="muted">{what === 'dimmer' ? 'Move the slider slowly from 0 to the top (this channel gets the real value now, the colours stay gentle). Does the light start flashing anywhere, or jump to full? Press the button where it starts.'
    : what === 'shutter' ? 'Move the slider up from 0. Every time the light changes (dark, steady, flashing), press the button and say which it is.'
    : `Move the slider up from 0. Every time another ${what} comes, press the button and say which it is.`}</p>
  <div class="row">
    {#if what === 'dimmer'}
      <button class="primary" onclick={() => addAs('strobe', 'Strobe')} disabled={level <= 0 || rs.some((r) => r.from === level)}><Icon name="plus" size={14} />Flashing starts at {level}</button>
      <button onclick={() => addAs('open', 'Open')} disabled={level <= 0 || rs.some((r) => r.from === level)}>Full and steady from {level}</button>
    {:else}
    <button class="primary" onclick={add} disabled={rs.some((r) => r.from === level)}><Icon name="plus" size={14} />A new one starts at {level}</button>
    {/if}
    {#if what !== 'shutter'}
      <span class="even">or <input type="number" min="1" max="64" bind:value={many} aria-label="How many slots" /> of them, <input type="number" min="1" max="255" bind:value={wide} aria-label="Values per slot" /> values each
        <button onclick={even}>Fill in</button></span>
    {/if}
  </div>
  <ul>
    {#each rs as r, i (r.from)}
      <li class:here={i === here}>
        <button class="ghost go" onclick={() => go(r)} title="Show it on the light">{r.from}–{r.to}</button>
        {#if what === 'shutter' || what === 'dimmer'}
          <select value={r.kind ?? 'other'} aria-label="Value {r.from} is" onchange={(e) => { const k = (e.target as HTMLSelectElement).value as ChannelRange['kind']; set(i, { kind: k, label: kinds.find((s) => s[0] === k)![1] }); }}>
            {#each kinds as [k, , say] (k)}<option value={k}>{say}</option>{/each}</select>
        {:else}
          {#if what === 'gobo'}<GoboIcon pattern={icons[i] ?? null} size={24} />{:else}<input type="color" value={r.color ?? '#ffffff'} aria-label="Colour from {r.from}" oninput={(e) => set(i, { color: (e.target as HTMLInputElement).value })} />{/if}
          <input class="nm" value={r.label} aria-label="Name from {r.from}" oninput={(e) => set(i, { label: (e.target as HTMLInputElement).value })} />
          {#if what === 'gobo'}<select aria-label="Pattern from {r.from}" value="" onchange={(e) => { const el = e.target as HTMLSelectElement; if (el.value) set(i, { label: el.value }); el.value = ''; }}>
            <option value="">Looks like…</option><option value="Open">Open</option>{#each GOBOS as g (g.id)}<option value={g.name}>{g.name}</option>{/each}</select>{/if}
        {/if}
        <button class="ghost x" onclick={() => put(rs.filter((_, k) => k !== i))} aria-label="Remove {r.from} to {r.to}" title="Remove it"><Icon name="close" size={12} /></button>
      </li>
    {/each}
  </ul>
</section>

<style>
  .walk { border: 1px solid var(--line2); border-radius: var(--radius); padding: .5rem .7rem; display: flex; flex-direction: column; gap: .4rem; }
  .walk p { margin: 0; font-size: .88rem; }
  .even { display: inline-flex; gap: .3rem; align-items: center; flex-wrap: wrap; color: var(--muted); font-size: .88rem; } .even input { width: 4em; }
  ul { list-style: none; margin: 0; padding: 0; max-height: 15rem; overflow: auto; }
  li { display: flex; gap: .4rem; align-items: center; padding: .15rem .2rem; border-radius: var(--radius-s); }
  li.here { background: #ffaa1c1a; }
  .go { width: 5.2rem; font-variant-numeric: tabular-nums; } .nm { flex: 1; min-width: 5rem; }
  li select { max-width: 10rem; }
</style>
