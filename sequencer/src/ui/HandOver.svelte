<script lang="ts">
  // Somebody else takes over (the stand-in at the bar, the technician of the house): what plays and
  // what comes next, the keys that matter, lock the page, print it, the show for their computer.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { storedOf } from '../store/bundle';
  let { onclose }: { onclose: () => void } = $props();
  const h = $derived.by(() => { void app.status; return app.handover(); });
  const locked = $derived(app.show.pages.some((p) => p.locked));
  const keyed = $derived(h.looks.filter((l) => l.key).length);
  async function lock() { if (await app.pinLock()) { app.view = 'live'; onclose();
    // (not left on the padlock: Space there is the padlock's, and GO is the first key on the sheet)
    setTimeout(() => (document.activeElement as HTMLElement | null)?.blur?.(), 60);
  } }
  const withSongs = $derived(storedOf(app.show).songs.length > 0);
  // for the client of an installation (R34-7): who to call, on their sheet
  let contact = $state(app.show.settings.contact ?? '');
</script>

<Modal title="Hand over to somebody else" {onclose}>
  <div class="ho">
    <section class="what" aria-label="What plays">
      {#if h.list}<p class="faint">Space and GO play <b>{h.list}</b></p>{/if}
      <p><span class="faint">On now</span> <b>{h.now || 'nothing'}</b></p>
      <p><span class="faint">Next</span> <b>{h.next || 'end of the list'}</b></p>
      {#if h.songs.length}<p><span class="faint">The songs</span> {#each h.songs as s, i (i)}{i ? ', ' : ''}{#if s.up}<b>{s.name}</b>{:else}{s.name}{/if}{/each}</p>{/if}
      {#if h.also?.length}<p class="warn">Also playing: {h.also.join(', ')}. GO doesn't step through {h.also.length === 1 ? 'it' : 'them'}: pick it for GO on Live (the list name on the GO button).</p>{/if}
      {#if h.autoGo}<p class="faint">Auto GO is on: it goes on by itself every {h.autoGo} bar{h.autoGo > 1 ? 's' : ''}.</p>{/if}
    </section>
    <dl>{#each h.keys as [k, v] (k)}<dt><span class="kbd">{k}</span></dt><dd>{v}</dd>{/each}{#if keyed}<dt><span class="kbd">{h.looks.find((l) => l.key)!.key.toUpperCase()} …</span></dt><dd>The looks: the small letter on a button is its key</dd>{/if}</dl>
    {#if h.boxes.length}<p>{#each h.boxes as b, i (i)}{i ? ', ' : ''}{b.name} {#if b.ok}<span class="ok">connected</span>{:else}<span class="warn">not connected</span>{/if}{/each}</p>
    {:else}<p class="warn">No LuxDMX box is connected: nothing reaches the lights.</p>{/if}
    <div class="do">
      <button onclick={lock} disabled={locked}><Icon name="lock" />{locked ? 'The page is locked' : 'Lock the page…'}</button><span class="faint">Only playing: nothing can be changed or deleted by mistake.</span>
      <button class:on={ui.dim} aria-pressed={ui.dim} onclick={() => ui.setDim(!ui.dim)}><Icon name="moon" />{ui.dim ? 'The screen is dimmed' : 'Dim the screen'}</button><span class="faint">For a dark booth: darker, the pictures and the stage dimmed. This browser keeps it; the moon on Live switches it.</span>
      <button onclick={() => { if (!app.printHandover()) ui.toast('The browser blocked the window: allow pop-ups for this page'); }}><Icon name="printer" />Print this sheet</button><span class="faint">With all the looks, their keys and what to do when it goes dark.</span>
      <button onclick={() => (withSongs ? app.exportShowWithSongs() : app.exportShow())}><Icon name="download" />{withSongs ? 'The show with its songs' : 'The show as a file'}</button><span class="faint">For their own laptop: dropped on this app there, it opens on the looks.</span>
    </div>
    <section class="inst" aria-label="An installation">
      <h3>Handing an installation over to the client</h3>
      <p class="faint">A sheet for the bar, shop or church that keeps it: their buttons, the timetable and how to pause it, what to do after a power cut, where the app and the box are, that the lock is a child lock, and who to call.</p>
      <label class="col">Who to call (printed on the sheet)
        <textarea bind:value={contact} rows="2" maxlength="500" placeholder="Questions: your name, company, phone" onchange={() => app.setContact(contact)} disabled={app.locked}></textarea></label>
      <div class="row"><button onclick={() => { app.setContact(contact); if (!app.printInstallSheet()) ui.toast('The browser blocked the window: allow pop-ups for this page'); }}><Icon name="printer" />Print the sheet for the client</button></div>
    </section>
    <div class="row end"><button class="primary" onclick={onclose}>Done</button></div>
  </div>
</Modal>

<style>
  .ho { display: flex; flex-direction: column; gap: .8rem; width: min(480px, 100%); } .ho p { margin: 0; }
  .what { border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel2); padding: .6rem .8rem; display: flex; flex-direction: column; gap: .2rem; font-size: 1.05rem; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: .35rem .8rem; margin: 0; align-items: baseline; } dd { margin: 0; }
  .do { display: grid; grid-template-columns: auto 1fr; gap: .5rem .8rem; align-items: center; } .do button { justify-content: flex-start; } .do span { font-size: .85rem; }
  .ok { color: var(--green); } .warn { color: var(--orange); }
  .inst { border-top: 1px solid var(--line); padding-top: .6rem; display: flex; flex-direction: column; gap: .45rem; } .inst h3 { margin: 0; font-size: 1rem; }
  .col { display: flex; flex-direction: column; gap: .25rem; font-size: .88rem; } textarea { font: inherit; resize: vertical; }
  @media (max-width: 480px) { .do { grid-template-columns: 1fr; } }
</style>
