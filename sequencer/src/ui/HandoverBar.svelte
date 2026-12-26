<script lang="ts">
  // What changed since the normal version (R38-8, app/rota.svelte.ts): "14 changes since "Normal
  // Sunday" (Sun 21 Dec, by Anna)", with What changed and Back to it. `where`: the bar at the top of
  // the page (with Got it, for this session), or a line in Shows or Versions. Not for the Sunday
  // volunteer on play only: it's for the person in charge.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { versionWhen } from '../app/versions.svelte';
  import { namesSaid } from '../app/rota.svelte';

  let { where = 'bar', onwhat }: { where?: 'bar' | 'shows' | 'versions'; onwhat?: (id: string, at: string) => void } = $props();
  const s = $derived(app.rota.since);
  const shown = $derived(!!s && s.count > 0 && !app.locked && !app.playOnly && (where !== 'bar' || app.rota.hidden !== s.id));
  const changes = $derived(s ? `${s.count} change${s.count === 1 ? '' : 's'}` : '');
  const when = $derived(s ? `${versionWhen(s.at)}${s.names.length ? `, by ${namesSaid(s.names)}` : ''}` : '');
  function what() {
    if (!s) return;
    if (onwhat) { onwhat(s.id, s.at); return; }
    ui.versionOpen = s.id; ui.modal = 'versions';
  }
  async function back() {
    if (!s) return;
    if (!await ui.confirm(`Back to “${s.label}”?`, `The show goes back to how it was ${versionWhen(s.at)}. The show as it is now is kept as a version first, and Undo takes this back. The boxes stay as they are.`, `Back to ${s.label}`, false)) return;
    await app.restoreVersion(s.id);
  }
</script>

{#if shown && s}
  <div class="handover {where}" role="status" aria-label="Changes since {s.label}">
    {#if where === 'bar'}<Icon name="clock" />{/if}
    <span><b>{changes} since “{s.label}”</b> ({when}).{#if where === 'bar' && app.rota.name}{' '}<span class="faint">On today: {app.rota.name}.</span>{/if}</span>
    <button class="sm" onclick={what}>What changed</button>
    {#if !app.guest.on}<button class="sm" onclick={back} title="The show as it was then; the show as it is now is kept as a version first (one Undo)">Back to {s.label}</button>{/if}
    {#if where === 'bar'}<button class="sm ghost" onclick={() => { if (s) app.rota.hidden = s.id; }} title="Put this away until the next session">Got it</button>{/if}
  </div>
{/if}

<style>
  .handover { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; font-size: .9rem; }
  .handover.bar { padding: .35rem .9rem; background: var(--info-bg); border-bottom: 1px solid var(--cyan); }
  .handover.bar > :global(svg) { color: var(--cyan); flex: none; }
  .handover > span { flex: 1; min-width: 14rem; }
  .handover.shows, .handover.versions { border: 1px solid var(--cyan); border-radius: var(--radius); padding: .4rem .6rem; margin: .4rem 0; }
</style>
