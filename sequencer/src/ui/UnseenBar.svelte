<script lang="ts">
  // A look is being changed off stage (or a new one built there): which one, what the stage plays
  // meanwhile, Save and Leave.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { leaveUnseen, saveUnseen } from './unseen';
  const cue = $derived(app.unseenCue);
  const fresh = $derived(app.unseenFresh);
  const changed = $derived(Object.keys(app.programmer).length > 0 || app.liveFx.length > 0);
  const plays = $derived(app.show.cueLists.flatMap((l) => { const s = app.status[l.id]; return s?.running && !s.releasing && l.cues[s.at] ? [l.cues[s.at].name] : []; }));
  const meanwhile = $derived(plays.length ? `they go on with "${plays.join('", "')}".` : 'they stay as they are.');
</script>

{#if (cue || fresh !== undefined) && app.view === 'program'}
  <div class="unseen" role="region" aria-label="Editing off stage">
    <Icon name="edit" />
    {#if cue}
      <span><b>Editing "{cue.name}" off stage.</b> You see it here, the lights don't: {meanwhile}</span>
    {:else}
      <span><b>New look off stage{fresh ? `, for ${fresh.name}` : ''}.</b> It starts dark: set lights, then Save it (or Record). You see it here, the lights don't: {meanwhile}</span>
    {/if}
    <button onclick={leaveUnseen}>Leave</button>
    <button class="save" onclick={saveUnseen} disabled={!changed}><Icon name="check" />{fresh !== undefined ? 'Save as a new look' : 'Save it'}</button>
  </div>
{/if}

<style>
  .unseen { display: flex; align-items: center; gap: .6rem; padding: .4rem .9rem; background: #10283a; border-bottom: 1px solid var(--cyan); flex-wrap: wrap; }
  .unseen > :global(svg) { color: var(--cyan); flex: none; }
  .unseen span { flex: 1; min-width: 12rem; }
  .save { border-color: var(--green); }
</style>
