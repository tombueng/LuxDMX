// The two pieces of Svelte's runtime that app/showText.ts uses (Svelte is pinned in package.json;
// show-text.app.test.ts fails when they change)
declare module 'svelte/internal/client' {
  export function derived<T>(fn: () => T): { parent: unknown };
  export function get<T>(signal: { parent: unknown }): T;
  export function untrack<T>(fn: () => T): T;
  export function effect_root(fn: () => void): () => void;
  export function render_effect(fn: () => void): void;
  export function flush(): void;
}
