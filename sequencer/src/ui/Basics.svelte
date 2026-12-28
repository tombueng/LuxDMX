<script lang="ts">
  // First steps for somebody new to lighting (R32-10, R32-11): finding the box on the network (where
  // its address is shown, the names it has out of the box, tried one at a time only when asked:
  // nothing scans the network), from box to light (the cable chain, the terminator, addresses and
  // modes), "nothing lights up" (what the app can see, with a fix beside it, then the room's own
  // steps) and the words. Opened from How it works, the menu, Ctrl+K, the box's Add, the connection
  // banner and Check the patch.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { tablist, ui } from './ui.svelte';
  import { AP_ADDRESS, BOX_NAMES, SETUP_WIFI, WORDS, word } from '../content/basics';
  import { darkChecks } from './darkCheck';
  import { cleanHost } from '../model/host';
  import { LinkOutput } from '../output/link';

  let { onclose }: { onclose: () => void } = $props();
  const TABS = [['box', 'Find the box'], ['wiring', 'Box to light'], ['dark', 'Nothing lights up'], ['wrong', 'Does the wrong thing'], ['words', 'Words']] as const;
  // ---- a light does the wrong thing (R37-6): the light picked (or the only one), for its channels
  const picked = $derived(app.selected.length === 1 ? app.show.fixtures.find((x) => x.id === app.selected[0]) : app.show.fixtures.length === 1 ? app.show.fixtures[0] : undefined);
  function channelsOf(id: string) { onclose(); ui.patchTab = 'channels'; ui.patch = id; }

  // ---- find the box
  const linkNodes = $derived((void app.bridgeRev, app.bridges.flatMap((b) => (b instanceof LinkOutput && b.state === 'ready' ? b.nodes : []))));
  const have = (h: string) => app.bridges.find((b) => b.host === cleanHost(h));
  // (one name, one try, from this click: the box's little window opens from it, so the browser lets it)
  function tryName(h: string) {
    const known = have(h);
    if (!known) { const bad = app.addDevice(h); if (bad) { ui.toast(bad, 6000); return; } }
    have(h)?.open();
    ui.toast(`Trying ${h}: the box page opens (a small window, or a tab on a tablet). It says Allow when the box is there; "no answer" on its pill means not under that name.`, 7000);
  }
  const stateOf = (h: string) => { void app.bridgeRev; const b = have(h); return !b ? '' : b.state === 'ready' ? 'found' : b.state === 'opening' || b.state === 'reconnecting' ? 'trying…' : 'no answer'; };

  // ---- nothing lights up
  const checks = $derived((void app.bridgeRev, void app.output, void app.grandMaster, void app.blackout, void app.handedOver, darkChecks(app)));

  // ---- words
  let q = $state(ui.basicsWord);
  const shown = $derived(q.trim() ? WORDS.filter((w) => [w.term, w.short, ...(w.also ?? [])].some((x) => x.toLowerCase().includes(q.trim().toLowerCase()))) : WORDS);
  $effect(() => { if (ui.basicsWord && ui.basicsTab === 'words') { const w = word(ui.basicsWord); if (w) q = w.term; } });
</script>

<Modal title="First steps" {onclose} wide>
  <div class="tabs" role="tablist" aria-label="First steps" use:tablist>
    {#each TABS as [id, label] (id)}
      <button role="tab" aria-selected={ui.basicsTab === id} class:on={ui.basicsTab === id} onclick={() => (ui.basicsTab = id)}>{label}</button>
    {/each}
  </div>

  {#if ui.basicsTab === 'box'}
    <section aria-label="Find the box">
      <p>The app talks to your LuxDMX by its address on the network, what you'd type to open its own web page.</p>
      {#if linkNodes.length}
        <h3>LuxDMX Link sees these on the network</h3>
        <ul class="nodes">
          {#each linkNodes as n (n.ip)}<li><b>{n.long || n.short}</b> <span class="faint">{n.ip}</span>
            {#if !have(n.ip)}<button class="sm" onclick={() => tryName(n.ip)}>Use this one</button>{:else}<span class="faint">{stateOf(n.ip)}</span>{/if}</li>{/each}
        </ul>
      {/if}
      <h3>Try the name it has out of the box</h3>
      <div class="row">
        {#each BOX_NAMES as h (h)}<button onclick={() => tryName(h)}><Icon name="link" />Try {h}</button>{#if stateOf(h)}<span class="faint state">{stateOf(h)}</span>{/if}{/each}
      </div>
      <p class="faint">Windows often can't find <b>.local</b> names: try the one without, or the number. Each try is one box name, nothing here searches your network.</p>
      <h3>Where its address is shown</h3>
      <ol>
        <li><b>On the box's display</b>, if it has one: a number like 192.168.1.50. Type that.</li>
        <li><b>On your router's page</b> (the list of devices on the network): look for <b>dmx-gateway</b>.</li>
        <li><b>A brand new box</b> opens its own Wi-Fi first, <b>{SETUP_WIFI}</b> (no password). Join it with your phone or this laptop, pick your network and type its password. The box joins your network and is <b>dmx-gateway.local</b> from then on. Come back here then.</li>
        <li><b>A box that is its own Wi-Fi</b> (no router at the gig): join the Wi-Fi named after it (<b>dmx-gateway</b>) and type <b>{AP_ADDRESS}</b>.</li>
        <li><b>Its status light</b>: green is on the network, red is no network, orange means the cable is out and it runs on Wi-Fi.</li>
      </ol>
      <h3>Not found? Check these</h3>
      <ul class="checklist">
        <li>This computer is on the <b>same network</b> as the box: not the guest Wi-Fi, no VPN.</li>
        <li>The box's Wi-Fi is <b>2.4 GHz</b> only; with a cable, the light on its network socket blinks.</li>
        <li>The browser may block the box page (a small window, a second tab on a tablet): allow pop-ups for this page.</li>
        <li>The box needs firmware <b>v1.0.293</b> or newer (update it from its own page).</li>
        <li>Power it off and on. Held <b>BOOT</b> while powering on brings the setup Wi-Fi back.</li>
        <li>Another Art-Net or sACN node instead of a LuxDMX: <b>+</b> at the top, <b>Art-Net / sACN from this computer</b> (needs LuxDMX Link).</li>
      </ul>
    </section>

  {:else if ui.basicsTab === 'wiring'}
    <section aria-label="Box to light">
      <svg class="chain" viewBox="0 0 640 120" role="img" aria-label="The box's DMX out to the first light's DMX in, that light's out to the next light's in, a terminator in the last light's out">
        <g class="b"><rect x="8" y="34" width="110" height="52" rx="8" /><text x="63" y="58">LuxDMX</text><text x="63" y="76" class="s">DMX out</text></g>
        {#each [0, 1, 2] as i (i)}
          <g class="l" transform="translate({170 + i * 150} 0)"><rect x="0" y="28" width="96" height="64" rx="10" /><text x="48" y="54">Light {i + 1}</text><text x="48" y="72" class="s">address {1 + i * 7}</text><text x="10" y="106" class="s">in</text><text x="86" y="106" class="s">out</text></g>
        {/each}
        <path d="M118 60 H170 M266 60 H320 M416 60 H470" class="cable" />
        <g class="t"><rect x="572" y="50" width="34" height="20" rx="4" /><text x="589" y="100" class="s">terminator</text></g>
        <path d="M566 60 H572" class="cable" />
      </svg>
      <ol>
        <li><b>Power</b>: each light into the mains, the box on USB or PoE.</li>
        <li><b>One chain</b>: a DMX cable (XLR) from the box's <b>DMX out</b> to the first light's <b>DMX in</b>, then from that light's <b>out</b> to the next light's <b>in</b>, and so on. Up to 32 lights on a chain, no Y-splits.</li>
        <li><b>A terminator</b> in the last light's <b>out</b>: a small plug with a 120 ohm resistor. Short chains often work without one; flicker on a long run is the first thing it fixes.</li>
        <li><b>On each light</b>, set its <b>address</b> and its <b>mode</b> (how many channels) to what the patch says. <b>Print</b> on Your show is ready, or the menu's <i>Print the patch</i>, has them on paper with the little switches.</li>
        <li><b>In the app</b>: connect the box (top right), then <b>Go on stage</b>. <b>Check them one by one</b> lights each in turn, so a light at the wrong address shows at once.</li>
      </ol>
      <p class="faint">Three lights of 7 channels: addresses 1, 8 and 15. Two lights at the same address do the same thing, which is fine for a pair.</p>
      <h3 id="basics-desk">Someone's DMX desk on the same line</h3>
      <p>One controller per DMX line. A desk and the box plugged into the same chain (a Y-cable, or the desk into a light's out) both talk at once: the lights flicker and jump between the two. The box can't hear the desk, so the app can't see it either.</p>
      <ul>
        <li><b>To try a light on the desk</b> ("does it work at all?"): take the box's cable out of the first light and plug the desk in instead. Or <b>Hand over</b> (the box goes quiet), then swap the cable. Back to the app: cable back in, connect, Go on stage.</li>
        <li><b>Both at the same time</b> needs a DMX merger or a splitter/merger box between them, not a Y-cable.</li>
        <li><b>A desk with 16-channel fixture buttons</b> (12 lights of 16 channels, the small Ibiza and Showtec ones): patch the lights at 1, 17, 33... (select them, <i>Patch the N selected…</i>, start 1, <i>Gap between them</i> 16 minus the light's channels: 7 for a 9-channel head) so desk button N is light N.</li>
      </ul>
      <div class="row"><button onclick={() => { ui.modal = 'patchCheck'; }} disabled={!app.show.fixtures.length}><Icon name="sun" />Check them one by one</button></div>
    </section>

  {:else if ui.basicsTab === 'dark'}
    <section aria-label="Nothing lights up">
      <h3>What the app can see</h3>
      <ul class="checks">
        {#each checks as c (c.id)}
          <li class:bad={!c.ok}><span class="mark" aria-hidden="true">{c.ok ? '✓' : '✗'}</span><span class="sr-only">{c.ok ? 'OK:' : 'Not OK:'}</span><span class="txt">{c.text}</span>{#if c.fix}<button class="sm" onclick={() => c.fix?.run()}>{c.fix.label}</button>{/if}</li>
        {/each}
      </ul>
      <h3>What only the room can tell</h3>
      <ol>
        <li><b>Address and mode</b> on each light as the patch says. In the wrong mode a light stays dark or shows the wrong colour. <button class="sm ghost" onclick={() => (ui.modal = 'patchCheck')} disabled={!app.show.fixtures.length}>Check them one by one</button></li>
        <li><b>The light listens to DMX</b>: many have their own programs (auto, sound, master/slave). Its menu has a DMX mode, often shown as <b>d001</b> or <b>A001</b>.</li>
        <li><b>The cable goes out to in</b>: from the box's DMX out to the light's DMX in. Many lights show a dot or blink when they get DMX.</li>
        <li><b>A terminator</b> in the last light, and no microphone cable on a long run.</li>
        <li><b>The box's output</b> plays the universe the lights are on (the box's own settings page).</li>
      </ol>
      <div class="row"><button class="ghost" onclick={() => (ui.basicsTab = 'wiring')}>Box to light, step by step</button><button class="ghost" onclick={() => (ui.basicsTab = 'box')}>Find the box</button><button class="ghost" onclick={() => (ui.basicsTab = 'wrong')}>It lights, but does the wrong thing</button></div>
    </section>

  {:else if ui.basicsTab === 'wrong'}
    <section aria-label="A light does the wrong thing">
      <p>The light reacts, but not the way it should: it moves when you touch the colour, spins, flashes, shows the wrong colour or a pattern nobody asked for. That's almost never the light being broken.</p>
      <h3>The three usual reasons</h3>
      <ol>
        <li><b>Another mode.</b> Most lights have several (3, 7, 12 channels...), and in each the channels mean different things. The light's own menu and the show have to say the same one: the patch says how many channels the show expects, the light's display often shows it as <b>7CH</b> or <b>d007</b>.</li>
        <li><b>The channel list doesn't match the light.</b> What the show thinks each channel does comes from a library or a manual, and it can be wrong for yours (another version of the same model). <b>Check the patch</b> walks each part of every light: the colours, a moving head's colour wheel, gobo, pan and tilt. <i>No, that's not what it did</i> leads straight to that channel, to set what it really does. The library's type stays as it is, your lights get a copy.</li>
        <li><b>The manual's table is one off.</b> Some count channels from 0, or leave one out. If everything happens one channel early or late (the colour moves the head, the dimmer changes the colour), that's it: in the channel list, every channel one along.</li>
      </ol>
      <div class="row">
        <button onclick={() => { ui.modal = 'patchCheck'; }} disabled={!app.show.fixtures.length}><Icon name="sun" />Check the patch, part by part</button>
        {#if picked}<button class="ghost" onclick={() => channelsOf(picked.id)}>The channels of {picked.name}…</button>{:else if app.show.fixtures.length}<span class="faint">Pick the light on the stage to open its channels from here.</span>{/if}
      </div>
      <p class="faint">Its channels (the light's patch, the Channels tab) have a slider for each one that sends to the real light: hold the manual next to it and go through them one by one.</p>
    </section>

  {:else}
    <section aria-label="Words">
      <input type="search" bind:value={q} placeholder="Find a word" aria-label="Find a word" />
      <dl class="words">
        {#each shown as w (w.term)}<dt>{w.term}</dt><dd>{w.short}{#if w.more} {w.more}{/if}</dd>{/each}
      </dl>
      {#if !shown.length}<p class="faint">No word like that here. How it works (the menu) has the ideas, the ? next to each panel says more.</p>{/if}
    </section>
  {/if}
</Modal>

<style>
  .tabs { display: flex; gap: .3rem; flex-wrap: wrap; margin-bottom: .6rem; }
  section { max-width: 46rem; }
  h3 { font-size: .92rem; margin: .8rem 0 .3rem; }
  p, li, dd { line-height: 1.45; }
  ol, ul { margin: .2rem 0 .4rem; padding-left: 1.3rem; }
  li { margin: .2rem 0; }
  .nodes li { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; }
  .state { align-self: center; }
  .sm { padding: .1rem .5rem; font-size: .82rem; }
  .checks { list-style: none; padding: 0; }
  .checks li { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; padding: .25rem .4rem; border-radius: var(--radius-s); }
  .checks .mark { width: 1.2rem; text-align: center; color: var(--green); font-weight: 800; }
  .checks .bad { background: #f33abc12; }
  .checks .bad .mark { color: var(--pink); }
  .checks .txt { flex: 1; min-width: 14rem; }
  .words { display: grid; grid-template-columns: max-content 1fr; gap: .35rem 1rem; margin: .6rem 0 0; }
  .words dt { font-weight: 650; }
  .words dd { margin: 0; color: var(--muted); }
  input[type=search] { width: 100%; max-width: 22rem; }
  .chain { width: 100%; max-width: 640px; display: block; margin: .2rem 0 .6rem; }
  .chain rect { fill: var(--panel2); stroke: var(--line2); stroke-width: 1.5; }
  .chain .b rect { stroke: var(--orange); }
  .chain .t rect { fill: var(--orange); stroke: none; }
  .chain text { fill: var(--text); font-size: 14px; text-anchor: middle; }
  .chain text.s { fill: var(--muted); font-size: 11px; }
  .chain .cable { stroke: var(--cyan); stroke-width: 3; fill: none; }
  @media (max-width: 560px) { .words { grid-template-columns: 1fr; } .words dd { margin-bottom: .4rem; } }
</style>
