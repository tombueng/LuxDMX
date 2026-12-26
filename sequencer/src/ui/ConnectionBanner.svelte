<script lang="ts">
  // The lights aren't getting anything (the box's Wi-Fi went, someone closed the box's little
  // window, the tablet restarted and the box isn't connected yet): said loud and plain, with the one
  // tap that fixes it. A grey dot in the corner isn't enough for staff behind a bar. Shown for a box
  // that was live and dropped, and for one that isn't connected while the lights are expected on
  // (picked up after a restart, or the show is locked for the service) and something plays.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import type { Bridge } from '../output/bridge';
  import { load } from '../perf/load.svelte';
  import { draws3dFast } from '../perf/gpu';
  import { capsOf } from '../model/library';
  import { STRIP_PICTURE } from './stripImage';

  // (when: app.alarmed. Locked for the service: from the start, the timetable may play into nothing
  // at 09:30; after a restart that picked the show up: once something plays; never in a second tab)
  const lost = $derived((void app.bridgeRev, void app.status, app.bridges.filter((b) => app.alarmed(b))));
  // (the same box answering at a new address: the old one is a leftover, one tap forgets it)
  const moved = $derived((void app.bridgeRev, app.locked ? [] : app.bridges.flatMap((b) => { const to = app.movedTo(b); return to ? [{ b, to }] : []; })));
  // Pixel lights no connected box says it plays: they'd stay dark without a word. Quieter than the
  // above (a show with more pixel universes than this box has is fine to rehearse), and it can be
  // waved away until the list changes.
  const unserved = $derived((void app.bridgeRev, app.locked ? [] : app.unservedPixels()));
  let waved = $state('');
  const unservedKey = $derived(unserved.join());
  const unservedText = $derived(unserved.length > 6 ? `${unserved.slice(0, 6).join(', ')} and ${unserved.length - 6} more` : unserved.join(', '));
  // On stage, something plays, and there's no box at all: a first show looked as if it went out
  const noBox = $derived((void app.bridgeRev, app.output === 'live' && !app.bridges.length && !app.quiet && Object.values(app.status).some((s) => s?.running)));
  // Another window of this browser sends to a box of ours while this one does too (R32-1): the box
  // gets both, the lights flicker between the two shows or mix. Only this browser is seen (app/boxShare).
  const sendsHere = $derived((void app.bridgeRev, !app.handedOver && !app.quiet && (app.output === 'live') && app.bridges.some((b) => b.state === 'ready')));
  const rivals = $derived(sendsHere ? app.senders.on(app.bridges.filter((b) => b.state === 'ready').map((b) => b.host)) : []);
  const boxName = (h: string) => { const b = app.bridges.find((x) => x.host === h); return b ? nameOf(b) : h; };
  async function takeIt(tab: string) {
    if (await ui.confirm('Take the box from the other window?', 'It hands the box over and sends nothing from then on (it says so on its screen). The lights get only what you do here.', 'Take it', false)) app.senders.askToLetGo(tab);
  }
  const since = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  // (two boxes left with the same name: which one, by its address too)
  const nameOf = (b: Bridge) => !b.name ? b.host : app.bridges.some((x) => x !== b && x.name === b.name) ? `${b.name} (${b.host})` : b.name;
  // With another box still playing, it's only this box's universes that get nothing, not "the lights"
  const unisOf = (b: Bridge) => [...new Set([...b.outputs.filter((o) => o.en).map((o) => o.uni), ...b.pixels])].sort((x, y) => x - y);
  const othersFine = (b: Bridge) => app.bridges.some((x) => x !== b && x.state === 'ready');
  function headline(b: Bridge) {
    const u = unisOf(b);
    return othersFine(b) && u.length ? `Universe${u.length > 1 ? 's' : ''} ${u.join(', ')} ${u.length > 1 ? "aren't" : "isn't"} getting anything` : "The lights aren't getting anything";
  }
  // Connected but slow or hardly answering (venue Wi-Fi): it looked healthy while the lights got a
  // look every few seconds. Said in orange, with what gets through.
  // (per universe: what the box's page counts is frames for all of them, it said 2 a second for 1)
  function looksOf(b: Bridge) {
    const unis = [...app.frames.keys()].filter((u) => b.wants(u)).length || 1, n = Math.max(1, Math.round(b.sentRate / unis));
    return `about ${n} look${n === 1 ? '' : 's'} a second`;
  }
  // A box that can't take every frame: its pixel-only universes go out every n-th frame so the
  // other lights keep their pace (output/pace.ts). What went out, as the output thread counted it.
  const paced = $derived((void app.bridgeRev, app.output === 'live' ? app.bridges.flatMap((b) => { const p = app.thread.paced[b.host]; return p && p.every > 1 && p.pixels > 0 && app.thread.serves(b) ? [{ b, p }] : []; }) : []));
  // The pixels the plan draws one by one (short bars; a long strip, a ring and a matrix are each one
  // little picture): thousands of them cost the plan more than the 3D stage with a graphics card (review 28)
  const pixels = $derived(app.show.fixtures.reduce((n, f) => { const c = capsOf(app.modeOf(f.id)).cells; return c > 1 && c <= STRIP_PICTURE && !app.placesOf(f.id) ? n + c : n; }, 0));
  const pixelRig = $derived(pixels >= 1000);
  // (what it says worked out here, each time the box's page reports: a box keeps its row, and the row
  // its words follow from "hardly answers" to "answers slowly" and back)
  const slow = $derived((void app.bridgeRev, app.output === 'live' ? app.bridges.filter((b) => b.slow).map((b) => ({ b, stalled: b.slow === 'stalled', looks: looksOf(b) })) : []));
  // Slow, and it's this computer, not the network: the page draws few frames a second (a 3D stage
  // on a laptop without much of a graphics card took everything, the box's little window with it,
  // and the bar blamed the Wi-Fi). Counted only while a slow bar is up.
  let pageFps = $state(60);
  // (on whether there's a slow bar at all: the list is made anew at every report of the box's page,
  // and the count started again each time, never reaching its second)
  const anySlow = $derived(slow.length > 0);
  $effect(() => {
    if (!anySlow || typeof requestAnimationFrame === 'undefined') { pageFps = 60; return; }
    let n = 0, from = performance.now(), id = 0;
    const count = (t: number) => { n++; if (t - from >= 1000) { pageFps = Math.round((n * 1000) / (t - from)); n = 0; from = t; } id = requestAnimationFrame(count); };
    id = requestAnimationFrame(count);
    return () => cancelAnimationFrame(id);
  });
  // (said once, it stays until the page is well again: the bar flipping between the two under a finger)
  let busy = $state(false);
  $effect(() => { if (pageFps < 20 || load.cpu > 85) busy = true; else if (pageFps > 40 && load.cpu < 60) busy = false; });
  // Back after being lost: the bar stays a while, green, so a link that drops and comes back every
  // few seconds doesn't push the page up and down under the operator's finger each time.
  const BACK_MS = 15000;
  let now = $state(Date.now());
  // (trying again by itself for 10 s and nothing: the button comes, it reloads the box's window. A
  // popup that hung or shows an error page never answers, and the bar had no button for good, review 16)
  const STUCK_MS = 10000;
  const stuck = (b: { state: string; reconnAt: number }) => (void now, b.state === 'reconnecting' && Date.now() - b.reconnAt >= STUCK_MS);
  // (on whether any box is reconnecting at all, not on bridgeRev: a box's window still posting its
  // stats every second while the box itself is gone bumped that each second, the effect ran again
  // and cleared the 2 s clock before it ever ticked, so the button never came, R37-3)
  const anyReconnecting = $derived((void app.bridgeRev, app.bridges.some((b) => b.state === 'reconnecting')));
  $effect(() => { if (!anyReconnecting) return; const t = setInterval(() => (now = Date.now()), 2000); return () => clearInterval(t); });
  const back = $derived((void app.bridgeRev, void now, app.bridges.filter((b) => b.state === 'ready' && b.backAt && Date.now() - b.backAt < BACK_MS && !b.slow)));
  $effect(() => { if (!back.length) return; const t = setTimeout(() => (now = Date.now()), Math.max(200, BACK_MS - (Date.now() - Math.max(...back.map((b) => b.backAt))) + 50)); return () => clearTimeout(t); });
</script>

{#if noBox}
  <div class="lost" role="alert">
    <Icon name="warn" />
    <span><b>The lights aren't getting this</b>: no LuxDMX box is connected.</span>
    {#if !app.locked}<button class="primary" onclick={() => ui.askBox++}>Connect your box</button>
      <button class="ghost" onclick={() => ui.basics('box')}>Can't find it?</button>{/if}
  </div>
{/if}
{#if app.handedOver}
  <div class="lost handed" role="status" data-testid="handed-over">
    <Icon name="link" />
    <span><b>Handed over</b>: this laptop sends nothing to the box, another computer has the lights. What you do shows here only.</span>
    <button class="primary" onclick={() => void app.takeBack()}>Take it back</button>
  </div>
{/if}
{#each rivals as o (o.tab)}
  <div class="lost" role="alert" data-testid="other-sender">
    <Icon name="warn" />
    <span><b>Another window sends to {o.hosts.filter((h) => app.bridges.some((b) => b.host === h)).map(boxName).join(', ')} too</b>{o.show ? ` ("${o.show}")` : ''}: the box gets both, the lights flicker between the two or mix. One of them has to let go.</span>
    <button class="primary" onclick={() => app.handOver()}>Hand it over</button>
    <button onclick={() => void takeIt(o.tab)}>Take it</button>
  </div>
{/each}
{#each moved as { b, to } (b.host)}
  <div class="lost moved" role="status">
    <Icon name="link" />
    <span><b>{b.name}</b> is at {to.host} now, the lights get it from there. {b.host} is its old address.</span>
    <button class="primary" onclick={() => app.removeDevice(b.host)}>Forget the old address</button>
  </div>
{/each}
{#each lost as b (b.host)}
  <div class="lost" role="alert">
    <Icon name="warn" />
    {#if b.lostAt > 0}
      <span><b>{headline(b)}</b> since {since(b.lostAt)}: {nameOf(b)}
        {stuck(b) ? 'lost its connection, and trying again by itself hasn\'t helped. Reconnect opens its window afresh.' : b.state === 'reconnecting' ? 'lost its connection and is trying again by itself.' : b.state === 'closed' ? "isn't connected any more (its little window or tab was closed)." : 'is not answering.'}</span>
    {:else}
      <span><b>The lights aren't getting this yet</b>: {nameOf(b)} isn't connected (after a restart it needs one tap).</span>
    {/if}
    {#if (b.state !== 'reconnecting' || stuck(b)) && b.state !== 'opening'}<button class="primary" onclick={() => b.open()}>{b.lostAt > 0 ? 'Reconnect' : 'Connect'}</button>{/if}
    <!-- (a beginner whose lights stay dark: what the app sees, and the room's steps, R32-11; not while it
         reconnects by itself, so a short drop doesn't make the banner taller than the green one after it) -->
    {#if !app.locked && (b.state !== 'reconnecting' || stuck(b)) && b.state !== 'opening'}<button class="ghost" onclick={() => ui.basics(b.lostAt > 0 ? 'dark' : 'box')}>{b.lostAt > 0 ? 'Nothing lights up?' : "Can't find it?"}</button>{/if}
  </div>
{/each}
{#each slow as { b, stalled, looks } (b.host)}
  <div class="lost slow" role="alert">
    <Icon name="warn" />
    {#if busy}
      <!-- (what helps, honestly: on a big pixel rig the plan, one dot per pixel, is the heavy view; the
      3D stage with a graphics card is lighter, without one it's the heaviest of all) -->
      <span><b>This computer is too busy</b>: the lights get {stalled ? 'almost nothing' : looks}. Drawing the stage{pixelRig ? ` with its ${pixels} pixels` : ''} takes all it has (the page draws {pageFps} frames a second).{pixelRig ? ' Hiding the stage helps most (on Live: the Stage button).' : ''}</span>
      {#if ui.stage3d && !pixelRig}<button class="primary" onclick={() => (ui.stage3d = false)}>Show the stage in 2D</button>{/if}
      {#if !ui.stage3d && pixelRig && draws3dFast()}<button class="primary" onclick={() => (ui.stage3d = true)}>Show the stage in 3D</button>{/if}
      {#if load.quality > 0}<button onclick={() => load.setQuality(0)}>Draw it simpler</button>{/if}
    {:else}
      <span><b>{nameOf(b)} {stalled ? 'hardly answers' : 'answers slowly'}</b>: the lights get {stalled ? 'almost nothing' : looks}, the network to it is slow or busy (its Wi-Fi?). A cable, or the box nearer the router, helps.</span>
    {/if}
  </div>
{/each}
{#each paced as { b, p } (b.host)}
  {#if !slow.some((x) => x.b === b)}
    <div class="note paced" role="status">
      <Icon name="warn" />
      <span><b>{nameOf(b)} can't take every frame</b>: its {p.pixels} pixel universe{p.pixels === 1 ? '' : 's'} get{p.pixels === 1 ? 's' : ''} about {p.pixel} look{p.pixel === 1 ? '' : 's'} a second{p.plain ? `, so the other lights keep theirs (${p.plain} a second)` : ''}. {busy ? 'This computer is busy: a simpler stage gives it more.' : 'A cable to the box, or fewer pixel universes on it, gives it more.'}</span>
    </div>
  {/if}
{/each}
{#each back as b (b.host)}
  <div class="lost back" role="status">
    <Icon name="check" />
    <span><b>{nameOf(b)} is back</b> since {since(b.backAt)}: the lights get everything again.</span>
  </div>
{/each}
{#if unserved.length && waved !== unservedKey}
  <div class="note" role="status" data-testid="pixels-unserved">
    <Icon name="warn" />
    <span><b>No box plays universe {unservedText}</b>: set a box's DMX output or pixel port to it, in the box's settings. (Lights with cells are on it. A box on v1.0.293 or older doesn't say what its ports listen to: update it.)</span>
    <button class="ghost" onclick={() => (waved = unservedKey)}>OK</button>
  </div>
{/if}

<style>
  .lost { display: flex; align-items: center; gap: .6rem; padding: .45rem .9rem; background: var(--alarm-bg); border-bottom: 1px solid var(--pink); color: var(--text); flex-wrap: wrap; }
  .lost > :global(svg) { color: var(--pink); flex: none; }
  .lost.slow { background: var(--warn-bg); border-bottom-color: var(--orange); } .lost.slow > :global(svg) { color: var(--orange); }
  .lost.moved { background: var(--info-bg); border-bottom-color: var(--accent, #4aa3ff); } .lost.moved > :global(svg) { color: var(--accent, #4aa3ff); }
  .lost.handed { background: var(--info-bg); border-bottom-color: var(--accent, #4aa3ff); } .lost.handed > :global(svg) { color: var(--accent, #4aa3ff); }
  .lost.back { background: var(--ok-bg); border-bottom-color: var(--green); } .lost.back > :global(svg) { color: var(--green); }
  .lost span, .note span { flex: 1; min-width: 12rem; }
  .note { display: flex; align-items: center; gap: .6rem; padding: .3rem .9rem; border-bottom: 1px solid var(--line); color: var(--muted); font-size: .86rem; flex-wrap: wrap; }
  .note b { color: var(--text); font-weight: 600; }
  .note > :global(svg) { color: var(--orange); flex: none; }
</style>
