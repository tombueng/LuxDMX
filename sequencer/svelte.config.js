import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

// (TypeScript in the scripts. The styles are plain CSS: they go to Vite's CSS step (lightningcss,
// vite.config.ts) once Svelte has compiled them, not before, where lightningcss took `:global()` for
// a typo)
export default { preprocess: vitePreprocess({ style: false }) };
