<script lang="ts">
  // Find out what a fixture's channels do by trying them on the real thing. Cheap fixtures ship
  // with wrong channel tables, so testing beats typing a PDF in. With channels already there (a usual
  // layout to start from, the manual's table) it goes through them: right, or what it is instead.
  import { untrack } from 'svelte';
  import Modal from './Modal.svelte';
  import { ui } from './ui.svelte';
  import { app } from '../app.svelte';
  import RangeWalk from './RangeWalk.svelte';
  import { ATTR_GROUPS } from './attrs';
  import { expectWords, gentle, neverTried, restValues, tryAt, WALKED } from '../model/typeCheck';
  import { GENTLE_TRY } from '../store/kept';
  import { cellBlock, nextCell } from '../model/cellBlock';
  import type { Channel, ChannelAttr } from '../model/types';

  let { onclose, onfinish, count: initialCount = 8, universe: u0 = 0, address: a0 = 1, guess = [] }:
    { onclose: () => void; onfinish: (channels: Channel[]) => void; count?: number; universe?: number; address?: number; guess?: Channel[] } = $props();

  // Starting values only; the user edits them in the setup step.
  let universe = $state(untrack(() => u0)), address = $state(untrack(() => a0)), count = $state(untrack(() => initialCount));
  let step = $state(-1);                 // -1 = setup
  let level = $state(255);
  // (gently unless said otherwise, kept for next time: see typeCheck.gentle)
  let full = $state(!GENTLE_TRY.get());
  $effect(() => { GENTLE_TRY.set(!full); });
  let found = $state<Channel[]>([]);
  // closed early (Escape, by habit): the channels found so far go into the table, not away
  let done = false;
  function close() { if (!done && found.length) { done = true; onfinish($state.snapshot(found) as Channel[]); ui.toast(`Kept the ${found.length} channel${found.length > 1 ? 's' : ''} found so far`, 3500); } onclose(); }
  // What every channel sends while testing: the one under test at the slider, identified dimmers
  // and shutters at the value that made the light visible, everything else at 0.
  let hold = $state<Record<number, number>>({});

  $effect(() => {
    if (step < 0) { app.testOverlay = null; return; }
    const g = guess[step];
    const rest = guess.length || walk ? restValues(Array.from({ length: count }, (_, i) => (i === step && walk ? walk : found[i] ?? guess[i])), step) : undefined;
    const v = Array.from({ length: count }, (_, i) => (i === step ? (g && neverTried(g.attr) ? 0 : level) : rest ? rest[i] : hold[i] ?? 0));
    const as = Array.from({ length: count }, (_, i) => (i === step && walk ? walk : found[i] ?? guess[i]));
    app.testOverlay = { universe, address, values: gentle(v, as, step, full) };
  });
  $effect(() => () => { app.testOverlay = null; });   // closing the wizard lets go of the fixture

  // the channel's own values being found (a gobo wheel, a colour wheel, a shutter)
  let walk = $state<Channel | null>(null);
  const start = () => { found = []; hold = {}; walk = null; step = 0; level = tryAt(guess[0]); };
  // it is what it was taken for
  function right() {
    const g = $state.snapshot(guess[step]) as Channel;
    if (g.attr === 'shutter' && !g.ranges?.length) g.default = level;
    keep(g);
  }
  function keep(ch: Channel) {
    found = [...found.slice(0, step), ch];
    if (WALKED.has(ch.attr) && !ch.fine) { walk = ch; level = ch.ranges?.length ? level : 0; return; }
    next();
  }
  function walked() { if (walk) found = [...found.slice(0, step), $state.snapshot(walk) as Channel]; walk = null; next(); }
  // (the ones not tried stay as they were)
  function restRight() { onfinish([...found, ...($state.snapshot(guess.slice(step, count)) as Channel[])]); onclose(); }
  function pick(attr: ChannelAttr | 'nothing') {
    const ch: Channel = { name: `Channel ${step + 1}`, attr: attr === 'nothing' ? 'raw' : attr };
    if (attr === 'nothing') ch.name = `Channel ${step + 1} (unused)`;
    // A shutter stays where the slider is when you pick it (where the light was on and steady).
    // Control and unknown channels rest at 0: on most fixtures that's "nothing special", while a
    // high value can mean reset, lamp off or a program running.
    if (ch.attr === 'shutter') { hold = { ...hold, [step]: level }; ch.default = level; }
    if (ch.attr === 'control' || (ch.attr === 'raw' && attr !== 'nothing')) { hold = { ...hold, [step]: 0 }; ch.default = 0; }
    if (ch.attr === 'intensity') hold = { ...hold, [step]: 255 };
    if (ch.attr === 'pan' || ch.attr === 'tilt') { ch.default = 128; hold = { ...hold, [step]: 128 }; }
    const named = (ATTR_GROUPS.flatMap((g) => g.attrs).find(([a]) => a === ch.attr)?.[1] ?? 'Channel').split(' (')[0];
    if (attr !== 'nothing') ch.name = named;
    keep(ch);
  }
  // (right after a pan, a tilt or a dimmer: its fine channel barely moves the light, so "Nothing
  // happens" was all there was and the type lost its 16-bit smoothness, review 15)
  const coarse = $derived.by(() => { const p = found[step - 1]; return p && !p.fine && (p.attr === 'pan' || p.attr === 'tilt' || p.attr === 'intensity') ? p : undefined; });
  function pickFine() { if (!coarse) return; hold = { ...hold, [step]: 0 }; keep({ name: `${coarse.name} fine`, attr: coarse.attr, fine: true }); }
  function next() {
    if (step + 1 >= count) { onfinish(found); onclose(); return; }
    step += 1; level = tryAt(guess[step]);
  }
  // A pixel head: once one LED's channels are found, the rest are the same again. `blockFrom`: the
  // channel (1-based) the found cell starts at, by default where the last run of colours began.
  // (colours only: a dimmer before them is usually the whole head's; the number can be changed)
  const LIGHTISH = new Set<ChannelAttr>(['red', 'green', 'blue', 'white', 'amber', 'uv', 'lime', 'warmWhite', 'coolWhite', 'cyan', 'magenta', 'yellow']);
  let repeating = $state(false);
  let blockFrom = $state(1);
  function askRepeat() {
    let a = found.length;
    while (a > 0 && LIGHTISH.has(found[a - 1].attr)) a--;
    blockFrom = Math.min(found.length, a + 1);
    repeating = true;
  }
  const from = $derived(Math.max(1, Math.min(found.length, Math.floor(blockFrom) || 1)));   // (typed out of range: the nearest that is)
  const blockLen = $derived(Math.max(1, found.length - from + 1));
  const repeatCells = $derived(Math.floor((count - from + 1) / blockLen));
  const leftover = $derived(count - (from - 1) - repeatCells * blockLen);
  function finishRepeat() {
    const before = found.slice(0, from - 1), block = found.slice(from - 1);
    const rest = Array.from({ length: leftover }, (_, i) => ({ name: `Channel ${count - leftover + i + 1}`, attr: 'raw' as ChannelAttr, default: 0 }));
    onfinish([...before, ...cellBlock(block, repeatCells, nextCell(before)), ...rest]);
    onclose();
  }
  function back() { if (walk) { walk = null; found = found.slice(0, step); level = tryAt(guess[step]); return; } if (step > 0) { step -= 1; level = tryAt(guess[step]); found = found.slice(0, step); const h = { ...hold }; delete h[step]; hold = h; } }
</script>

<Modal title="Find the channels" onclose={close}>
  {#if step < 0}
    <p>Set the fixture to DMX mode and note its start address. The wizard switches on one channel at a time, you say what the light does.</p>
    <div class="row">
      <label>Universe <input type="number" min="0" bind:value={universe} style="width:5em" /></label>
      <label>Start address <input type="number" min="1" max="512" bind:value={address} style="width:5em" /></label>
      <label>Channels <input type="number" min="1" max="512" value={count} oninput={(e) => { const v = Math.floor(+(e.target as HTMLInputElement).value); if (v >= 1) count = Math.min(512, v); }} style="width:4.5em" /></label>
    </div>
    {#if guess.length}<p>It goes through the {guess.length} channels you have: each is tried with the light on, you say whether it's right or what it is instead.</p>{/if}
    <p class="muted">The number of channels is in the manual, or on the fixture's display (e.g. "8CH"). The output goes to the boxes connected at the top.</p>
    <p class="warn">Not for fog machines, flames, sparks, CO2, confetti or winches: each channel goes to full while you try it (a winch's height channel would run it all the way down and up). Their channel tables come from the manual.</p>
    {#if app.output !== 'live'}
      <p class="blindnote">You're blind: nothing reaches the fixture. <button onclick={() => void app.askOnStage()}>Send to the stage…</button></p>
    {/if}
    <button class="primary" onclick={start} disabled={!app.bridges.some((b) => b.state === 'ready') || app.output !== 'live'}>Start</button>
    {#if !app.bridges.some((b) => b.state === 'ready')}<span class="err">Connect a LuxDMX first (top bar).</span>{/if}
  {:else}
    <div class="row top">
      <b>Channel {step + 1} of {count}</b> <span class="muted">(DMX {address + step})</span>
      <span style="flex:1"></span>
      <button onclick={back} disabled={step === 0 && !walk}>◀ Back</button>
    </div>
    <label class="lvl">Value <input type="range" min="0" max="255" bind:value={level} disabled={!!guess[step] && neverTried(guess[step].attr)} aria-label="Test value" /> <b>{level}</b></label>
    <label class="gentle" title="Off: what makes light at 40 %, a strobe slow, so an unknown light doesn't blind anybody. On: as the slider says"><input type="checkbox" bind:checked={full} aria-label="Full brightness" /> Full brightness{#if !full} <span class="faint">(gentle now: light at 40 %, strobe slow)</span>{/if}</label>
    {#if walk}
      <p><b>{walk.name}</b>: its values. The cues and the programmer pick them by name, the 3D stage shows them.</p>
      <RangeWalk bind:ch={walk} bind:level />
      <div class="row"><span style="flex:1"></span><button class="primary" onclick={walked}>{step + 1 < count ? 'Next channel' : 'Done'}</button></div>
    {:else}
    {#if guess[step]}
      <div class="guess" role="status">
        <p>This should be <b>{guess[step].name}</b>. {expectWords(guess[step])}</p>
        <div class="row"><button class="primary" onclick={right}>That's right</button>
          <button onclick={restRight} title="Stop trying: this one and the ones after it stay as they are">The rest is right, done</button></div>
      </div>
      <p class="muted">Something else happens? Say what:</p>
    {:else}
    <p class="muted">Move the slider and watch the fixture. What does it do? (For a shutter: leave the slider where the light is on and steady, that's what it will rest at.)</p>
    {/if}
    <!-- (not the machines: the wizard isn't for them, their channels come from the manual) -->
    {#each ATTR_GROUPS.filter((g) => g.label !== 'Machines') as g (g.label)}
      <div class="grp"><span class="muted">{g.label}</span>
        {#each g.attrs as [a, label] (a)}<button onclick={() => pick(a)}>{label}</button>{/each}
      </div>
    {/each}
    {#if coarse}<div class="grp"><button onclick={pickFine} title="Moves the light only a hair: the fine part of the channel before">The fine one of {coarse.name}</button></div>{/if}
    <div class="grp"><button onclick={() => pick('nothing')}>Nothing happens</button>{#if found.length && !guess.length}<button class="ghost" onclick={close}>Keep these {found.length}, done</button>{/if}</div>
    {#if found.length}<p class="muted">So far: {found.map((c) => c.name).join(', ')}</p>{/if}
    {#if found.length && step < count - 1 && !guess[step]}
      {#if !repeating}
        <button class="ghost" onclick={askRepeat} title="A pixel head or bar: the same few channels for every LED, ring or lamp">The rest are more of the same (cells)…</button>
      {:else}
        <div class="rep" aria-label="The rest are cells">
          <label>One cell is channels <input type="number" min="1" max={found.length} bind:value={blockFrom} style="width:4em" aria-label="The cell starts at channel" /> to {found.length}
            <span class="muted">({found.slice(from - 1).map((c) => c.name).join(', ')})</span></label>
          <p class="muted">{repeatCells} cell{repeatCells === 1 ? '' : 's'} of {blockLen} channel{blockLen === 1 ? '' : 's'} up to channel {count - leftover}{leftover ? `, the last ${leftover} channel${leftover > 1 ? 's' : ''} as "something else"` : ''}.</p>
          <div class="row"><button onclick={() => (repeating = false)}>Cancel</button><button class="primary" onclick={finishRepeat} disabled={repeatCells < 1}>Use {repeatCells} cells</button></div>
        </div>
      {/if}
    {/if}
    {/if}
  {/if}
</Modal>

<style>
  label { color: var(--muted); font-size: .9rem; }
  .warn { color: var(--orange); font-size: .9rem; }
  .blindnote { color: #9fc0ff; font-size: .9rem; display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  .guess { border: 1px solid var(--line2); border-radius: var(--radius); padding: .5rem .7rem; margin: .4rem 0; } .guess p { margin: 0 0 .4rem; }
  .top { margin-bottom: .5rem; }
  .lvl { display: flex; align-items: center; gap: .6rem; } .lvl input { flex: 1; accent-color: var(--orange); }
  .grp { display: flex; flex-wrap: wrap; gap: .3rem; align-items: center; margin: .35rem 0; }
  .grp .muted { width: 5.5rem; }
  .err { color: var(--pink); font-size: .85rem; margin-left: .5rem; }
  .rep { border: 1px solid var(--line2); border-radius: var(--radius); padding: .5rem .7rem; margin-top: .4rem; display: flex; flex-direction: column; gap: .35rem; }
  .rep p { margin: 0; }
</style>
