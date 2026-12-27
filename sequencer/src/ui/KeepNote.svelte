<script lang="ts">
  // The browser may clear the shows one day (it said no to keeping them for good: Safari clears a
  // site after seven days without a visit, Chrome when the disk runs short). The Shows dialog said
  // so, and nobody on a tablet opens it before the school play (review 25). Said where it's seen
  // (Your show is ready, Live), with the backup right there: the first time, and again whenever a
  // show has gone two weeks with changes in no file (the backup nudge, R38-7: said once per browser
  // was once for all five volunteers sharing the booth laptop). "Got it" puts it off for a week, a
  // backup ends it until the next time. On an iPad or iPhone: the Home Screen is what makes Safari keep it.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { KEEP_NOTE_SEEN } from '../store/kept';
  import { atRisk, nudgeOff, putOff } from './backupNudge';
  import { HOME_SCREEN_STEPS, safariClears } from '../store/keepStorage';
  import { appleTouch } from '../app/platform';

  let seen = $state(KEEP_NOTE_SEEN.get());
  let off = $state(nudgeOff());
  const apple = safariClears(), touch = appleTouch();
  const due = $derived(!seen || (!off && atRisk(app.shows, app.fileSaved).length > 0));
  const show = $derived(due && app.storageKept === false && !app.locked && !app.guest.on && app.show.fixtures.length > 0);
  function done() { seen = true; KEEP_NOTE_SEEN.set(true); putOff(); off = true; }
  async function copy() { await app.backupAll(); done(); }
</script>

{#if show}
  <div class="keep" role="note">
    <Icon name="save" />
    <span>Your show is saved in this browser.
      {#if apple && touch}Safari clears it after a week without a visit, unless this page is on the Home Screen. <span class="steps">{HOME_SCREEN_STEPS}</span> Keep the backup file too.
      {:else if apple}Safari clears it after a week without a visit, unless this page is in the Dock (File, Add to Dock). Keep a backup file too.
      {:else}The browser may still clear it one day (when the disk runs short, say): keep a backup file.{/if}</span>
    <button onclick={copy}><Icon name="download" />Back up all shows</button>
    <button class="ghost" onclick={done}>Got it</button>
  </div>
{/if}

<style>
  .keep { display: flex; align-items: center; gap: .6rem; padding: .45rem .8rem; border: 1px solid var(--line2); border-radius: var(--radius); background: var(--panel2); flex-wrap: wrap; font-size: .9rem; }
  .keep > :global(svg) { color: var(--muted); }
  .keep > span { flex: 1; min-width: 14rem; }
  .steps { display: block; margin-top: .2rem; color: var(--muted); }
  @media (pointer: coarse) { .keep button { min-height: 44px; } }
</style>
