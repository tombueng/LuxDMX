<script lang="ts">
  // Connecting the box from inside a dialog: the top bar's boxes are behind it (the channel wizard
  // over the type editor over Your show is ready said "Connect a LuxDMX first (top bar)", two
  // dialogs deep, review 25). A box that's known: its Connect. None yet: its address and Add, which
  // connects at once (the box's little window opens from that click, so the browser lets it).
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { cleanHost } from '../model/host';

  let host = $state('');
  const known = $derived((void app.bridgeRev, app.bridges.filter((b) => b.state !== 'ready')));
  const nameOf = (b: { name?: string; host: string }) => b.name || b.host;
  function add(e: Event) {
    e.preventDefault();
    const h = host.trim();
    const bad = app.addDevice(h);
    if (bad) { ui.toast(bad, 6000); return; }
    host = '';
    app.bridges.find((b) => b.host === cleanHost(h))?.open();
  }
</script>

<div class="boxhere">
  {#if known.length}
    {#each known as b (b.host)}
      <button class="primary" onclick={() => b.open()} disabled={b.state === 'opening' || b.state === 'reconnecting'}><Icon name="link" />
        {b.state === 'reconnecting' ? `${nameOf(b)}: trying again by itself…` : b.state === 'opening' ? `Connecting ${nameOf(b)}…` : `Connect ${nameOf(b)}`}</button>
    {/each}
  {:else}
    <form class="row" onsubmit={add}>
      <label>Your box's address <input type="text" bind:value={host} placeholder="e.g. 192.168.1.50 or dmx-gateway.local" aria-label="LuxDMX address" autocomplete="off" spellcheck="false" autocapitalize="off" autocorrect="off" inputmode="url" /></label>
      <button class="primary" type="submit" disabled={!host.trim()}><Icon name="link" />Add LuxDMX</button>
      <button class="ghost" type="button" onclick={() => ui.basics('box')}>Can't find it?</button>
    </form>
  {/if}
</div>

<style>
  .boxhere { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
  form { gap: .5rem; flex-wrap: wrap; align-items: center; }
  label { display: flex; gap: .4rem; align-items: center; flex-wrap: wrap; }
  input { width: 15rem; max-width: 60vw; }
</style>
