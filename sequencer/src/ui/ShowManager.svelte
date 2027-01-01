<script lang="ts">
  import { appleTouch } from '../app/platform';
  // Every show saved in this browser, as cards with a picture of the stage.
  import { tick } from 'svelte';
  import { held, svgImage } from './thumb';
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { storedOf } from '../store/bundle';
  import { songSizes } from '../store/audio';
  import { ui, focusSelect } from './ui.svelte';
  import { START_WITH } from '../store/kept';
  import { playDemo } from './opening';
  import { demoSongsMissing, keepTheDemoSongs, leanLine, mbOf } from './startDemo';
  import { leaveStage } from './leave';
  import { FILE_LIMITS, tooBig } from '../store/zipLimits';
  import { isNewer, updateForNewer, updateLabel } from './newerFile';
  import { SHOW_SORT } from '../store/kept';
  import { atRisk, nudgeOff, nudgeText, putOff } from './backupNudge';
  import { HOME_SCREEN_STEPS, safariClears } from '../store/keepStorage';
  import { lostText, quickBigText } from '../app/persist.svelte';
  import { pickBackup } from './pickBackup';
  import HandoverBar from './HandoverBar.svelte';

  let { onclose }: { onclose: () => void } = $props();
  let renaming = $state<string | null>(null);
  // many shows for many clients (R34-10): a search over name and client, three ways to sort, who
  // each show is for
  let q = $state('');
  let sort = $state(SHOW_SORT.get());
  let clienting = $state<string | null>(null);
  let client = $state('');
  const words = $derived(q.trim().toLowerCase().split(/\s+/).filter(Boolean));
  const shown = $derived.by(() => {
    const l = app.shows.filter((s) => { const t = `${s.name} ${s.client ?? ''}`.toLowerCase(); return words.every((w) => t.includes(w)); });
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    return sort === 'name' ? l.sort(byName) : sort === 'client' ? l.sort((a, b) => (a.client ? 0 : 1) - (b.client ? 0 : 1) || (a.client ?? '').localeCompare(b.client ?? '', undefined, { sensitivity: 'base' }) || byName(a, b)) : l;
  });
  let snoozed = $state(nudgeOff());
  const risky = $derived(snoozed ? [] : atRisk(app.shows, app.fileSaved));
  async function setClient() { const id = clienting; clienting = null; if (id) await app.setClient(id, client); }
  let name = $state('');
  let fileInput: HTMLInputElement;
  let err = $state('');
  let newer = $state(false);           // (the file is from a newer app: the way to update is offered, R32-14)
  // what the app opens on: the demo show (with its intro the first time), an empty show, the last one
  let start = $state(START_WITH.get());

  $effect(() => { app.refreshShows(); });
  // (Shows opened: a moment to ask the browser again to keep them for good, at most once an hour, R38-7)
  $effect(() => { void app.keepShows('shows'); });
  async function askKeep() {
    const r = await app.keepShows('hand');
    ui.toast(r ? 'The browser keeps these shows for good now' : r === false ? "The browser still says it may clear them. Browsers decide that by how much a site is used: installing the app (or putting it on the Home Screen) helps. A backup is the sure way." : "This browser doesn't say whether it keeps them: a backup is the sure way", 9000);
  }
  // the songs and 3D venues in the backup too (R38-6): they're megabytes, so a tick, with their size
  let withMedia = $state(false);
  const safari = safariClears();
  // What the songs take here (R33-10): looked at when the dialog opens and after a show is deleted
  // or space is freed, with the browser's own count when it has one. Which of them nothing uses is
  // only worked out on Free up space (it reads every show and version here: not on every opening).
  let space = $state<{ songs: number; bytes: number } | null>(null);
  let usage = $state<{ usage: number; quota: number } | null>(null);
  async function lookSpace() {
    try { const s = await songSizes(); space = { songs: s.size, bytes: [...s.values()].reduce((a, b) => a + b, 0) }; } catch { space = null; }
    try { const e = await navigator.storage?.estimate?.(); usage = e?.usage !== undefined && e.quota ? { usage: e.usage, quota: e.quota } : null; } catch { usage = null; }
  }
  $effect(() => { void app.shows; void lookSpace(); });
  const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(0.1, b / 1e6).toFixed(b < 1e7 ? 1 : 0)} MB`);
  let freeing = $state(false);
  async function free() {
    freeing = true;
    let s;
    try { s = await app.songSpace(); } catch (e) { ui.warn(`Nothing was freed: a show or a version here couldn't be read (${(e as Error).message})`, 8000); return; } finally { freeing = false; }
    if (!s.unused.length) { ui.toast('Every song kept here is used by a show (or a version of one): nothing to free', 5000); return; }
    if (!(await ui.confirm('Free up space?', `${s.unused.length} song file${s.unused.length === 1 ? '' : 's'} (${mb(s.unusedBytes)}) that no show here uses any more, nor any version of one, go from this browser for good. Show files you saved with their songs keep them.`, 'Free up space', false))) return;
    await app.freeSongSpace();
    await lookSpace();
  }
  // The demos' and templates' songs for a venue without internet (R37-2): only when asked, with
  // their size; a lean line (data saver, mobile) is said beside the button
  let demoSongs = $state<{ n: number; bytes: number } | null>(null), keeping = $state('');
  async function lookDemoSongs() { if (typeof caches === 'undefined') return; try { const m = await demoSongsMissing(); demoSongs = { n: m.ids.length, bytes: m.bytes }; } catch { demoSongs = null; } }
  $effect(() => { void lookDemoSongs(); });
  async function keepDemo() {
    keeping = 'starting…';
    const left = await keepTheDemoSongs((done, of) => { keeping = `${done} of ${of}`; });
    keeping = '';
    ui.toast(left ? `${left} of the demo songs didn't come down (offline, or their site blocked here): try again later.` : 'The demo songs are kept: every demo plays without internet now.', 5000);
    await lookDemoSongs(); await lookSpace();
  }
  const ago = (iso: string) => {
    const s = (Date.now() - Date.parse(iso)) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return new Date(iso).toLocaleDateString();
  };
  async function open(id: string) { if (id !== app.showId) { if (!await leaveStage()) return; await app.openShow(id); } onclose(); }
  // a new show: the start dialog (empty, a template, a demo, a file): one place to start a show from
  function fresh() { ui.welcomeNew = true; ui.modal = 'welcome'; }
  async function load() {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (!f) return;
    newer = false;
    // (a damaged file is said first, before any question about the stage for a file that won't open)
    if (/\.json$/i.test(f.name) || f.type === 'application/json') {
      if (f.size > FILE_LIMITS.show) { err = `"${f.name}" can't be opened: ${tooBig(f.size, FILE_LIMITS.show, 'a show file')}. The show on stage is untouched.`; return; }
      try { JSON.parse(await f.text()); } catch { err = `"${f.name}" can't be opened: it's damaged or not a show file (it isn't readable JSON). The show on stage is untouched.`; return; }
    }
    if (!await leaveStage()) return;
    try {
      const r = await app.importShow(f);
      onclose();
      app.sayImported(r);
    } catch (e) { err = (e as Error).message; newer = isNewer(e); }
  }
  // a backup put back (every show; one here already is asked about, never overwritten unasked)
  let backupInput: HTMLInputElement;
  async function restore() {
    const f = backupInput.files?.[0];
    backupInput.value = '';
    if (!f) return;
    err = '';
    try { await app.restoreBackup(f); } catch (e) { err = `"${f.name}" can't be opened as a backup: ${(e as Error).message}. Nothing here changed.`; }
  }
  // changed since it was last saved as a file (or in a backup): said on its card, from when
  // (a few seconds' grace: the save that goes with the export itself isn't a change)
  const unsaved = (id: string, modified: string) => { const at = app.fileSaved[id]; return at && Date.parse(modified) > Date.parse(at) + 3000 ? at : ''; };
  function startRename(id: string, n: string) { renaming = id; name = n; }
  // (Escape cancels, as everywhere: it closed the whole dialog and kept the name typed so far.
  // Either way the focus goes back to the show's name, not to the page)
  async function rename() { const id = renaming; renaming = null; if (id) { await app.renameShow(id, name.trim() || 'Untitled'); titleOf(id); } }
  function cancelRename(e: KeyboardEvent) { if (e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); const id = renaming; renaming = null; if (id) titleOf(id); }
  const titleOf = (id: string) => tick().then(() => document.querySelector<HTMLElement>(`.card button.title[data-show="${CSS.escape(id)}"]`)?.focus());
</script>

<Modal title="Shows" {onclose} wide>
  <p class="hint">Shows are saved in this browser automatically. Save one as a file to move it to another computer, or back them all up in one file.</p>
  <div class="row new">
    <!-- (play only, the Sunday volunteer: no new shows, nothing opened from a file, R38-9) -->
    {#if !app.playOnly}<button class="primary" onclick={fresh}><Icon name="plus" />New show…</button>{/if}
    {#if !app.playOnly}<button onclick={() => fileInput.click()} title="A LuxDMX show (.json, or .zip with its songs), a QLC+ workspace (.qxw) or a rig from CAD or a desk (MVR: Vectorworks, grandMA3, Capture...)"><Icon name="upload" />Open a show file…</button>{/if}
    <button onclick={() => app.exportShow()}><Icon name="download" />Save as file</button>
    {#if !app.locked && !app.playOnly}<button onclick={() => (ui.modal = 'versions')} title="Older copies of this show, kept by themselves: what changed since, and going back to one"><Icon name="clock" />Versions of this show…</button>{/if}
    {#if storedOf(app.show).songs.length || storedOf(app.show).model}<button onclick={() => app.exportShowWithSongs()} title="The show and its songs' audio (and your own 3D venue) in one .zip, for another computer"><Icon name="download" />Save with its songs</button>{/if}
    <button onclick={() => app.shareShow()} title="The share sheet where there is one (tablet, phone), the download otherwise"><Icon name="upload" />Send to another device</button>
    {#if !app.locked && !app.playOnly}<button onclick={() => (ui.modal = 'showLink')} title="The show without your box as a link, with a QR code for the board when it fits: a class opens it without saving a file"><Icon name="link" />Hand out as a link…</button>{/if}
    <button onclick={async () => { const s = await app.exportQxw(); if (s.length) ui.toast(`Saved for QLC+. Not included: ${s.join(', ')}`, 8000); }} title="A QLC+ workspace: fixtures, a scene per cue, a chaser per cue list, moves as EFX"><Icon name="download" />Save for QLC+ (.qxw)</button>
    {#if app.show.fixtures.length}<button onclick={async () => { const r = await app.exportMvr(); ui.toast(`Saved as MVR: ${r.lights} light${r.lights === 1 ? '' : 's'}${r.trusses ? `, ${r.trusses} truss pieces` : ''}${r.decks ? `, ${r.decks} deck${r.decks === 1 ? '' : 's'}` : ''}${r.absent ? ` (${r.absent} not here tonight left out)` : ''}. Vectorworks, grandMA3, Capture and the like open it`, 7000); }} title="My Virtual Rig (.mvr): the lights with their places, turns, numbers and addresses, and the trusses, for Vectorworks, grandMA3, Capture, Depence..."><Icon name="download" />Save as MVR (CAD, desks)</button>
    <button onclick={() => app.exportDxf()} title="The plan from above as a DXF drawing in metres: a circle and a label per light, the trusses, the stage edge"><Icon name="download" />Plan as DXF</button>{/if}
    <!-- (a guest's show on the house lights: their lights mapped onto the house show's, R32-5) -->
    {#if !app.locked && !app.playOnly && app.show.fixtures.length && app.shows.some((x) => x.id !== app.showId && x.fixtures > 0)}<button onclick={() => { ui.fitFrom = ''; ui.modal = 'fitRig'; }} title="A guest's show on the house lights: each of its lights onto one of another show's (by kind and place, a table to change), the looks carried over"><Icon name="link" />Play it on another show's rig…</button>{/if}
    <!-- (a seasonal copy takes the main show's patch, R38-10) -->
    {#if !app.locked && !app.playOnly && app.shows.some((x) => x.id !== app.showId && x.fixtures > 0)}<button onclick={() => { ui.patchFrom = ''; ui.modal = 'patchFrom'; }} title="For a copy of another show (Christmas from Sunday): take that show's lights, addresses and groups; the cues stay"><Icon name="link" />Bring the patch over…</button>{/if}
    {#if !app.locked && !app.playOnly && app.shows.some((x) => x.id !== app.showId)}<button onclick={() => { ui.mergeFrom = ''; ui.modal = 'mergeFrom'; }} title="A band's lists, effects or Live pages into this show, with the presets and groups they need; their lights found here by address and name"><Icon name="download" />Bring in from another show…</button>{/if}
    {#if app.show.fixtures.length}<button onclick={() => (ui.modal = 'bom')} title="What the rig of this show costs to rent or to buy, with truss, cables and crew: a parts list to export"><Icon name="grid" />Rig costs and parts list</button>{/if}
    <input type="file" accept=".json,application/json,.qxw,.zip,application/zip,.mvr,.xml" bind:this={fileInput} onchange={load} hidden />
    {#if err}<span class="err">{err}</span>{#if newer}<button class="primary" onclick={() => void updateForNewer()}>{updateLabel()}</button>{/if}{/if}
  </div>

  <HandoverBar where="shows" />
  {#if app.variants.main?.n && !app.playOnly}
    <!-- (the open show is a copy, and its main show has patch changes it hasn't got, R38-10) -->
    <p class="nudge variant" role="note">“{app.variants.main.name}” has {app.variants.main.n} patch change{app.variants.main.n === 1 ? '' : 's'} this copy hasn't got. <button class="sm primary" onclick={() => { ui.patchFrom = app.variants.main?.id ?? ''; ui.modal = 'patchFrom'; }}>See them and bring them over…</button></p>
  {/if}
  {#if app.playOnly}<p class="nudge" role="note">Play only: shows can be opened and saved as files here, not changed, copied, deleted or brought in. {app.guest.endHow()}</p>{:else}
  <label class="opens">When the app opens: <select value={start} onchange={(e) => { start = (e.currentTarget as HTMLSelectElement).value as typeof start; START_WITH.set(start); }} aria-label="When the app opens">
    <option value="mine">my show (the demo until I have one)</option><option value="demo">always the demo show</option><option value="empty">an empty show</option><option value="last">what was open last</option>
  </select> <button class="ghost link" onclick={() => { onclose(); void playDemo(true, true); }}>Play the demo with its intro</button></label>{/if}

  <h2>In this browser</h2>
  {#if app.lost}
    <!-- (the browser cleared what was kept, R38-2: said here until it's acknowledged or a backup is opened) -->
    <div class="lost" role="alert"><span>{lostText(app.lost)}</span>
      <button class="sm primary" onclick={() => pickBackup()}><Icon name="upload" />Open a backup…</button> <button class="sm ghost" onclick={() => app.forgetLost()}>Got it</button></div>
  {/if}
  {#if app.quickBig}
    <!-- (the open show doesn't fit in the quick copy: nothing brings it back if the browser clears the store, R46-12) -->
    <p class="nudge quickbig" role="note">{quickBigText(app.quickBig)} <button class="sm primary" onclick={() => app.backupAll()}>Back up all shows</button></p>
  {/if}
  {#if risky.length}
    <p class="nudge" role="note">{nudgeText(risky)}. <button class="sm primary" onclick={() => app.backupAll()}>Back up all shows</button> <button class="sm ghost" onclick={() => { putOff(); snoozed = true; }}>Not now</button></p>
  {/if}
  <div class="row backup">
    <button onclick={() => app.backupAll({ media: withMedia })} title="Every show here, My fixtures, My looks, the pinned versions and the settings in one .zip: keep it somewhere safe"><Icon name="download" />Back up all shows</button>
    {#if space?.songs}<label class="media"><input type="checkbox" bind:checked={withMedia} /> with the songs and 3D venues (about {mb(space.bytes)})</label>{/if}
    {#if !app.playOnly}<button onclick={() => backupInput.click()} title="Bring back the shows of a backup: one that's here already is asked about first"><Icon name="upload" />Open a backup…</button>{/if}
    <input type="file" accept=".zip,application/zip" bind:this={backupInput} onchange={restore} hidden aria-label="Backup file" />
    {#if app.storageKept === false}<span class="keepnote" role="note">The browser may clear these one day: keep a backup.</span>{/if}
  </div>
  <div class="space" role="group" aria-label="Storage">
    <!-- (the browser's answer, findable any time, with the way to ask again, R38-7) -->
    {#if app.storageKept !== null || safari}<span class="kept">{#if app.storageKept === true}Kept for good: this browser won't clear these by itself.{:else if app.storageKept === false}Not kept for good: this browser may clear these one day. <button class="ghost link" onclick={askKeep}>Ask the browser again</button>{/if}
      {#if safari} Safari clears a site's storage after seven days without a visit unless it's on the Home Screen (Share, then Add to Home Screen; on a Mac: File, Add to Dock).{#if appleTouch()} {HOME_SCREEN_STEPS}{/if}{/if}</span>{/if}
    {#if space?.songs || usage}
      <span>{#if space?.songs}Songs kept here: {mb(space.bytes)} ({space.songs} file{space.songs === 1 ? '' : 's'}){/if}{#if space?.songs && usage} · {/if}{#if usage}everything of the app: {mb(usage.usage)} of about {mb(usage.quota)} the browser allows{/if}</span>
      {#if space?.songs && !app.playOnly}<button class="ghost" onclick={free} disabled={freeing} title="Song files no show here uses any more (nor a version of one): they go from this browser, after a question">Free up space…</button>{/if}
    {/if}
  </div>
  {#if demoSongs?.n && !app.playOnly}
    <p class="demosongs" role="group" aria-label="Demo songs for offline">For a venue without internet: the demos' songs that aren't here yet ({demoSongs.n}, {mbOf(demoSongs.bytes)}).
      {#if keeping}<span role="status">Coming down: {keeping}</span>{:else}<button class="sm" onclick={keepDemo}>Keep the demo songs ({mbOf(demoSongs.bytes)})</button>{/if}
      {#if leanLine()}<span class="faint">This looks like a mobile or data-saving connection: better on Wi-Fi at home.</span>{/if}</p>
  {/if}
  {#if app.shows.length > 1}
    <div class="row find">
      <input type="search" bind:value={q} placeholder="Search names and clients" aria-label="Search shows" />
      <label>Sort <select value={sort} onchange={(e) => { sort = (e.currentTarget as HTMLSelectElement).value as typeof sort; SHOW_SORT.set(sort); }} aria-label="Sort shows">
        <option value="changed">last changed</option><option value="name">name</option><option value="client">client</option>
      </select></label>
      {#if words.length}<span class="faint">{shown.length} of {app.shows.length}</span>{/if}
    </div>
  {/if}
  <div class="grid">
    {#each shown as s (s.id)}
      {@const u = svgImage(s.thumb)}
      <div class="card" class:cur={s.id === app.showId}>
        <!-- (the picture opens it too, for a mouse; the keyboard and a screen reader have the name: twenty "Open"s read badly) -->
        <button class="pic" onclick={() => open(s.id)} title="Open" tabindex="-1" aria-hidden="true"><img src={u} use:held={u} alt="" draggable="false" /></button>
        {#if renaming === s.id}
          <form onsubmit={(e) => { e.preventDefault(); rename(); }} class="row"><!-- svelte-ignore a11y_autofocus -->
            <input bind:value={name} use:focusSelect onblur={rename} onkeydown={cancelRename} aria-label="Show name" style="flex:1" /></form>
        {:else}
          <!-- (the dialog starts on the open show, not on New blank show: one stray Enter made a new show) -->
          <!-- svelte-ignore a11y_autofocus -->
          <button class="title" data-show={s.id} autofocus={s.id === app.showId} ondblclick={() => { if (!app.guest.isHouse(s.id) && !app.playOnly) startRename(s.id, s.name); }} onclick={() => open(s.id)}>{s.name}</button>
        {/if}
        {#if clienting === s.id}
          <form onsubmit={(e) => { e.preventDefault(); void setClient(); }} class="row"><!-- svelte-ignore a11y_autofocus -->
            <input bind:value={client} autofocus placeholder="Client or venue" onblur={() => void setClient()} onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); clienting = null; } }} aria-label="Client or venue, {s.name}" style="flex:1" maxlength="120" /></form>
        {:else if s.client}<div class="client">{s.client}</div>{/if}
        {#if s.id === app.showId && app.show.meta.basedOn}<div class="faint based">copy of “{app.show.meta.basedOn.name}”</div>{/if}
        <div class="faint">{s.fixtures} fixtures · {s.cues} cues · {ago(s.modified)}{s.id === app.showId ? ' · open now' : ''}</div>
        {#if unsaved(s.id, s.modified)}<div class="faint since" title="Changed since it was last saved as a file">changed since it was saved as a file ({ago(unsaved(s.id, s.modified))})</div>{/if}
        <div class="toolbar">
          <!-- (guest mode: the house show can't be renamed or deleted, R38-3) -->
          {#if app.playOnly}<span class="chip orange house" title="Play only: shows aren't changed here"><Icon name="lock" size={11} />play only</span>
          {:else if app.guest.isHouse(s.id)}<span class="chip orange house" title="Guest mode protects the house show: the house operator ends guest mode to change it"><Icon name="lock" size={11} />house show</span>{:else}
          <button class="ghost" title="Rename" aria-label="Rename {s.name}" onclick={() => startRename(s.id, s.name)}><Icon name="edit" /></button>
          <button class="ghost" title="Client or venue" aria-label="Client or venue of {s.name}" onclick={() => { clienting = s.id; client = s.client ?? ''; }}><Icon name="group" /></button>{/if}
          {#if !app.playOnly}<button class="ghost" title="Duplicate" aria-label="Duplicate {s.name}" onclick={() => app.duplicateShow(s.id)}><Icon name="duplicate" /></button>{/if}
          {#if !app.guest.isHouse(s.id) && !app.playOnly}<button class="ghost danger" title="Delete" aria-label="Delete {s.name}" onclick={async () => { if (await ui.confirm(`Delete "${s.name}"?`, 'It goes from this browser for good, with its songs no other show here uses (files you saved are not affected). This can\'t be undone.')) app.deleteShow(s.id); }}><Icon name="trash" /></button>{/if}
        </div>
      </div>
    {/each}
    {#if !app.shows.length}<p class="muted">Nothing saved yet.</p>{:else if !shown.length}<p class="muted">No show's name or client has "{q}".</p>{/if}
  </div>
</Modal>

<style>
  /* (on a narrow screen, Split View's third, the choice goes under its words: it ran past the dialog's edge, R48-9) */
  .opens { display: flex; align-items: center; flex-wrap: wrap; gap: .4rem; font-size: .82rem; color: var(--muted); margin: .2rem 0 .6rem; }
  .opens select { min-width: 0; max-width: 100%; }
  h2 { margin: 1rem 0 .5rem; }
  .new { margin: .4rem 0; }
  .backup { margin: 0 0 .6rem; flex-wrap: wrap; align-items: center; }
  .keepnote { font-size: .82rem; color: var(--muted); }
  .since { font-style: italic; }
  .client { font-size: .85rem; color: var(--text); }
  .find { margin: 0 0 .6rem; align-items: center; gap: .6rem; } .find input { flex: 1; max-width: 22rem; } .find label { font-size: .85rem; color: var(--muted); display: flex; gap: .35rem; align-items: center; }
  .lost { border: 1px solid var(--red, #e5484d); border-radius: var(--radius); padding: .5rem .6rem; margin: 0 0 .6rem; font-size: .88rem; display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; }
  .lost span { flex: 1; min-width: 16rem; }
  .kept { flex-basis: 100%; }
  .media { font-size: .82rem; color: var(--muted); display: flex; gap: .3rem; align-items: center; }
  .house { align-self: center; }
  .nudge { border: 1px solid var(--orange); border-radius: var(--radius); padding: .45rem .6rem; margin: 0 0 .6rem; font-size: .88rem; }
  .space { font-size: .82rem; color: var(--muted); margin: -.2rem 0 .6rem; display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  .demosongs { font-size: .82rem; color: var(--muted); margin: -.2rem 0 .6rem; display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: .7rem; }
  .card { border: 1px solid var(--line); border-radius: var(--radius); padding: .45rem; background: var(--bg2); display: flex; flex-direction: column; gap: .25rem; }
  .card.cur { border-color: #45d85c88; }
  .pic { padding: 0; border: 0; background: none; border-radius: 6px; overflow: hidden; }
  .pic img { width: 100%; height: auto; display: block; }
  .title { background: none; border: 0; justify-content: flex-start; padding: 0; font-weight: 650; white-space: normal; text-align: left; }
</style>
