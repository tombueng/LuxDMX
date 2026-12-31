<script lang="ts">
  // A whole cue list on a live page, the way a play is run: every cue with its number, name, fade,
  // what comes next and the standby note; the one on stage lit, the next one marked, kept in view.
  // A cue is jumped to by holding its row (a stray tap in a dark booth mustn't jump the show);
  // from the keyboard it's Enter held on a row the same moment (a kid's Enter as "go" mustn't jump
  // it either). A tap leaves no row in focus, so a later Enter can't land on it.
  import { app } from '../app.svelte';
  import { cueNumber } from '../model/cuenum';
  import { revealAhead } from './reveal';
  import { ui } from './ui.svelte';
  import type { Advance, Widget } from '../model/types';
  import { fadeSaid, fadeTitle, goesOnSaid, timeShort } from '../model/cueSaid';

  let { w, editing = false, selected = false, onselect, onmenu }: { w: Widget & { type: 'cuelist' }; editing?: boolean; selected?: boolean; onselect?: (e: MouseEvent) => void; onmenu?: (e: MouseEvent) => void } = $props();

  const HOLD_MS = 600;
  const list = $derived(app.show.cueLists.find((l) => l.id === w.list));
  const st = $derived(list ? app.status[list.id] : undefined);
  const live = $derived(st?.running ? st.at : -1);
  // (a cue loaded for the next GO is the next one, R36-6)
  const loadedAt = $derived(list && st?.loaded ? list.cues.findIndex((c) => c.id === st.loaded) : -1);
  const next = $derived(!list?.cues.length ? -1 : loadedAt >= 0 ? loadedAt : live < 0 ? 0 : live + 1 < list.cues.length ? live + 1 : list.end === 'loop' ? 0 : -1);
  const then = (a: Advance) => a.mode === 'follow' ? (a.time ? `then ${a.time} s` : 'follows') : a.mode === 'wait' ? `auto ${a.time} s` : a.mode === 'beats' ? `${a.beats} beats` : '';

  let rowsEl = $state<HTMLElement>();
  // (this list only, not the page; again when the cue on stage gets a note: its row grows. The next
  // two under it in view: the green row sat at the bottom edge, the next cue's standby below the fold)
  $effect(() => { void list?.cues[live]?.note; if (live >= 0 && rowsEl) revealAhead(rowsEl, rowsEl.children[live] as HTMLElement, rowsEl.children[Math.min(live + 2, rowsEl.children.length - 1)] as HTMLElement); });
  // one tab stop: the row on stage (or the first); the arrows move between rows
  const focusAt = $derived(live >= 0 ? live : 0);
  // Space is GO here too (like everywhere on a live page), never "jump to this row": a row keeps
  // the focus after it was held, and every GO would jump back to it first.
  let spaceClick = false;
  function rowKeys(e: KeyboardEvent, i: number) {
    if (!list || editing) return;
    if (e.key === ' ') { spaceClick = true; return; }                    // (the page plays GO; the row's own click is ignored)
    // N: GO plays this one next, the stage stays (R36-6); the menu key: that and the jump
    if ((e.key === 'n' || e.key === 'N') && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) loadIt(i); return; }
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); e.stopPropagation(); const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); rowMenu({ clientX: r.left + 20, clientY: r.bottom }, i); return; }
    if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat && holding !== i) { keyHold = true; arm(i); } return; }
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : e.key === 'Home' ? -1e9 : e.key === 'End' ? 1e9 : 0;
    if (!d) return;
    e.preventDefault();
    const to = Math.max(0, Math.min(list.cues.length - 1, i + d));
    (rowsEl?.children[to]?.querySelector('.row') as HTMLElement | null)?.focus();
  }

  function loadIt(i: number) { if (!list) return; const r = app.loadNext(list.id, i); ui.toast(r.said, 5000); }
  function rowMenu(e: MouseEvent | { clientX: number; clientY: number }, i: number) {
    if (!list || editing) return;
    const l = list, c = l.cues[i];
    ui.openMenu(e, [
      { label: st?.loaded === c.id ? `Not next any more (back to the cue after the one on stage)` : `GO plays ${cueNumber(l, i)}. ${c.name} next`, run: () => loadIt(i) },
      { label: `Jump to ${cueNumber(l, i)}. ${c.name} now`, run: () => app.jump(l.id, i) },
    ]);
  }
  let armedSr: { i: number; at: number } | null = null;
  let holding = $state(-1);
  let keyHold = false, toldAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function arm(i: number) {
    if (!list) return;
    const id = list.id;
    holding = i;
    clearTimeout(timer);
    timer = setTimeout(() => { holding = -1; keyHold = false; try { navigator.vibrate?.(20); } catch { /* fine */ } app.jump(id, i); }, HOLD_MS);
  }
  function down(e: PointerEvent, i: number) {
    if (editing || e.button !== 0 || !list) return;
    keyHold = false;
    arm(i);
  }
  function tell(i: number) {
    if (!list || Date.now() - toldAt < 4000) return;
    toldAt = Date.now();
    ui.toast(`Hold Enter a moment to jump to ${cueNumber(list, i)}. ${list.cues[i]?.name ?? ''}`, 2500);
  }
  // a pointer let go: the hold ends, and the row gives the focus back (a tap mustn't leave it armed
  // for the next Enter; Space and the arrows then go to the page again)
  function up(e: PointerEvent) {
    clearTimeout(timer); holding = -1;
    const b = e.currentTarget as HTMLElement;
    if (document.activeElement === b) b.blur();
  }
  // Enter let go before the row filled: nothing happens, it says how
  function keyUp(e: KeyboardEvent, i: number) {
    if (e.key !== 'Enter' || !keyHold) return;
    keyHold = false;
    if (holding === i) { clearTimeout(timer); holding = -1; tell(i); }
  }
  function lost() { if (keyHold) { keyHold = false; clearTimeout(timer); holding = -1; } }
  $effect(() => () => clearTimeout(timer));
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (in edit mode a click selects the panel) -->
<section class="cl" class:editing class:selected aria-label="Cue list {list?.name ?? ''}" onclick={editing ? onselect : undefined}
         oncontextmenu={(e) => { e.preventDefault(); onmenu?.(e); }} onkeydown={() => {}}>
  <header><h2 class="clh">{list?.name ?? '(its list is gone)'}</h2><span class="faint">{editing ? 'the cues of this list' : 'hold a cue to jump to it'}</span></header>
  {#if list}
    <ol bind:this={rowsEl}>
      {#each list.cues as c, i (c.id)}
        <li class:live={i === live} class:next={i === next} class:skipped={loadedAt > live && live >= 0 && i > live && i < loadedAt} class:done={live >= 0 && i < live} class:holding={holding === i} style="--hold:{HOLD_MS}ms"
            aria-current={i === live ? 'step' : undefined}>
          {#if c.scene}<div class="scenehd" role="heading" aria-level="3">{c.scene}</div>{/if}
          <button class="row" tabindex={editing || i !== focusAt ? -1 : 0}
            aria-label="{cueNumber(list, i)}. {c.name}{i === live ? ', on stage' : i === next ? ', next' : live >= 0 && i < live ? ', done' : ''}{i === loadedAt ? ', loaded' : loadedAt > live && live >= 0 && i > live && i < loadedAt ? ', skipped' : ''}{c.block ? ', block' : ''}{c.page ? `, script page ${c.page}` : ''}. {fadeSaid(c)}{goesOnSaid(c) ? `, ${goesOnSaid(c)}` : ''}{c.note ? `. ${c.note}` : ''}. N plays it next. {app.locked ? 'Hold, or hold Enter, to jump to it (a screen reader: press it twice)' : 'Hold, or hold Enter, to jump to it'}" aria-keyshortcuts="N"
            onpointerdown={(e) => down(e, i)} onpointerup={up} onpointerleave={up} onpointercancel={up}
            onclick={(e) => { if (spaceClick) { spaceClick = false; return; }
              // (a click without a pointer or our Enter: a screen reader's, which can't hold. Unlocked it
              // jumps, as it always did; on a page locked for the show the lock allows a jump, so it
              // takes a second press on the same row within 4 s, R36-13, as the hold does for a finger)
              if (e.detail === 0 && !editing && list) { if (!app.locked) app.jump(list.id, i); else if (armedSr?.i === i && Date.now() - armedSr.at < 4000) { armedSr = null; app.jump(list.id, i); } else { armedSr = { i, at: Date.now() }; toldAt = 0; ui.toast(`Jump to ${cueNumber(list, i)}. ${list.cues[i]?.name ?? ''}? Press it again to jump`, 4000); } } }}
            oncontextmenu={(e) => { if (editing) return; e.preventDefault(); e.stopPropagation(); rowMenu(e, i); }}
            onkeydown={(e) => rowKeys(e, i)} onkeyup={(e) => keyUp(e, i)} onblur={lost}>
          <span class="n">{cueNumber(list, i)}</span>
          <span class="nm">{c.name}{#if c.block}<span class="blk" title="Block: tracking stops here">B</span>{/if}{#if c.page}<span class="pg" title="Script page {c.page}">p. {c.page}</span>{/if}{#if i === next}<span class="tag" class:loaded={i === loadedAt}>{i === loadedAt ? 'next, loaded' : 'next'}</span>{/if}</span>
          <span class="fd" title={fadeTitle(c)}>{timeShort(c)}</span>
          <span class="th">{then(c.advance)}</span>
          {#if c.note}<span class="note">{c.note}</span>{/if}
          </button>
          {#if i === live && st}<span class="prog" style="width:{(st.progress ?? 0) * 100}%"></span>{/if}
        </li>
      {/each}
    </ol>
  {/if}
</section>

<style>
  .cl { grid-column: 1 / -1; display: flex; flex-direction: column; min-height: 0; border: 1px solid var(--line); border-radius: 12px; background: var(--panel); overflow: hidden; }
  .cl.editing { outline: 1px dashed var(--line2); outline-offset: 2px; cursor: pointer; }
  .cl.selected { outline: 2px solid var(--accent); outline-offset: 2px; }
  header { display: flex; align-items: baseline; gap: .6rem; padding: .5rem .8rem; border-bottom: 1px solid var(--line); }
  .clh { font-size: 1rem; font-weight: 700; margin: 0; letter-spacing: 0; text-transform: none; color: var(--text); }
  /* (no scroll anchoring: a note added to the first cue made the browser scroll down by its height,
     hiding that cue's name) */
  ol { list-style: none; margin: 0; padding: .25rem; max-height: min(52vh, 520px); overflow: auto; overflow-anchor: none; }
  li { position: relative; border-radius: 8px; overflow: hidden; }
  li + li { border-top: 1px solid #ffffff08; }
  .row { width: 100%; display: grid; grid-template-columns: 3.4rem 1fr auto auto; grid-template-areas: 'n nm fd th' 'n note note note'; column-gap: .7rem;
    align-items: baseline; padding: .55rem .6rem; border: 0; background: none; text-align: left; color: inherit; font: inherit; border-radius: 8px;
    user-select: none; touch-action: pan-y; cursor: default; min-height: 0; }
  .row:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
  .n { grid-area: n; font: 700 1.05rem ui-monospace, monospace; color: var(--muted); font-variant-numeric: tabular-nums; }
  .nm { grid-area: nm; font-weight: 650; font-size: 1.02rem; }
  .fd { grid-area: fd; color: var(--muted); font-variant-numeric: tabular-nums; font-size: .85rem; }
  .th { grid-area: th; color: var(--cyan); font-size: .8rem; }
  .note { grid-area: note; color: var(--orange); font-size: .9rem; margin-top: .15rem; }
  .pg { margin-left: .45rem; font-size: .75rem; font-weight: 500; color: var(--muted); }
  .tag.loaded { color: var(--orange); border-color: var(--orange); }
  li.skipped .nm { text-decoration: line-through; text-decoration-thickness: 1px; }
  .tag { margin-left: .5rem; font-size: .7rem; text-transform: uppercase; letter-spacing: .08em; color: var(--green); border: 1px solid var(--green); border-radius: 999px; padding: 0 .4rem; vertical-align: .1em; }
  /* a scene or an act starts here: a heading over its first cue */
  .blk { margin-left: .35rem; font-size: .68rem; font-weight: 800; color: var(--cyan); border: 1px solid currentColor; border-radius: 3px; padding: 0 .2rem; vertical-align: .1em; }
  .scenehd { padding: .5rem .6rem .15rem; font-size: .78rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--cyan); border-top: 1px solid var(--line); }
  li:first-child .scenehd { border-top: 0; }
  li.live { background: color-mix(in srgb, var(--green) 16%, transparent); box-shadow: inset 4px 0 0 var(--green); }
  li.live .n, li.live .nm { color: var(--text); }
  li.next { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--green) 45%, transparent); }
  /* done: quieter, never under 4.5:1 (it was opacity .55: 2.5 to 3.6:1, R36-8). The name loses its
     weight, the words go to the muted colour each scheme already keeps readable, a tick before the number */
  li.done .nm { font-weight: 450; color: var(--muted); }
  li.done .note { color: var(--muted); }
  li.done .n::before { content: '✓ '; font-size: .8em; }
  .prog { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--green); }
  /* holding a row: it fills up, and jumps when full */
  li.holding::after { content: ''; position: absolute; inset: 0; background: color-mix(in srgb, var(--orange) 22%, transparent); transform-origin: left; animation: fill var(--hold) linear forwards; pointer-events: none; }
  @keyframes fill { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  /* High Contrast: the green ground and the inset bar are dropped; the cue on stage gets a thick frame
     and a ▶ before its number, next a dashed one, the hold fill a bar that grows along the bottom (R29-2) */
  @media (forced-colors: active) {
    li.live { outline: 4px solid Highlight; outline-offset: -4px; }
    li.live .n::before { content: '▶ '; }
    li.next { outline: 2px dashed CanvasText; outline-offset: -2px; }
    li.done .nm { font-weight: 400; }
    .tag { border-color: CanvasText; }
    .prog { forced-color-adjust: none; background: Highlight; height: 5px; }
    li.holding::after { forced-color-adjust: none; inset: auto 0 0 0; height: 8px; background: Highlight; }
  }
  @media (max-width: 560px) { .row { grid-template-columns: 2.6rem 1fr auto; grid-template-areas: 'n nm fd' 'n note note'; } .th { display: none; } }
</style>
