<script lang="ts">
  // On Live, while the lights get nothing from here (Blind, or no box connected): said at the top
  // of the page with the one button that fixes what's missing. The volunteer who comes once a month
  // opened the show Blind with the box off, pressed a look, saw the 3D church light up and believed
  // it. A look pressed meanwhile makes the bar call once more.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { readyBar } from './readyBar';

  const r = $derived((void app.bridgeRev, void app.status, readyBar(app)));
  const show = $derived(r.show), what = $derived(r.what), label = $derived(r.label);
  function go() {
    // (the box's little window needs this click: opened here, not after a question)
    if (r.boxHere) { if (r.none) ui.askBox++; else for (const b of r.off) b.open(); }
    if (r.blind) app.goLive();
  }
  // a look or list button pressed by hand while the bar is up: it calls once more (the first time
  // with a message). (Presses, not what runs: a show picked up after a restart isn't a press.)
  let seen = app.handPress, called = $state(0), told = false;
  $effect(() => {
    const n = app.handPress;
    if (n === seen) return;
    seen = n;
    if (!show) return;
    called++;
    if (!told) { told = true; ui.toast(`Only on this screen: the lights get nothing yet (${what[0].toLowerCase() + what.slice(1)})`, 6000, { label, run: go }); }
  });
</script>

{#if show}
  {#key called}
    <div class="ready" class:call={called > 0} role="status">
      <Icon name="warn" />
      <span><b>{what}</b>: the lights get nothing from here, only the stage on this screen shows it.</span>
      <button class="primary" onclick={go}>{label}</button>
    </div>
  {/key}
{/if}

<style>
  .ready { display: flex; align-items: center; gap: .6rem; padding: .4rem .9rem; background: var(--warn-bg); border-bottom: 1px solid var(--orange); flex-wrap: wrap; }
  .ready > :global(svg) { color: var(--orange); flex: none; }
  .ready span { flex: 1; min-width: 12rem; }
  .call { animation: call .5s ease-out 2; }
  @keyframes call { 50% { background: #6a4410; } }
</style>
