<script lang="ts">
  // A view or dialog fetched when it's first wanted (ui/lazy.svelte.ts): itself once it's there, a
  // small "Loading…" meanwhile (only after a moment, so a quick fetch doesn't flash), and a way to
  // try again if the fetch failed (offline before the app was kept for offline).
  import type { Part } from './lazy.svelte';
  let { of, modal = false, ...rest }: { of: Part; modal?: boolean; [k: string]: unknown } = $props();
  $effect(() => { if (!of.component) void of.load(); });
  const C = $derived(of.component);
  // (Escape while a dialog is still on its way closes it, as it would the dialog)
  const close = $derived(modal && typeof rest.onclose === 'function' ? (rest.onclose as () => void) : null);
  function key(e: KeyboardEvent) { if (e.key === 'Escape' && close && !C) { e.preventDefault(); close(); } }
</script>

<svelte:window onkeydown={key} />
{#if C}<C {...rest} />
{:else if of.failed}
  <div class="lazy" class:modal role="alert">This part of the app didn't load (no network?). <button onclick={() => void of.load()}>Try again</button>
    {#if close}<button onclick={close}>Close</button>{/if}</div>
{:else}<div class="lazy wait" class:modal role="status">Loading…</div>{/if}

<style>
  .lazy { margin: auto; padding: .6rem 1rem; color: var(--muted); font-size: .85rem; display: flex; gap: .6rem; align-items: center; }
  .lazy.modal { position: fixed; left: 50%; top: 40%; transform: translate(-50%, -50%); z-index: 80; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); box-shadow: var(--shadow); }
  /* (shows only if it takes a moment: a quick fetch doesn't flash) */
  .wait { animation: lazy-show .2s .25s both; }
  @keyframes lazy-show { from { opacity: 0; } to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .wait { animation-duration: 0s; } }
</style>
