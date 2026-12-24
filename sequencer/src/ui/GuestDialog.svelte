<script lang="ts">
  // Guest mode, started (R32-4; app/guest.svelte.ts): what a guest at this laptop may do, the house
  // version to come back to (pinned, named; one pinned already is offered again), a PIN. Opened from
  // the padlock on Live, the ⋯ menu and Ctrl+K.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { GUEST_DEFAULT, guestPinOk, type GuestRules } from '../app/guest.svelte';
  import { versionWhen } from '../app/versions.svelte';

  let { onclose }: { onclose: () => void } = $props();
  let rules = $state<GuestRules>({ ...GUEST_DEFAULT });
  const today = new Date().toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  let label = $state(`House ${today}`);
  let pin = $state('');
  let busy = $state(false);
  $effect(() => { void app.versions.refresh(); });
  const pinned = $derived(app.versions.list.find((v) => v.pinned));
  let reuse = $state(true);
  const pinErr = $derived(guestPinOk(pin.trim()));
  async function start(e: Event) {
    e.preventDefault();
    if (pinErr) return;
    busy = true;
    try {
      const use = pinned && reuse ? pinned : undefined;
      if (await app.guest.start(rules, use ? (use.label || label) : label.trim() || `House ${today}`, pin.trim(), use?.id)) onclose();
    } finally { busy = false; }
  }
</script>

<Modal title="Guest mode" {onclose}>
  <form onsubmit={start} class="g">
    <p class="muted">For a guest at this laptop (a band's own lighting person): they play on the house's lights, and <b>End guest mode</b> puts the house show back as it is now, in one step.</p>
    <fieldset>
      <legend>The guest can</legend>
      <label class="ck"><input type="checkbox" checked disabled /> Busk: looks, colours, effects, the Live page</label>
      <label class="ck"><input type="checkbox" bind:checked={rules.record} /> Record their own cues and lists</label>
      <label class="ck"><input type="checkbox" bind:checked={rules.lists} disabled={!rules.record} /> Change and delete the house's lists</label>
      <label class="ck"><input type="checkbox" bind:checked={rules.patch} /> Patch: add or remove lights, addresses, modes</label>
      <label class="ck"><input type="checkbox" bind:checked={rules.boxes} /> The boxes and their outputs (sACN priority, house desk)</label>
      <label class="ck"><input type="checkbox" bind:checked={rules.safety} /> Safety settings: strobe and fog limits, the lock's PIN, the timetable</label>
    </fieldset>
    <fieldset>
      <legend>Come back to</legend>
      {#if pinned}
        <label class="ck"><input type="radio" name="house" checked={reuse} onchange={() => (reuse = true)} /> “{pinned.label || 'House version'}”, pinned {versionWhen(pinned.at)}</label>
        <label class="ck"><input type="radio" name="house" checked={!reuse} onchange={() => (reuse = false)} /> The show as it is now</label>
      {/if}
      {#if !pinned || !reuse}<label class="name">Its name <input type="text" bind:value={label} aria-label="Name of the house version" maxlength="60" /></label>{/if}
      <p class="faint">Kept in Versions, pinned: it never goes for the limits however much the guests change.</p>
    </fieldset>
    <label class="name">PIN to end it <input type="password" inputmode="numeric" autocomplete="off" bind:value={pin} aria-label="PIN to end guest mode" placeholder="none" maxlength="8" /></label>
    {#if pinErr}<p class="err" role="alert">{pinErr}</p>{:else}<p class="faint">3 to 8 digits; empty: anybody can end it. Only its hash is kept.</p>{/if}
    <div class="row"><button type="submit" class="primary" disabled={busy || !!pinErr}><Icon name="lock" />Start guest mode</button><button type="button" class="ghost" onclick={onclose}>Cancel</button></div>
  </form>
</Modal>

<style>
  .g { display: flex; flex-direction: column; gap: .5rem; max-width: 34rem; }
  fieldset { border: 1px solid var(--line); border-radius: var(--radius-s); padding: .4rem .7rem .5rem; margin: 0; display: flex; flex-direction: column; gap: .2rem; }
  legend { font-weight: 650; padding: 0 .3rem; }
  .ck { display: flex; gap: .45rem; align-items: center; }
  .name { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; }
  .name input { width: 14rem; }
  .err { color: var(--pink); margin: 0; }
  p { margin: 0; }
  .row { display: flex; gap: .4rem; }
</style>
