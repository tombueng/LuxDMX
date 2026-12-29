<script lang="ts">
  // A box that couldn't connect (no answer, its window blocked, Deny pressed, an address the browser
  // can't open): what happened and the next step, in words on the screen. It was a small "!" on the
  // top bar's 18 px icon, the advice only in a hover tooltip a touch screen never shows (R37-4).
  // A card per box under the top bar, big enough for a finger; × puts it away until that box's
  // state changes. (A box that was connected and dropped has the red bar instead: ConnectionBanner.)
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { LINK } from '../output/link';
  import { boxPageIsTab, how } from '../app/platform';
  const tabs = boxPageIsTab();

  const TROUBLE = ['silent', 'blocked', 'denied', 'badaddress'];
  // host -> the state it was put away in
  let away = $state<Record<string, string>>({});
  const cards = $derived((void app.bridgeRev, app.bridges.filter((b) => b.host !== LINK && TROUBLE.includes(b.state) && away[b.host] !== b.state && !app.alarmed(b))
    .map((b) => ({ b, state: b.state, name: b.name || b.host }))));
  // (a box that's fine again forgets it was put away: the next trouble is said again)
  $effect(() => { void app.bridgeRev; untrack(() => { for (const h of Object.keys(away)) { const b = app.bridges.find((x) => x.host === h); if (!b || b.state === 'ready') delete away[h]; } }); });
  const head = (state: string, name: string, host: string) => state === 'silent' ? `No answer from ${name}`
    : state === 'blocked' ? `The browser stopped ${name}'s box page from opening`
    : state === 'denied' ? `${name} wasn't allowed to connect`
    : `${host} can't be opened as it's written`;
</script>

{#if cards.length}
  <div class="trouble">
    {#each cards as { b, state, name } (b.host)}
      <section class="card" role="alert" aria-label="Can't connect to {name}" data-box-trouble={b.host}>
        <h3><Icon name="warn" size={16} />{head(state, name, b.host)}</h3>
        {#if state === 'silent'}
          <ol>
            <li>This {tabs ? 'tablet' : 'computer'} has to be on the same network as the box: the same Wi-Fi{tabs ? '' : ', or a cable to the same router'}.</li>
            <li>Check the address: the number on the box's display, or <b>dmx-gateway.local</b>. <a href={b.origin} target="_blank" rel="noopener">Open its page</a>: the box's own page should come up.</li>
            <li>A box page that opened with an error in it (<i>This site can't be reached</i>, {tabs ? 'a tab' : 'a small window'}) can be closed.</li>
            <li>Its page comes up but this doesn't connect: the box's firmware may be too old. Update it from its page.</li>
          </ol>
        {:else if state === 'blocked'}
          <ol>
            <li>{how('popups')}</li>
            <li>Then <b>Try again</b>: the box page opens {tabs ? 'in a second tab' : 'in a small window'} and asks once.</li>
          </ol>
        {:else if state === 'denied'}
          <ol><li><b>Try again</b> and choose <b>Allow</b> on the box page{tabs ? ' (it opens in a second tab: come back here after)' : ''}.</li></ol>
        {:else}
          <ol><li>Write it without leading zeros, like 192.168.1.50 (not 192.168.001.050): remove this one (× on its pill) and add it again.</li></ol>
        {/if}
        <div class="row">
          {#if state !== 'badaddress'}<button class="primary" onclick={() => b.open()}>Try again</button>{/if}
          {#if !app.locked && (state === 'silent' || state === 'badaddress')}<button class="ghost" onclick={() => ui.basics('box')}>Can't find your box?</button>{/if}
          <button class="ghost x" onclick={() => (away[b.host] = state)} aria-label="Put away the note about {name}" title="Put away (it comes back if the box has trouble again)"><Icon name="close" size={14} /></button>
        </div>
      </section>
    {/each}
  </div>
{/if}

<style>
  /* under the top bar on the right, where the boxes are; under their own list and dialogs */
  .trouble { position: fixed; top: calc(3.3rem + var(--sat)); right: calc(.5rem + var(--sar)); z-index: 55; width: min(390px, calc(100vw - 1rem - var(--sal) - var(--sar))); display: flex; flex-direction: column; gap: .5rem; max-height: calc(var(--screen-h) - 5rem - var(--sat)); overflow: auto; }
  .card { background: var(--panel2); border: 1px solid color-mix(in srgb, var(--pink) 60%, var(--line2)); border-radius: var(--radius); box-shadow: var(--shadow); padding: .6rem .75rem; font-size: .88rem; }
  h3 { display: flex; align-items: center; gap: .4rem; margin: 0 0 .35rem; font-size: .95rem; text-transform: none; letter-spacing: 0; color: var(--text); }
  h3 :global(svg) { color: var(--pink); flex: none; }
  ol { margin: 0 0 .5rem; padding-left: 1.2rem; line-height: 1.45; color: var(--text); }
  li + li { margin-top: .2rem; }
  a { color: var(--blue-ink, #8ab8ff); }
  .row { display: flex; gap: .4rem; align-items: center; flex-wrap: wrap; }
  .row .x { margin-left: auto; }
  @media (pointer: coarse) { .row button { min-height: 44px; min-width: 44px; } }
  @media (max-width: 760px) { .trouble { left: .5rem; right: .5rem; width: auto; top: 3.2rem; } }
</style>
