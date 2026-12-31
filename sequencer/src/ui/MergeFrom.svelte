<script lang="ts">
  // Bring in from another show (R43-10, model/bring.ts): a band's lists with their effects, a Live
  // page with its buttons, and the presets and groups they need, into the show that's open (the
  // festival's house show). Their lights are found here by what they are (the same light, the same
  // address and type, then the name in order). What comes and what clashes is listed before anything
  // changes; one Undo takes it all back.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { planMerge, mergeSaid, type MergePlan } from '../model/bring';
  import type { Show } from '../model/types';

  let { onclose }: { onclose: () => void } = $props();
  const others = $derived(app.shows.filter((s) => s.id !== app.showId));
  let from = $state(ui.mergeFrom && app.shows.some((s) => s.id === ui.mergeFrom) ? ui.mergeFrom : '');
  ui.mergeFrom = '';
  let theirs = $state.raw<Show | null>(null);
  let err = $state('');
  let lists = $state<string[]>([]), effects = $state<string[]>([]), pages = $state<string[]>([]);
  $effect(() => { void app.refreshShows(); });
  $effect(() => {
    const id = from;
    theirs = null; err = ''; lists = []; effects = []; pages = [];
    if (!id) return;
    void app.variants.read(id).then((s) => {
      if (from !== id) return;
      if (!s) { err = "That show can't be read from this browser."; return; }
      theirs = s;
    });
  });
  const here = () => JSON.parse(JSON.stringify($state.snapshot(app.show))) as Show;
  const plan = $derived.by((): MergePlan | null => {
    void app.rev;
    if (!theirs || (!lists.length && !effects.length && !pages.length)) return null;
    return planMerge(theirs, here(), { lists, effects, pages });
  });
  const said = $derived(plan ? mergeSaid(plan) : { comes: [], clashes: [] });
  const toggle = (arr: string[], id: string) => (arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  function bring() {
    if (!theirs || !plan) return;
    const r = app.bringIn(theirs, plan);
    const parts = [r.lists ? `${r.lists} list${r.lists === 1 ? '' : 's'}` : '', r.effects ? `${r.effects} effect${r.effects === 1 ? '' : 's'}` : '', r.pages ? `${r.pages} Live page${r.pages === 1 ? '' : 's'}` : ''].filter(Boolean);
    ui.toast(`From "${theirs.meta.name}": ${parts.join(', ') || 'nothing'} brought in${said.clashes.length ? ` (${said.clashes.length} thing${said.clashes.length === 1 ? '' : 's'} to check, as listed)` : ''}${r.made ? `; ${r.made}` : ''}${r.beyond ? `; ${r.beyond} position${r.beyond === 1 ? '' : 's'} past what the head here reaches go as far as it can` : ''}${r.lines.length ? `. On the lights here: ${r.lines.map((l) => l.text).join('; ')}` : ''}. Nothing plays until you start it`, r.lines.length ? 14000 : 9000, { label: 'Undo', run: () => app.undo() });
    onclose();
  }
</script>

<Modal title="Bring in from another show" {onclose} wide>
  <div class="mf">
    <p class="muted">Lists with the effects their cues start, Live pages with what their buttons play, and the presets and groups they need, from another show into “{app.show.meta.name}”. Their lights are found here by what they are: the same light, the same address and type, then by name. What doesn't fit is said below before anything changes. One Undo.</p>
    <label class="from">From <select bind:value={from} aria-label="Bring in from">
      <option value="" disabled>pick a show</option>
      {#each others as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
    </select></label>
    {#if err}<p class="err" role="alert">{err}</p>{/if}
    {#if theirs}
      <div class="cols">
        <fieldset><legend>Lists</legend>
          {#each theirs.cueLists as l (l.id)}<label><input type="checkbox" checked={lists.includes(l.id)} onchange={() => (lists = toggle(lists, l.id))} />{l.name} <span class="faint">{l.cues.length} cue{l.cues.length === 1 ? '' : 's'}</span></label>{:else}<p class="faint">none</p>{/each}
        </fieldset>
        <fieldset><legend>Effects</legend>
          {#each theirs.effects as e (e.id)}<label><input type="checkbox" checked={effects.includes(e.id)} onchange={() => (effects = toggle(effects, e.id))} />{e.name}</label>{:else}<p class="faint">none</p>{/each}
        </fieldset>
        <fieldset><legend>Live pages</legend>
          {#each theirs.pages as p (p.id)}<label><input type="checkbox" checked={pages.includes(p.id)} onchange={() => (pages = toggle(pages, p.id))} />{p.name}</label>{:else}<p class="faint">none of its own</p>{/each}
        </fieldset>
      </div>
      {#if plan}
        <section aria-label="What comes">
          <h3>What comes</h3>
          <ul>{#each said.comes as c (c)}<li>{c}</li>{/each}</ul>
        </section>
        {#if said.clashes.length}
          <section aria-label="What clashes" class="clash">
            <h3><Icon name="warn" size={14} />What clashes</h3>
            <ul>{#each said.clashes as c (c)}<li>{c}</li>{/each}</ul>
          </section>
        {:else}<p class="ok" role="status">Every light and preset fits.</p>{/if}
      {:else}<p class="faint">Tick what to bring in.</p>{/if}
    {/if}
    <div class="row">
      <button class="primary" disabled={!plan} onclick={bring}><Icon name="download" />Bring them in</button>
      <button class="ghost" onclick={onclose}>Cancel</button>
    </div>
  </div>
</Modal>

<style>
  .mf { display: flex; flex-direction: column; gap: .5rem; max-width: 52rem; }
  p { margin: 0; }
  .from { display: flex; gap: .5rem; align-items: center; }
  .cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: .5rem; }
  fieldset { border: 1px solid var(--line); border-radius: var(--radius); padding: .3rem .5rem; max-height: 14rem; overflow: auto; display: flex; flex-direction: column; gap: .15rem; }
  label { display: flex; gap: .35rem; align-items: center; }
  h3 { margin: .2rem 0; font-size: .9rem; display: flex; gap: .3rem; align-items: center; }
  ul { margin: 0; padding-left: 1.2rem; }
  .clash h3 { color: var(--orange); }
  .ok { color: var(--green); }
  .err { color: var(--pink); }
  .row { display: flex; gap: .4rem; }
</style>
