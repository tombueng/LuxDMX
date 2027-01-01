<script lang="ts">
  // The countdown to a timetable row marked "count down" (R61-1): the last minute big over whatever
  // is on screen, the last ten seconds bigger, so the room can count along with the laptop. It never
  // takes a click (the page under it keeps working). The frame sets app.cdShown once a second.
  import { app } from '../app.svelte';
  const c = $derived(app.cdShown);
</script>

{#if c}
  <div class="cd" class:last={c.left <= 10} role="timer" aria-live="off" aria-label="{c.name} in {c.said}" data-testid="countdown">
    <span class="what">{c.hand ? 'Counting down: ' : ''}{c.name}</span>
    <span class="num">{c.left <= 10 ? c.left : c.said}</span>
  </div>
{/if}

<style>
  .cd { position: fixed; left: 50%; top: 4.2rem; transform: translateX(-50%); z-index: 60; pointer-events: none; display: flex; flex-direction: column; align-items: center;
    padding: .4rem 1.4rem .6rem; border-radius: 18px; background: color-mix(in srgb, var(--panel) 88%, transparent); border: 1px solid var(--line2); box-shadow: 0 10px 40px #000a; }
  .what { font-size: .95rem; color: var(--muted); max-width: 70vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .num { font: 800 clamp(2.6rem, 9vmin, 5rem)/1 ui-monospace, monospace; font-variant-numeric: tabular-nums; color: var(--text); }
  .cd.last { border-color: var(--accent); }
  .cd.last .num { font-size: clamp(5rem, 28vmin, 16rem); color: var(--accent); }
</style>
