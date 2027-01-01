<script lang="ts">
  // The patch from a spreadsheet (R34-11): a CSV picked, every row said with what it does (new light,
  // what changes, as it is, or why it's left out) before anything changes; Apply is one undo step.
  // The other way: the patch as a CSV to fill in (model/patchCsv.ts has the columns).
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import type { PlanItem } from '../model/patchCsv';
  import { FILE_LIMITS, tooBig } from '../store/zipLimits';
  import SwapReport from './SwapReport.svelte';
  import type { SwapLine } from '../model/swapFit';

  let { onclose }: { onclose: () => void } = $props();
  let input: HTMLInputElement;
  let file = $state('');
  let items = $state<PlanItem[]>([]);
  let problem = $state('');
  // (what its type changes did to the looks, when some cues have something to check: the dialog stays
  // on it, each line with Show them, as Replace's done screen; round 60, R58-1)
  let said = $state.raw<{ lines: SwapLine[]; made: string; stage: boolean } | undefined>(undefined);
  const todo = $derived(items.filter((i) => i.kind === 'new' || i.kind === 'change'));
  const count = (k: PlanItem['kind']) => items.filter((i) => i.kind === k).length;
  const notIn = $derived(file ? app.show.fixtures.filter((f) => !items.some((i) => i.fixture === f.id)).length : 0);

  async function pick() {
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    file = f.name; items = []; problem = '';
    if (f.size > FILE_LIMITS.fixture) { problem = tooBig(f.size, FILE_LIMITS.fixture, 'a patch list'); return; }
    const r = app.patchPlan(await f.text());
    items = r.items; problem = r.problem || (r.items.length ? '' : 'No rows under the headings');
  }
  function apply() {
    const r = app.applyPatchPlan($state.snapshot(items) as PlanItem[]);
    if (!r.added && !r.changed) return;
    ui.toast(`Patch from ${file}: ${[r.added && `${r.added} light${r.added === 1 ? '' : 's'} added`, r.changed && `${r.changed} changed`].filter(Boolean).join(', ')}.${r.said ? ` ${r.said}.` : ''} Ctrl+Z takes it all back`, r.said ? 14000 : 7000, { label: 'Undo', run: () => app.undo() });
    if (r.swap?.lines.some((l) => l.ids.length)) { said = r.swap; items = []; file = ''; return; }
    onclose();
  }
  const WORD: Record<PlanItem['kind'], string> = { new: 'New', change: 'Changes', same: 'As it is', skip: 'Left out' };
</script>

<Modal title="The patch as a spreadsheet" {onclose} wide>
  <div class="pc">
    <p class="faint">Out: every light as a row (number, name, maker, type, mode, universe, address, groups, and purpose, position, gel, circuit and notes when lights have them), for Excel, Numbers or LibreOffice. In: a CSV with a heading row: a light is found by its name (or number), a name that isn't here is a new light; a Purpose, Position, Gel, Circuit or Notes column fills in its paperwork. Nothing changes before you press Apply, and Ctrl+Z takes it back.</p>
    <div class="row">
      <button onclick={() => app.exportPatchCsv()} disabled={!app.show.fixtures.length}><Icon name="download" />Save the patch as CSV</button>
      <button class="primary" onclick={() => input.click()} disabled={app.locked}><Icon name="upload" />Open a CSV…</button>
      <input type="file" accept=".csv,text/csv,.txt,text/plain,.tsv" bind:this={input} onchange={pick} hidden aria-label="Patch CSV file" />
    </div>
    {#if problem}<p class="err" role="alert">{file}: {problem}. Nothing changed.</p>{/if}
    {#if items.length}
      <p role="status" class="sum"><b>{file}</b>: {[count('new') && `${count('new')} new`, count('change') && `${count('change')} changed`, count('same') && `${count('same')} as they are`, count('skip') && `${count('skip')} left out`].filter(Boolean).join(', ')}{notIn ? `. ${notIn} light${notIn === 1 ? '' : 's'} here ${notIn === 1 ? "isn't" : "aren't"} in the file: left as ${notIn === 1 ? 'it is' : 'they are'}` : ''}.</p>
      <div class="tbl" role="region" aria-label="What the file does" tabindex="-1">
        <table>
          <thead><tr><th>Line</th><th>Light</th><th>What happens</th></tr></thead>
          <tbody>
            {#each items as it (it.line)}
              <tr class={it.kind} data-line={it.line}>
                <td class="faint">{it.line}</td><td>{it.name}</td>
                <td><b>{WORD[it.kind]}</b>{it.kind === 'same' ? '' : `: ${it.said.replace(/^New: /, '')}`}{#if it.warn}<span class="warn"> ({it.warn})</span>{/if}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
    {#if said}<SwapReport {said} onshow={onclose} />{/if}
    <div class="row end">
      <button onclick={onclose}>{said ? 'Close' : 'Cancel'}</button>
      <button class="primary" onclick={apply} disabled={!todo.length || app.locked}>{todo.length ? `Apply ${todo.length} change${todo.length === 1 ? '' : 's'}` : 'Apply'}</button>
    </div>
  </div>
</Modal>

<style>
  .pc { display: flex; flex-direction: column; gap: .7rem; width: min(760px, 100%); } .pc p { margin: 0; }
  .tbl { max-height: 50vh; overflow: auto; border: 1px solid var(--line); border-radius: var(--radius); }
  table { border-collapse: collapse; width: 100%; font-size: .88rem; } th, td { text-align: left; padding: .25rem .5rem; border-bottom: 1px solid var(--line); vertical-align: top; }
  th { position: sticky; top: 0; background: var(--panel2); }
  tr.skip td { color: var(--muted); } tr.skip b { color: var(--orange); } tr.new b { color: var(--green); }
  .warn { color: var(--orange); } .err { color: var(--red, #e55); }
</style>
