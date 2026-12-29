<script lang="ts">
  // Every channel of the selected fixture(s), with its live value: the way to reach anything the
  // attribute controls don't cover (gobo shake, a macro, the lamp). Values set here go into the
  // programmer as raw channels and are recorded with the cue like everything else.
  import { app } from '../app.svelte';
  import { channelAt, isSplit } from '../model/pixelLayout';
  import { ATTR_LABEL } from './attrs';
  import { isPyro } from '../model/pyro';
  import { HOW_TO_FIRE, showCuePyro } from './pyroHelp';
  import { ui } from './ui.svelte';

  const sel = $derived(app.show.fixtures.filter((f) => app.selected.includes(f.id)));
  // Only when every selected fixture has the same layout: then channel N means the same everywhere.
  const same = $derived(sel.length > 0 && sel.every((f) => f.typeId === sel[0].typeId && f.mode === sel[0].mode));
  const mode = $derived(same ? app.modeOf(sel[0].id) : undefined);
  const first = $derived(sel[0]);
  // (a light too big for one universe: wherever that channel lands)
  const where = (i: number) => channelAt(first, mode, i);
  const live = (i: number) => { if (!first) return 0; const w = where(i); return app.frames.get(w.universe)?.[w.at] ?? 0; };
  const held = (i: number) => app.programmer[first?.id ?? '']?.raw?.[String(i)];
  let open = $state(false);
  // (an OpenFireworks node: its channels are the pyro protocol's, the app writes them (Safety 178 and Key 90
  // before a pyro cue, the fire channels for its jacks), a value by hand never reaches the node: shown, not taken)
  const pyro = $derived(!!mode && isPyro(mode));
  const allPyro = $derived(sel.length > 0 && sel.every((f) => isPyro(app.modeOf(f.id))));
  // The DMX value field shows the live value, but not while it's being typed in (R48-5): a channel that
  // a fade or an effect moves wrote its value under the finger 40 times a second, and 178 typed
  // on an iPad's number row jumped. Left, it shows what goes out again.
  function shown(node: HTMLInputElement, v: number) {
    node.value = String(v);
    return { update(n: number) { v = n; if (document.activeElement !== node) node.value = String(n); } };
  }
  // A finger on a slider (R48-6): the list scrolls with a swipe up or down, only a drag sideways moves
  // the value, from where it was (a slip of the finger never jumps it), as the Live faders take a hold
  // first. The native slider takes no touches (CSS); the mouse and the keys use it as always.
  let slide: { id: number; i: number; x: number; y: number; from: number; w: number; on: boolean } | null = null;
  function slideDown(e: PointerEvent, i: number) {
    if (e.pointerType === 'mouse' || pyro) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    slide = { id: e.pointerId, i, x: e.clientX, y: e.clientY, from: held(i) ?? live(i), w: Math.max(1, r.width), on: false };
  }
  function slideMove(e: PointerEvent) {
    if (!slide || e.pointerId !== slide.id) return;
    const dx = e.clientX - slide.x, dy = e.clientY - slide.y;
    if (!slide.on) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) { slide = null; return; }    // a swipe: the list scrolls
      if (Math.abs(dx) < 8) return;
      slide.on = true;
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
    e.preventDefault();
    app.setRaw(slide.i, Math.max(0, Math.min(255, Math.round(slide.from + (dx / slide.w) * 255))));
  }
  const slideUp = () => { slide = null; };
  const typed = (e: Event) => { const v = (e.target as HTMLInputElement).valueAsNumber; return Number.isFinite(v) ? Math.max(0, Math.min(255, Math.round(v))) : undefined; };
</script>

{#if sel.length}
  {#if allPyro}
    <!-- (where someone looks for the fire button: the way to it, R47-2) -->
    <p class="note how" role="note" data-testid="pyro-how">{HOW_TO_FIRE}. The node must be armed in its own page, with DMX on.
      <span class="acts"><button class="ghost sm" onclick={showCuePyro}>A cue's Pyro</button><button class="ghost sm" onclick={() => (ui.modal = 'pyro')}>Pyro panel: checklist, test cue</button></span></p>
  {/if}
  <details class="sec" id="pg-all-ch" bind:open>
    <summary>All channels {#if !same}<span class="muted">(select fixtures of one type)</span>{/if}</summary>
    {#if open && mode}
      {#if pyro}<p class="note" role="note">A pyro node: the app sets these itself. Safety goes to 178 and Key to 90 from 1.5 s before a pyro cue, a fire channel goes up only when its cue fires. What you'd type here wouldn't reach the node, so these only show what goes out.</p>{/if}
      <div class="chs">
        {#each mode.channels as c, i (i)}
          <div class="ch" class:held={held(i) !== undefined}>
            <span class="muted n">{isSplit(first, mode) ? `${where(i).universe}.${where(i).at + 1}` : first.address + i}</span>
            <span class="name" title={ATTR_LABEL[c.attr] ?? c.attr}>{c.name}</span>
            {#if c.ranges?.length && !pyro}
              <select aria-label="{c.name} range" onchange={(e) => { const r = c.ranges![+(e.target as HTMLSelectElement).value]; if (r) app.setRaw(i, Math.round((r.from + r.to) / 2)); }}>
                <option value="">{c.ranges.find((r) => r.from <= live(i) && live(i) <= r.to)?.label ?? '…'}</option>
                {#each c.ranges as r, ri (ri)}<option value={ri}>{r.label} ({r.from}–{r.to})</option>{/each}
              </select>
            {/if}
            <!-- svelte-ignore a11y_no_static_element_interactions (a finger's drag only; the slider inside is the control) -->
            <span class="rg" onpointerdown={(e) => slideDown(e, i)} onpointermove={slideMove} onpointerup={slideUp} onpointercancel={slideUp}>
              <input type="range" min="0" max="255" value={held(i) ?? live(i)} aria-label="{c.name} value" disabled={pyro}
                     oninput={(e) => app.setRaw(i, +(e.target as HTMLInputElement).value)} /></span>
            <!-- (the DMX value, always shown and typed straight in: a channel that wants exactly 178 or 90) -->
            <input class="v" type="number" min="0" max="255" step="1" inputmode="numeric" use:shown={held(i) ?? live(i)} aria-label="{c.name} DMX value" disabled={pyro}
                   onchange={(e) => { const v = typed(e); if (v !== undefined) app.setRaw(i, v); }}
                   onblur={(e) => { (e.target as HTMLInputElement).value = String(held(i) ?? live(i)); }}
                   onkeydown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
            {#if held(i) !== undefined}<button class="x" title="Let go of this channel" aria-label="Let go of {c.name}" onclick={() => app.setRaw(i, undefined)}>×</button>{/if}
          </div>
        {/each}
      </div>
    {/if}
  </details>
{/if}

<style>
  summary { cursor: pointer; font-size: .9rem; margin-bottom: .3rem; }
  .chs { display: flex; flex-direction: column; gap: .15rem; max-height: 50vh; overflow: auto; touch-action: pan-y; }
  .ch { display: grid; grid-template-columns: 2.2rem 1fr auto; gap: .1rem .4rem; align-items: center; font-size: .82rem; padding: .1rem .2rem; border-radius: 4px; }
  .ch.held { background: #ffaa1c14; }
  .ch select { grid-column: 2 / 4; font-size: .78rem; padding: .1rem; }
  .rg { grid-column: 2; display: flex; align-items: center; touch-action: pan-y; }
  .ch input[type=range] { width: 100%; accent-color: var(--orange); padding: 0; }
  @media (pointer: coarse) { .rg input[type=range] { pointer-events: none; } .rg { min-height: 44px; } }
  .n { grid-row: span 2; } .name { grid-column: 2 / 4; }
  .v { width: 3.6rem; min-width: 3.6rem; text-align: right; font-variant-numeric: tabular-nums; padding: .1rem .25rem; }
  .note { margin: 0 0 .4rem; font-size: .8rem; color: var(--muted); }
  .note.how { color: var(--text); }
  .note .acts { display: flex; flex-wrap: wrap; gap: .3rem; margin-top: .3rem; }
  .sm { padding: .1rem .5rem; font-size: .78rem; }
  /* (a real target: it was the size of the × itself, R48-6; 44 px on a touch screen like every button) */
  .x { border: 0; background: none; color: var(--muted); padding: 0 .3rem; min-width: 1.9rem; min-height: 1.6rem; font-size: 1.1rem; line-height: 1; }
  @media (pointer: coarse) { .x { min-width: 44px; min-height: 44px; } }
</style>
