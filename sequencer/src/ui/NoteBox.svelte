<script lang="ts">
  // A note taken during a run (R30-5): one button or Alt+N, the cue on stage when it opened is
  // filled in, type, Enter. Docked in a corner, nothing darkens and nothing on stage stops; the
  // note goes into the designer's own list (Notes), never to the operator's standby text.
  import Modal from './Modal.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';

  let { at, onclose }: { at: { list: string; cue: string; label: string } | null; onclose: () => void } = $props();
  let text = $state('');
  let withCue = $state(true);
  function add() {
    const n = app.addNote(text, withCue ? at : null);
    if (!n) return;
    onclose();
    ui.toast(`Note taken${n.label ? ` at ${n.label}` : ''}${n.run ? ` (${n.run})` : ''}`, 4000, { label: 'Notes', run: () => (ui.modal = 'notes') });
  }
  function key(e: KeyboardEvent) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); add(); } }
</script>

<Modal title="Note" {onclose} dock>
  <p class="at">
    {#if at}<label><input type="checkbox" bind:checked={withCue} /> at <b>{at.label}</b> (on stage when you opened this)</label>{:else}<span class="faint">Nothing on stage: the note has no cue.</span>{/if}
    {#if app.show.settings.notesRun}<span class="faint"> · {app.show.settings.notesRun}</span>{/if}
  </p>
  <!-- svelte-ignore a11y_autofocus -->
  <textarea bind:value={text} onkeydown={key} rows="3" maxlength="2000" aria-label="Note" placeholder="warmer, 3 s slower, add SL side" autofocus data-keyboard></textarea>
  <div class="row foot">
    <button class="primary" onclick={add} disabled={!text.trim()}>Add note</button>
    <button class="ghost" onclick={() => { onclose(); ui.modal = 'notes'; }}>All notes…</button>
    <span class="faint hint">Enter adds, Shift+Enter a new line</span>
  </div>
</Modal>

<style>
  .at { margin: 0 0 .4rem; font-size: .88rem; }
  textarea { width: 100%; box-sizing: border-box; resize: vertical; font: inherit; }
  .foot { gap: .4rem; margin-top: .4rem; align-items: center; flex-wrap: wrap; }
  .hint { font-size: .78rem; }
</style>
