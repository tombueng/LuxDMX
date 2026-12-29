<script lang="ts">
  // The track sheet (R51-7): a few lights across the whole cue list. A row per cue, a column per
  // light: its level there, bold where the cue sets it, grey where it only tracks through from an
  // earlier cue, ▲ / ▼ where it goes up or down. Opened from the cue deck (its menu, the ⋯ of a
  // card) and the Console's cue sheet, with the selected lights (or the ones the list sets most).
  import Modal from './Modal.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { cueNumber } from '../model/cuenum';
  import { isPlay } from '../model/library';
  import { pct, trackFrom, trackSheet } from '../model/trackSheet';
  import { untrack } from 'svelte';

  let { onclose }: { onclose: () => void } = $props();
  const MAX = 12;
  let listId = $state(untrack(() => (ui.trackList && app.show.cueLists.some((l) => l.id === ui.trackList) ? ui.trackList : app.list?.id ?? app.liveList?.id ?? app.show.cueLists[0]?.id ?? '')));
  const list = $derived(app.show.cueLists.find((l) => l.id === listId));
  // the lights: the selection, else the ones this list sets most
  function most(): string[] {
    const l = app.show.cueLists.find((x) => x.id === listId), n = new Map<string, number>();
    for (const c of l?.cues ?? []) for (const id of Object.keys(c.values)) n.set(id, (n.get(id) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id]) => id);
  }
  const fixtureIds = $derived(new Set(app.show.fixtures.map((f) => f.id)));
  let ids = $state<string[]>(untrack(() => { const s = app.selected.filter((id) => app.show.fixtures.some((f) => f.id === id)).slice(0, MAX); return s.length ? s : most(); }));
  const shown = $derived(ids.filter((id) => fixtureIds.has(id)));
  const nameOf = (id: string) => app.show.fixtures.find((f) => f.id === id)?.name ?? id;
  const numOf = (id: string) => app.show.fixtures.findIndex((f) => f.id === id) + 1;
  const sheet = $derived(list ? trackSheet(list, app.cueLooksOf.get(list.id) ?? [], shown) : []);
  const st = $derived(list ? app.status[list.id] : undefined);
  const on = $derived(st?.running && !st.releasing ? st.at : -1);
  // (where each light's level comes from at the cue on stage, or at the first cue)
  const at = $derived(on >= 0 ? on : 0);
  const others = $derived(app.show.fixtures.filter((f) => !shown.includes(f.id)));
  function add(e: Event) {
    const v = (e.target as HTMLSelectElement).value;
    (e.target as HTMLSelectElement).value = '';
    if (v && !ids.includes(v) && ids.length < MAX) ids = [...ids.filter((x) => fixtureIds.has(x)), v];
  }
  const useSel = () => { const s = app.selected.filter((id) => fixtureIds.has(id)).slice(0, MAX); if (s.length) ids = s; else ui.toast('Select lights on the stage or in the list first', 3000); };
  const said = (c: { level: number | null; own: boolean; move: string }) => c.level === null ? 'not set yet' : `${pct(c.level)} %${c.own ? ', set here' : ', tracks'}${c.move === 'up' ? ', up' : c.move === 'down' ? ', down' : ''}`;
</script>

<Modal title="Track sheet" {onclose} wide>
  <div class="ts">
    <div class="bar">
      {#if app.show.cueLists.length > 1}
        <select bind:value={listId} aria-label="Cue list">{#each app.show.cueLists as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</select>
      {:else if list}<b>{list.name}</b>{/if}
      {#if list}<span class="faint">{isPlay(list) ? 'a play: a cue keeps what the cues before set' : 'looks: each cue only what it sets'}</span>{/if}
      <span class="grow"></span>
      <button class="sm ghost" onclick={useSel} title="The lights selected on the stage or in the list">Use the selection</button>
      {#if others.length && shown.length < MAX}
        <select onchange={add} aria-label="Add a light"><option value="">Add a light…</option>{#each others as f (f.id)}<option value={f.id}>{numOf(f.id)} {f.name}</option>{/each}</select>
      {/if}
    </div>
    <p class="legend faint"><b class="own">60</b> set by the cue · <span class="trk">60</span> tracks through · <span class="up">▲</span> up · <span class="down">▼</span> down · blank: not set yet</p>
    {#if !list || !list.cues.length}
      <p class="faint">No cues in this list yet.</p>
    {:else if !shown.length}
      <p class="faint">Pick a light (Add a light, or select some and Use the selection).</p>
    {:else}
      <!-- where each light is at the cue on stage: from which cue, and where it changes next -->
      <ul class="from" aria-label="Where the levels come from">
        {#each sheet as t (t.id)}
          {@const f = trackFrom(t, at)}
          {@const c = t.cells[at]}
          <li data-light={nameOf(t.id)}><b>{nameOf(t.id)}</b> {c?.level === null || !c ? 'not set yet' : `${pct(c.level)} %`}{on >= 0 ? ' now' : ' at the first cue'}{f.from >= 0 ? `, from cue ${cueNumber(list, f.from)}` : ''}{f.next >= 0 ? `, changes next at cue ${cueNumber(list, f.next)}` : ', no change after this'}
            <button class="ghost sm" onclick={() => (ids = ids.filter((x) => x !== t.id))} aria-label="Take {nameOf(t.id)} off the sheet">✕</button></li>
        {/each}
      </ul>
      <div class="scroll"><table>
        <thead><tr><th>Cue</th><th>Name</th>{#each shown as id (id)}<th class="lt" title={nameOf(id)}>{numOf(id)} {nameOf(id)}</th>{/each}</tr></thead>
        <tbody>
          {#each list.cues as q, i (q.id)}
            <tr class:live={i === on} data-cue={cueNumber(list, i)}>
              <td class="n">{cueNumber(list, i)}</td><td class="nm">{q.name}</td>
              {#each sheet as t (t.id)}
                {@const c = t.cells[i]}
                <td class="v" class:own={c.own} class:trk={!c.own && c.level !== null} aria-label="{nameOf(t.id)}: {said(c)}">{pct(c.level)}{#if c.move === 'up'}<span class="up" aria-hidden="true">▲</span>{:else if c.move === 'down'}<span class="down" aria-hidden="true">▼</span>{/if}</td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table></div>
    {/if}
  </div>
</Modal>

<style>
  .ts { display: flex; flex-direction: column; gap: .5rem; min-width: min(80vw, 760px); }
  .bar { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  .grow { flex: 1; }
  .legend { margin: 0; font-size: .85rem; }
  .from { margin: 0; padding: 0 0 0 1rem; font-size: .9rem; }
  .from li { margin: .1rem 0; }
  .scroll { max-height: min(60vh, 560px); overflow: auto; border: 1px solid var(--line); border-radius: 8px; }
  table { border-collapse: collapse; width: 100%; font-size: .9rem; }
  th { position: sticky; top: 0; background: var(--panel); text-align: left; font-weight: 500; color: var(--muted); padding: .25rem .4rem; }
  th.lt { max-width: 7em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  td { padding: .15rem .4rem; border-top: 1px solid var(--line); }
  td.n { font-variant-numeric: tabular-nums; width: 3.5em; color: var(--muted); }
  td.nm { max-width: 14em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  td.v { font-variant-numeric: tabular-nums; }
  .own { font-weight: 800; color: var(--text); }
  .trk { color: var(--muted); }
  .up { color: var(--green); margin-left: .15em; font-size: .8em; }
  .down { color: var(--orange); margin-left: .15em; font-size: .8em; }
  tr.live td { background: #45d85c22; }
</style>
