<script lang="ts">
  // Sound and lights in step (R33-5): a Bluetooth speaker or the hall's mixer plays the music late,
  // so every hit came early on stage. "Lights later" moves the song's sound ahead of the lights'
  // clock by that much (the lights never jump, the same song time is always the same stage). Typed,
  // stepped, or found by ear: clicks out of this device's speaker, tap each one when you hear it.
  // Kept per browser (it's this device's speaker).
  import { onDestroy } from 'svelte';
  import { app } from '../app.svelte';
  import { dismiss } from './ui.svelte';
  import { lagFromTaps } from '../timeline/offset';

  const P = app.timeline;
  let open = $state(false);
  let btn = $state<HTMLButtonElement>();
  let pos = $state<{ left: number; top: number; w: number } | null>(null);
  $effect(() => {
    if (!open || !btn) { pos = null; return; }
    const q = btn.getBoundingClientRect(), vw = window.innerWidth, w = Math.min(340, vw - 16);
    pos = { left: Math.max(8, Math.min(vw - 8 - w, q.right - w)), top: Math.min(q.bottom + 4, window.innerHeight - 320), w };
  });
  // the tap test: its clicks' moments, the taps so far, what came out
  let test = $state<{ at: number[]; stop: () => void } | null>(null);
  let taps = $state<number[]>([]);
  let found = $state<{ ms: number } | { why: 'few' | 'uneven' | 'nosound' } | null>(null);
  let doneTimer: ReturnType<typeof setTimeout> | undefined;
  async function start() {
    stopTest();
    taps = []; found = null;
    const t = await P.clickTrack(0.8, 24);
    if (!t) { found = { why: 'nosound' }; return; }
    test = t;
    doneTimer = setTimeout(finish, t.at[t.at.length - 1] - performance.now() + 900);
  }
  function tap(e: Event) { if (!test) return; taps = [...taps, (e as PointerEvent).timeStamp || performance.now()]; if (taps.length >= 16) finish(); }
  function finish() { if (!test) return; const at = test.at; stopTest(); found = lagFromTaps(at, taps); }
  function stopTest() { clearTimeout(doneTimer); test?.stop(); test = null; }
  onDestroy(stopTest);
  $effect(() => { if (!open) stopTest(); });
  const said = $derived(P.lag ? `${P.lag > 0 ? '+' : ''}${P.lag} ms` : '0 ms');
  const reported = $derived(open ? P.reportedLatency : 0);
</script>

<span class="sync">
  <button bind:this={btn} class="ghost" class:set={!!P.lag} aria-expanded={open} onclick={() => (open = !open)} aria-label="Lights and sound in step ({said})"
    title="Lights later or earlier than the sound out of this device (a Bluetooth speaker plays late): set it here, or find it by tapping along">Sync {said}</button>
  {#if open}
    <div class="pop" role="dialog" aria-label="Lights and sound in step" use:dismiss={() => (open = false)} style:visibility={pos ? 'visible' : 'hidden'}
      style:left={pos ? `${pos.left}px` : null} style:top={pos ? `${pos.top}px` : null} style:width={pos ? `${pos.w}px` : null}>
      <p class="lead">Hits early on stage? A Bluetooth speaker or the hall's mixer plays the music late. The lights wait this long for it (below 0: they come earlier).</p>
      <div class="row">
        <button class="ghost big" onclick={() => P.setLag(P.lag - 10)} aria-label="Lights 10 ms earlier">−10</button>
        <label class="ms">Lights later <input type="number" min="-500" max="1000" step="5" value={P.lag} aria-label="Lights later (ms)"
          onchange={(e) => { const el = e.target as HTMLInputElement; P.setLag(el.valueAsNumber); el.value = String(P.lag); }} /> ms</label>
        <button class="ghost big" onclick={() => P.setLag(P.lag + 10)} aria-label="Lights 10 ms later">+10</button>
      </div>
      <p class="faint small">This device only. {#if reported}It says its own sound comes about {reported} ms late (a Bluetooth speaker adds more).{/if}</p>
      <hr />
      <p class="lead"><b>Find it by ear:</b> clicks come out of the speaker; tap the big button on each click, as you hear it.</p>
      {#if test}
        <button class="primary tapbtn" onpointerdown={tap} aria-label="Tap on the click">Tap on the click ({taps.length})</button>
        <button class="ghost" onclick={finish}>Done</button>
      {:else}
        <button class="primary" onclick={start} disabled={!P.soundHere} title={P.soundHere ? undefined : 'Sound here is off: the clicks would be silent'}>Start the clicks</button>
      {/if}
      {#if found}
        <p class="result" role="status">
          {#if 'ms' in found}Your taps came {found.ms} ms after the clicks. <button class="primary sm" onclick={() => { if ('ms' in found!) P.setLag(found.ms); found = null; }}>Use {found.ms} ms</button>
          {:else if found.why === 'few'}Not enough taps on the clicks: try again, a tap on each click.
          {:else if found.why === 'uneven'}The taps were too uneven to trust: try again, steady on each click.
          {:else}No sound from this device yet: check the speaker, then try again.{/if}
        </p>
      {/if}
    </div>
  {/if}
</span>

<style>
  .sync { display: inline-flex; }
  .set { color: var(--cyan); }
  .pop { position: fixed; z-index: 60; background: var(--panel2); border: 1px solid var(--line2); border-radius: var(--radius-s); box-shadow: var(--shadow);
    padding: .6rem .7rem; font-size: .84rem; line-height: 1.4; display: flex; flex-direction: column; gap: .45rem; }
  .pop p { margin: 0; }
  .row { display: flex; align-items: center; gap: .4rem; }
  .ms { display: inline-flex; align-items: center; gap: .3rem; flex: 1; justify-content: center; }
  .ms input { width: 5.5em; }
  .big { min-width: 44px; min-height: 44px; }
  .tapbtn { min-height: 88px; font-size: 1.1rem; touch-action: manipulation; }
  hr { border: 0; border-top: 1px solid var(--line); margin: .1rem 0; width: 100%; }
  .result { color: var(--text); }
</style>
