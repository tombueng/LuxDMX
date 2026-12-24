<script lang="ts" module>
  // The previews waiting to be built: on screen first, then the rest, as much as fits in a few ms a frame
  const waiting = new Map<HTMLCanvasElement, () => void>(), seen = new Set<HTMLCanvasElement>();
  let io: IntersectionObserver | undefined, ticking = false;
  const BUDGET = 6;
  function step() {
    const t0 = performance.now();
    while (waiting.size && performance.now() - t0 < BUDGET) {
      const c = [...waiting.keys()].find((x) => seen.has(x)) ?? waiting.keys().next().value!;
      const go = waiting.get(c)!; waiting.delete(c); io?.unobserve(c);
      go();
    }
    if (waiting.size) requestAnimationFrame(step); else ticking = false;
  }
  function later(c: HTMLCanvasElement, go: () => void) {
    if (typeof IntersectionObserver !== 'undefined') {
      io ??= new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) seen.add(e.target as HTMLCanvasElement); else seen.delete(e.target as HTMLCanvasElement); });
      io.observe(c);
    }
    waiting.set(c, go);
    if (!ticking && typeof requestAnimationFrame !== 'undefined') { ticking = true; requestAnimationFrame(step); }
    else if (typeof requestAnimationFrame === 'undefined') { waiting.delete(c); go(); }
  }
  function drop(c: HTMLCanvasElement) { waiting.delete(c); seen.delete(c); io?.unobserve(c); }
</script>

<script lang="ts">
  // A light's live preview: its micro show on the 3D stage's models (stage3d/preview.ts), drawn
  // while it's on the screen. three.js comes with the first one (it's big); until then, and where
  // there's no WebGL, the tile shows its dark room and an icon.
  import { onDestroy } from 'svelte';
  import type { FixtureType } from '../model/types';
  import type { PreviewHandle } from '../stage3d/preview';
  import type { Focus } from '../stage3d/microShow';

  let { type, mode = '', hover = false, copies = 1, focus = 'all', extra, wall = false, ondoes }: { type: FixtureType | undefined; mode?: string; hover?: boolean; copies?: number; focus?: Focus; wall?: boolean; extra?: FixtureType; ondoes?: (d: string[]) => void } = $props();
  let canvas = $state<HTMLCanvasElement>();
  let h: PreviewHandle | null = null, gone = false;
  let ro: ResizeObserver | undefined;

  // the picture at the canvas's size on the screen (a bit sharper on a sharp screen, not much: there are many)
  function fit() {
    if (!canvas) return;
    const r = Math.min(1.5, window.devicePixelRatio || 1), w = Math.max(1, Math.round(canvas.clientWidth * r)), hh = Math.max(1, Math.round(canvas.clientHeight * r));
    if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh; }
  }
  $effect(() => {
    const c = canvas, t = type;
    if (!c || !t || h) return;
    fit();
    ro = new ResizeObserver(fit); ro.observe(c);
    // (built one after another, a few milliseconds a frame, the ones on screen first: all of a dialog's
    // tiles at once held the page for a second on a slow laptop, the letters typed in its search with it)
    void import('../stage3d/preview').then((m) => {
      if (gone || !canvas || !type) return;
      later(canvas, () => {
        if (gone || !canvas || !type || h) return;
        h = m.preview(canvas, { type, mode, copies, focus, extra, wall });
        ondoes?.(h.does);
      });
    }).catch((e) => console.warn('LuxDMX: the light preview could not be loaded', e));     // (the tile stays without its picture)
  });
  $effect(() => { const t = type, md = mode, n = copies, f = focus, x = extra, wl = wall; if (h && t) { h.set({ type: t, mode: md, copies: n, focus: f, extra: x, wall: wl }); ondoes?.(h.does); } });
  $effect(() => { h?.hover(hover); });
  onDestroy(() => { gone = true; if (canvas) drop(canvas); ro?.disconnect(); h?.destroy(); });
</script>

<canvas class="pv" bind:this={canvas} aria-hidden="true"></canvas>

<style>
  .pv { display: block; width: 100%; height: 100%; background: radial-gradient(ellipse at 50% 30%, #161a22 0%, #07090d 70%); }
</style>
