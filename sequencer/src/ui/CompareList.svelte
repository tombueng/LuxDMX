<script lang="ts">
  // "What changed": a comparison (model/compare.ts) as a list to read, grouped (cues first), each
  // cue that's in the show now a button that shows it in the cue list (picked, not played).
  import type { Change, Comparison } from '../model/compare';
  import { comparisonSaid } from '../model/compare';
  import { tick } from 'svelte';
  import { app } from '../app.svelte';
  import { revealIn } from './reveal';

  let { comparison, since, onjump }: { comparison: Comparison; since: string; onjump?: () => void } = $props();
  const AREAS: [Change['area'], string][] = [['cue', 'Cues'], ['list', 'Cue lists'], ['preset', 'Presets'], ['light', 'The patch'], ['group', 'Groups'], ['other', 'The rest']];
  const WHAT = { added: 'new', removed: 'gone', changed: 'changed' } as const;
  const groups = $derived(AREAS.map(([a, h]) => [h, comparison.changes.filter((c) => c.area === a)] as const).filter(([, l]) => l.length));
  const here = (c: Change) => !!c.list && !!c.cue && app.show.cueLists.some((l) => l.id === c.list && l.cues.some((x) => x.id === c.cue));
  // (the cue picked in its list on Program, the card brought into view: nothing goes on stage)
  async function show(c: Change) {
    if (!here(c)) return;
    if (app.view !== 'program' && app.view !== 'console') app.view = 'program';
    app.currentList = c.list!;
    app.selectCue(c.cue!, 'only');
    onjump?.();
    await tick();
    const el = document.getElementById(`cueopt-${c.cue}`);
    revealIn(el?.closest<HTMLElement>('.cards'), el);
  }
</script>

<section class="compare" aria-label="What changed since {since}">
  <p class="sum"><b>{comparisonSaid(comparison)}</b> since {since}.</p>
  {#each groups as [h, list] (h)}
    <h3>{h} <span class="faint">({list.length})</span></h3>
    <ul>
      {#each list as c, i (i)}
        <li class={c.what}>
          <span class="tag">{WHAT[c.what]}</span>
          {#if here(c)}<button class="link" onclick={() => show(c)} title="Show it in the cue list (picked, not played)">{c.title}</button>{:else}<span class="t">{c.title}</span>{/if}
          {#if c.details.length}<ul class="d">{#each c.details as d, j (j)}<li>{d}</li>{/each}</ul>{/if}
        </li>
      {/each}
    </ul>
  {/each}
</section>

<style>
  .compare { border: 1px solid var(--line); border-radius: var(--radius); padding: .5rem .7rem; background: var(--bg2); margin: .5rem 0; max-height: 50vh; overflow: auto; }
  .sum { margin: 0 0 .3rem; }
  h3 { margin: .6rem 0 .2rem; font-size: .92rem; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { margin: .2rem 0; }
  .d { margin: .1rem 0 .3rem 3.4rem; color: var(--muted); font-size: .86rem; }
  .d li { margin: .05rem 0; }
  .tag { display: inline-block; min-width: 3.2rem; font-size: .72rem; text-transform: uppercase; letter-spacing: .03em; color: var(--muted); }
  .added .tag { color: var(--green, #45d85c); }
  .removed .tag { color: var(--red, #ff6b6b); }
  .changed .tag { color: var(--orange, #ffb02e); }
  .link { background: none; border: 0; padding: 0; color: inherit; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; font: inherit; text-align: left; }
  .t { font-weight: 500; }
  @media (forced-colors: active) { .tag { color: CanvasText; } }
</style>
