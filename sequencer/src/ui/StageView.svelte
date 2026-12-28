<script lang="ts">
  import { say } from './pointer.svelte';
  import { showOff } from './showOff';
  // The stage as you'd see it: every fixture where it hangs, drawn as what it is, in its live colour.
  // Moving heads throw a beam (pan turns it, tilt makes it longer), pixel bars show their cells,
  // fog puffs, a strobe flashes. Select by clicking, Shift/Ctrl-clicking or dragging a box; drag a
  // fixture to move it.
  import Icon from './Icon.svelte';
  import Help from './Help.svelte';
  import { load } from '../perf/load.svelte';
  import LoadMeter from './LoadMeter.svelte';
  import { app } from '../app.svelte';
  import { ui, roving } from './ui.svelte';
  import { lookColor } from '../engine/cuelook';
  import { fixtureActions, fixtureMenu } from './actions';
  import { EFFECT_MAP } from '../engine/effects';
  import type { Fixture, Resolved } from '../model/types';
  import { roomFor } from '../stage3d/geometry';
  import { machineryOf, type Machinery } from '../model/library';
  import { bestLabels, type At } from './stageLabels';
  import StageSymbol from './StageSymbol.svelte';
  import StageSaid from './StageSaid.svelte';
  import { cellAt } from './shapeImage';
  import { drawPlan, forgetPlanLights, hitHalfOf, PLAN_CANVAS_FROM, type PlanLight } from './planCanvas';

  // compact: no toolbar. readonly: only to look at (the Live page): zoom and pan, no selecting or moving.
  // blindChip: says "Blind: only here" itself (the Live page has its own, one you can press)
  // the soft glows and pools: not at the lowest quality (perf/load.svelte.ts)
  const blur = $derived(load.level2d > 0);
  // the moving bits (fog puffs breathing, a strobe flashing): only at the best quality, they make the
  // browser redraw the whole plan every frame
  const moving = $derived(load.level2d > 1);
  // (a big rig: drawn on one canvas, R39-6, see paintPlan)
  const big = $derived(app.show.fixtures.length >= PLAN_CANVAS_FROM);
  let { compact = false, readonly = false, blindChip = true }: { compact?: boolean; readonly?: boolean; blindChip?: boolean } = $props();
  // The drawing is H units high and as wide as the panel's shape (so it fills it, no letterbox).
  // `px` is how many drawing units one screen pixel is: labels and symbols are sized in screen
  // pixels, so they stay readable whatever the panel size or zoom.
  const H = 560;
  let view = $state({ x: 0, y: 0, k: 1 });       // zoom and pan
  let box = $state({ w: 1000, h: 560 });
  const W = $derived(Math.max(300, Math.round(H * box.w / Math.max(1, box.h))));
  const px = $derived(H / Math.max(1, box.h) / view.k);
  // the plan in metres: the room's stage (the hall's 14 x 9 m, the pub's, your own stage's size): a
  // tick a metre along the back edge and the side, a longer one every 5
  const stageM = $derived(roomFor(app.show.settings.stage3d));
  const mTicks = (n: number) => Array.from({ length: Math.floor(n + 1e-6) + 1 }, (_, i) => i);
  const mSaid = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} m`;
  let area = $state<HTMLDivElement>();
  $effect(() => {
    if (!area) return;
    const ro = new ResizeObserver(([e]) => { const r = e.contentRect; if (r.width > 0 && r.height > 0) box = { w: r.width, h: r.height }; });
    ro.observe(area);
    return () => ro.disconnect();
  });
  let svg = $state<SVGSVGElement>();
  let movedFrom: Fixture[] = [];   // the lights as they were when the drag began (their beams: app.lightsMoved)
  let drag: { ids: string[]; start: { x: number; y: number }; orig: Record<string, { x: number; y: number }>; moved: boolean; cell?: number; prev?: string | null } | null = null;
  let band = $state<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  let labels = $state(true), addrs = $state(false);

  // Screen -> stage coordinates (0..1), through the SVG's own transform: the drawing is letterboxed
  // inside the element, so the element's box isn't the stage's box.
  const pt = (e: PointerEvent) => {
    const m = svg!.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: q.x / W, y: q.y / H };
  };
  // Lights on the same spot of the plan (shelves above each other on a wall, seen from above): the
  // click lands on the top one, so the others couldn't be picked here. Clicked again, the next one
  // in the stack. (in groups of a few screen pixels, only where there's more than one)
  const stacks = $derived.by(() => {
    const at = new Map<string, string[]>(), cell = 5 * px;
    for (const f of app.show.fixtures) {
      const k = `${Math.round((f.x * W) / cell)},${Math.round((f.y * H) / cell)}`;
      const l = at.get(k); if (l) l.push(f.id); else at.set(k, [f.id]);
    }
    const of = new Map<string, string[]>();
    for (const l of at.values()) if (l.length > 1) for (const id of l) of.set(id, l);
    return of;
  });
  function downFixture(e: PointerEvent, id: string) {
    if (readonly) return;                          // (Live only looks: a pinch or a pan starting on a light is the plan's)
    e.stopPropagation();
    if (e.button !== 0) return;                    // right-click: the menu, the selection stays
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const multi = ui.adding(e);
    // (the one light picked before, and whether it's under this one: then it's the one picked up)
    const prev = app.selected.length === 1 ? app.selected[0] : null;
    const under = !multi && prev && prev !== id && stacks.get(id)?.includes(prev) ? prev : null;
    if (multi) app.select(id, true);
    else if (!under && !app.selected.includes(id)) app.select(id, false);
    const lead = under ?? id;
    const ids = app.selected.includes(lead) ? [...app.selected] : [lead];
    const orig: Record<string, { x: number; y: number }> = {};
    for (const f of app.show.fixtures) if (ids.includes(f.id)) orig[f.id] = { x: f.x, y: f.y };
    // (Alt on one of its pixels: that cell, picked or let go on release if it didn't move)
    // (a long strip drawn as one picture: the cell under the pointer, from where along it is)
    // (a ring or a matrix drawn as one picture: the dot under the pointer, if it's on one)
    const shape = e.altKey ? (e.target as Element).closest('[data-shape]') : null, hr = shape?.getBoundingClientRect(), at = shape && app.placesOf(shape.getAttribute('data-fx')!);
    const strip = e.altKey && !shape ? (e.target as Element).closest('[data-cells]') : null, sr = strip?.getBoundingClientRect();
    const hit = at && hr?.width && hr.height ? cellAt(at, (e.clientX - hr.left) / hr.width, (e.clientY - hr.top) / hr.height) : null;
    const cell = shape ? (hit == null ? null : String(hit))
      : strip && sr?.width ? String(Math.min(+strip.getAttribute('data-cells')! - 1, Math.floor(((e.clientX - sr.left) / sr.width) * +strip.getAttribute('data-cells')!)))
      : e.altKey ? (e.target as Element).closest('[data-cell]')?.getAttribute('data-cell') : null;
    drag = { ids, start: pt(e), orig, moved: false, prev, ...(cell != null ? { cell: +cell } : {}) };
    movedFrom = $state.snapshot(app.show.fixtures.filter((f) => ids.includes(f.id))) as Fixture[];
  }
  // Dragging snaps to the lines of the other lights (same row, same column), like the guides in a
  // drawing program; Alt drags freely. The guides show while it snaps.
  let guides = $state<{ x?: number; y?: number }>({});
  function moveFixture(e: PointerEvent) {
    if (!drag || readonly) return;
    const p = pt(e);
    let dx = p.x - drag.start.x, dy = p.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) < 0.004) return;
    // (one undo step for the whole drag, back to where it started: no save in between makes a
    // step out of a point on the way, as the 3D stage's handles do)
    if (!drag.moved) { app.checkpoint(); app.holdUndo = true; }
    drag.moved = true;
    const g: { x?: number; y?: number } = {};
    if (!e.altKey) {
      const lead = drag.orig[drag.ids[0]], tx = lead.x + dx, ty = lead.y + dy;
      const others = app.show.fixtures.filter((f) => !drag!.ids.includes(f.id));
      const near = (v: number, key: 'x' | 'y', tol: number) => others.reduce<number | undefined>((best, f) => (Math.abs(f[key] - v) < tol && (best === undefined || Math.abs(f[key] - v) < Math.abs(best - v)) ? f[key] : best), undefined);
      // within 7 screen pixels
      const sx = near(tx, 'x', 7 * px / W), sy = near(ty, 'y', 7 * px / H);
      if (sx !== undefined) { dx += sx - tx; g.x = sx; }
      if (sy !== undefined) { dy += sy - ty; g.y = sy; }
    }
    guides = g;
    for (const id of drag.ids) app.moveFixture(id, drag.orig[id].x + dx, drag.orig[id].y + dy);
    if (big) nudged++;
  }
  // (a drag the browser broke off, a finger taken for a scroll: the undo step closes all the same)
  function endDrag() { if (drag?.moved) { app.holdUndo = false; app.markDirty(0); } drag = null; guides = {}; }
  function upFixture(e: PointerEvent, id: string) {
    if (readonly) return;
    // Alt-click on a pixel (no drag): pick that cell on this light (and the selected ones shaped like it)
    if (drag && !drag.moved && drag.cell !== undefined) {
      if (!app.selected.includes(id)) app.select(id, false);
      const now = app.cellsPicked(id), k = drag.cell;
      app.selectCells(now.includes(k) ? now.filter((x) => x !== k) : [...now, k].sort((a, b) => a - b));
    } else if (drag && !drag.moved && !ui.adding(e)) {
      const st = stacks.get(id);
      app.select(st && drag.prev && st.includes(drag.prev) ? st[(st.indexOf(drag.prev) + 1) % st.length] : id, false);
    }
    if (drag?.moved) { app.holdUndo = false; app.markDirty(0); if (drag.cell == null) app.lightsMoved(movedFrom); }
    movedFrom = [];
    drag = null; guides = {};
  }
  // Arrow keys nudge the selected lights on the stage (Shift: bigger steps), like any drawing tool.
  function stageKey(e: KeyboardEvent) {
    // like the lists: Esc clears the selection, Ctrl+A takes every light, Delete removes the selected
    if (!readonly && ui.modal !== 'patchCheck') {
      if (e.key === 'Escape' && app.selected.length) { e.preventDefault(); e.stopPropagation(); app.selectNone(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); app.selectAll(); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && app.selected.length) { e.preventDefault(); fixtureActions.remove(); return; }
    }
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || readonly || ui.modal === 'patchCheck' || !app.selected.length || e.ctrlKey || e.metaKey || e.altKey) return;   // the check's arrows step it
    e.preventDefault();
    if (!e.repeat) app.checkpoint();                   // each press is an undo step (a held key, one)
    const step = e.shiftKey ? 0.05 : 0.01;
    for (const f of app.show.fixtures) if (app.selected.includes(f.id)) app.moveFixture(f.id, f.x + d[0] * step, f.y + d[1] * step);
    if (big) nudged++;
    app.markDirty();
  }
  // ---- zoom and pan: wheel or pinch zooms around the pointer, middle button or two fingers pan.
  // (a margin round what's in view, the same share each way so nothing stretches: a light at the very
  // edge of the plan, its label and a machine's chip, stays whole instead of half cut off)
  const EDGE = 0.035;
  const vbn = $derived.by(() => {
    const w = W / view.k, h = H / view.k, mx = w * EDGE, my = h * EDGE;
    return { x: +(view.x - mx).toFixed(1), y: +(view.y - my).toFixed(1), w: +(w + 2 * mx).toFixed(1), h: +(h + 2 * my).toFixed(1) };
  });
  const vb = $derived(`${vbn.x} ${vbn.y} ${vbn.w} ${vbn.h}`);
  function zoomAt(px: number, py: number, k: number) {     // px, py in stage units (0..W, 0..H)
    k = Math.max(1, Math.min(8, k));
    const x = px - (px - view.x) * view.k / k, y = py - (py - view.y) * view.k / k;
    view = { k, x: Math.max(0, Math.min(W - W / k, x)), y: Math.max(0, Math.min(H - H / k, y)) };
  }
  // (onwheel isn't passive in Svelte 5 (only touchstart and touchmove are): preventDefault keeps
  // the page from scrolling while the plan zooms)
  function wheel(e: WheelEvent) {
    e.preventDefault();
    const p = pt(e as unknown as PointerEvent);
    zoomAt(p.x * W, p.y * H, view.k * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0018)));
  }
  const touches = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; k: number; cx: number; cy: number } | null = null;
  let pan: { x: number; y: number; vx: number; vy: number } | null = null;
  function panBy(dxPx: number, dyPx: number) {
    const r = svg!.getBoundingClientRect(), scale = Math.max(W / r.width, H / r.height) * (1 + 2 * EDGE) / view.k;
    view = { ...view, x: Math.max(0, Math.min(W - W / view.k, view.x - dxPx * scale)), y: Math.max(0, Math.min(H - H / view.k, view.y - dyPx * scale)) };
  }

  function downBg(e: PointerEvent) {
    if (e.button === 2) return;
    svg!.setPointerCapture(e.pointerId);
    if (e.pointerType === 'mouse') svg!.focus({ preventScroll: true });     // (its keys: Esc, Ctrl+A, Delete, arrows)
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {                 // second finger: pinch / pan instead of a selection box
        band = null;
        const [a, b] = [...touches.values()];
        const m = pt({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 } as PointerEvent);
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k, cx: m.x * W, cy: m.y * H };
        return;
      }
    }
    if (e.button === 1) { e.preventDefault(); pan = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; return; }
    if (readonly) return;                          // Live: zoom and pan, no selecting
    const p = pt(e);
    band = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
    if (!ui.adding(e)) app.selectNone();
  }
  function moveBg(e: PointerEvent) {
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
      const before = touches.get(e.pointerId)!;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && touches.size === 2) {
        const [a, b] = [...touches.values()];
        zoomAt(pinch.cx, pinch.cy, pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, pinch.d));
        panBy((e.clientX - before.x) / 2, (e.clientY - before.y) / 2);
        return;
      }
    }
    if (pan) { panBy(e.clientX - pan.x, e.clientY - pan.y); pan = { ...pan, x: e.clientX, y: e.clientY }; return; }
    if (band) { const p = pt(e); band = { ...band, x1: p.x, y1: p.y }; }
  }
  function upBg(e?: PointerEvent) {
    if (e) touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    pan = null;
    if (!band) return;
    const [xa, xb] = [Math.min(band.x0, band.x1), Math.max(band.x0, band.x1)], [ya, yb] = [Math.min(band.y0, band.y1), Math.max(band.y0, band.y1)];
    if (xb - xa > 0.005 || yb - ya > 0.005)
      app.selected = [...new Set([...app.selected, ...app.show.fixtures.filter((f) => f.x >= xa && f.x <= xb && f.y >= ya && f.y <= yb).map((f) => f.id)])];
    band = null;
  }
  // The Live stage only looks: its menus have the view items, and nothing at all while locked for
  // the show (a long press on a touch screen is a right-click, and must not lead out of the lock).
  const viewItems = () => [
    { label: labels ? 'Hide names' : 'Show names', icon: 'eye', run: () => { labels = !labels; } },
    { label: addrs ? 'Hide DMX addresses' : 'Show DMX addresses', icon: 'grid', run: () => { addrs = !addrs; } },
    { label: 'Show the whole stage', icon: 'eye', disabled: view.k === 1, run: () => { view = { x: 0, y: 0, k: 1 }; } },
  ];
  function fxMenu(e: MouseEvent, id: string) {
    e.stopPropagation();
    if (readonly) { e.preventDefault(); if (!app.locked) ui.openMenu(e, viewItems()); return; }
    const items = fixtureMenu(id);
    if (app.selected.length > 1) items.splice(1, 0, ...arrangeItems());
    ui.openMenu(e, items);
  }
  function bgMenu(e: MouseEvent) {
    if (readonly) { e.preventDefault(); if (!app.locked) ui.openMenu(e, viewItems()); return; }
    ui.openMenu(e, [
      { label: 'Select all', icon: 'check', keys: 'Ctrl+A', run: () => app.selectAll() },
      { label: 'Select none', icon: 'close', keys: 'Esc', run: () => app.selectNone() },
      { label: 'Invert the selection', icon: 'loop', run: invert },
      ...(app.selected.length > 2 ? [{ label: 'Every 3rd of the selection', icon: 'check' as const, run: () => app.thinSelection(3, 0) }] : []),
      { sep: true },
      ...viewItems(),
      { sep: true },
      ...arrangeItems(),
      { sep: true },
      { label: app.show.settings.stage?.image ? 'Change the background picture…' : 'Background picture (a plan or photo of the room)…', icon: 'image', run: () => imgInput?.click() },
      ...(app.show.settings.stage?.image ? [{ label: 'Remove the background picture', icon: 'close', run: () => app.setStageImage(null) }] : []),
      { label: 'Add fixtures…', icon: 'plus', run: () => (ui.modal = 'addFixtures') },
    ]);
  }
  let imgInput = $state<HTMLInputElement>();
  const arrangeItems = () => {
    const off = app.selected.length < 2;
    return [
      { label: 'Line up the selected lights in a row', icon: 'right', disabled: off, run: () => app.arrange('row') },
      { label: '… in an arc', icon: 'update', disabled: off, run: () => app.arrange('arc') },
      { label: '… in a circle', icon: 'record', disabled: off, run: () => app.arrange('circle') },
      { label: '… in a grid', icon: 'live', disabled: off, run: () => app.arrange('grid') },
    ];
  };
  // A preset dragged from the Presets panel onto a light: that light (or, if it's selected, the
  // whole selection) gets it.
  let dropFx = $state<string | null>(null);
  const isPreset = (e: DragEvent) => e.dataTransfer?.types.includes('application/x-luxdmx-preset');
  function presetDrop(e: DragEvent, id: string) {
    const p = e.dataTransfer?.getData('application/x-luxdmx-preset');
    dropFx = null;
    if (!p) return;
    e.preventDefault();
    const to = app.selected.includes(id) ? app.selected : [id];
    const pre = app.show.presets.find((x) => x.id === p);
    if (!app.applyPreset(p, to)) return;
    // A running effect of the same kind paints over it: say so, or it looks like nothing happened.
    const cat = pre?.kind === 'position' ? 'move' : pre?.kind;
    const over = app.effectsOn(to).filter((e) => EFFECT_MAP.get(e.kind)?.category === cat);
    const byHand = over.filter((e) => app.liveFx.includes(e.id));
    ui.toast(`${pre?.name} on ${to.length > 1 ? `${to.length} lights` : app.show.fixtures.find((f) => f.id === id)?.name}${over.length ? `, but ${over.map((e) => e.name).join(', ')} ${over.length > 1 ? 'are' : 'is'} running over it` : ''}`,
      over.length ? 5000 : 2200, byHand.length ? { label: `Stop ${byHand.length > 1 ? 'them' : byHand[0].name}`, run: () => { for (const e of byHand) app.toggleEffect(e.id); } } : undefined);
  }
  const invert = () => { app.selected = app.show.fixtures.filter((f) => !app.selected.includes(f.id)).map((f) => f.id); };
  // Symbol radius in drawing units: 11-22 screen pixels (bigger on touch screens).
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  // Zooming in makes them a bit bigger too (not as much as the room: they'd overlap again).
  // (and no bigger than the room between neighbours on the screen: a tablet held upright squeezes
  // the plan's width, and a row of heads became one blob. A quarter of the lights may be closer
  // than that: two hung together don't shrink the rest.)
  const room = $derived.by(() => {
    const fx = app.show.fixtures;
    if (fx.length < 2) return Infinity;
    const near = fx.map((f) => { let d = Infinity; for (const o of fx) if (o !== f) d = Math.min(d, Math.hypot((o.x - f.x) * box.w, (o.y - f.y) * box.h)); return d; }).sort((a, b) => a - b);
    return near[Math.floor(near.length / 4)];
  });
  // half the 44 px a finger needs, in drawing units (touch screens only)
  // (the plan's margin round what's in view counted: a drawing unit is that much smaller on screen)
  const hitHalf = $derived(coarse ? 22 * px * (1 + 2 * EDGE) : 0);
  const size = $derived(Math.max(coarse ? 16 : 11, Math.min(22, 200 / Math.sqrt(app.show.fixtures.length + 3), room * 0.42)) * px * Math.sqrt(view.k));
  // A pixel bar's half length: 2.2 symbols, but not into the next light along its row (four bars
  // in a row on a narrow plan ran together into one)
  const barHalf = $derived.by(() => {
    const out = new Map<string, number>();
    for (const f of app.show.fixtures) {
      if (app.kinds[f.id] !== 'bar') continue;
      let gap = Infinity;
      for (const o of app.show.fixtures) if (o !== f && Math.abs(o.y - f.y) * H < size * 1.2) gap = Math.min(gap, Math.abs(o.x - f.x) * W);
      out.set(f.id, Math.max(size * 1.1, Math.min(size * 2.2, gap * 0.46)));
    }
    return out;
  });
  // Stage machinery drawn as what it is on the plan: its cloth as wide as it really is (a drop, a
  // curtain: a line across the stage), not a dot
  const machines = $derived.by(() => {
    const out = new Map<string, { how: Machinery; half: number }>();
    for (const f of app.show.fixtures) {
      const t = app.types.get(f.typeId), how = machineryOf(t?.model);
      if (!how || !app.modeOf(f.id)?.channels.some((c) => c.attr === 'hoist')) continue;
      // (its cloth's width: its own, else a curtain track spans its travel, as on the 3D stage)
      const w = f.cloth?.w ?? (how === 'curtain' ? t?.physical?.travel ?? 18 : 18);
      out.set(f.id, { how, half: Math.max(size, (w / 2 / stageM.W) * W) });
    }
    return out;
  });
  const css = (l: Resolved | undefined) => lookColor(l);
  // each light's colour on the plan, once a frame (the glows, the beams and the symbols all use it)
  // (a big rig's canvas works its colours out itself: not this map of 512 every frame, R39-6)
  const cssOf = $derived(big ? new Map<string, { css: string; glow: number }>() : new Map(app.show.fixtures.map((f) => [f.id, css(app.drawn[f.id])])));
  // one universe: addresses as plain numbers ("73", not "0.73", which reads like a decimal)
  const oneUni = $derived(new Set(app.show.fixtures.map((f) => f.universe)).size <= 1);

  // Names that don't run into each other (ui/stageLabels.ts places them).
  // (its number and address with the name when # is on, in the same label: placed as one, so they
  // don't land on each other's or on the names, as they did drawn on their own)
  const addrOf = (f: Fixture) => `${f.num ? `#${f.num} ` : ''}${oneUni ? f.address : `${f.universe}.${f.address}`}`;
  const labelText = (f: Fixture) => [labels ? f.name : '', addrs ? addrOf(f) : ''].filter(Boolean).join('  ');
  // (the names grow with the interface size like every other text: at 140 % for weak eyes they
  // stayed 11 px; a size that doesn't fit falls back as below)
  const lpx = $derived(px * Math.max(1, ui.zoom));
  const halfW = (id: string) => { const k = app.kinds[id]; return machines.get(id)?.half ?? (k === 'bar' ? barHalf.get(id) ?? size * 2.2 : size * (k === 'mover' ? 0.9 : k === 'fog' || k === 'sfx' || k === 'laser' ? 0.8 : 0.72)); };
  const placed = $derived(labels || addrs
    ? bestLabels({ fixtures: app.show.fixtures, selected: app.selected, text: labelText, halfW, size, px, W, H, edge: EDGE, cloth: (id) => machines.has(id) }, lpx)
    : { at: new Map<string, At | null>(), fs: 12 * lpx });
  const labelAt = $derived(placed.at);
  const clashes = $derived(app.clashing());

  // ---- a big rig on one canvas (R39-6): from PLAN_CANVAS_FROM lights the symbols are painted in one
  // go each frame (ui/planCanvas.ts) instead of hundreds of SVG elements the browser restyles; the SVG
  // keeps each light's hit area (click, drag, menu, its name for a screen reader), the labels, and the
  // selected lights' own symbols (up to SEL_SYMBOLS of them: their pixels can be Alt-clicked as before).
  const SEL_SYMBOLS = 24;
  const selSymbols = $derived(!readonly && app.selected.length <= SEL_SYMBOLS);
  let planCv = $state<HTMLCanvasElement>();
  let paintAt = 0, nudged = $state(0);
  let planStatic: { key: string; of: Map<string, Omit<PlanLight, 'f' | 'l' | 'sel'>> } = { key: '', of: new Map() };
  const planOf = (f: Fixture) => { const kind = app.kinds[f.id] ?? 'other'; return { kind, at: kind === 'bar' ? app.placesOf(f.id) : undefined, mc: machines.get(f.id), barW: barHalf.get(f.id) }; };
  $effect(() => {
    if (!big || !planCv || ui.stage3d) return;
    // (what the picture shows: the frame's looks, the view, where the lights are, the selection)
    // (where the lights are: the show's revision, and a drag or a nudge here as it happens)
    void app.drawn; void vbn; void box; void size; void px; void blur; void barHalf; void machines; void app.selected; void app.rev; void nudged;
    if (!paintAt) paintAt = requestAnimationFrame(paintPlan);
  });
  $effect(() => () => { if (paintAt) cancelAnimationFrame(paintAt); paintAt = 0; });
  function paintPlan() {
    paintAt = 0;
    const cv = planCv, ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const dpr = typeof devicePixelRatio === 'number' ? Math.min(2, devicePixelRatio) : 1;
    const cw = Math.max(1, Math.round(box.w * dpr)), chh = Math.max(1, Math.round(box.h * dpr));
    if (cv.width !== cw) cv.width = cw;
    if (cv.height !== chh) cv.height = chh;
    const drawn = app.drawn, sel = new Set(readonly ? [] : app.selected), list: PlanLight[] = [];
    // (what doesn't change from frame to frame, kept while the show and the view stay as they are)
    const sk = `${app.rev}|${app.show.fixtures.length}|${size}`;
    if (planStatic.key !== sk) planStatic = { key: sk, of: new Map() };
    for (const f of app.show.fixtures) {
      let st = planStatic.of.get(f.id);
      if (!st) {
        const p = planOf(f), m = p.kind === 'sfx' || p.kind === 'fog' ? app.modeOf(f.id) : undefined;
        st = { kind: p.kind, at: p.at, cells: p.kind === 'bar' ? app.caps(f.id).cells : 1, mc: p.mc, barW: p.barW,
          sfx: p.kind === 'sfx' ? (['confetti', 'bubbles', 'flame', 'sparks', 'co2'] as const).find((a) => m?.channels.some((ch) => ch.attr === a)) : undefined,
          hazer: p.kind === 'fog' ? !!m?.channels.some((ch) => ch.attr === 'haze') && !m?.channels.some((ch) => ch.attr === 'fog') : undefined };
        planStatic.of.set(f.id, st);
      }
      list.push({ f, ...st, l: drawn[f.id], sel: sel.has(f.id) });
    }
    drawPlan(ctx, list, { W, H, vx: vbn.x, vy: vbn.y, vw: vbn.w, vh: vbn.h, size, px, blur });
    if (list.length < app.show.fixtures.length + 8) forgetPlanLights(new Set(app.show.fixtures.map((f) => f.id)));
  }
</script>

<div class="panel stage-wrap" data-marks="show">
  <div class="row head">
    <h2>Stage</h2>
    <!-- the plan, or the stage in 3D (loaded when first asked for) -->
    <div class="dims" role="group" aria-label="View" use:roving>
      <button class="ghost" class:on={!ui.stage3d} aria-pressed={!ui.stage3d} onclick={() => (ui.stage3d = false)}>2D</button>
      <button class="ghost" class:on={ui.stage3d} aria-pressed={ui.stage3d} onclick={() => (ui.stage3d = true)} title="The stage in 3D: beams, truss, the band; move, turn and aim lights">3D</button>
      <!-- what's on stage in words, under it (for a screen reader it's there either way, R36-7) -->
      <button class="ghost" class:on={ui.stageWords} aria-pressed={ui.stageWords} onclick={() => (ui.stageWords = !ui.stageWords)} title="What's on stage in words, under the stage: by group, level and colour">In words</button>
    </div>
    <!-- (a few lights and nothing on them yet: a show on them at once, to show somebody) -->
    <!-- (a few lights, the tinkerer's: a big rig has its own looks and no room in this row; Ctrl+K has it too) -->
    {#if !app.locked && app.show.fixtures.length && app.show.fixtures.length <= 20 && !app.timeline.playing && !app.show.timeline?.items.length}<button class="ghost showoff" onclick={() => void showOff()} title={app.view === 'live' ? 'Light the room now: your looks on the Autopilot, following the music when it can listen. No song, no sound, your keys still play' : 'A little show on your lights right now: looks on the demo beat, in 3D. Undo takes it back'}>Show it off</button>{/if}
    <!-- (blind with a box connected: what's here isn't what the lights do) -->
    {#if blindChip && app.output === 'blind' && app.bridges.length}<span class="chip blind" title="Blind: you see it here, the lights don't get it. Blind (top right) sends it to the stage.">Blind: only here</span>{/if}
    <Help about="the stage">
      <p>Your rig from above. Every light shows what it's doing right now: colour, brightness, where a moving head points.</p>
      <p>{say('Click a light to select it, Shift or Ctrl to add more, or drag a box around several. Drag a selected light to move it to where it hangs. Group chips select a whole group.')}</p>
    </Help>
    {#if app.selected.length && !readonly}<span class="chip">{app.selected.length} selected</span>{/if}
    <!-- the page's load, the DMX output's timing and the drawing quality -->
    <LoadMeter />
    <span class="grow"></span>
    {#if !compact}
    <div class="toolbar">
      <!-- (a big rig's groups in a strip of their own that scrolls sideways: ten of them took the
           toolbar to three rows on a laptop) -->
      <span class="grps" role="group" aria-label="Select a group" use:roving>
      {#each app.show.groups as g (g.id)}
        <button class="grp" onclick={(e) => app.selectGroup(g.id, ui.adding(e))} title={say('Select the group (Shift adds)')}>{g.name}</button>
      {/each}
      </span>
      <span class="sep"></span>
      <!-- (together: Invert alone took a row of its own beside the 3D) -->
      <span class="tset" role="group" aria-label="Selection" use:roving>
      <button class="ghost" data-selects onclick={() => app.selectAll()} aria-label="Select all">All</button>
      <button class="ghost" data-selects onclick={() => app.selectNone()} aria-label="Select none">None</button>
      <button class="ghost" onclick={invert} title="Invert the selection">Invert</button>
      <!-- (always there, greyed out under two: coming and going they wrapped the toolbar and the plan jumped) -->
      {#if !readonly}
        <button class="ghost" disabled={app.selected.length < 2} onclick={() => app.thinSelection(2, 0)} title="Every other one of the selection, from the first picked (1, 3, 5 …)">Odd</button>
        <button class="ghost" disabled={app.selected.length < 2} onclick={() => app.thinSelection(2, 1)} title="Every other one of the selection, from the second picked (2, 4, 6 …)">Even</button>
      {/if}
      </span>
      <!-- (on a touch screen: a finger has no Shift to add to the selection) -->
      <!-- (and whenever it's on: Console's switch is the same one, and with a mouse it stayed on here with nothing to switch it off) -->
      {#if (coarse || ui.addSel) && !readonly}<button class="ghost" class:on={ui.addSel} aria-pressed={ui.addSel} onclick={() => (ui.addSel = !ui.addSel)} title="On: a tap adds a light or a group to the selection (or takes it out), as Shift does with a mouse">+ Add</button>{/if}
      {#if !ui.stage3d}
      <!-- (the plan's own tools stay together: on a tablet the magnifier wrapped to a line alone) -->
      <span class="tset" role="group" aria-label="Plan" use:roving>
      <span class="sep"></span>
      <button class="ghost" class:on={labels} onclick={() => (labels = !labels)} title="Show the names (with each light's number)" aria-label="Names" aria-pressed={labels}>Aa</button>
      <button class="ghost" class:on={addrs} onclick={() => (addrs = !addrs)} title="Show each light's number (what the console goes by) and DMX address" aria-label="Numbers and DMX addresses" aria-pressed={addrs}>#</button>
      <span class="sep"></span>
      <button class="ghost zoomin" onclick={() => zoomAt(W / 2 / view.k + view.x, H / 2 / view.k + view.y, view.k * 1.4)} title="Zoom in (or the mouse wheel, or pinch)" aria-label="Zoom in"><Icon name="search" size={14} />+</button>
      <!-- (only while zoomed in: a greyed-out "100%" took a toolbar row of its own on a laptop) -->
      {#if view.k > 1}<button class="ghost" onclick={() => { view = { x: 0, y: 0, k: 1 }; }} title="Show the whole stage" aria-label="Fit the stage">{Math.round(view.k * 100)}%</button>{/if}
      </span>
      {/if}
    </div>
    {/if}
  </div>

  <input type="file" accept="image/*" hidden bind:this={imgInput} onchange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''; if (f) app.setStageImage(f).catch(() => ui.toast('That picture could not be read')); }} />
  <div class="area" bind:this={area}>
    {#if ui.stage3d}
      <div class="three">
        {#await import('../stage3d/Stage3D.svelte')}<p class="faint loading">Building the stage…</p>
        {:then m}<m.default {readonly} />
        {:catch}<p class="faint loading">The 3D stage needs WebGL, which this browser doesn't offer here.</p>{/await}
      </div>
    {/if}
    <!-- (not drawn under the 3D stage: hundreds of lights updated every frame for nobody) -->
    {#if !ui.stage3d}
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (an application region: the stage handles its own keys) -->
    <!-- (Live and the timeline only look: one picture, no tab stop, its lights not a hundred buttons;
         the words are under What's on stage, R36-7) -->
    <svg bind:this={svg} viewBox={vb} preserveAspectRatio="none" role={readonly ? 'img' : 'application'} aria-label={readonly ? `The stage plan, ${app.show.fixtures.length} light${app.show.fixtures.length === 1 ? '' : 's'}: in words under What's on stage` : 'Stage'}
         aria-describedby={readonly ? 'stage-said' : 'stage-keys stage-said'} tabindex={readonly ? undefined : 0} onkeydown={stageKey}
         onwheel={wheel} onpointerdown={downBg} onpointermove={(e) => { moveBg(e); moveFixture(e); }} onpointerup={upBg} onpointercancel={upBg} oncontextmenu={bgMenu}>
      {#if !readonly}<desc id="stage-keys">Arrow keys move the selected lights (Shift: bigger steps). Ctrl+A selects every light, Escape none, Delete removes the selected. Drag on the floor to select with a box.</desc>{/if}
      <defs>
        <radialGradient id="floor" cx="50%" cy="0%" r="90%"><stop offset="0" stop-color="#1c2533" /><stop offset="1" stop-color="#090c11" /></radialGradient>
        <filter id="glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="9" /></filter>
        <filter id="pool" x="-60%" y="-120%" width="220%" height="340%"><feGaussianBlur stdDeviation="14" /></filter>
        <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".85" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient>
      </defs>
      <rect width={W} height={H} rx="10" fill="url(#floor)" />
      {#if app.show.settings.stage?.image}
        <image href={app.show.settings.stage.image} x="0" y="0" width={W} height={H} preserveAspectRatio="xMidYMid slice" opacity={app.show.settings.stage.opacity ?? 0.45} pointer-events="none" />
      {/if}
      <rect x="40" y={H - 30} width={W - 80} height="16" rx="4" fill="#ffffff05" stroke="#ffffff0d" />
      <text x={W / 2} y={H - 18} text-anchor="middle" class="edge" font-size={11 * px}>audience</text>
      <g class="dims" pointer-events="none" data-w={stageM.W} data-d={stageM.D}>
        {#each mTicks(stageM.W) as i (i)}<line x1={(i / stageM.W) * W} y1="0" x2={(i / stageM.W) * W} y2={(i % 5 ? 4 : 9) * px} />{/each}
        {#each mTicks(stageM.D) as i (i)}<line x1="0" y1={(i / stageM.D) * H} x2={(i % 5 ? 4 : 9) * px} y2={(i / stageM.D) * H} />{/each}
        <text x={W / 2} y={18 * px} text-anchor="middle" font-size={10 * px}>{mSaid(stageM.W)} wide</text>
        <text transform="translate({16 * px} {H / 2}) rotate(-90)" text-anchor="middle" font-size={10 * px}>{mSaid(stageM.D)} deep</text>
      </g>

      <!-- Light on the floor first (under everything, names included): a soft pool in front of each
           lit PAR or bar (all blurred in one go), the beam of each moving head. -->
      <!-- (not at the lowest quality: blurring is the expensive part of drawing the plan) -->
      {#if big}
        <!-- (a big rig: every light painted on one canvas over the floor, R39-6) -->
        <foreignObject x={vbn.x} y={vbn.y} width={vbn.w} height={vbn.h} pointer-events="none"><canvas bind:this={planCv} class="plancv" data-lights={app.show.fixtures.length}></canvas></foreignObject>
      {/if}
      {#if blur && !big}
      <g filter="url(#pool)" pointer-events="none">
        {#each app.show.fixtures as f (f.id)}
          {@const k = app.kinds[f.id]}
          {#if k === 'par' || k === 'bar' || k === 'dimmer'}
            {@const c = cssOf.get(f.id)!}
            {#if c.glow > 0.04}
              <ellipse cx={f.x * W} cy={f.y * H + size * 1.5} rx={size * (k === 'bar' ? 3.4 : 2.2)} ry={size * 0.9} fill={c.css} opacity={0.18 * Math.min(1, c.glow)} />
            {/if}
          {/if}
        {/each}
      </g>
      {/if}
      {#each big ? [] : app.show.fixtures as f (f.id)}
        {@const k = app.kinds[f.id]}
        {#if k === 'mover'}
          {@const l = app.drawn[f.id]}
          {@const c = cssOf.get(f.id)!}
          {#if c.glow > 0.02}
            {@const pan = ((l?.pan ?? 0.5) - 0.5) * 2.6}
            {@const len = 70 + 260 * (l?.tilt ?? 0.5)}
            <g transform="translate({f.x * W} {f.y * H}) rotate({(-pan * 180) / Math.PI})" opacity={0.15 + 0.6 * c.glow} pointer-events="none">
              <polygon points="-{size * 0.35},0 {size * 0.35},0 {size * 0.35 + len * 0.18},{len} -{size * 0.35 + len * 0.18},{len}" fill={c.css} style="mask:none" class="beam" data-for={f.name} />
            </g>
          {/if}
        {/if}
      {/each}
      <!-- A finger: an invisible 44 px hit area round each light, under every light's own drawing, so a
           tap on a symbol is always that light and the room round it goes to the nearest one drawn
           there. The drawing stays as it is (R33-13: machines were 24x15 px to hit, strips 33x16). -->
      {#if hitHalf}
        <g class="hits">
          {#each app.show.fixtures as f (f.id)}
            {@const hw = Math.max(hitHalf, halfW(f.id))}
            <!-- svelte-ignore a11y_no_static_element_interactions (the light's own symbol is the button; this only widens where a finger finds it) -->
            <rect class="hit" data-hit={f.name} x={f.x * W - hw} y={f.y * H - hitHalf} width={2 * hw} height={2 * hitHalf} fill="none" pointer-events="all"
              oncontextmenu={(e) => fxMenu(e, f.id)} onpointerdown={(e) => downFixture(e, f.id)} onpointerup={(e) => upFixture(e, f.id)} onpointercancel={endDrag} />
          {/each}
        </g>
      {/if}
      {#if big}
        {#each app.show.fixtures as f (f.id)}
          {@const sel = !readonly && app.selected.includes(f.id)}
          {@const hh = hitHalfOf(planOf(f), size)}
          {@const x = f.x * W}
          {@const y = f.y * H}
          <g class="fx" data-name={f.name} role={readonly ? 'presentation' : 'button'} tabindex={readonly ? undefined : -1} aria-label={readonly ? undefined : f.name} aria-pressed={readonly ? undefined : sel}
             class:dropping={dropFx === f.id} class:clash={clashes.has(f.id)} class:absent={!!f.absent} oncontextmenu={(e) => fxMenu(e, f.id)}
             ondragover={(e) => { if (isPreset(e)) { e.preventDefault(); dropFx = f.id; } }} ondragleave={() => { if (dropFx === f.id) dropFx = null; }} ondrop={(e) => presetDrop(e, f.id)}
             onpointerdown={(e) => downFixture(e, f.id)} onpointerup={(e) => upFixture(e, f.id)} onpointercancel={endDrag}>
            <rect class="hitbox" x={x - hh[0]} y={y - hh[1]} width={2 * hh[0]} height={2 * hh[1]} fill="transparent" />
            <!-- (the selected ones as their own symbols over the picture: their pixels can be picked) -->
            {#if sel && selSymbols}<StageSymbol {f} l={app.drawn[f.id]} c={css(app.drawn[f.id])} kind={app.kinds[f.id] ?? 'other'} {sel} {x} {y} {size} {px} blur={false} moving={false} mc={machines.get(f.id)} barW={barHalf.get(f.id)} />{/if}
            {#if clashes.has(f.id)}<circle class="clashring" cx={x} cy={y} r={size * 0.75} fill="none" stroke-width={px * 2.5} stroke-dasharray="{px * 5} {px * 3}" pointer-events="none" />{/if}
            <title>{f.num ? `${f.num} ` : ''}{f.name} · {oneUni ? `address ${f.address}` : `universe ${f.universe}, address ${f.address}`}{clashes.has(f.id) ? ' · shares channels with another light' : ''}{stacks.has(f.id) ? ` · ${stacks.get(f.id)!.length - 1} more on this spot: click again for the next` : ''}</title>
          </g>
        {/each}
      {:else}
      {#each app.show.fixtures as f (f.id)}
        {@const l = app.drawn[f.id]}
        {@const c = cssOf.get(f.id)!}
        {@const kind = app.kinds[f.id] ?? 'other'}
        {@const sel = !readonly && app.selected.includes(f.id)}
        {@const x = f.x * W}
        {@const y = f.y * H}
        <g class="fx" data-name={f.name} role={readonly ? 'presentation' : 'button'} tabindex={readonly ? undefined : -1} aria-label={readonly ? undefined : f.name} aria-pressed={readonly ? undefined : sel}
           class:dropping={dropFx === f.id} class:clash={clashes.has(f.id)} class:absent={!!f.absent} oncontextmenu={(e) => fxMenu(e, f.id)}
           ondragover={(e) => { if (isPreset(e)) { e.preventDefault(); dropFx = f.id; } }} ondragleave={() => { if (dropFx === f.id) dropFx = null; }} ondrop={(e) => presetDrop(e, f.id)}
           onpointerdown={(e) => downFixture(e, f.id)} onpointerup={(e) => upFixture(e, f.id)} onpointercancel={endDrag}>
<StageSymbol {f} {l} {c} {kind} {sel} {x} {y} {size} {px} {blur} {moving} mc={machines.get(f.id)} barW={barHalf.get(f.id)} />
          <!-- (on one channel with another light: on the wire they are one, said by a red ring) -->
          {#if clashes.has(f.id)}<circle class="clashring" cx={x} cy={y} r={size * 0.75} fill="none" stroke-width={px * 2.5} stroke-dasharray="{px * 5} {px * 3}" pointer-events="none" />{/if}
          <title>{f.num ? `${f.num} ` : ''}{f.name} · {oneUni ? `address ${f.address}` : `universe ${f.universe}, address ${f.address}`}{clashes.has(f.id) ? ' · shares channels with another light' : ''}{stacks.has(f.id) ? ` · ${stacks.get(f.id)!.length - 1} more on this spot: click again for the next` : ''}</title>
        </g>
      {/each}
      {/if}
      <!-- names and addresses on top of every light, beam and glow, with a dark halo -->
      <g class="labels" pointer-events="none">
        {#each app.show.fixtures as f (f.id)}
          {@const sel = !readonly && app.selected.includes(f.id)}
          {@const at = labels || addrs ? labelAt.get(f.id) : null}
          {#if at}<text x={at.x} y={at.y} text-anchor={at.anchor} class="lbl" class:sel font-size={placed.fs} data-for={f.name}>{#if labels}{f.name}{/if}{#if addrs}<tspan class="adr" font-size={placed.fs * 0.875}>{labels ? '  ' : ''}{#if f.num}<tspan class="no">#{f.num} </tspan>{/if}{oneUni ? f.address : `${f.universe}.${f.address}`}</tspan>{/if}{#if f.absent}<tspan class="away" font-size={placed.fs * 0.875}>  not here</tspan>{/if}</text>{/if}
        {/each}
      </g>

      {#if guides.x !== undefined}<line class="snapguide" x1={guides.x * W} y1="0" x2={guides.x * W} y2={H} stroke-width={px} />{/if}
      {#if guides.y !== undefined}<line class="snapguide" x1="0" y1={guides.y * H} x2={W} y2={guides.y * H} stroke-width={px} />{/if}
      {#if band}
        <rect x={Math.min(band.x0, band.x1) * W} y={Math.min(band.y0, band.y1) * H} width={Math.abs(band.x1 - band.x0) * W} height={Math.abs(band.y1 - band.y0) * H}
              fill="#ffaa1c14" stroke="var(--orange)" stroke-dasharray="6 4" />
      {/if}
    </svg>
    {/if}

    <!-- an empty show: the way back to the welcome (a dialog over everything, the 3D stage too) -->
    {#if app.show.fixtures.length === 0}
      <div class="empty" class:compact class:low={ui.stage3d}>
        <span>Nothing on stage yet.</span>
        <button class="primary" onclick={() => (ui.modal = 'addFixtures')}><Icon name="plus" />Add lights</button>
        <button onclick={() => (ui.modal = 'myLights')}>Tell it what I have</button>
        <button class="ghost tplbtn" onclick={() => (ui.modal = 'welcome')}>or start from a template</button>
      </div>
    {/if}
  </div>
  <StageSaid />
</div>

<style>
  .stage-wrap { flex: 1; display: flex; flex-direction: column; min-height: min(260px, 38vh); padding: .55rem; }
  .blind { font-size: .72rem; color: var(--blue-ink, #9fc0ff); border-color: #6aa2ff66; white-space: nowrap; }
  .dims { display: inline-flex; border: 1px solid var(--line); border-radius: 7px; padding: 1px; }
  .dims button { padding: .05rem .5rem; font-size: .78rem; min-height: 0; }
  /* (finger sized where there's a finger) */
  @media (pointer: coarse) { .dims button { min-height: 44px; min-width: 44px; } }
  .three { position: absolute; inset: 0; z-index: 3; display: flex; }
  .loading { margin: auto; }
  .head { margin-bottom: .35rem; flex-wrap: wrap; }
  /* (never wider than the panel: with many groups All, None and Invert ended up under the Programmer) */
  .head .toolbar { min-width: 0; max-width: 100%; }
  .tset { display: inline-flex; align-items: center; gap: .25rem; flex: none; }
  .grp { padding: .12rem .5rem; font-size: .8rem; border-radius: 999px; flex: none; }
  /* (a small basis: it takes the row's free room and scrolls in it, instead of wrapping the tools) */
  .grps { display: flex; gap: .25rem; align-items: center; overflow-x: auto; min-width: 5rem; flex: 1 1 8rem; scrollbar-width: thin; padding-bottom: 1px; }
  .area { position: relative; flex: 1; min-height: 0; }
  /* (a phone held sideways, 375 px high: the tools in one row that scrolls, and the plan never a
     sliver under them; it was 15 px high with lights past its edge, R33-13) */
  @media (max-height: 500px) {
    .head { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: thin; }
    .head > :global(*) { flex-shrink: 0; }
    .area { min-height: max(200px, 60vh); }
  }
  /* (a phone pinches: the button took a toolbar row of its own) */
  @media (max-width: 760px) { .zoomin { display: none; } }
  svg { width: 100%; height: 100%; display: block; touch-action: none; user-select: none; }
  .fx { cursor: grab; }
  .fx:focus { outline: none; }
  .fx.dropping { filter: drop-shadow(0 0 6px var(--orange)); }
  .fx:active { cursor: grabbing; }
  .lbl { fill: var(--muted); pointer-events: none; paint-order: stroke; stroke: #0b0e13; stroke-width: 3px; stroke-linejoin: round; }
  .lbl.sel { fill: var(--orange); font-weight: 600; }
  .adr { fill: var(--faint); font-family: ui-monospace, monospace; pointer-events: none; paint-order: stroke; stroke: #0b0e13; stroke-width: 3px; stroke-linejoin: round; }
  .edge { fill: var(--faint); letter-spacing: .25em; text-transform: uppercase; }
  .dims line { stroke: #ffffff2e; stroke-width: 1; vector-effect: non-scaling-stroke; }
  .dims text { fill: var(--faint); opacity: .8; }
  .beam { filter: blur(2px); }
  .plancv { display: block; width: 100%; height: 100%; }
  /* over the 3D stage too (it sits at z-index 3) */
  .tplbtn { font-size: .85rem; color: var(--muted); padding: .2rem .45rem; }
  .empty { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 4; display: flex; align-items: center; gap: .7rem; flex-wrap: wrap; justify-content: center;
    background: #0f141bee; border: 1px solid var(--line); border-radius: var(--radius); padding: .7rem 1rem; box-shadow: var(--shadow); color: var(--muted); max-width: 90%; }
  .empty.compact { padding: .4rem .6rem; font-size: .85rem; gap: .5rem; }
  /* (over the 3D stage: at the bottom, clear of its toolbar's panels at the top) */
  .empty.low { top: auto; bottom: 1rem; transform: translateX(-50%); }
  /* (and out of the way while one of those panels is open: a tall Venue panel reached down under it) */
  .stage-wrap:has(:global(.s3 .venue), :global(.s3 .more)) .empty.low { display: none; }
  .snapguide { stroke: var(--cyan); stroke-dasharray: 4 3; opacity: .8; pointer-events: none; }
  svg:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
  .adr .no { fill: var(--orange); }
  .clashring { stroke: var(--pink); }
  /* (as tall as 2D / 3D beside it, on one line) */
  .showoff { padding-block: 0; min-height: 0; height: auto; align-self: center; white-space: nowrap; line-height: inherit; }
  .absent { opacity: .3; } .absent :global(circle), .absent :global(rect) { stroke-dasharray: 3 2; }
  .lbl .away { font-style: italic; fill: var(--muted, #999); }
  @media (pointer: coarse) { .showoff { min-height: 36px; } }
</style>
