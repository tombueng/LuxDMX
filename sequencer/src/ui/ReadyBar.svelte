<script lang="ts">
  // On Live, while the lights get nothing from here (Blind, or no box connected): said at the top
  // of the page with the one button that fixes what's missing. The volunteer who comes once a month
  // opened the show Blind with the box off, pressed a look, saw the 3D church light up and believed
  // it. A look pressed meanwhile makes the bar call once more.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';

  const blind = $derived(app.output !== 'live');
  const off = $derived((void app.bridgeRev, app.bridges.filter((b) => b.state !== 'ready' && b.state !== 'reconnecting')));
  const none = $derived((void app.bridgeRev, !app.bridges.length));
  const noBox = $derived((void app.bridgeRev, none || !app.bridges.some((b) => b.state === 'ready')));
  const show = $derived(!app.locked && app.show.fixtures.length > 0 && (blind || noBox));
  const what = $derived(blind && noBox ? 'Blind, and no box connected' : blind ? 'Blind' : none ? 'No LuxDMX box' : `${off.length === 1 ? 'The box isn\'t' : 'The boxes aren\'t'} connected`);
  const label = $derived(blind && noBox ? 'Connect and go on stage' : blind ? 'Go on stage' : 'Connect the box');
  function go() {
    // (the box's little window needs this click: opened here, not after a question)
    if (noBox) { if (none) ui.askBox++; else for (const b of off) b.open(); }
    if (blind) app.setOutput('live');
  }
  // a look started while the bar is up: it calls once more (the first time with a message)
  const running = $derived(Object.entries(app.status).filter(([, s]) => s?.running).map(([id]) => id).join());
  let was: string | null = null, called = $state(0), told = false;
  $effect(() => {
    const r = running, before = was;
    was = r;
    if (before === null || !show || app.timeline.playing) return;      // (what ran as the page opened isn't a press, nor a song or demo playing)
    const added = r.split(',').some((id) => id && !before.split(',').includes(id));
    if (!added) return;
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
  .ready { display: flex; align-items: center; gap: .6rem; padding: .4rem .9rem; background: #3a2a10; border-bottom: 1px solid var(--orange); flex-wrap: wrap; }
  .ready > :global(svg) { color: var(--orange); flex: none; }
  .ready span { flex: 1; min-width: 12rem; }
  .call { animation: call .5s ease-out 2; }
  @keyframes call { 50% { background: #6a4410; } }
</style>
