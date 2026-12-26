<script lang="ts">
  // A group as one surface (R39-5): its lights' LEDs one picture, so text, a picture or plasma runs
  // across a wall of strips or panels side by side instead of on each light alone. Laid out from
  // where the lights hang (the plan, the 3D stage); each light's place, turn and mirror by hand
  // here. The picture shows each light's LEDs where they land, its first LED marked, live colours.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { lookColor } from '../engine/cuelook';
  import { cellLookAt } from '../engine/resolve';
  import { lightGrid, surfaceOf, turned, turnedSize } from '../model/pixelSurface';
  import type { SurfacePlace } from '../model/types';

  let { id, onclose }: { id: string; onclose: () => void } = $props();
  const g = $derived(app.show.groups.find((x) => x.id === id));
  $effect(() => { if (!g) onclose(); });
  const lights = $derived(g ? g.fixtures.map((fid) => app.show.fixtures.find((f) => f.id === fid)).filter((f) => !!f && !!app.modeOf(f.id)) : []);
  const modes = $derived(new Map(lights.map((f) => [f!.id, app.modeOf(f!.id)])));
  const map = $derived(g?.surface ? surfaceOf(g, new Map(lights.map((f) => [f!.id, f!])), modes) : undefined);
  // (lights with one cell count as one pixel: a grid of PARs can be a surface too)
  const pixels = $derived(lights.reduce((a, f) => a + lightGrid(f, app.modeOf(f!.id)).gx.length, 0));
  const TURN_SAID: [number, string][] = [[0, 'as it is'], [90, 'a quarter right'], [180, 'upside down'], [270, 'a quarter left']];
  const placeOf = (fid: string): SurfacePlace => g?.surface?.at[fid] ?? { x: 0, y: 0 };
  function set(fid: string, k: keyof SurfacePlace, v: number | boolean) {
    const p = { ...placeOf(fid) } as SurfacePlace & Record<string, unknown>;
    if (k === 'flip') { if (v) p.flip = true; else delete p.flip; }
    else if (k === 'turn') { if (v) p.turn = v as 90 | 180 | 270; else delete p.turn; }
    else p[k] = Math.max(0, Math.round(v as number));
    app.placeOnSurface(id, fid, p);
  }
  // where a strip's first LED ends up on it, in words
  const firstSaid = (w: number, p: SurfacePlace) => { const [x, y] = turned(0, 0, w, 1, p.turn ?? 0, !!p.flip), [tw] = turnedSize(w, 1, p.turn ?? 0); return tw === 1 ? (y > 0 ? 'at the bottom' : 'at the top') : x > 0 ? 'on the right' : 'on the left'; };
  const num = (e: Event) => (e.target as HTMLInputElement).valueAsNumber;

  // ---- the picture: every LED where it lands, in its light's live colour (dark ones in its own tint)
  let canvas = $state<HTMLCanvasElement>();
  const TINTS = ['#ff6b6b', '#4dabf7', '#69db7c', '#ffd43b', '#da77f2', '#ffa94d', '#38d9a9', '#f783ac'];
  $effect(() => {
    const cv = canvas, m = map, drawn = app.drawn;
    if (!cv || !m || !g) return;
    const W = Math.max(1, m.w), H = Math.max(1, m.h), k = Math.max(2, Math.min(18, Math.floor(560 / W), Math.floor(260 / H)));
    cv.width = W * k; cv.height = H * k;
    const c = cv.getContext('2d');
    if (!c) return;
    c.fillStyle = '#0b0f15'; c.fillRect(0, 0, cv.width, cv.height);
    lights.forEach((f, li) => {
      const first = m.first.get(f!.id), n = m.cells.get(f!.id) ?? 0;
      if (first === undefined) return;
      for (let i = 0; i < n; i++) {
        const at = first + i, x = m.places.gx[at], y = H - 1 - m.places.gy[at];
        const look = lookColor(cellLookAt(drawn[f!.id], i, n) ?? drawn[f!.id]);
        c.fillStyle = look.glow > 0.03 ? look.css : TINTS[li % TINTS.length] + '55';
        c.fillRect(x * k + 1, y * k + 1, Math.max(1, k - 2), Math.max(1, k - 2));
        if (i === 0) { c.strokeStyle = '#fff'; c.lineWidth = 1; c.strokeRect(x * k + 0.5, y * k + 0.5, k - 1, k - 1); }
      }
    });
  });
</script>

<Modal title="One surface: {g?.name ?? ''}" {onclose} wide>
  {#if g}
    <div class="sd">
      <label class="on"><input type="checkbox" checked={!!g.surface} onchange={(e) => app.setSurface(id, (e.target as HTMLInputElement).checked)} />
        These lights are one surface <span class="faint">(a wall of strips, panels side by side)</span></label>
      {#if !g.surface}
        <p class="faint">Now each light plays an effect on its own: text on sixteen strips comes out as sixteen times the same line, two panels show the same thing twice. As one surface, text, pictures, video, plasma and the pixel shows on this group run across all {lights.length} lights ({pixels} pixels).</p>
      {:else if map}
        <p class="sum" data-testid="surface-size"><b>{map.w} × {map.h} pixels</b>, {lights.length} light{lights.length === 1 ? '' : 's'}. Effects on {g.name} draw across all of it. Laid out from where the lights hang; put a light right below if it isn't.</p>
        <canvas bind:this={canvas} class="pic" aria-label="The surface: each light's LEDs where they land, its first LED framed in white"></canvas>
        <div class="row"><button onclick={() => app.surfaceFromPlan(id)}><Icon name="update" />Lay out from the stage again</button><span class="faint">(after moving lights on the plan or in 3D)</span></div>
        <table class="places">
          <thead><tr><th>Light</th><th>Column</th><th>Row</th><th>Turned</th><th>Mirrored</th><th class="faint">Size</th></tr></thead>
          <tbody>
            {#each lights as f (f!.id)}
              {@const p = placeOf(f!.id)}
              {@const gr = lightGrid(f, app.modeOf(f!.id))}
              {@const sz = turnedSize(gr.w, gr.h, p.turn ?? 0)}
              <tr data-light={f!.name}>
                <td>{f!.name}</td>
                <td><input type="number" min="1" value={p.x + 1} aria-label="Column of {f!.name}" onchange={(e) => set(f!.id, 'x', num(e) - 1)} /></td>
                <td><input type="number" min="1" value={p.y + 1} aria-label="Row of {f!.name}" onchange={(e) => set(f!.id, 'y', num(e) - 1)} /></td>
                <td><select aria-label="How {f!.name} is turned" value={String(p.turn ?? 0)} onchange={(e) => set(f!.id, 'turn', +(e.target as HTMLSelectElement).value)}>
                  {#each TURN_SAID as [t, said] (t)}<option value={String(t)}>{said}</option>{/each}</select></td>
                <td><input type="checkbox" checked={!!p.flip} aria-label="{f!.name} mirrored" onchange={(e) => set(f!.id, 'flip', (e.target as HTMLInputElement).checked)} /></td>
                <td class="faint">{sz[0]} × {sz[1]}{gr.h === 1 && gr.w > 1 ? ` (first LED ${firstSaid(gr.w, p)})` : ''}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        <p class="faint">Columns and rows count in LEDs from the top left. Turned: how the light sits compared to its own picture (a strip standing up with its first LED at the bottom is a quarter left).</p>
      {/if}
    </div>
  {/if}
</Modal>

<style>
  .sd { display: flex; flex-direction: column; gap: .55rem; }
  .on { display: flex; align-items: center; gap: .45rem; font-weight: 550; }
  .sum { margin: 0; }
  .pic { max-width: 100%; image-rendering: pixelated; border: 1px solid var(--line); border-radius: 6px; align-self: flex-start; }
  .places { border-collapse: collapse; font-size: .85rem; }
  .places th { text-align: left; color: var(--muted); font-weight: 500; padding: .15rem .4rem; }
  .places td { padding: .15rem .4rem; }
  .places input[type='number'] { width: 5.5em; }
  .row { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
</style>
