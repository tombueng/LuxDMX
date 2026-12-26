<script lang="ts">
  import { say } from './pointer.svelte';
  // Walk through the rig at the venue: one light at a time goes full white (Highlight), with its
  // name, address and DIP switches on screen, so a wrong address shows at once ("that's not
  // PAR 3 lighting up"). Arrows or the buttons step, Auto steps by itself. What was seen is ticked
  // off: the right one, another one (the two change addresses in the show, nobody climbs a ladder),
  // or nothing (what to look at, in the order it's worth looking).
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import DipSwitch from './DipSwitch.svelte';
  import { app } from '../app.svelte';
  import { typeLabel } from '../model/library';
  import { ui } from './ui.svelte';
  import { untrack } from 'svelte';
  import { checkSteps } from '../model/colourCheck';
  import { someNames, uniRanges } from '../model/portCheck';

  let { onclose }: { onclose: () => void } = $props();
  const order = $derived(app.show.fixtures.filter((x) => !x.absent).sort((a, b) => a.universe - b.universe || a.address - b.address));
  const before = { sel: [...app.selected], hl: app.highlight };
  let solo = $state(true);                       // the others dark, so only the right one lights
  $effect(() => { app.highlightSolo = solo; return () => { app.highlightSolo = false; }; });
  // the light on show, by id: fixing its address re-sorts the list, it stays the one shown
  let curId = $state(untrack(() => order[0]?.id ?? ''));
  let auto = $state(false);
  const i = $derived(Math.max(0, order.findIndex((x) => x.id === curId)));
  const f = $derived(order[i]);
  const t = $derived(f ? app.types.get(f.typeId) : undefined);
  const n = $derived(f ? app.modeOf(f.id)?.channels.length ?? 1 : 1);
  // The address can be fixed right here (what the DIP switches say if the wrong light came on).
  const overlap = $derived(f ? app.show.fixtures.filter((x) => x.id !== f.id && !x.absent && x.universe === f.universe && x.address <= f.address + n - 1 && f.address <= x.address + (app.modeOf(x.id)?.channels.length ?? 1) - 1).map((x) => x.name) : []);

  const reached = $derived(!!f && app.bridges.some((b) => b.state === 'ready' && b.reaches(f.universe)));
  // every light no connected box plays, and the ones on the wrong kind of port (R39-4, R39-7)
  const unplayed = $derived((void app.bridgeRev, app.unplayed()));
  const wrongHere = $derived((void app.bridgeRev, f ? app.misplaced().find((w) => w.id === f.id) : undefined));

  $effect(() => { if (f) { app.selected = [f.id]; app.highlight = true; } });
  // the dialog sits in a corner, the stage stays usable: a light clicked there becomes the one
  // checked, and the selection (what Highlight lights) is never anything but it
  $effect(() => {
    const sel = app.selected;
    untrack(() => {
      if (sel.length === 1 && sel[0] !== curId && order.some((x) => x.id === sel[0])) { auto = false; curId = sel[0]; }
      else if (f && (sel.length !== 1 || sel[0] !== f.id)) app.selected = [f.id];
    });
  });
  $effect(() => () => { app.selected = before.sel; app.highlight = before.hl; });   // back as it was
  $effect(() => {
    if (!auto) return;
    const t = setInterval(() => step(1, false), 1600);
    return () => clearInterval(t);
  });
  function step(d: number, stopAuto = true) { if (stopAuto) auto = false; if (order.length) curId = order[(i + d + order.length) % order.length].id; }
  // The arrows step through the lights wherever the focus is (also in the address field: an
  // arrow there must never quietly change an address). Space steps too, except on a button or a
  // switch, where it presses that.
  function key(e: KeyboardEvent) {
    const el = e.target as HTMLElement;
    // another dialog over this one, or a field elsewhere (a menu, the palette): their keys
    if (document.querySelectorAll('[aria-modal="true"]').length > 1 || (el.closest('input, select, textarea, [role="menu"]') && !el.closest('.pc'))) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
    else if (e.key === ' ' && el.tagName !== 'INPUT' && el.tagName !== 'BUTTON' && !el.closest('.dip')) { e.preventDefault(); step(1); }
    // the first or the last light (233 in the big demo: the arrows alone took 232 presses); in the
    // address field they stay the cursor's
    else if ((e.key === 'Home' || e.key === 'End') && el.tagName !== 'INPUT' && order.length) { e.preventDefault(); auto = false; curId = order[e.key === 'Home' ? 0 : order.length - 1].id; }
  }
  // the address is only taken when typed and confirmed (Enter, or leaving the field)
  let addrBad = $state(false);
  $effect(() => { void f?.id; addrBad = false; });
  function setAddress(e: Event) {
    const el = e.target as HTMLInputElement, v = Number(el.value);
    if (!f || !Number.isInteger(v) || v < 1 || v > 512) { if (f) { el.value = String(f.address); addrBad = true; } return; }
    addrBad = false;
    if (v !== f.address) { app.checkpoint(); f.address = v; app.markDirty(0); }
  }
  // ---- the colours (R32-9): after This one, a colour light walks red, green, blue (white, amber, UV
  // if it has them, then its dimmer), asked each time "does it look like this?". Full white comes on
  // in nearly any mode; a light in the wrong one gets a colour wrong here. Then (R37-6) what else it
  // does, one part at a time: a head's colour wheel, a gobo, pan, tilt ("my head spins when I touch
  // colour"). "That's not what it did" offers the mode and that channel, to fix in the channel list.
  const steps = $derived(f ? checkSteps(app.modeOf(f.id)) : []);
  let colour = $state(-1);                       // the step on show (-1: none, the light is full white)
  let wrongMode = $state(false);                 // "No": what to do about the mode
  const tintTo = (k: number) => { colour = k; app.highlightTint = k >= 0 ? steps[k]?.look ?? null : null; };
  $effect(() => { void curId; untrack(() => { tintTo(-1); wrongMode = false; }); });
  $effect(() => () => { app.highlightTint = null; });
  const modes = $derived(t && f ? t.modes.filter((m) => m.name !== app.modeOf(f.id)?.name) : []);
  const chanList = $derived(f ? (app.modeOf(f.id)?.channels ?? []).map((c) => c.name).join(', ') : '');
  // the channel the step on show moves, to put right in the channel list (as a copy of a library type)
  function fixChannel() {
    const st = steps[colour];
    if (!f || !st) return;
    const id = f.id;
    mark(id, 'mode');
    onclose();
    ui.patchTab = 'channels'; ui.patchFix = { id, ch: st.ch, wanted: st.what }; ui.patch = id;
  }
  function looksRight() { if (colour + 1 < steps.length) tintTo(colour + 1); else { tintTo(-1); if (f) mark(f.id, 'right'); onward(); } }
  // another mode picked here (the one the light is in): the colours from the start
  function pickMode(name: string) {
    if (!f) return;
    app.checkpoint(); f.mode = name; app.markDirty(0);
    wrongMode = false;
    queueMicrotask(() => tintTo(steps.length ? 0 : -1));
    ui.toast(`${f.name} is in "${name}" now. The colours again from red`, 4000);
  }
  function giveUp() { if (!f) return; tintTo(-1); wrongMode = false; mark(f.id, 'mode'); onward(); }
  // ---- what came on: kept while the app is open, so a walk can be gone on with
  type Seen = 'right' | 'nothing' | 'mode';
  const seen = $derived(ui.patchSeen?.show === app.showId ? ui.patchSeen.seen : {});
  const mark = (id: string, v: Seen | undefined) => { const n: Record<string, Seen> = { ...seen }; if (v) n[id] = v; else delete n[id]; ui.patchSeen = { show: app.showId, seen: n }; };
  // (fog machines aren't lit here: nothing to say about them)
  const walk = $derived(order.filter((x) => !app.caps(x.id).fog && app.kinds[x.id] !== 'sfx' && app.kinds[x.id] !== 'laser'));
  const ok = $derived(walk.filter((x) => seen[x.id] === 'right').length), dark = $derived(walk.filter((x) => seen[x.id] === 'nothing'));
  const wrongColours = $derived(walk.filter((x) => seen[x.id] === 'mode'));
  let other = $state(false);                     // "another one came on": which one?
  $effect(() => { void curId; untrack(() => { other = false; }); });
  function right() { if (!f) return; if (steps.length) { tintTo(0); return; } mark(f.id, 'right'); onward(); }
  // on to the next one nobody has looked at yet; after the last of them it stays here
  function onward() {
    auto = false;
    const at = walk.findIndex((x) => x.id === curId), rest = [...walk.slice(at + 1), ...walk.slice(0, at)].find((x) => !seen[x.id]);
    if (rest) curId = rest.id;
  }
  // The light that came on listens where this one should: the two change places in the patch, so each
  // name is the light that really stands there. Only for two of a kind (the same mode), or the
  // addresses wouldn't fit. The one just seen is right then, the other one is still to be looked at.
  const alike = $derived(f ? walk.filter((x) => x.id !== f.id && x.typeId === f.typeId && (x.mode ?? '') === (f.mode ?? '')) : []);
  function swap(id: string) {
    const x = app.show.fixtures.find((y) => y.id === id), me = f;
    if (!x || !me) return;
    app.checkpoint();
    [x.universe, x.address, me.universe, me.address] = [me.universe, me.address, x.universe, x.address];
    app.markDirty(0);
    mark(x.id, 'right'); mark(me.id, undefined); other = false;
    ui.toast(`${x.name} and ${me.name} have changed addresses. Now ${me.name} again`, 5000);
  }
  let nextBtn = $state<HTMLButtonElement>();
  $effect(() => { if (nextBtn) queueMicrotask(() => nextBtn?.focus()); });      // not the address field
</script>

<svelte:window onkeydown={key} />

<Modal title="Check the patch" {onclose} dock>
  {#if f}
    <div class="pc">
      <p class="faint">Each light goes full white in turn. If a different one lights up, its address is off. Then the colours one by one, and a moving head's wheels, pan and tilt: a light in the wrong mode, or with a wrong channel list, gets one of them wrong. {say('Click a light on the stage or in the list to check that one.')}</p>
      {#if app.output !== 'live'}
        <!-- blind, nothing would light: said, with the way out -->
        <p class="blindnote">You're blind: the lights don't get this. <button onclick={() => void app.askOnStage()}>Send to the stage…</button></p>
      {/if}
      <!-- (said before the light is looked at: "nothing came on" sent people up a ladder for a cable that was fine) -->
      {#if unplayed.lights.length}<p class="blindnote nobox" data-testid="patch-unplayed">{unplayed.lights.length} of the {order.length} lights are on universe {uniRanges(unplayed.unis)}, which no connected box plays: {someNames(unplayed.lights.map((x) => x.name))} can't come on.</p>{/if}
      {#if wrongHere}<p class="blindnote nobox" data-testid="patch-wrong-port">{wrongHere.pixel ? `${f.name} sends pixel data on universe ${uniRanges(wrongHere.unis)}, a DMX output of the box: the DMX lights on that line get LED colours. Its pixel port is where it belongs.` : `${f.name} is on universe ${uniRanges(wrongHere.unis)}, the box's pixel port: no DMX line plays it. Give it a universe a DMX output plays.`}</p>{/if}
      {#if !reached && app.bridges.some((b) => b.state === 'ready')}<p class="blindnote nobox">No connected box sends universe {f.universe}: this light can't come on. Give it the universe a box sends (most use 0), or set a box's output to {f.universe}.</p>{/if}
      <div class="big">
        <span class="k">{i + 1} / {order.length}</span>
        <h3>{f.name}</h3>
        <span class="faint">{t ? typeLabel(t) : f.typeId}{n > 1 ? ` · ${n} channels` : ''}</span>
        <span class="addr">Universe {f.universe} · address
          <input type="text" inputmode="numeric" value={f.address} aria-label="Address of {f.name}"
                 onchange={setAddress} onkeydown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />{#if n > 1}<span class="faint">uses {f.address} to {f.address + n - 1}</span>{/if}</span>
        {#if addrBad}<span class="err">Addresses go from 1 to 512: kept {f.address}.</span>{/if}
        <DipSwitch address={f.address} onchange={(a) => { app.checkpoint(); f.address = a; app.markDirty(0); }} />
        {#if overlap.length}<span class="err">Shares channels with {overlap.join(', ')}</span>{/if}
        {#if seen[f.id]}<span class="was" class:bad={seen[f.id] !== 'right'}><Icon name={seen[f.id] === 'right' ? 'check' : 'close'} size={14} />{seen[f.id] === 'right' ? (steps.some((s) => !s.colour) ? 'came on, did what it should' : 'came on, colours right') : seen[f.id] === 'mode' ? 'did something else: mode or channels?' : 'nothing came on'}</span>{/if}
        {#if app.caps(f.id).fog}<span class="faint">A fog or haze machine isn't switched on here (it would fill the room): check it with the Fog button on the live page.</span>{/if}
      </div>
      {#if colour >= 0 && steps[colour]}
        {@const st = steps[colour]}
        {@const chan = app.modeOf(f.id)?.channels[st.ch]}
        <div class="colours" role="group" aria-label={st.colour ? 'Colours' : 'What it does'}>
          <span class="q">{st.colour ? 'Colour' : 'Step'} {colour + 1} of {steps.length}: does it {st.colour ? 'look like this' : 'do this'}?</span>
          {#if st.swatch}<span class="swatch" style:background={st.swatch} aria-hidden="true"></span>{/if}
          <b class="cname">{st.label}</b>
          {#if !wrongMode}
            <div class="row saw">
              <button class="primary" onclick={looksRight}><Icon name="check" />Yes</button>
              <button onclick={() => (wrongMode = true)}>No, that's not what it did</button>
            </div>
          {:else}
            <div class="help" data-testid="wrong-mode">
              {#if st.colour}<p><b>It's most likely in another mode.</b> The show has it in "{app.modeOf(f.id)?.name}" ({n} channel{n === 1 ? '' : 's'}: {chanList}). In another mode the same channels mean other things, so a colour comes out wrong or not at all.</p>
              {:else}<p><b>Another mode, or a channel list that doesn't match this light.</b> The show has it in "{app.modeOf(f.id)?.name}" ({n} channel{n === 1 ? '' : 's'}: {chanList}). In another mode the same channels mean other things: it moves when it should change colour, spins, flashes.</p>{/if}
              <p>On the light's menu, pick the mode with {n} channels (its display often says {n}CH or d{String(n).padStart(3, '0')}).{modes.length ? ' Or keep the light as it is and pick its mode here:' : ''}</p>
              {#if modes.length}<div class="row">{#each modes as m (m.name)}<button class="sm" onclick={() => pickMode(m.name)}>{m.name} ({m.channels.length} ch)</button>{/each}</div>{/if}
              <p>Mode right and still wrong? Then the channel list is (from a library or a manual for another version of the light; a manual's table one channel off is common). Channel {st.ch + 1}{chan ? ` (${chan.name})` : ''} should be {st.what}: set what it really does.</p>
              <div class="row"><button class="sm primary" onclick={fixChannel}>Fix channel {st.ch + 1} in the channel list…</button>
                <button class="sm ghost" onclick={() => { onclose(); ui.basics('wrong'); }}>A light does the wrong thing</button></div>
              <div class="row">
                <button class="sm" onclick={() => { const id = f!.id; onclose(); ui.patchTab = 'channels'; ui.patch = id; }}>Its channels…</button>
                <button class="sm" onclick={() => (wrongMode = false)}>Look again</button>
                <button class="sm" onclick={giveUp}>Note it, go on</button>
              </div>
            </div>
          {/if}
        </div>
      {:else if walk.some((x) => x.id === f.id)}
        <div class="row saw" role="group" aria-label="What came on?">
          <span class="q">What came on?</span>
          <button onclick={right}><Icon name="check" />This one</button>
          <button class:on={other} aria-expanded={other} onclick={() => (other = !other)} disabled={walk.length < 2}>Another one</button>
          <button onclick={() => { other = false; mark(f!.id, 'nothing'); }}>Nothing</button>
        </div>
        {#if other}
          <div class="help">
            {#if alike.length}
              <p>Which one is it, as the plan has them? The two change addresses in the show, the lights stay as they're set.</p>
              <div class="row">{#each alike as x (x.id)}<button class="sm" onclick={() => swap(x.id)}>{x.name}</button>{/each}</div>
            {:else}
              <p>None of the others is the same kind in the same mode, so they can't change addresses. Set this light to address {f.address}, or type the address it has above.</p>
            {/if}
            <p class="faint">If several came on together, they're set to the same address: give each its own.</p>
          </div>
        {:else if seen[f.id] === 'nothing'}
          <ol class="help" aria-label="What to look at">
            {#if !reached}<li><b>No box plays universe {f.universe}.</b> Connect one at the top, or look which universe it sends.</li>{/if}
            <li>Is it on, and does its display show DMX (not Auto, Sound or Slave)?</li>
            <li>Its address is {f.address}{n > 1 ? `, in the mode with ${n} channels` : ''}. In another mode it listens to other channels.</li>
            <li>The cable: DMX out of the box or the light before, into its DMX <i>in</i>. If the lights behind it are dark too, it's the cable before it.</li>
          </ol>
          <p class="faint"><button class="link" onclick={() => ui.basics('dark')}>Nothing lights up: the whole checklist</button> (cables, the terminator, what the app sees)</p>
        {/if}
      {/if}
      {#if ok + dark.length + wrongColours.length}
        <p class="sum" role="status">{ok === walk.length ? `All ${ok} came on as they should.` : `${ok} of ${walk.length} came on.`}{#if wrongColours.length}{' '}Did something else (mode or channels?): {#each wrongColours as x, k (x.id)}{k ? ', ' : ''}<button class="link" onclick={() => { auto = false; curId = x.id; }}>{x.name}</button>{/each}.{/if}{#if dark.length}{' '}Nothing yet: {#each dark as x, k (x.id)}{k ? ', ' : ''}<button class="link" onclick={() => { auto = false; curId = x.id; }}>{x.name}</button>{/each}.{/if}
          <button class="link" onclick={() => { ui.patchSeen = null; }}>Start over</button></p>
      {/if}
      <label class="ck"><input type="checkbox" bind:checked={solo} /> The other lights dark</label>
      <div class="row nav">
        <button onclick={() => step(-1)} aria-label="Previous light"><Icon name="left" />Back</button>
        <button class:on={auto} onclick={() => (auto = !auto)} aria-pressed={auto}><Icon name={auto ? 'stop' : 'play'} />Auto</button>
        <button class="primary" onclick={() => step(1)} aria-label="Next light" bind:this={nextBtn}>Next<Icon name="right" /></button>
      </div>
    </div>
  {:else}
    <p class="muted">No lights in the show yet.</p>
  {/if}
</Modal>

<style>
  .pc { display: flex; flex-direction: column; gap: .8rem; }
  .pc > .faint { margin: 0; }
  .blindnote { margin: 0; color: var(--blue-ink, #9fc0ff); display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  .big { display: flex; flex-direction: column; align-items: center; gap: .35rem; padding: 1rem; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel2); text-align: center; }
  .big h3 { margin: 0; font-size: 1.6rem; }
  .k { font-size: .76rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  .addr { font-size: 1rem; display: inline-flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  .addr input { width: 4.6em; font-size: 1.15rem; font-weight: 700; text-align: center; }
  .ck { display: flex; align-items: center; gap: .4rem; justify-content: center; color: var(--muted); }
  .saw { justify-content: center; gap: .4rem; flex-wrap: wrap; }
  .q { width: 100%; text-align: center; color: var(--muted); }
  .help { margin: 0; padding: .6rem .8rem; border: 1px solid var(--line); border-radius: var(--radius); display: flex; flex-direction: column; gap: .4rem; }
  ol.help { display: block; padding-left: 1.8rem; } ol.help li + li { margin-top: .35rem; }
  .help p, .sum { margin: 0; }
  .help .row { flex-wrap: wrap; gap: .3rem; max-height: 8rem; overflow-y: auto; }
  .sum { text-align: center; color: var(--muted); }
  .link { background: none; border: 0; padding: 0 .1rem; color: var(--cyan); text-decoration: underline; min-height: 0; }
  .was { display: inline-flex; align-items: center; gap: .25rem; font-size: .8rem; color: var(--green); } .was.bad { color: var(--orange); }
  .nav { justify-content: center; gap: .5rem; }
  .colours { display: flex; flex-direction: column; align-items: center; gap: .45rem; }
  .swatch { width: 4.5rem; height: 2.2rem; border-radius: var(--radius-s); border: 1px solid var(--line2); }
  .cname { font-size: 1.05rem; }
</style>
