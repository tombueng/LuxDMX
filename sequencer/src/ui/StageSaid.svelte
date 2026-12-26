<script lang="ts">
  // What's on stage, in words (R36-7): always there for a screen reader (the plan and the 3D stage
  // point here), on screen when asked for (the stage's "In words" button, saved per browser). Not a
  // live region: it changes with every fade, so it's read when gone to; W on Live says it once.
  import { app } from '../app.svelte';
  import { stageSaid } from '../model/stageSaid';
  import { ui } from './ui.svelte';
  import { untrack } from 'svelte';
  let { id = 'stage-said' }: { id?: string } = $props();
  const fxOn = $derived(Object.entries(app.fx).filter(([, w]) => w > 0.05).map(([k]) => app.show.effects.find((e) => e.id === k)?.name).filter((n): n is string => !!n));
  // (worked out four times a second, not every frame: it's read, not watched, and on 512 lights it was
  // a good part of the page's work, R39-6)
  let beat = $state(0);
  $effect(() => { const t = setInterval(() => beat++, 250); return () => clearInterval(t); });
  const said = $derived.by(() => { void beat; void app.blackout; void app.rev; return untrack(() => stageSaid(app.show.fixtures, app.show.groups, app.blackout ? app.look : app.drawn, { blackout: app.blackout, effects: fxOn })); });
</script>

<section class="stagesaid" class:sr-only={!ui.stageWords} aria-labelledby="{id}-h">
  <h3 id="{id}-h">What's on stage</h3>
  <p id={id}>{said.head}.</p>
  {#if said.lines.length}<ul>{#each said.lines as l, i (i)}<li>{l}</li>{/each}</ul>{/if}
</section>

<style>
  .stagesaid { font-size: .82rem; color: var(--muted); padding: .35rem .5rem; border-top: 1px solid var(--line); }
  h3 { font-size: .8rem; margin: 0 0 .15rem; color: var(--text); }
  p { margin: 0 0 .15rem; color: var(--text); }
  ul { margin: 0; padding-left: 1.1rem; }
</style>
