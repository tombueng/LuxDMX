<script lang="ts">
  // One card of the cue deck (CueDeck.svelte): the picture of the look at that cue, its number and
  // name, its timing and what comes next. A component of its own so an edit redraws only the cards it
  // changed (R51-5: an Update at cue 60 of a 120-cue play re-said and re-checked every card, about a
  // second of a frozen page in Program): everything it shows comes in as plain props, the deck works
  // them out once for all cards, and a card whose props are the same isn't touched.
  import type { Cue } from '../model/types';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { say } from './pointer.svelte';
  import { focusSelect } from './ui.svelte';
  import { held as holdsUrl, svgImage } from './thumb';
  import { fadeSaid, timeShort } from '../model/cueSaid';
  import { MARK_SHORT, MARK_TITLE } from './risk';
  import { advShort, advTitle, type CardHands } from './cueWords';
  import type { CardInfo } from './cardInfo.svelte';

  let { c, i, info, held, progress, renaming, nameIdeas, dropBefore, dropAfter, fxdrop, h }: {
    c: Cue; i: number; info: CardInfo; held: string[]; progress: number; renaming: boolean; nameIdeas: string[];
    dropBefore: boolean; dropAfter: boolean; fxdrop: boolean; h: CardHands;
  } = $props();
  const num = $derived(info.num), cur = $derived(info.cur), sel = $derived(info.sel), next = $derived(info.next), n = $derived(info.n);
  const risk = $derived(info.risk), thumb = $derived(info.thumb), colour = $derived(info.colour), mark = $derived(info.mark);
  const url = $derived(svgImage(thumb));
  const fxNames = (ids: string[]) => ids.map((id) => app.show.effects.find((e) => e.id === id)?.name ?? '?').join(', ');
  // The card read as a sentence, not its chips one after another ("Washes wander 4 Forest 6 s GO ⇅ 75",
  // R29-4): number and name, the scene it starts, the fade, what follows, the lights and their
  // colours, effects, the machines, the standby note (what a volunteer looks for first), then on
  // stage or next
  const said = $derived([`${num} ${c.name}`, c.scene ? `starts ${c.scene}` : '', c.block ? 'block, tracking stops here' : '', c.page ? `script page ${c.page}` : '',
    fadeSaid(c), advTitle(c.advance).replace(/^./, (x) => x.toLowerCase()),
    n ? `sets ${n} light${n > 1 ? 's' : ''}` : c.effects?.length ? 'only runs effects' : 'sets nothing, the look before carries on',
    colour ? `colour ${colour}` : '', c.effects?.length ? `runs ${fxNames(c.effects)}` : '',
    risk ? MARK_SHORT[risk as keyof typeof MARK_SHORT] + ' (only while armed)' : '', mark ? mark.text : '',
    c.actions?.length ? `also does ${c.actions.length} thing${c.actions.length > 1 ? 's' : ''} when it starts` : '',
    c.note ? `note: ${c.note}` : '', cur ? 'on stage' : next ? 'next' : ''].filter(Boolean).join(', '));
</script>


<!-- svelte-ignore a11y_click_events_have_key_events (the listbox handles the keys) -->
<div class="card" class:sel class:cur class:next
     class:drop-before={dropBefore} class:drop-after={dropAfter}
     class:fxdrop ondragleave={() => h.dragLeave(c.id)}
     role="option" id="cueopt-{c.id}" aria-selected={sel} aria-label={said} tabindex="-1" draggable="true" data-cue={c.name} data-id={c.id}
     ondragstart={(e) => h.dragStart(e, c.id)} ondragover={(e) => h.dragOver(e, i)} ondrop={h.drop} ondragend={h.dragEnd}
     onclick={(e) => h.click(e, c.id)} ondblclick={(e) => { if (!(e.target as HTMLElement).closest('.name')) h.jump(i); }} oncontextmenu={(e) => h.menu(e, c.id, i)}>
  {#if c.scene}<div class="scene" title="This cue starts {c.scene}"><Icon name="note" size={11} />{c.scene}</div>{/if}
  <!-- a cue that sets nothing shows the look that carries on into it, faded -->
  <div class="pic" class:carry={!n && !c.effects?.length} title={say(!n && !c.effects?.length ? 'Sets nothing: the look before carries on (double-click to go to it)' : 'Double-click to go to this cue')}><img class="look" decoding="async" src={url} use:holdsUrl={url} alt={colour ? `The look: ${colour}` : 'The look: dark'} draggable="false" />
    {#if c.effects?.length}
      <span class="fxbadge" title="Runs: {fxNames(c.effects)}"><Icon name="effect" size={12} /><span class="bt">{fxNames(c.effects)}</span></span>
    {/if}
  </div>
  <div class="meta">
    <span class="num">{num}</span>
    {#if renaming}
      <!-- svelte-ignore a11y_autofocus -->
      <datalist id="cue-names">{#each nameIdeas as idea (idea)}<option value={idea}></option>{/each}</datalist>
      <input class="rn" value={c.name} list="cue-names" use:focusSelect aria-label="Cue name" onclick={(e) => e.stopPropagation()}
             onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') h.rename(null); if (e.key === 'Enter' || e.key === 'Escape') queueMicrotask(h.refocus); }}
             onblur={(e) => { const v = (e.target as HTMLInputElement).value.trim(); if (renaming && v) h.named(c.id, v); h.rename(null); }} />
    {:else}
      <!-- svelte-ignore a11y_no_static_element_interactions (F2 and the menu rename too) -->
      <span class="name" title={say(`${c.name} (double-click to rename, or F2)`)} ondblclick={(e) => { e.stopPropagation(); h.rename(c.id); }}>{c.name}</span>
    {/if}
    {#if cur}<span class="tag now">live</span>{:else if next}<span class="tag">next</span>{/if}
  </div>
  <div class="chips">
    <span class="chip" title="{fadeSaid(c).replace(/^./, (x) => x.toUpperCase())}{c.fadeBeats !== undefined ? ' (at the tempo)' : ''}">{timeShort(c)}</span>
    <span class="chip" class:blue={c.advance.mode !== 'manual'} title={advTitle(c.advance)}>{advShort(c.advance)}</span>
    <!-- (a block, R36-3: an edit before it stops here) -->
    {#if c.block}<span class="chip block" title="Block: an Update or a change before this cue tracks up to it and stops here">B</span>{/if}
    <!-- (the standby note is what a volunteer looks for first: it comes before the machines and actions) -->
    {#if c.note}<span class="chip notechip" title={c.note}><Icon name="note" size={11} /></span>{/if}
    {#if risk === 'pyro'}<span class="chip pyro" title={MARK_TITLE.pyro}><Icon name="warn" size={11} /><span class="bt">pyro</span></span>
    {:else if risk === 'hazard'}<span class="chip orange" title={MARK_TITLE.hazard}><Icon name="warn" size={11} /><span class="bt">machine</span></span>
    {:else if risk === 'winch'}<span class="chip winch" title={MARK_TITLE.winch}>⇅<span class="bt">winch</span></span>
    {:else if risk === 'once'}<span class="chip orange" title="Fires confetti (once): only while armed">1×</span>{/if}
    {#if mark}
      <span class="chip mark" class:held={held.length > 0} data-mark={mark.lights.length}
            title="{mark.text}{held.length ? `. Not now: lit by ${[...new Set(held)].join(', ')} at the GO, so left where it is` : ''}">M{mark.lights.length}{#if held.length}<span class="bt">, but lit by {[...new Set(held)].join(', ')}</span>{/if}</span>
    {/if}
    {#if c.actions?.length}<span class="chip violet" title="Also does {c.actions.length} thing{c.actions.length > 1 ? 's' : ''} when it starts"><Icon name="bolt" size={11} />{c.actions.length}</span>{/if}
    <!-- how many lights it sets, by the chips (the picture stays clean) -->
    <!-- (a narrow card says it with a lamp and the number: "12 lights" cut to "1…" read as one) -->
    <span class="count" title={n ? `Sets ${n} light${n > 1 ? 's' : ''}` : c.effects?.length ? 'Only runs effects' : 'Sets nothing: the look before carries on'}>{#if n}<Icon name="par" size={11} />{n}<span class="w">&nbsp;light{n > 1 ? 's' : ''}</span>{:else}{c.effects?.length ? 'effects only' : 'carries on'}{/if}</span>
  </div>
  {#if cur}<div class="prog"><div style="width:{progress * 100}%"></div></div>{/if}
</div>

<style>
  .scene { font-size: .74rem; font-weight: 700; color: var(--cyan); letter-spacing: .02em; display: flex; align-items: center; gap: .25rem; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; border-bottom: 1px solid var(--line); padding-bottom: .15rem; }
  .card { border: 1.5px solid var(--line); border-radius: var(--radius); background: var(--bg2); padding: .35rem; display: flex; flex-direction: column; gap: .25rem; position: relative; cursor: default; user-select: none; }
  .card:hover { border-color: var(--line2); }
  /* picked: a dashed border (orange picked and green live were the same yellow to someone red-green blind; live has its LIVE tag) */
  .card.sel { border-color: var(--orange); border-style: dashed; background: #ffaa1c0c; }
  .card.cur { border-color: var(--green); box-shadow: 0 0 0 1px var(--green), 0 0 14px #45d85c33; }
  .card:focus-visible { outline: none; }
  .tag { margin-left: auto; flex: none; font-size: .76rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted);
    border: 1px solid var(--line2); border-radius: 4px; padding: 0 .3rem; line-height: 1.35; }
  .tag.now { color: var(--green); border-color: #45d85c66; }
  .card.drop-before { box-shadow: -4px 0 0 var(--orange); }
  .card.fxdrop { border-color: var(--orange); background: #ffaa1c18; }
  .card.drop-after { box-shadow: 4px 0 0 var(--orange); }
  .pic { border-radius: 6px; overflow: hidden; line-height: 0; position: relative; }
  .fxbadge { position: absolute; left: 4px; bottom: 4px; right: 4px; display: flex; gap: .2rem; align-items: center; line-height: 1.2; font-size: .76rem; color: #ffd27a;
    background: #0b0f15cc; border-radius: 4px; padding: .1rem .3rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .rn { flex: 1; min-width: 0; padding: .05rem .3rem; font-size: .85rem; }
  .pic > .look { width: 100%; height: auto; display: block; }
  .meta { display: flex; gap: .35rem; align-items: baseline; min-width: 0; }
  .chip.block { font-weight: 800; color: var(--cyan); border-color: currentColor; }
  /* (a cue that fires pyro: red, with the word, R47-9) */
  .chip.pyro { color: #fff; background: #c22; border-color: #c22; font-weight: 700; display: inline-flex; align-items: center; gap: .15rem; }
  .num { font-weight: 800; color: var(--muted); font-variant-numeric: tabular-nums; }
  .name { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; }
  .chips { display: flex; gap: .2rem; flex-wrap: nowrap; align-items: center; overflow: hidden; height: 1.3rem; }
  .chips .chip { flex: none; }
  .count { margin-left: auto; flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .76rem; color: var(--faint); display: inline-flex; align-items: center; gap: .15rem; }
  .count :global(svg) { display: none; }
  .card { container: card / inline-size; }
  @container card (max-width: 210px) { .count .w { display: none; } .count :global(svg) { display: inline; flex: none; } .count { flex: none; }
    /* (the warning sign alone, its title says the rest: with the word, "Big finish"'s chips ran past
       its edge and hid how many lights it sets) */
    .chip.orange .bt, .chip.winch .bt, .chip.mark .bt { display: none; }
    /* (four chips and more: the number of lights gives way, cut it read as a smaller number) */
    .chips:has(> .chip:nth-child(4)) .count { display: none; }
    .chips:has(> .chip:nth-child(5)) .chip.violet { display: none; } }
  .bt { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* move in black: a quiet blue-grey M (it's not a warning); held back for another list, dashed */
  .chip.mark { color: var(--blue-ink, #9fc4ff); border-color: #6f9fe855; background: #6f9fe814; font-weight: 650; display: inline-flex; min-width: 0; }
  .chip.mark.held { border-style: dashed; color: var(--muted); }
  .pic.carry > .look { opacity: .45; }
  .prog { position: absolute; left: 6px; right: 6px; bottom: 3px; height: 3px; border-radius: 2px; background: var(--line); overflow: hidden; }
  .prog div { height: 100%; background: var(--green); }
  /* High Contrast drops fills and glows: the picked, live and next cards get frames of their own (R29-2) */
  @media (forced-colors: active) {
    .card.sel { outline: 3px dashed Highlight; outline-offset: -1px; }
    .card.cur { outline: 4px solid Highlight; outline-offset: 1px; }
    .card.cur.sel { outline-style: double; outline-width: 6px; }
    .card.next { border-style: dashed; }
    .tag.now { border-width: 2px; font-weight: 800; }
    .prog div { forced-color-adjust: none; background: Highlight; }
  }
</style>
