<script lang="ts">
  // A colour preset's own colour, on the wheel or typed (hue and saturation, or hex from a brand
  // sheet, R55-9). One undo step for all of it, the name with it (R55-2). It says beforehand what it
  // touches: the cues, the lights with their own version of it, the cue on stage now (R55-3). The
  // stage follows as you pick unless "Change the stage only at Done" is ticked.
  import Modal from './Modal.svelte';
  import ColorWheel from './ColorWheel.svelte';
  import { app } from '../app.svelte';
  import type { Color } from '../model/types';
  import { untrack } from 'svelte';
  import { fromHexColour, fromHueSat, hexOf, hueSatOf } from '../model/recolour';

  let { id, onclose }: { id: string; onclose: () => void } = $props();
  const preset = $derived(app.show.presets.find((p) => p.id === id));
  // (read once, when it opens: what it was before any pick; the dialog is for one preset)
  const pid = untrack(() => id);
  const info = app.recolourInfo(pid);
  const start = app.show.presets.find((p) => p.id === pid)?.values.color;
  const first: Color | undefined = start && typeof start === 'object' && 'r' in start ? { ...start } : undefined;
  let name = $state(app.show.presets.find((p) => p.id === pid)?.name ?? '');
  let colour = $state<Color | undefined>(first);
  let keepOwn = $state(true), waitForDone = $state(false), picked = $state(false);
  // (what the wheel and the fields show: the preset as it is now, or the pick waiting for Done)
  const isCol = (c: unknown): c is Color => !!c && typeof c === 'object' && 'r' in c;
  const shown = $derived(waitForDone ? colour : isCol(preset?.values.color) ? preset.values.color : colour);
  let hexEdit = $state<string | null>(null), hexBad = $state(false);
  const hexText = $derived(hexEdit ?? (shown ? hexOf(shown) : ''));
  const hs = $derived(shown ? hueSatOf(shown) : [0, 0]);
  let open = true;
  // (app.beginRecolour ran in the click that opened it)
  // (gone without Done or Cancel, another view taking its place: what was picked stays, one step)
  $effect(() => () => { if (open) { open = false; finish(false); } });

  function pick(c: Color, fromHex = false) {
    colour = c; picked = true;
    if (!fromHex) { hexEdit = null; hexBad = false; }
    if (!waitForDone) app.recolorPreset(id, c, keepOwn);
  }
  function hex(t: string) {
    hexEdit = t;
    const c = fromHexColour(t);
    hexBad = !c && t.trim().length > 0;
    if (c) pick(c, true);
  }
  function finish(cancel: boolean) {
    if (!cancel && picked && colour && waitForDone) app.recolorPreset(id, colour, keepOwn);
    app.endRecolour(name, cancel);
  }
  function close(cancel: boolean) { if (!open) return; open = false; finish(cancel); onclose(); }
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
</script>

{#if preset}
  <Modal title="Change the colour of {preset.name}" onclose={() => close(false)}>
    <p class="muted" data-said="cues">{info.cues ? `Used in ${info.cues} ${plural(info.cues, 'cue: it changes', 'cues: they change')} with it.` : 'No cue uses it yet.'}</p>
    {#if info.own}
      <p class="muted" data-said="own">{info.own} {plural(info.own, 'light has its', 'lights have their')} own version of {preset.name}.
        {keepOwn ? `${plural(info.own, 'It moves', 'They move')} by the same hue and ${plural(info.own, 'stays', 'stay')} ${plural(info.own, 'its', 'their')} own.` : `${plural(info.own, 'It takes', 'They take')} this colour too.`}</p>
      <label class="ck"><input type="checkbox" bind:checked={keepOwn} onchange={() => { if (picked && colour && !waitForDone) app.recolorPreset(id, colour, keepOwn); }} /> Keep their own versions</label>
    {/if}
    {#if info.onStage.length}
      <p class="warn" data-said="stage">On stage now in {info.onStage.join(', ')}: {waitForDone ? 'the stage changes when you press Done.' : 'the stage changes as you pick.'}</p>
      <label class="ck"><input type="checkbox" bind:checked={waitForDone} onchange={() => { if (!waitForDone && picked && colour) app.recolorPreset(id, colour, keepOwn); else if (waitForDone && picked) app.putBackRecolour(); }} /> Change the stage only at Done</label>
    {/if}
    <ColorWheel value={shown} onpick={(c) => pick(c)} />
    <div class="row nums">
      <label>Hue <input type="number" min="0" max="359" step="1" value={hs[0]} aria-label="Hue in degrees" onchange={(e) => pick(fromHueSat(+(e.target as HTMLInputElement).value, hs[1]))} />°</label>
      <label>Saturation <input type="number" min="0" max="100" step="1" value={hs[1]} aria-label="Saturation in percent" onchange={(e) => pick(fromHueSat(hs[0], +(e.target as HTMLInputElement).value))} />%</label>
      <label>Hex <input class="hex" value={hexText} aria-label="Hex colour" aria-invalid={hexBad} maxlength="7" spellcheck="false" oninput={(e) => hex((e.target as HTMLInputElement).value)} onblur={() => { if (!hexBad) hexEdit = null; }} /></label>
    </div>
    {#if hexBad}<p class="bad" role="status">A hex colour is six digits, like #00a39b</p>{/if}
    <form class="row" onsubmit={(e) => { e.preventDefault(); close(false); }}>
      <label class="grow">Name <input bind:value={name} maxlength="60" /></label>
      <button type="button" onclick={() => close(true)}>Cancel</button>
      <button class="primary">Done</button>
    </form>
  </Modal>
{/if}

<style>
  .nums { gap: .6rem; flex-wrap: wrap; justify-content: center; margin: .5rem 0; }
  .nums input { width: 4.2rem; }
  .nums .hex { width: 5.6rem; font-family: var(--mono, monospace); }
  .warn { color: var(--warn, #e9b949); }
  .bad { color: var(--bad, #e66); margin: 0; }
  .ck { display: flex; gap: .4rem; align-items: center; }
</style>
