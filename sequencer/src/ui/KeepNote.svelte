<script lang="ts">
  // The browser may clear the shows one day (it said no to keeping them for good: Safari clears a
  // site after seven days without a visit, Chrome when the disk runs short). The Shows dialog said
  // so, and nobody on a tablet opens it before the school play (review 25). Said once, where it's
  // seen (Your show is ready, Live), with the copy right there; "Got it" or a copy saved and it
  // isn't said again. On an iPad or iPhone: the Home Screen is what makes Safari keep it.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { KEEP_NOTE_SEEN } from '../store/kept';

  let seen = $state(KEEP_NOTE_SEEN.get());
  const apple = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1));
  const installed = typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches;
  const show = $derived(!seen && app.storageKept === false && !app.locked && app.show.fixtures.length > 0);
  function done() { seen = true; KEEP_NOTE_SEEN.set(true); }
  function copy() { app.exportShow(); done(); }
</script>

{#if show}
  <div class="keep" role="note">
    <Icon name="save" />
    <span>Your show is saved in this browser.
      {#if apple && !installed}Safari clears it after a week without a visit, unless this page is on the Home Screen (Share, then Add to Home Screen). Keep a copy as a file too.
      {:else}The browser may still clear it one day (when the disk runs short, say): keep a copy as a file.{/if}</span>
    <button onclick={copy}><Icon name="download" />Save a copy</button>
    <button class="ghost" onclick={done}>Got it</button>
  </div>
{/if}

<style>
  .keep { display: flex; align-items: center; gap: .6rem; padding: .45rem .8rem; border: 1px solid var(--line2); border-radius: var(--radius); background: var(--panel2); flex-wrap: wrap; font-size: .9rem; }
  .keep > :global(svg) { color: var(--muted); }
  .keep span { flex: 1; min-width: 14rem; }
  @media (pointer: coarse) { .keep button { min-height: 44px; } }
</style>
