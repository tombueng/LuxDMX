<script lang="ts">
  // On Live, while the lights get nothing from here (Blind, or no box connected): said at the top
  // of the page with the one button that fixes what's missing. The volunteer who comes once a month
  // opened the show Blind with the box off, pressed a look, saw the 3D church light up and believed
  // it. A look pressed meanwhile makes the bar call once more.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { readyBar } from './readyBar';
  import { songIndex, songName, songsOf } from '../model/timeline';
  import { missingReason } from '../timeline/missing';
  import { pickMusic } from './findMusic';

  // The song that's up has no music on this device (another laptop, the browser cleared it, a file
  // that turned out to be another recording): said here, where the volunteer is, before Play (R33-2).
  // Other songs of the set without music are named too, so it's found before the show, not on it.
  const P = app.timeline;
  const noMusic = $derived(!app.locked && !!P.missing && !!app.show.timeline?.audio && P.soundHere && !P.silentAllowed);
  const others = $derived(app.locked || !P.soundHere ? [] : P.setMissing);
  const curName = $derived(songName(app.show.timeline, songIndex(app.show)));
  const othersSaid = $derived.by(() => { const all = songsOf(app.show); return others.map((t) => `"${songName(t, all.indexOf(t))}"`).join(', '); });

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

{#if noMusic}
  <div class="ready music" role="alert">
    <Icon name="warn" />
    <span><b>No music for "{curName}" on this device.</b> {missingReason(P.missingWhy, app.show.timeline?.audio?.duration)}</span>
    <button class="primary" onclick={() => pickMusic()}>Find the music…</button>
    <button onclick={() => P.playSilent()}>Play without music</button>
  </div>
{:else if others.length}
  <div class="ready music soft" role="status">
    <Icon name="warn" />
    <span><b>{others.length === 1 ? 'A song of the set has' : `${others.length} songs of the set have`} no music on this device:</b> {othersSaid}. Each one asks when it's up.</span>
  </div>
{/if}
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
  .music.soft { background: none; border-bottom-color: var(--line2); }
  .music.soft > :global(svg) { color: var(--muted); }
  .call { animation: call .5s ease-out 2; }
  @keyframes call { 50% { background: #6a4410; } }
</style>
