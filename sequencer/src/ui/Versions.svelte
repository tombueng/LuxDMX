<script lang="ts">
  // Older copies of the open show, kept by themselves (R30-3): look at what changed since one, or
  // go back to it (one Undo; the show as it is now is kept as a version first). Also: what a file
  // has that's different (R30-4).
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import CompareList from './CompareList.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { versionWhen, whySaid, EVERY_MS } from '../app/versions.svelte';
  import { MAX_BYTES_PER_SHOW, MAX_PER_SHOW, versionsBytes } from '../store/versions';
  import type { Comparison } from '../model/compare';
  import { isZip, unbundle } from '../store/bundle';
  import HandoverBar from './HandoverBar.svelte';
  import type { VersionMeta } from '../store/versions';

  let { onclose }: { onclose: () => void } = $props();
  let open = $state<{ key: string; since: string; c: Comparison } | null>(null);
  let err = $state('');
  let busy = $state(false);
  let fileInput: HTMLInputElement;
  $effect(() => { void app.versions.refresh(); });
  // (opened from the start's "changes since", R38-8: that version's What changed, open)
  $effect(() => { const id = ui.versionOpen; if (!id) return; ui.versionOpen = ''; const v = app.versions.list.find((x) => x.id === id); void changes(id, v?.at ?? new Date().toISOString()); });
  // who's on today (R38-8): typed here, or asked once a session
  let who = $state(app.rota.name);
  function setWho() { if (who.trim() !== app.rota.name) void app.rota.set(who); who = app.rota.name; }
  // the normal version ("Normal Sunday"): what the start compares the show with
  async function makeNormal(v: VersionMeta) {
    const label = await ui.ask('Make it the normal version', v.label || (app.show.settings.quiet ? 'Normal Sunday' : 'The normal show'), { label: 'Its name', ok: 'Make it the normal one', body: `The version of ${versionWhen(v.at)}. When the show differs from it, the start says how much (14 changes since …), with What changed and a way back to it. It's pinned: it never goes for the limits.` });
    if (label === null) return;
    const m = await app.versions.setNormal(v.id, label.trim() || 'The normal show');
    if (m) ui.toast(`"${m.label}" is the normal version now`, 4000);
  }
  const size = (b: number) => (b < 1e6 ? `${Math.max(1, Math.round(b / 1000))} KB` : `${(b / 1e6).toFixed(1)} MB`);

  async function changes(id: string, at: string) {
    if (open?.key === id) { open = null; return; }
    err = '';
    try {
      const c = await app.compareVersion(id);
      if (!c) { err = 'That version is gone from this browser.'; return; }
      open = { key: id, since: `the version of ${versionWhen(at)}`, c };
    } catch (e) { err = `That version can't be read: ${(e as Error).message}`; }
  }
  async function back(id: string, at: string) {
    if (!await ui.confirm(`Go back to the version of ${versionWhen(at)}?`, 'The show as it is now is kept as a version first, and Undo takes this back. The boxes stay as they are.', 'Go back to it', false)) return;
    busy = true;
    try { if (await app.restoreVersion(id)) { open = null; } } finally { busy = false; }
  }
  async function keepNow() {
    const m = await app.keepVersionNow();
    if (m) ui.toast(`Kept: the show as it is now (${versionWhen(m.at)})`, 4000);
  }
  async function file() {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (!f) return;
    err = '';
    try {
      const text = isZip(new Uint8Array(await f.slice(0, 4).arrayBuffer())) ? (await unbundle(f)).json : await f.text();
      open = { key: 'file', since: `the file “${f.name}”`, c: app.compareWith(text) };
    } catch (e) { err = `"${f.name}" can't be compared: ${(e as Error).message}. It needs to be a LuxDMX show file.`; }
  }
</script>

<Modal title="Versions of “{app.show.meta.name}”" {onclose} wide>
  <p class="hint">Older copies of this show, kept by themselves: as it opened each session, every {EVERY_MS / 60000} minutes while you edit, and before a file or a backup replaces it, before Renumber and before going back to a version. <b>What changed</b> lists the cues, presets and lights that are different now; <b>Go back to this</b> is one Undo. <b>Make it the normal one</b> (Normal Sunday): the start says how much the show changed since it.</p>
  <div class="row">
    <button onclick={keepNow}><Icon name="plus" />Keep a version now</button>
    <button onclick={() => fileInput.click()} title="A show file (.json or .zip): what's different between it and the show as it is now"><Icon name="upload" />Compare with a file…</button>
    <input type="file" accept=".json,application/json,.zip,application/zip" bind:this={fileInput} onchange={file} hidden aria-label="Show file to compare with" />
  </div>
  <label class="who">Who's on today <input type="text" bind:value={who} onchange={setWho} onkeydown={(e) => { if (e.key === 'Enter') setWho(); }} maxlength="40" placeholder="optional" aria-label="Who's on today" /> <span class="faint">goes on the versions kept while you work, so the next person sees who changed what</span></label>
  <HandoverBar where="versions" onwhat={(id, at) => { if (open?.key !== id) void changes(id, at); }} />
  {#if err}<p class="err" role="alert">{err}</p>{/if}
  {#if open?.key === 'file'}<CompareList comparison={open.c} since={open.since} onjump={onclose} />{/if}
  <p class="faint store">{#if app.versions.memoryOnly}This browser doesn't let the app keep them: they're kept only while this page is open.{:else}{app.versions.list.length} kept in this browser, {size(versionsBytes(app.versions.list))} (up to {MAX_PER_SHOW} or {MAX_BYTES_PER_SHOW / 1e6} MB a show; the oldest go first, pinned ones never: those kept by hand are pinned). Deleting the show deletes them too.{/if}</p>
  <ul class="list" aria-label="Versions">
    {#each app.versions.list as v (v.id)}
      <li>
        <div class="when">{#if v.normal}<span class="chip green" title="The normal version: the start says how much the show changed since it">normal</span> {/if}{#if v.pinned}<span class="chip orange pin" title="Pinned: it never goes for the limits (one kept by hand, or the house version for guest mode)"><Icon name="lock" size={11} />pinned</span> {/if}<b>{versionWhen(v.at)}</b> <span class="faint">{whySaid(v)}{v.by ? ` · by ${v.by}` : ''} · {v.fixtures} light{v.fixtures === 1 ? '' : 's'} · {v.cues} cue{v.cues === 1 ? '' : 's'}{v.name !== app.show.meta.name ? ` · “${v.name}”` : ''}</span></div>
        <div class="toolbar">
          <button aria-expanded={open?.key === v.id} aria-label="What changed since {versionWhen(v.at)}" onclick={() => changes(v.id, v.at)}>What changed</button>
          <button disabled={busy} aria-label="Go back to the version of {versionWhen(v.at)}" onclick={() => back(v.id, v.at)}>Go back to this</button>
          <!-- (pinned: never goes for the limits; the house version for guest mode is one, R32-4) -->
          {#if v.pinned}<button class="ghost" disabled={app.guest.state?.version === v.id} title={app.guest.state?.version === v.id ? 'Guest mode comes back to this one: end guest mode first' : 'Let it go like the others (the oldest go first)'} onclick={() => app.versions.pin(v.id, false)}>Unpin</button>
          {:else}<button class="ghost" onclick={() => app.versions.pin(v.id, true)} title="Keep it for good: pinned ones never go for the limits">Pin</button>{/if}
          {#if !v.normal}<button class="ghost" aria-label="Make the version of {versionWhen(v.at)} the normal one" onclick={() => makeNormal(v)} title="The normal version (Normal Sunday): the start says how much the show changed since it, with a way back">Make it the normal one</button>{/if}
        </div>
        {#if open?.key === v.id}<CompareList comparison={open.c} since={open.since} onjump={onclose} />{/if}
      </li>
    {:else}
      <li class="muted">None yet: the first one is kept with the first change you make in this session.</li>
    {/each}
  </ul>
</Modal>

<style>
  .row { display: flex; gap: .4rem; flex-wrap: wrap; margin: .4rem 0; }
  .store { font-size: .82rem; margin: .4rem 0; }
  .list { list-style: none; margin: 0; padding: 0; }
  .list > li { border-top: 1px solid var(--line); padding: .45rem 0; }
  .when { margin-bottom: .25rem; }
  .err { color: var(--red, #ff6b6b); }
  .who { display: flex; gap: .4rem; align-items: center; flex-wrap: wrap; font-size: .88rem; margin: .3rem 0; }
  .who input { width: 12rem; }
</style>
