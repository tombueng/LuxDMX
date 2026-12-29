<script lang="ts">
  // My looks (R34-9): looks kept in this browser for every show ("Warm bar", "Shop window night"),
  // put into this show on its own lights (by group, then by kind: model/lookLib.ts), tried in the
  // programmer, renamed, forgotten, saved as a file and brought in from one.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { readLooksFile, type MyLook } from '../model/lookLib';
  import { isFogTimer } from '../model/library';
  import { FILE_LIMITS, tooBig } from '../store/zipLimits';

  let { onclose }: { onclose: () => void } = $props();
  let q = $state('');
  let picked = $state<string[]>([]);
  let renaming = $state('');
  let newName = $state('');
  let input: HTMLInputElement;
  let err = $state('');
  const lists = $derived(app.show.cueLists.filter((l) => !isFogTimer(l)));
  let into = $state(app.list?.id ?? app.liveList?.id ?? '');
  const words = $derived(q.trim().toLowerCase().split(/\s+/).filter(Boolean));
  const shown = $derived(app.myLooks.filter((l) => { const t = `${l.name} ${l.from}`.toLowerCase(); return words.every((w) => t.includes(w)); }));
  const progLights = $derived(Object.keys(app.programmer).length);
  const kinds = (l: MyLook) => { const n = new Map<string, number>(); for (const x of l.lights) n.set(x.kind, (n.get(x.kind) ?? 0) + 1); return [...n].map(([k, c]) => `${c} ${({ par: 'colour', mover: 'head', bar: 'bar', dimmer: 'dimmer', strobe: 'strobe', other: 'other' } as Record<string, string>)[k] ?? k}${c === 1 ? '' : 's'}`).join(', '); };
  // how it lands here, said per look (worked out when the list shows it: cheap, a look is small)
  const fits = $derived(new Map(app.myLooks.map((l) => [l.id, app.lookHere(l.id)])));

  async function keepProgrammer() {
    const name = await ui.ask('Keep the programmer as a look', 'Warm bar');
    if (name) app.keepLook(app.programmer, name, 0);
  }
  function insert(l: MyLook) {
    const r = app.insertLook(l.id, into || undefined);
    if (!r) return;
    const listName = app.show.cueLists.find((x) => x.id === r.list)?.name ?? '';
    ui.toast(`"${l.name}" is the last cue of ${listName} now, on ${r.lights} light${r.lights === 1 ? '' : 's'}${r.none.length ? ` (nothing for ${r.none.length === 1 ? r.none[0] : `${r.none.length} lights`})` : ''}${r.made ? `; ${r.made}` : ''}. Ctrl+Z takes it back`, 7000, { label: 'Undo', run: () => app.undo() });
    onclose();
  }
  function tryIt(l: MyLook) {
    const made = app.lookHere(l.id)?.made ?? '', n = app.lookToProgrammer(l.id);
    if (n) { ui.toast(`"${l.name}" in the programmer on ${n} light${n === 1 ? '' : 's'}${made ? ` (${made})` : ''}: Record keeps it as a cue`, 6000); app.view = 'program'; onclose(); }
  }
  async function forget(l: MyLook) { if (await ui.confirm(`Forget "${l.name}"?`, 'It goes from My looks in this browser. Shows it was put into keep their cue. A file of it (Save as a file) brings it back.', 'Forget it')) { app.forgetLook(l.id); picked = picked.filter((x) => x !== l.id); } }
  function rename() { const id = renaming; renaming = ''; if (id && newName.trim()) app.renameLook(id, newName); }
  async function bringIn() {
    const fs = [...(input.files ?? [])];
    input.value = ''; err = '';
    const notes: string[] = [], got: MyLook[] = [], bad: string[] = [];
    for (const f of fs) {
      try { if (f.size > FILE_LIMITS.fixture) throw new Error(tooBig(f.size, FILE_LIMITS.fixture, 'a looks file')); got.push(...readLooksFile(await f.text(), notes)); }
      catch (e) { bad.push(`${f.name}: ${(e as Error).message}`); }
    }
    const n = got.length ? app.addLooks(got) : 0;
    if (n) ui.toast(`${n} look${n === 1 ? '' : 's'} in My looks${notes.length ? `; ${notes.join('; ')}` : ''}`, 6000);
    if (bad.length) err = bad.join('. ');
  }
</script>

<Modal title="My looks" {onclose} wide>
  <div class="ml">
    <p class="faint">Looks kept in this browser for every show. Put one into this show and it lands on this show's lights: by group name first (the look's Front onto your Front), then by kind (colour lights, heads, bars), spread left to right. Levels, colours, whites, where heads point and zoom come along; gobos, raw channels, fog and machines don't.</p>
    <div class="row">
      <button onclick={keepProgrammer} disabled={!progLights || app.locked}><Icon name="plus" />Keep the programmer as a look{progLights ? ` (${progLights} light${progLights === 1 ? '' : 's'})` : ''}</button>
      <span class="faint">A cue's menu has <b>Keep in My looks</b> too.</span>
    </div>
    <div class="row">
      <input type="search" bind:value={q} placeholder="Search looks and shows" aria-label="Search My looks" style="flex:1" />
      {#if lists.length}<label class="into">Put into <select bind:value={into} aria-label="Put into which list">{#each lists as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</select></label>{/if}
      <button onclick={() => input.click()}><Icon name="upload" />Bring in a file…</button>
      <input type="file" multiple accept=".json,application/json" bind:this={input} onchange={bringIn} hidden aria-label="Looks file" />
    </div>
    {#if err}<p class="err" role="alert">{err}</p>{/if}
    {#if !app.myLooks.length}
      <p class="muted">Nothing kept yet. Right-click a cue, <b>Keep in My looks</b>, or set lights in the programmer and keep them from here.</p>
    {:else}
      <div class="tbl" role="region" aria-label="My looks list" tabindex="-1">
        <table>
          <tbody>
            {#each shown as l (l.id)}
              {@const f = fits.get(l.id)}
              {@const n = f ? Object.keys(f.values).length : 0}
              <tr data-look={l.id}>
                <td><input type="checkbox" aria-label="Pick {l.name}" checked={picked.includes(l.id)} onchange={(e) => { picked = (e.currentTarget as HTMLInputElement).checked ? [...picked, l.id] : picked.filter((x) => x !== l.id); }} /></td>
                <td>
                  {#if renaming === l.id}
                    <form onsubmit={(e) => { e.preventDefault(); rename(); }}><!-- svelte-ignore a11y_autofocus -->
                      <input bind:value={newName} autofocus aria-label="New name for {l.name}" onblur={rename} onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); renaming = ''; } }} /></form>
                  {:else}<b>{l.name}</b>{/if}
                  <div class="faint small">{kinds(l)}{l.from ? `, from ${l.from}` : ''}</div>
                </td>
                <td class="here">{#if n}{`on ${n} light${n === 1 ? '' : 's'} here`}{#if f?.none.length}<span class="faint">{`, nothing for ${f.none.length}`}</span>{/if}{:else}<span class="faint">no light here can play it</span>{/if}</td>
                <td class="acts">
                  <button class="primary sm" disabled={!n || app.locked} onclick={() => insert(l)} aria-label="Put {l.name} into the show">Put in</button>
                  <button class="ghost" disabled={!n || app.locked} title="Try it in the programmer" aria-label="Try {l.name} in the programmer" onclick={() => tryIt(l)}><Icon name="eye" /></button>
                  <button class="ghost" title="Rename" aria-label="Rename {l.name}" onclick={() => { renaming = l.id; newName = l.name; }}><Icon name="edit" /></button>
                  <button class="ghost" title="Save as a file" aria-label="Save {l.name} as a file" onclick={() => app.exportLooks([l.id])}><Icon name="download" /></button>
                  <button class="ghost danger" title="Forget" aria-label="Forget {l.name}" onclick={() => void forget(l)}><Icon name="trash" /></button>
                </td>
              </tr>
            {/each}
            {#if !shown.length}<tr><td colspan="4" class="muted">Nothing matches "{q}".</td></tr>{/if}
          </tbody>
        </table>
      </div>
      <div class="row">
        <span class="faint">{app.myLooks.length} kept</span><span style="flex:1"></span>
        <button disabled={!picked.length} onclick={() => app.exportLooks(picked)}><Icon name="download" />Save the picked as a file</button>
        <button onclick={() => app.exportLooks(app.myLooks.map((l) => l.id))}><Icon name="download" />Save all as a file</button>
      </div>
    {/if}
    <div class="row end"><button class="primary" onclick={onclose}>Done</button></div>
  </div>
</Modal>

<style>
  .ml { display: flex; flex-direction: column; gap: .7rem; width: min(820px, 100%); } .ml p { margin: 0; }
  .tbl { max-height: 52vh; overflow: auto; border: 1px solid var(--line); border-radius: var(--radius); }
  table { border-collapse: collapse; width: 100%; font-size: .9rem; } td { padding: .3rem .5rem; border-bottom: 1px solid var(--line); vertical-align: middle; }
  .acts { white-space: nowrap; text-align: right; } .small { font-size: .8rem; } .here { font-size: .85rem; }
  .into { display: flex; gap: .35rem; align-items: center; font-size: .85rem; color: var(--muted); }
  .err { color: var(--red, #e55); }
</style>
