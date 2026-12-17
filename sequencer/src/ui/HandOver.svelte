<script lang="ts">
  // Somebody else takes over (the stand-in at the bar, the technician of the house): what plays and
  // what comes next, the keys that matter, lock the page, print it, the show for their computer.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  let { onclose }: { onclose: () => void } = $props();
  const h = $derived.by(() => { void app.status; return app.handover(); });
  const locked = $derived(app.show.pages.some((p) => p.locked));
  const keyed = $derived(h.looks.filter((l) => l.key).length);
  async function lock() { if (await app.pinLock()) { app.view = 'live'; onclose(); } }
</script>

<Modal title="Hand over to somebody else" {onclose}>
  <div class="ho">
    <section class="what" aria-label="What plays">
      <p><span class="faint">On now</span> <b>{h.now || 'nothing'}</b></p>
      <p><span class="faint">Next</span> <b>{h.next || 'end of the list'}</b></p>
      {#if h.autoGo}<p class="faint">Auto GO is on: it goes on by itself every {h.autoGo} bar{h.autoGo > 1 ? 's' : ''}.</p>{/if}
    </section>
    <dl>{#each h.keys as [k, v] (k)}<dt><span class="kbd">{k}</span></dt><dd>{v}</dd>{/each}{#if keyed}<dt><span class="kbd">{h.looks.find((l) => l.key)!.key.toUpperCase()} …</span></dt><dd>The looks: the small letter on a button is its key</dd>{/if}</dl>
    {#if h.boxes.length}<p>{#each h.boxes as b, i (i)}{i ? ', ' : ''}{b.name} {#if b.ok}<span class="ok">connected</span>{:else}<span class="warn">not connected</span>{/if}{/each}</p>
    {:else}<p class="warn">No LuxDMX box is connected: nothing reaches the lights.</p>{/if}
    <div class="do">
      <button onclick={lock} disabled={locked}><Icon name="lock" />{locked ? 'The page is locked' : 'Lock the page…'}</button><span class="faint">Only playing: nothing can be changed or deleted by mistake.</span>
      <button onclick={() => { if (!app.printHandover()) ui.toast('The browser blocked the window: allow pop-ups for this page'); }}><Icon name="printer" />Print this sheet</button><span class="faint">With all the looks, their keys and what to do when it goes dark.</span>
      <button onclick={() => app.exportShow()}><Icon name="download" />The show as a file</button><span class="faint">For their own laptop: dropped on this app there, it opens on the looks.</span>
    </div>
    <div class="row end"><button class="primary" onclick={onclose}>Done</button></div>
  </div>
</Modal>

<style>
  .ho { display: flex; flex-direction: column; gap: .8rem; width: min(480px, 100%); } .ho p { margin: 0; }
  .what { border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel2); padding: .6rem .8rem; display: flex; flex-direction: column; gap: .2rem; font-size: 1.05rem; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: .35rem .8rem; margin: 0; align-items: baseline; } dd { margin: 0; }
  .do { display: grid; grid-template-columns: auto 1fr; gap: .5rem .8rem; align-items: center; } .do button { justify-content: flex-start; } .do span { font-size: .85rem; }
  .ok { color: var(--green); } .warn { color: var(--orange); }
  @media (max-width: 480px) { .do { grid-template-columns: 1fr; } }
</style>
