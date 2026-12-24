<script lang="ts">
  // A beginner word with its meaning as a tooltip (content/basics.ts WORDS, R32-11): a dotted line
  // under it, the short meaning on hover and for a screen reader. The whole glossary is in Basics.
  import type { Snippet } from 'svelte';
  import { word } from '../content/basics';
  let { t, children }: { t: string; children?: Snippet } = $props();
  const w = $derived(word(t));
</script>

{#if w}<span class="term" title="{w.term}: {w.short}">{#if children}{@render children()}{:else}{t}{/if}</span>{:else if children}{@render children()}{:else}{t}{/if}

<style>
  .term { text-decoration: underline dotted; text-decoration-color: var(--faint); text-underline-offset: 2px; cursor: help; }
</style>
