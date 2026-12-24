<script lang="ts">
  // The designer's notes (R30-5): every note from the runs, with its time, cue and run. Tick them
  // off, show the open ones only or one run, go to a note's cue (picked in its list, nothing goes
  // on stage), print or save them. Their own list: Live and the phone never show them.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { tick } from 'svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { noteCue, notesShown, runsOf } from '../model/notes';
  import { revealIn } from './reveal';

  let { onclose }: { onclose: () => void } = $props();
  let open = $state(false);
  let run = $state<string | undefined>(undefined);
  let editing = $state<string | null>(null);
  let draft = $state('');
  const runs = $derived(runsOf(app.show));
  const list = $derived(notesShown(app.show, { open, run }));
  const total = $derived(app.show.notes?.length ?? 0);
  const left = $derived((app.show.notes ?? []).filter((n) => !n.done).length);
  const when = (iso: string) => new Date(iso).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  async function goTo(listId: string, cue: string) {
    if (app.view !== 'program' && app.view !== 'console') app.view = 'program';
    app.currentList = listId;
    app.selectCue(cue, 'only');
    onclose();
    await tick();
    const el = document.getElementById(`cueopt-${cue}`);
    revealIn(el?.closest<HTMLElement>('.cards'), el);
  }
  function save(id: string) { app.editNote(id, draft); editing = null; }
</script>

<Modal title="Notes" {onclose} wide>
  <p class="hint">The designer's notes from the runs: Alt+N or the note button at the top takes one at the cue on stage, nothing stops. They stay here, the operator never sees them on Live (a cue's own Note is their standby).</p>
  <div class="row bar">
    <label>This run: <input value={app.show.settings.notesRun ?? ''} onchange={(e) => app.setNotesRun((e.currentTarget as HTMLInputElement).value)} placeholder="Dress 2" maxlength="60" aria-label="This run" size="12" /></label>
    <label><input type="checkbox" bind:checked={open} /> Open ones only</label>
    {#if runs.length > 1 || (runs.length === 1 && runs[0])}
      <select aria-label="Which run" value={run ?? '*'} onchange={(e) => { const v = (e.currentTarget as HTMLSelectElement).value; run = v === '*' ? undefined : v; }}>
        <option value="*">every run</option>
        {#each runs as r (r)}<option value={r}>{r || '(no run)'}</option>{/each}
      </select>
    {/if}
    <span class="faint">{left} open of {total}</span>
  </div>
  <div class="row bar">
    <button class="primary" onclick={() => (ui.noteBox = { at: app.noteCueNow() })}><Icon name="plus" />Add a note</button>
    <button onclick={() => { if (!app.printNotes(list)) ui.toast('The browser blocked the new tab: allow popups for this page'); }} disabled={!list.length}><Icon name="printer" />Print</button>
    <button onclick={() => app.exportNotes('text', list)} disabled={!list.length}><Icon name="download" />Save as text</button>
    <button onclick={() => app.exportNotes('csv', list)} disabled={!list.length}><Icon name="download" />CSV</button>
  </div>
  <ul class="notes" aria-label="Designer's notes">
    {#each list as n (n.id)}
      {@const c = noteCue(app.show, n)}
      <li class:done={n.done}>
        <input type="checkbox" checked={!!n.done} onchange={(e) => app.tickNote(n.id, (e.currentTarget as HTMLInputElement).checked)} aria-label="Done: {n.text}" />
        <span class="meta faint">{when(n.at)}{n.run ? ` · ${n.run}` : ''}</span>
        {#if c.here}<button class="link cue" onclick={() => goTo(n.list!, n.cue!)} title="Show it in the cue list (picked, not played)">{c.label}</button>{:else if c.label}<span class="cue faint">{c.label}</span>{:else}<span class="cue faint">no cue</span>{/if}
        {#if editing === n.id}
          <!-- svelte-ignore a11y_autofocus -->
          <input class="txt" bind:value={draft} autofocus aria-label="Note" onkeydown={(e) => { if (e.key === 'Enter') save(n.id); else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); editing = null; } }} onblur={() => save(n.id)} />
        {:else}
          <span class="txt" role="button" tabindex="0" title="Double-click to change it" ondblclick={() => { editing = n.id; draft = n.text; }} onkeydown={(e) => { if (e.key === 'F2') { editing = n.id; draft = n.text; } }}>{n.text}</span>
        {/if}
        <button class="ghost" aria-label="Change: {n.text}" title="Change" onclick={() => { editing = n.id; draft = n.text; }}><Icon name="edit" /></button>
        <button class="ghost danger" aria-label="Delete: {n.text}" title="Delete" onclick={() => app.deleteNote(n.id)}><Icon name="trash" /></button>
      </li>
    {:else}
      <li class="muted">{total ? 'Nothing open: every note is ticked off.' : 'No notes yet. During a run: Alt+N, or the note button at the top.'}</li>
    {/each}
  </ul>
</Modal>

<style>
  .bar { gap: .6rem; align-items: center; flex-wrap: wrap; margin: .35rem 0; font-size: .88rem; }
  .notes { list-style: none; margin: .4rem 0 0; padding: 0; }
  .notes li { display: grid; grid-template-columns: auto 8.5rem minmax(6rem, 11rem) 1fr auto auto; gap: .5rem; align-items: center; padding: .3rem 0; border-top: 1px solid var(--line); }
  .notes li.muted { display: block; }
  .meta { font-size: .8rem; white-space: nowrap; }
  .cue { font-size: .86rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
  .done .txt { text-decoration: line-through; color: var(--muted); }
  .link { background: none; border: 0; padding: 0; color: inherit; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; font: inherit; justify-content: flex-start; }
  @media (max-width: 640px) { .notes li { grid-template-columns: auto 1fr auto auto; } .meta, .cue { grid-column: 2 / -1; } .txt { grid-column: 2; } }
</style>
