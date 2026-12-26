<script lang="ts">
  // One light's patch: its name, where it sits in DMX (with the DIP switches for fixtures that set
  // their address that way), its type and mode, and what the real light says over RDM. Two more
  // tabs: its mode channel by channel (to hold next to the manual), and its mounting (how it hangs,
  // a 3D picture of just that light, test moves, pan and tilt set up against the real one). Opened
  // from the fixture list (double-click, Enter) or a light's menu.
  import Term from './Term.svelte';
  import Modal from './Modal.svelte';
  import DipSwitch from './DipSwitch.svelte';
  import FixtureSetup from './FixtureSetup.svelte';
  import FixtureSetupChannels from './FixtureSetupChannels.svelte';
  import FixtureSetupLeds from './FixtureSetupLeds.svelte';
  import FixtureSetupRdm from './FixtureSetupRdm.svelte';
  import { app } from '../app.svelte';
  import { isSplit, layoutOfLight, perPixel, pxPerUniChoices, sharesChannels, spansOf } from '../model/pixelLayout';
  import { tablist, ui } from './ui.svelte';
  import { typeLabel } from '../model/library';
  import { modeChange } from '../model/fixtureSetup';
  import { MAX_NUM } from '../model/numbers';
  import { PAPER_FIELDS, PAPER_MAX, type FixtureType, type PaperField } from '../model/types';
  const PAPER_LABEL: Record<PaperField, string> = { purpose: 'Purpose', position: 'Position', gel: 'Gel', circuit: 'Circuit', notes: 'Notes' };
  const PAPER_HINT: Record<PaperField, string> = { purpose: 'e.g. DS wash, area 3', position: 'e.g. FOH bar', gel: 'e.g. L201', circuit: 'e.g. 12', notes: '' };
  // (one undo step each; empty takes it away)
  function setPaper(k: PaperField, v: string) {
    if (!f) return;
    const t = v.trim().slice(0, PAPER_MAX[k]);
    if (t === (f[k] ?? '')) return;
    app.checkpoint();
    if (t) f[k] = t; else delete f[k];
    app.markDirty(0);
  }

  let { id, onclose }: { id: string; onclose: () => void } = $props();
  const f = $derived(app.show.fixtures.find((x) => x.id === id));
  const t = $derived(f ? app.types.get(f.typeId) : undefined);
  const n = $derived(f ? app.modeOf(f.id)?.channels.length ?? 1 : 1);
  // the show's own types first, then the generic ones; the channel count unless the name says it
  const typeChoices = $derived([...app.types.values()].sort((a, b) => Number(a.source === 'generic') - Number(b.source === 'generic')));
  // (every mode's count: a spot with a 9 and an 11 channel mode says 9/11)
  const typeName = (x: FixtureType) => (/\bch\b/.test(typeLabel(x)) ? typeLabel(x) : `${typeLabel(x)} (${[...new Set(x.modes.map((m) => m.channels.length))].join('/')} ch)`);
  const overlap = $derived(f ? app.show.fixtures.filter((x) => x.id !== f.id && sharesChannels(f, app.modeOf(f.id), x, app.modeOf(x.id))).map((x) => x.name) : []);
  const wide = $derived(f && isSplit(f, app.modeOf(f.id)) ? spansOf(f, app.modeOf(f.id)) : null);
  const free = $derived(f ? app.nextFree(f.universe, n) : 0);
  // pixels its controller takes a universe (R39-11): the usual numbers for its pixels, as many as fit unless set
  const ppu = $derived(f ? pxPerUniChoices(app.modeOf(f.id), layoutOfLight(f, app.modeOf(f.id))) : []);
  function setPpu(v: string) {
    if (!f) return;
    const k = Number(v), most = Math.floor(512 / perPixel(app.modeOf(f.id)));
    app.checkpoint();
    if (!k || k === most) delete f.pxPerUni; else f.pxPerUni = k;
    app.markDirty(0);
  }
  // the lights after it that it runs into, moved up just enough (model/fixtureSetup.ts)
  const makeRoom = $derived(f && overlap.length ? modeChange(app.show.fixtures.map((x) => ({ id: x.id, name: x.name, universe: x.universe, address: x.address, channels: app.modeOf(x.id)?.channels.length ?? 1 })), f.id, n) : undefined);
  // (opened from a light's menu on its Mounting tab, or from anywhere else on the patch)
  let tab = $state<'patch' | 'channels' | 'leds' | 'mounting'>(ui.patchTab);
  // gone while open (undone, deleted elsewhere): the dialog closes, and a redo doesn't bring it back
  $effect(() => { if (!f) onclose(); });
  // (Esc in one of the number boxes: what was typed goes, and the dialog closes with the light as it
  // was; it closed keeping a new address that put two lights on one channel)
  // its number: one no other light has (said, not swapped)
  let numSaid = $state('');
  function setNum(v: number, el: HTMLInputElement) {
    if (!f) return;
    const n = Math.round(v), other = app.show.fixtures.find((x) => x.id !== f.id && x.num === n);
    // (refused: the field shows its own number again, the message says why)
    const no = (why: string) => { numSaid = why; el.value = f.num === undefined ? '' : String(f.num); };
    if (!(n >= 1 && n <= MAX_NUM)) return no(`A number from 1 to ${MAX_NUM}`);
    if (other) return no(`${n} is already ${other.name}'s: pick another, or renumber ${other.name} first`);
    numSaid = '';
    if (n !== f.num) { app.checkpoint(); f.num = n; app.markDirty(0); }
  }
  function setAddress(a: number) { if (f && a >= 1 && a <= 512) { app.checkpoint(); f.address = a; app.markDirty(0); } }
  function setMode(name: string) { if (f && name !== f.mode) app.setMode(f.id, name); }
  async function moveAfter() {
    // (taken first: once they've moved nothing is shared, and makeRoom is gone)
    const moves = makeRoom?.moves ?? [];
    if (!moves.length) return;
    // (while they light the stage, every one of them would go wrong until it's set anew by hand)
    if (moves.length > 1 && app.output === 'live' && !await ui.confirm(`Give ${moves.length} lights new addresses?`, `Each of them has to be set to its new address by hand, and does the wrong thing until then. Moving just ${f?.name} leaves the others alone.`, `Move ${moves.length} lights`, false)) return;
    app.checkpoint();
    for (const mv of moves) { const g = app.show.fixtures.find((x) => x.id === mv.id); if (g) g.address = mv.to; }
    app.markDirty(0);
    app.toastUndo(`Moved ${moves.map((mv) => `${mv.name} to ${mv.to}`).join(', ')}`);
  }
  // (a ring or a matrix gets a tab for its LEDs: which way it's wired, a test picture)
  // (a ring, a matrix, a pixel light; a bar too: which way it runs, R39-3)
  const shaped = $derived(!!app.placesOf(id) || !!app.ledOf(id) || app.caps(id).cells > 1);
  const TABS = $derived([['patch', 'Patch'], ['channels', 'Channels'], ...(shaped ? [['leds', 'LEDs']] : []), ['mounting', 'Mounting']] as [typeof tab, string][]);
</script>

{#if f}
  <Modal title="Patch: {f.name}" {onclose} wide={tab === 'mounting' || tab === 'leds' || tab === 'channels'}>
    <div class="marks" data-marks="hide">
    <div class="tabs" role="tablist" aria-label="Patch, channels{shaped ? ', LEDs' : ''} or mounting" use:tablist>
      {#each TABS as [k, label] (k)}<button role="tab" id="fp-tab-{k}" aria-controls="fp-panel" aria-selected={tab === k} class:on={tab === k} onclick={() => (tab = k)}>{label}</button>{/each}
    </div>
    <div id="fp-panel" role="tabpanel" aria-labelledby="fp-tab-{tab}">
    {#if tab === 'patch'}
    <div class="fp">
      <label class="wide">Name <input bind:value={f.name} aria-label="Fixture name" /></label>
      <label title="Its number: the console and typed commands go by it (5 @ full). It stays when other lights come and go.">Fixture number <span class="addr"><input type="number" min="1" max={MAX_NUM} value={f.num ?? ''} aria-label="Fixture number" onkeydown={(e) => { if (e.key === 'Escape') (e.target as HTMLInputElement).value = String(f.num ?? ''); }}
        onchange={(e) => { const el = e.target as HTMLInputElement; setNum(Number.isFinite(el.valueAsNumber) ? el.valueAsNumber : NaN, el); }} />
        {#if numSaid}<span class="err" role="status">{numSaid}</span>{/if}</span></label>
      <label><Term t="Universe" /> <input type="number" min="0" max="32767" value={f.universe} aria-label="Fixture universe" onkeydown={(e) => { if (e.key === 'Escape') (e.target as HTMLInputElement).value = String(f.universe); }}
        onchange={(e) => { const v = (e.target as HTMLInputElement).valueAsNumber; if (Number.isFinite(v)) { app.checkpoint(); f.universe = Math.max(0, Math.min(32767, Math.round(v))); app.markDirty(0); } }} />
        <!-- (Art-Net counts from 0, sACN from 1: a console person patching sACN 1 put it on 1 and saw nothing) -->
        <span class="faint sacn" title="Counted from 0 as Art-Net does; sACN counts from 1">sACN {f.universe + 1}</span></label>
      <label><Term t="Address" /> <span class="addr"><input type="number" min="1" max="512" value={f.address} aria-label="Fixture address" onkeydown={(e) => { if (e.key === 'Escape') (e.target as HTMLInputElement).value = String(f.address); }}
        onchange={(e) => { const v = (e.target as HTMLInputElement).valueAsNumber; if (Number.isFinite(v)) setAddress(Math.round(v)); }} />
        <span class="faint">{wide ? `${wide.length} universes` : n > 1 ? `uses ${f.address} to ${f.address + n - 1}` : 'one channel'}</span></span></label>
      {#if ppu.length}
        <label class="wide" title="How many pixels your controller takes on each universe before it goes on to the next one. A LuxDMX pixel port and most controllers take as many as fit (170 RGB, 128 RGBW); some are set to 168, 150 or one row each.">Pixels a universe
          <select aria-label="Pixels a universe" value={String(f.pxPerUni ?? Math.floor(512 / perPixel(app.modeOf(f.id))))} onchange={(e) => setPpu((e.target as HTMLSelectElement).value)}>
            {#each ppu as c (c.n)}<option value={String(c.n)}>{c.label}</option>{/each}
          </select></label>
      {/if}
      {#if wide}
        <p class="faint wide" role="status">{f.pxPerUni && n <= 512 ? `${f.pxPerUni} pixels a universe` : 'Too big for one universe'}, so it runs on over universes {wide[0].universe} to {wide[wide.length - 1].universe} with whole pixels on each{f.pxPerUni ? ` (${f.pxPerUni} on each)` : ''}. Set a box's pixel port to start at universe {wide[0].universe}.</p>
      {:else if f.address + n - 1 > 512}
        <p class="err wide" role="status">Its last {f.address + n - 1 - 512} channel{f.address + n - 1 - 512 > 1 ? 's run' : ' runs'} past 512, the end of the universe: {f.address + n - 1 - 512 > 1 ? 'they do' : 'it does'} nothing.
          {#if free > 0}<button class="ghost link" onclick={() => setAddress(free)}>Move it to {free}</button>{/if}</p>
      {/if}
      {#if overlap.length}
        <p class="err wide" role="status">Shares channels with {overlap.join(', ')}.
          {#if free > 0}<button class="ghost link" onclick={() => setAddress(free)}>Move it to {free}, the next free one</button>{/if}
          {#if makeRoom?.moves.length && !makeRoom.stuck}<button class="ghost link small" onclick={moveAfter}>or move the {makeRoom.moves.length === 1 ? 'light' : `${makeRoom.moves.length} lights`} after it up</button>{/if}</p>
      {/if}
      <div class="wide dipwrap"><span class="faint">DIP switches (click one to flip it)</span>
        <DipSwitch address={f.address} onchange={setAddress} /></div>
      <!-- another type for this light (a template's PAR swapped for yours): address and place stay -->
      <label class="wide">Type <select value={f.typeId} aria-label="Fixture type" onchange={(e) => app.changeType(f.id, (e.target as HTMLSelectElement).value)}>
        {#each typeChoices as x (x.id)}<option value={x.id}>{typeName(x)}</option>{/each}
      </select></label>
      <p class="wide faint small">Another light came in its place? <button class="ghost link" onclick={() => { const me = f.id; onclose(); ui.replace = me; }}>Swap it, step by step</button></p>
      {#if t && t.modes.length > 1}
        <label class="wide"><Term t="Mode" /> <select value={f.mode} aria-label="Fixture mode" onchange={(e) => setMode((e.target as HTMLSelectElement).value)}>{#each t.modes as m (m.name)}<option value={m.name}>{m.name} ({m.channels.length} ch)</option>{/each}</select></label>
        <p class="wide faint small">The light must be in the same mode (its menu, DIP switches or RDM). <button class="ghost link" onclick={() => (tab = 'channels')}>Its channels, and what another mode changes</button></p>
      {/if}
      {#if app.kinds[f.id] === 'mover'}
        <p class="wide faint small">How it hangs, invert, swap and the offsets: <button class="ghost link" onclick={() => (tab = 'mounting')}>Mounting</button></p>
      {/if}
      <!-- the paperwork (R36-9): words for the hookup and the magic sheet, nothing on the wire -->
      <fieldset class="wide paper"><legend>Paperwork <span class="faint">(for the hookup and the magic sheet, optional)</span></legend>
        {#each PAPER_FIELDS as k (k)}
          <label class:wide={k === 'notes' || k === 'purpose'}>{PAPER_LABEL[k]}
            {#if k === 'notes'}<textarea rows="2" maxlength={PAPER_MAX[k]} value={f[k] ?? ''} aria-label="Light's notes" onchange={(e) => setPaper(k, (e.target as HTMLTextAreaElement).value)}></textarea>
            {:else}<input maxlength={PAPER_MAX[k]} value={f[k] ?? ''} placeholder={PAPER_HINT[k]} aria-label="Light's {PAPER_LABEL[k].toLowerCase()}" onchange={(e) => setPaper(k, (e.target as HTMLInputElement).value)} />{/if}</label>
        {/each}
      </fieldset>
      <FixtureSetupRdm id={f.id} />
    </div>
    {:else if tab === 'channels'}
      <FixtureSetupChannels id={f.id} />
    {:else if tab === 'leds' && shaped}
      <FixtureSetupLeds id={f.id} />
    {:else}
      <FixtureSetup id={f.id} />
    {/if}
    </div>
    <div class="row end done"><button class="primary" onclick={onclose}>Done</button></div>
    </div>
  </Modal>
{/if}

<style>
  .marks { display: contents; }
  .tabs { display: flex; gap: .2rem; margin-bottom: .7rem; }
  .tabs button { padding: .25rem .8rem; font-size: .88rem; }
  .tabs button.on { background: var(--orange); color: var(--on-orange); border-color: var(--orange); }
  .fp { display: grid; grid-template-columns: 1fr 1fr; gap: .7rem .9rem; width: min(440px, 100%); }
  .wide { grid-column: 1 / -1; }
  label { display: flex; flex-direction: column; gap: .25rem; color: var(--muted); font-size: .85rem; min-width: 0; }
  label input, label select { width: 100%; min-width: 0; color: var(--text); }
  .addr { display: flex; align-items: center; gap: .5rem; } .addr input { width: 5.5em; flex: none; }
  .dipwrap { display: flex; flex-direction: column; align-items: flex-start; gap: .35rem; }
  .err { margin: 0; }
  .small { margin: 0; font-size: .8rem; }
  .link { padding: 0; color: var(--accent); text-decoration: underline; font-size: inherit; min-height: 0; min-width: 0; }
  .end { justify-content: flex-end; }
  .done { margin-top: .8rem; }
  .paper { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem .9rem; border: 1px solid var(--line); border-radius: 7px; padding: .4rem .7rem .6rem; margin: 0; }
  .paper legend { font-size: .85rem; color: var(--text); padding: 0 .3rem; }
  .paper textarea { width: 100%; color: var(--text); font: inherit; resize: vertical; }
</style>
