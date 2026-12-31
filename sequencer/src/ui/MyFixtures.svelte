<script lang="ts">
  // My fixtures, kept by hand (R34-8): the fixture types this browser keeps for every show (made in the
  // editor, imported, from the library, or kept from a show file when asked). Search, which shows here
  // use each, rename, forget (said when shows use it: they keep their own copy), one or several as a
  // file for a colleague, and files of types (or any fixture file) brought in.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { readTypesFile, isTypesFile } from '../store/typesFile';
  import { importFixtureFile } from '../import/file';
  import type { FixtureType } from '../model/types';
  import { typeLabel } from '../model/library';
  import { FILE_LIMITS, tooBig } from '../store/zipLimits';

  let { onclose }: { onclose: () => void } = $props();
  let q = $state('');
  let picked = $state<string[]>([]);
  let use = $state<Map<string, { shows: string[]; lights: number }> | null>(null);
  let renaming = $state('');
  let newName = $state('');
  let input: HTMLInputElement;
  let err = $state('');
  async function look() { try { use = await app.typeUse(); } catch { use = new Map(); } }
  $effect(() => { void app.myTypes; void look(); });
  const words = $derived(q.trim().toLowerCase().split(/\s+/).filter(Boolean));
  const list = $derived(app.myTypes.filter((t) => { const s = `${t.manufacturer} ${t.model} ${t.modes.map((m) => m.name).join(' ')}`.toLowerCase(); return words.every((w) => s.includes(w)); }));
  const usedBy = (id: string) => use?.get(id);
  const modes = (t: FixtureType) => t.modes.map((m) => m.name || `${m.channels.length} ch`).join(', ');
  const offer = $derived(app.typesOffer.types.filter((t) => !app.myTypes.some((m) => m.id === t.id)));

  function toggle(id: string, on: boolean) { picked = on ? [...new Set([...picked, id])] : picked.filter((x) => x !== id); }
  function startRename(t: FixtureType) { renaming = t.id; newName = t.model; }
  async function rename() { const id = renaming; renaming = ''; if (id && newName.trim()) await app.renameMyType(id, newName); }
  async function forget(t: FixtureType) {
    const u = usedBy(t.id);
    const said = u?.shows.length ? `${u.shows.length === 1 ? `"${u.shows[0]}" uses it` : `${u.shows.length} shows here use it (${u.shows.slice(0, 3).join(', ')}${u.shows.length > 3 ? ', …' : ''})`}${u.lights ? `, ${u.lights} light${u.lights === 1 ? '' : 's'}` : ''}. ${u.shows.length === 1 ? 'That show keeps' : 'They keep'} ${u.shows.length === 1 ? 'its' : 'their'} own copy and play as before; only Add fixtures in other shows won't offer it any more.` : 'No show here uses it. Add fixtures won\'t offer it any more.';
    if (!(await ui.confirm(`Forget "${t.model}"?`, `${said} A file of it (Save as a file) brings it back.`, 'Forget it'))) return;
    picked = picked.filter((x) => x !== t.id);
    await app.forgetMyType(t.id);
  }
  async function forgetPicked() {
    const ts = app.myTypes.filter((t) => picked.includes(t.id)), used = ts.filter((t) => usedBy(t.id)?.shows.length);
    if (!(await ui.confirm(`Forget ${ts.length} fixture types?`, `${used.length ? `${used.length} of them ${used.length === 1 ? 'is' : 'are'} used by shows here: those shows keep their own copy and play as before. ` : ''}Add fixtures won't offer them any more. A file of them (Save as a file) brings them back.`, 'Forget them'))) return;
    for (const t of ts) await app.forgetMyType(t.id);
    picked = [];
  }
  let newer = $state.raw<FixtureType[]>([]);
  function useNew(t: FixtureType) { const said = app.useNewType(t); newer = newer.filter((x) => x !== t); if (said) ui.toast(said, 8000, { label: 'Undo', run: () => app.undo() }); }
  async function bringIn() {
    const files = [...(input.files ?? [])];
    input.value = '';
    err = '';
    const notes: string[] = [], got: FixtureType[] = [], bad: string[] = [];
    for (const f of files) {
      try {
        if (/\.json$/i.test(f.name) && f.size <= FILE_LIMITS.fixture * 4) {
          const text = await f.text();
          let j: unknown; try { j = JSON.parse(text); } catch { j = null; }
          if (isTypesFile(j)) { got.push(...readTypesFile(text, notes)); continue; }
        } else if (/\.json$/i.test(f.name)) throw new Error(tooBig(f.size, FILE_LIMITS.fixture * 4, 'a fixture types file'));
        got.push({ ...(await importFixtureFile(f, notes)), source: 'user' });
      } catch (e) { bad.push(`${f.name}: ${(e as Error).message}`); }
    }
    const before = new Set(app.myTypes.map((t) => t.id));
    const n = got.length ? await app.addMyTypes(got) : 0;
    const replaced = got.filter((t) => before.has(t.id)).length;
    // (R57-8: one of them a newer version of a type this show uses: offered right here)
    newer = got.filter((t) => app.olderType(t));
    if (n) ui.toast(`${n} fixture type${n === 1 ? '' : 's'} in My fixtures${replaced ? ` (${replaced} of them in place of the one of the same id here)` : ''}${notes.length ? `; put right: ${notes.slice(0, 2).join('; ')}` : ''}`, 7000);
    if (bad.length) err = bad.join('. ');
  }
</script>

<Modal title="My fixtures" {onclose} wide>
  <div class="mf">
    <p class="faint">The fixture types this browser keeps for every show: made in the editor, imported, or kept from a show file. A show keeps its own copy of the types it uses, so forgetting one here never changes a show.</p>
    {#if offer.length}
      <p class="offer" role="status">"{app.typesOffer.show}" brought {offer.length === 1 ? `"${offer[0].model}"` : `${offer.length} fixture types`} of its own: in that show only. <button class="sm" onclick={() => void app.keepFileTypes()}>Keep in My fixtures</button></p>
    {/if}
    {#each newer as t (t.id)}
      <p class="offer" role="status">{typeLabel(t)} in this show is older than the one just brought in. <button class="sm primary" onclick={() => useNew(t)}>Use the new one here</button></p>
    {/each}
    {#if app.brokenTypes.length}
      <p class="broken" role="status">{app.brokenTypes.length === 1 ? `"${app.brokenTypes[0].name}" is broken` : `${app.brokenTypes.length} are broken`} (from a damaged backup or file) and can't be used. <button class="sm" onclick={() => app.forgetBrokenTypes()}>Forget {app.brokenTypes.length === 1 ? 'it' : 'them'}</button></p>
    {/if}
    <div class="row">
      <input type="search" bind:value={q} placeholder="Search maker, model, mode" aria-label="Search My fixtures" style="flex:1" />
      <button onclick={() => input.click()}><Icon name="upload" />Bring in a file…</button>
      <input type="file" multiple accept=".json,application/json,.qxf,.gdtf,.xml" bind:this={input} onchange={bringIn} hidden aria-label="Fixture types file" />
    </div>
    {#if err}<p class="err" role="alert">{err}</p>{/if}
    {#if !app.myTypes.length}
      <p class="muted">Nothing kept yet. A type you make or import in Add fixtures lands here, and a show file's own types when you keep them.</p>
    {:else}
      <div class="tbl" role="region" aria-label="My fixtures list" tabindex="-1">
        <table>
          <thead><tr><th><input type="checkbox" aria-label="Pick all shown" checked={list.length > 0 && list.every((t) => picked.includes(t.id))} onchange={(e) => { const on = (e.currentTarget as HTMLInputElement).checked; picked = on ? [...new Set([...picked, ...list.map((t) => t.id)])] : picked.filter((id) => !list.some((t) => t.id === id)); }} /></th><th>Type</th><th>Modes</th><th>Used in</th><th></th></tr></thead>
          <tbody>
            {#each list as t (t.id)}
              <tr data-type={t.id}>
                <td><input type="checkbox" aria-label="Pick {t.model}" checked={picked.includes(t.id)} onchange={(e) => toggle(t.id, (e.currentTarget as HTMLInputElement).checked)} /></td>
                <td>
                  {#if renaming === t.id}
                    <form onsubmit={(e) => { e.preventDefault(); void rename(); }}><!-- svelte-ignore a11y_autofocus -->
                      <input bind:value={newName} autofocus aria-label="New name for {t.model}" onblur={() => void rename()} onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); renaming = ''; } }} /></form>
                  {:else}<span class="faint">{t.manufacturer}</span> <b>{t.model}</b>{/if}
                </td>
                <td class="faint">{modes(t)}</td>
                <td class="use">{#if !use}…{:else if usedBy(t.id)?.shows.length}{usedBy(t.id)!.shows.join(', ')}{#if usedBy(t.id)!.lights}<span class="faint">{` (${usedBy(t.id)!.lights} light${usedBy(t.id)!.lights === 1 ? '' : 's'})`}</span>{/if}{:else}<span class="faint">no show here</span>{/if}</td>
                <td class="acts">
                  <button class="ghost" title="Rename" aria-label="Rename {t.model}" onclick={() => startRename(t)}><Icon name="edit" /></button>
                  <button class="ghost" title="Save as a file" aria-label="Save {t.model} as a file" onclick={() => app.exportMyTypes([t.id])}><Icon name="download" /></button>
                  <button class="ghost danger" title="Forget" aria-label="Forget {t.model}" onclick={() => void forget(t)}><Icon name="trash" /></button>
                </td>
              </tr>
            {/each}
            {#if !list.length}<tr><td colspan="5" class="muted">Nothing matches "{q}".</td></tr>{/if}
          </tbody>
        </table>
      </div>
      <div class="row">
        <span class="faint">{app.myTypes.length} kept{picked.length ? `, ${picked.length} picked` : ''}</span>
        <span style="flex:1"></span>
        <button disabled={!picked.length} onclick={() => app.exportMyTypes(picked)}><Icon name="download" />{picked.length > 1 ? `Save ${picked.length} as a file` : 'Save the picked as a file'}</button>
        <button onclick={() => app.exportMyTypes(app.myTypes.map((t) => t.id))}><Icon name="download" />Save all as a file</button>
        <button class="danger" disabled={!picked.length} onclick={() => void forgetPicked()}><Icon name="trash" />Forget the picked</button>
      </div>
    {/if}
    <div class="row end"><button class="primary" onclick={onclose}>Done</button></div>
  </div>
</Modal>

<style>
  .mf { display: flex; flex-direction: column; gap: .7rem; width: min(820px, 100%); } .mf p { margin: 0; }
  .tbl { max-height: 52vh; overflow: auto; border: 1px solid var(--line); border-radius: var(--radius); }
  table { border-collapse: collapse; width: 100%; font-size: .88rem; } th, td { text-align: left; padding: .25rem .5rem; border-bottom: 1px solid var(--line); vertical-align: middle; }
  th { position: sticky; top: 0; background: var(--panel2); z-index: 1; }
  .acts { white-space: nowrap; text-align: right; } .use { max-width: 16rem; }
  .offer { border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel2); padding: .45rem .6rem; }
  .broken { color: var(--pink); } .err { color: var(--red, #e55); }
</style>
