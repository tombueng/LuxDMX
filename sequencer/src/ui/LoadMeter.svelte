<script lang="ts" module>
  // (once a page, however often the stage and its chip are made again: R52-2's offer of 2D)
  let offered = false;
</script>

<script lang="ts">
  // How hard the page works and whether the DMX output keeps its time, as one small chip; open, the
  // numbers and the drawing's quality (perf/load.svelte.ts: the output always comes first, the
  // drawing gives way when it would make the output late).
  import { load, LEVEL_NAME, type Level } from '../perf/load.svelte';
  import { app } from '../app.svelte';
  import { dismiss, ui } from './ui.svelte';
  import { untrack } from 'svelte';

  let open = $state(false);
  // the DMX output's timing: the output thread's own (output/thread.ts), or this page's frames when
  // it sends itself (no thread: an old browser)
  const threaded = $derived(app.thread.running);
  const out = $derived(threaded ? app.thread.stats : { rate: load.rate, worst: load.worst, late: load.late });
  // the output's state in a word: on time, a few late frames, or struggling
  // (not in the first seconds: the page warming up made "⚠ late" the first thing on an empty stage)
  const born = performance.now();
  // (nor right after lights were added or taken out, nothing lit on stage: the output thread taking the
  // new patch in is a hiccup nobody sees, not late output; "Late frames" after adding 20 strips, R39-10)
  const GRACE = 6000;
  let patchedAt = 0;
  $effect(() => { void app.show.fixtures.length; patchedAt = performance.now(); });
  const dark = () => untrack(() => { for (const id in app.stageNow) { const st = app.stageNow[id]; if ((st.intensity ?? 0) > 0.004 || st.cells?.some((c) => (c.intensity ?? 0) > 0.004)) return false; } return true; });
  const ok = $derived(out.late === 0 || performance.now() - born < 8000 || (performance.now() - patchedAt < GRACE && dark()) ? 'ok' : out.late <= 3 ? 'some' : 'late');
  const sending = $derived(app.bridges.length > 0);
  // the chip in a word a first-timer reads (review 25: "84% ▾" said nothing): Smooth, Busy with the
  // number once the page works hard or draws simpler, Late when frames go out late; the numbers in
  // its title and in the box it opens
  // (the main thread blocked a quarter of the time in long tasks is busy too, whatever the page's own share, R39-6)
  const busy = $derived(load.lowered || load.cpu >= 80 || load.blocked >= 25);
  // presses that take long to show (R35-9): said plainly, with what helps; never lowered for it
  const slow = $derived(load.slowInput);
  const is3d = $derived(ui.stage3d);
  // (once a session, when it's clearly bad: the chip is small, a show at a slow computer starts badly;
  // it waits for a free moment, it's never worth wiping a message that says what just went wrong)
  let told = false;
  $effect(() => { if (!told && slow && load.lagCount >= 5 && load.lag >= 150 && !ui.toastText && !ui.warns.length) { told = true; ui.toast(`Buttons react slowly on this computer (about ${load.lag} ms). The chip at the top says what helps.`, 7000); } });
  // Late DMX frames while the 3D stage is drawn and the page is slow (R52-2): on a weak computer
  // (software graphics, a Pi, a cheap tablet) the 3D takes the time the output needs. Offered once a
  // session, with the one press that helps; never switched by itself (the person may want the 3D).
  const starved = $derived(is3d && ok === 'late' && (busy || slow));
  $effect(() => {
    if (offered || !starved || ui.toastText || ui.warns.length) return;
    offered = true;
    ui.toast('DMX frames go out late while the 3D stage is drawn: this computer is short of time. The 2D stage is much lighter.', 9000, { label: 'Switch to 2D', run: () => ui.pick3d(false) });
  });
</script>

<span class="lm">
  <button class="ghost chip {ok}" class:slow={slow && ok === 'ok'} data-popover-toggle aria-expanded={open} onclick={() => (open = !open)}
          aria-label="Load and drawing quality" title="{slow ? `A tap takes about ${load.lag} ms to show (slowest ${load.lagWorst} ms). ` : ''}This page works {load.cpu}% of its time; the DMX output {ok === 'ok' ? 'keeps its time' : 'has late frames'}{load.lowered ? ', the pictures are drawn simpler to keep it so' : ''}. Click for the numbers and the drawing quality.">
    <!-- (late output said with a mark, not only the dot's colour: green and orange look alike to someone red-green blind) -->
    <span class="dot"></span>{#if ok !== 'ok'}<span class="lt" title="Some DMX frames went out late (the computer was busy)">⚠ Late frames</span>{:else if slow}Slow to react: {load.lag} ms{:else if busy}Busy: {load.cpu}%{:else}Smooth{/if}
  </button>
  {#if open}
    <div class="pop" role="dialog" aria-label="Load and quality" use:dismiss={() => (open = false)}>
      <dl>
        <dt>DMX output</dt>
        <dd class={ok}>{out.rate} frames a second{#if out.worst}, longest gap {out.worst} ms{/if}{#if out.late} · {out.late} late in 5 s{/if}{#if !sending} (no box: worked out all the same){/if}</dd>
        <dt></dt>
        <dd class="faint">{threaded && load.outputSafe ? 'On a thread of its own: drawing can\'t hold it up (it gives way when the thread itself runs late).' : threaded ? 'On a thread of its own; a box on older firmware still gets its frames from this page, so drawing gives way to it.' : 'Sent by this page (no thread here): drawing gives way to it.'}</dd>
        <dt>This page</dt>
        <dd>{load.cpu}% of its time</dd>
        <dt></dt>
        <dd class="faint" data-testid="load-split">its own work {load.own}%, blocked {load.blocked}% (long tasks: drawing and everything else that holds a press up)</dd>
        <dt>A tap shows</dt>
        <dd class:some={slow}>{load.lagCount ? `after ${load.lag} ms${load.lagWorst > load.lag ? ` (slowest ${load.lagWorst} ms)` : ''}` : 'press something to see'}</dd>
        <dt>Graphics card</dt>
        <dd>{load.gpu === null ? 'this browser doesn\'t say' : `${load.gpu} ms a 3D frame`}</dd>
      </dl>
      <label class="q">Drawing quality <b>{LEVEL_NAME[load.quality]}</b>
        <input type="range" min="0" max="2" step="1" value={load.quality} oninput={(e) => load.setQuality(+(e.target as HTMLInputElement).value as Level)}
               aria-valuetext={LEVEL_NAME[load.quality]} />
      </label>
      {#if starved && !slow}
        <!-- (R52-2: the output late with the 3D stage on, presses or not: the same plain advice, and the button) -->
        <p class="adv" role="note" data-testid="late-3d">DMX frames go out late while the 3D stage is drawn: this computer is short of time. The 2D stage is much lighter; a lower drawing quality here, or hardware acceleration in the browser's settings, help too.</p>
        <button class="primary" onclick={() => { ui.pick3d(false); open = false; }}>Switch to 2D</button>
      {/if}
      {#if slow}
        <!-- (said plainly: the buttons feel late; what helps, in order; nothing is turned down by itself) -->
        <p class="adv" role="note">Buttons take about {load.lag} ms to react: drawing the stage holds the page up{is3d ? ' (the 3D stage)' : ''}. The DMX output keeps its time. What helps: {is3d ? 'switch the stage to 2D or hide it, or make the 3D window smaller; ' : 'hide the stage; '}a lower drawing quality here; and hardware acceleration in the browser's settings (Chrome: Settings, System, "Use graphics acceleration when available").</p>
        {#if is3d}<button class="primary" onclick={() => { ui.pick3d(false); open = false; }}>Switch to 2D</button>{/if}
      {/if}
      <p class="faint">{#if load.lowered}Drawn at {LEVEL_NAME[load.level]}{load.level2d < load.level ? ` (the plan at ${LEVEL_NAME[load.level2d]})` : ''}{load.uiEvery > 1 ? `, the stage pictures every ${load.uiEvery}th frame` : ''} right now: the DMX output comes first.{:else}The DMX output always comes first: when drawing would make it late, the stage pictures update less often and draw simpler, and come back up after.{/if}</p>
    </div>
  {/if}
</span>

<style>
  .lm { position: relative; display: inline-flex; }
  .chip { display: inline-flex; align-items: center; gap: .3rem; font-size: .76rem; font-variant-numeric: tabular-nums; padding: .1rem .5rem; border-radius: 999px; border: 1px solid var(--line2); color: var(--muted); min-height: 0; }
  .dot { width: .5rem; height: .5rem; border-radius: 50%; background: var(--green); }
  .chip.some .dot { background: var(--orange); }
  .chip.late .dot { background: var(--pink, #ff4d6d); }
  .lt { margin-left: .25rem; font-size: .72rem; color: var(--orange); } .chip.late .lt { color: var(--pink, #ff4d6d); }
  .pop { position: absolute; left: 0; top: 1.9rem; z-index: 60; width: 290px; display: flex; flex-direction: column; gap: .5rem; padding: .7rem; background: var(--panel2); border: 1px solid var(--line2); border-radius: var(--radius); box-shadow: var(--shadow); }
  dl { display: grid; grid-template-columns: auto 1fr; gap: .2rem .6rem; margin: 0; font-size: .85rem; }
  dt { color: var(--muted); } dd { margin: 0; font-variant-numeric: tabular-nums; }
  dd.some { color: var(--orange); } dd.late { color: var(--pink, #ff4d6d); }
  .q { display: flex; flex-direction: column; gap: .25rem; font-size: .85rem; color: var(--muted); }
  .q b { color: var(--text); }
  .faint { margin: 0; font-size: .78rem; }
  .adv { margin: 0; font-size: .8rem; color: var(--orange); line-height: 1.35; }
  .chip.slow .dot { background: var(--orange); }
  .chip.slow { color: var(--orange); }
  @media (pointer: coarse) { .chip { min-height: 44px; } }
</style>
