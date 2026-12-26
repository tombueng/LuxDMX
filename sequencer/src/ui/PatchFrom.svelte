<script lang="ts">
  // Bring the patch over (R38-10, model/variant.ts): the open show (the Christmas copy) takes another
  // show's patch (Sunday service, where last week's address fix went). What would change is listed
  // first, in the words of What changed; one Undo takes it back. Cues, looks and pages stay.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { patchPlan, planSaid, type PatchPlan } from '../model/variant';
  import type { Change } from '../model/compare';
  import type { Show } from '../model/types';
  import { versionWhen } from '../app/versions.svelte';

  let { onclose }: { onclose: () => void } = $props();
  const others = $derived(app.shows.filter((s) => s.id !== app.showId && s.fixtures > 0));
  let from = $state(ui.patchFrom && app.shows.some((s) => s.id === ui.patchFrom) ? ui.patchFrom : app.variants.mainId() || '');
  ui.patchFrom = '';
  const b = app.show.meta.basedOn;
  let main = $state.raw<Show | null>(null);
  let plan = $state.raw<PatchPlan | null>(null);
  let said = $state.raw<Change[]>([]);
  let err = $state('');
  const WHAT = { added: 'new', removed: 'gone', changed: 'changed' } as const;
  const here = () => JSON.parse(JSON.stringify($state.snapshot(app.show))) as Show;
  $effect(() => { void app.refreshShows(); });
  $effect(() => {
    const id = from;
    main = null; plan = null; said = []; err = '';
    if (!id) return;
    void app.variants.read(id).then((m) => {
      if (from !== id) return;
      if (!m) { err = "That show can't be read from this browser."; return; }
      const h = here();
      // (the lights it had when they were last alike count only for the show this one is a copy of)
      const known = b && (m.meta.id === b.id || (!m.meta.id && m.meta.name === b.name)) ? b.lights : undefined;
      main = m; plan = patchPlan(h, m, known); said = planSaid(h, m, plan);
    });
  });
  function bring() {
    if (!main || !plan) return;
    const r = app.bringPatch(main, plan);
    const parts = [r.changed ? `${r.changed} light${r.changed === 1 ? '' : 's'} set up as there` : '', r.added ? `${r.added} new (dark in the looks)` : '', r.removed ? `${r.removed} gone` : '', r.groups ? `${r.groups} group${r.groups === 1 ? '' : 's'}` : ''].filter(Boolean);
    ui.toast(`The patch of "${main.meta.name}" is here now: ${parts.join(', ') || 'nothing changed'}. The cues stay as they were`, 8000, { label: 'Undo', run: () => app.undo() });
    onclose();
  }
</script>

<Modal title="Bring the patch over" {onclose} wide>
  <div class="pf">
    <p class="muted">For a copy of another show (the Christmas service from the Sunday one): it takes that show's patch, so a fixed address or a new light there reaches this one too. Its lights as they're set up there (address, mode, type, name, place), the lights it has that this one hasn't, and its groups. The cues, looks and pages of “{app.show.meta.name}” stay as they are; new lights come in dark. One Undo.</p>
    {#if b}<p class="based">“{app.show.meta.name}” is a copy of “{b.name}” (alike {versionWhen(b.at)}).{#if !app.variants.mainId()} That show isn't in this browser: pick another one below.{/if}</p>{/if}
    <label class="from">From <select bind:value={from} aria-label="Bring the patch over from">
      <option value="" disabled>pick a show</option>
      {#each others as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
    </select></label>
    {#if err}<p class="err" role="alert">{err}</p>{/if}
    {#if main && plan}
      {#if !said.length}
        <p class="same" role="status">The patch here is the same as in “{main.meta.name}”: nothing to bring over.</p>
      {:else}
        <ul class="list" aria-label="What would change">
          {#each said as c, i (i)}
            <li class={c.what}><span class="tag">{WHAT[c.what]}</span> <b>{c.title}</b>{#if c.details.length} <span class="faint">{c.details.join('; ')}</span>{/if}</li>
          {/each}
        </ul>
        {#if !b?.lights || (b && main.meta.id !== b.id)}<p class="faint">Lights that “{main.meta.name}” has and this show hasn't come in. A light this show left out on purpose shows up here too: Undo, then delete it again, or leave it.</p>{/if}
      {/if}
    {/if}
    <div class="row">
      <button class="primary" disabled={!main || !said.length} onclick={bring}><Icon name="link" />Bring {said.length ? `${said.length} change${said.length === 1 ? '' : 's'}` : 'it'} over</button>
      <button class="ghost" onclick={onclose}>Cancel</button>
    </div>
  </div>
</Modal>

<style>
  .pf { display: flex; flex-direction: column; gap: .5rem; max-width: 46rem; }
  p { margin: 0; }
  .from { display: flex; gap: .5rem; align-items: center; }
  .list { list-style: none; margin: 0; padding: 0; max-height: 50vh; overflow: auto; }
  .list li { border-top: 1px solid var(--line); padding: .3rem 0; }
  .tag { display: inline-block; min-width: 4.2em; font-size: .78rem; text-transform: uppercase; color: var(--muted); }
  .added .tag { color: var(--green); } .removed .tag { color: var(--pink); } .changed .tag { color: var(--orange); }
  .err { color: var(--pink); }
  .row { display: flex; gap: .4rem; }
</style>
