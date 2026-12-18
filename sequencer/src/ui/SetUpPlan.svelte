<script lang="ts">
  // The stage from above for setting lights up: the marks (drag them), the lights and where each
  // beam lands, as big as it is. A drag on the picture pushes the lit circle about; `onspot`: a click
  // says where it should go. The audience is at the bottom.
  import type { Room, V3 } from '../stage3d/geometry';
  import type { StageMark } from '../model/types';

  let { room, front, marks, markOn, lights, onmark, onmove, onpush, onspot, spot }: {
    room: Room; front: number; marks: StageMark[]; markOn?: string;
    lights: { id: string; name: string; p: V3; cur: boolean; good: boolean; pool?: { at: V3; edge: V3[] }; lit: boolean }[];
    onmark?: (id: string) => void; onmove?: (id: string, x: number, z: number, done: boolean) => void;
    onpush?: (dx: number, dz: number) => void; onspot?: (x: number, z: number) => void; spot?: V3;
  } = $props();
  let svg = $state<SVGSVGElement>();
  const x0 = $derived(-room.W / 2 - 1.5), z0 = $derived(room.zc - room.D / 2 - 1.5), z1 = $derived(Math.max(front, room.zc + room.D / 2) + 1.8);
  const box = $derived(`${x0} ${z0} ${room.W + 3} ${z1 - z0}`);
  const u = $derived((room.W + 3) / 100);            // (a hundredth of the width: lines and letters as big in every room)
  const at = (e: PointerEvent) => { const m = svg!.getScreenCTM()!.inverse(), p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return { x: p.x, z: p.y }; };
  let drag: { id?: string; x: number; z: number; moved: boolean } | null = null;
  function down(e: PointerEvent, id?: string) {
    if (e.button) return;
    e.stopPropagation();
    svg!.setPointerCapture(e.pointerId);
    drag = { id, ...at(e), moved: false };
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    const p = at(e), dx = p.x - drag.x, dz = p.z - drag.z;
    if (!drag.moved && Math.hypot(dx, dz) < u) return;
    // (marks that don't move here: the circle often stands on one, the drag is the circle's)
    if (drag.id && onmove) { drag.moved = true; onmove(drag.id, p.x, p.z, false); }
    else if (onpush) { drag.moved = true; onpush(dx, dz); drag.x = p.x; drag.z = p.z; }
  }
  function up(e: PointerEvent) {
    const d = drag; drag = null;
    if (!d) return;
    const p = at(e);
    if (d.id) { if (d.moved) { if (onmove) onmove(d.id, p.x, p.z, true); } else onmark?.(d.id); }
    else if (!d.moved) onspot?.(p.x, p.z);
  }
</script>

<!-- (a picture to drag on: everything it does has its buttons and number fields next to it) -->
<svg bind:this={svg} viewBox={box} class="plan" class:aims={!!onspot} class:push={!!onpush} role="img" aria-label="The stage from above, the audience at the bottom"
  onpointerdown={(e) => down(e)} onpointermove={move} onpointerup={up} onpointercancel={() => (drag = null)}>
  {#if room.deck.x > 0}<rect x={-room.deck.x} y={room.deck.z0} width={room.deck.x * 2} height={room.deck.z1 - room.deck.z0} class="deck" stroke-width={u * 0.4} />{/if}
  {#each room.truss as t, i (i)}<line x1={-room.W / 2} x2={room.W / 2} y1={t.z} y2={t.z} class="truss" stroke-width={u * 0.9} />{/each}
  <text x="0" y={z1 - u * 1.6} text-anchor="middle" font-size={u * 3.4} class="aud">the audience</text>
  {#each lights as l (l.id)}
    {#if l.pool && l.lit}
      <line x1={l.p.x} y1={l.p.z} x2={l.pool.at.x} y2={l.pool.at.z} class="ray" class:cur={l.cur} stroke-width={u * 0.3} />
      <polygon points={l.pool.edge.map((e) => `${e.x.toFixed(2)},${e.z.toFixed(2)}`).join(' ')} class="pool" class:cur={l.cur} stroke-width={u * 0.35} data-pool={l.name} />
    {/if}
  {/each}
  {#each marks as m, i (m.id)}
    <g class="mk" class:on={m.id === markOn} class:drags={!!onmove} onpointerdown={(e) => down(e, m.id)} role="presentation">
      <circle cx={m.p.x} cy={m.p.z} r={u * 4} fill="transparent" />
      <path d="M{m.p.x - u * 2} {m.p.z}h{u * 4}M{m.p.x} {m.p.z - u * 2}v{u * 4}" stroke-width={u * 0.6} />
      <text x={m.p.x + u * 1.4} y={m.p.z - u * 1.2} font-size={u * 3.6}>{i + 1}</text>
    </g>
  {/each}
  {#each lights as l (l.id)}<circle cx={l.p.x} cy={l.p.z} r={u * 1.5} class="hd" class:cur={l.cur} class:good={l.good} stroke-width={u * 0.4}><title>{l.name}</title></circle>{/each}
  {#if spot}<circle cx={spot.x} cy={spot.z} r={u * 2} class="spot" stroke-width={u * 0.6} />{/if}
</svg>

<style>
  .plan { width: 100%; max-height: 46vh; background: #0b0f15; border-radius: 8px; touch-action: none; user-select: none; display: block; }
  .aims { cursor: crosshair; } .push { cursor: grab; } .push:active { cursor: grabbing; }
  .deck { fill: #1c232d; stroke: #3a4452; } .truss { stroke: #2c3542; } .aud { fill: #5d6b7d; }
  .mk { cursor: pointer; } .mk.drags { cursor: move; } .mk path { stroke: #9aa7b8; } .mk text { fill: #9aa7b8; } .mk.on path { stroke: var(--orange); } .mk.on text { fill: var(--orange); font-weight: 700; }
  .hd { fill: #5d6b7d; stroke: #0b0f15; } .hd.good { fill: var(--green); } .hd.cur { stroke: var(--orange); }
  .pool { fill: #ffffff22; stroke: #ffffff88; pointer-events: none; } .pool.cur { fill: #ffaa1c33; stroke: var(--orange); }
  .ray { stroke: #ffffff33; pointer-events: none; } .ray.cur { stroke: #ffaa1c66; }
  .spot { fill: none; stroke: var(--accent); pointer-events: none; }
</style>
