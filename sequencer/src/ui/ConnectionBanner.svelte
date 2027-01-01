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
  import { spansOf } from '../model/pixelLayout';
  import { pixelRun, someNames, uniRanges } from '../model/portCheck';
  import type { Fixture } from '../model/types';
  import { boxPageIsTab, kindOf, SIDE_BY_SIDE } from '../app/platform';
  import { overlapPairs } from '../engine/overlap';

  // (when: app.alarmed. Locked for the service: from the start, the timetable may play into nothing
  // at 09:30; after a restart that picked the show up: once something plays; never in a second tab)
  const lost = $derived((void app.bridgeRev, void app.status, app.bridges.filter((b) => app.alarmed(b))));
  // (the same box answering at a new address: the old one is a leftover, one tap forgets it)
  const moved = $derived((void app.bridgeRev, app.locked ? [] : app.bridges.flatMap((b) => { const to = app.movedTo(b); return to ? [{ b, to }] : []; })));
  // Lights no connected box plays, every kind (R39-7: only pixel lights were said, and 384 of 512
  // heads stayed dark without a word): which universes, how many lights, which. Quieter than the
  // above (a show with more universes than this box has is fine to rehearse), and it can be waved
  // away until the list changes.
  const NONE = { unis: [] as number[], lights: [] as Fixture[] };
  const unserved = $derived((void app.bridgeRev, app.locked ? NONE : app.unplayed()));
  let waved = $state('');
  const unservedKey = $derived(`${unserved.unis.join()}|${unserved.lights.length}`);
  const unservedText = $derived(uniRanges(unserved.unis));
  // R57-10: one press moves them onto universes the box plays (addresses kept)
  const servedTo = $derived((void unserved, app.servedMove()));
  const servedSaid = $derived(servedTo ? [...new Set(servedTo.values())].sort((a, b) => a - b).join(servedTo.size === 2 ? ' and ' : ', ') : '');
  function moveServed() { const said = app.moveToServed(); if (said) ui.toast(said, 7000, { label: 'Undo', run: () => app.undo() }); }
  const unservedCells = $derived(unserved.lights.some((f) => capsOf(app.modeOf(f.id)).cells > 1));
  // Lights on the wrong kind of port (R39-4): a pixel light on a universe the box sends out of a DMX
  // output (LED colours down a DMX line: the DMX lights there flash and move, fog and strobes too),
  // said loud; a DMX light on a universe only a pixel port plays, quieter.
  const wrong = $derived((void app.bridgeRev, app.locked ? [] : app.misplaced()));
  // (loud while the box has a pixel port for them; without one it may feed a DMX pixel decoder on
  // purpose: said quietly, and it can be waved away)
  const hasPort = $derived((void app.bridgeRev, !!app.boxUnis()?.pixel.size));
  const pixelOnDmx = $derived(wrong.filter((w) => w.pixel));
  let wavedPx = $state('');
  const pxKey = $derived(pixelOnDmx.map((w) => `${w.id}:${w.unis.join('.')}`).join());
  const dmxOnPixel = $derived(wrong.filter((w) => !w.pixel));
  const portBox = $derived((void app.bridgeRev, app.bridges.find((b) => b.state === 'ready' && (b.outputs.length || b.pixels.length))));
  // where a pixel light belongs: the first free universes on the box's pixel port, for its size
  function pixelHome(id: string): number | undefined {
    const u = app.boxUnis(), f = app.show.fixtures.find((x) => x.id === id);
    if (!u || !f) return undefined;
    const m = app.modeOf(id), need = Math.max(1, spansOf({ universe: 0, address: 1 }, m).length), w = m?.channels.length ?? 1;
    return pixelRun(u, need, (x, n) => (n > 1 || w > 512 ? app.universesFree(x, n) : app.nextFree(x, w) > 0));
  }
  function moveHome(id: string, to: number) {
    app.repatch([id], { universe: to, start: 1 });
    const f = app.show.fixtures.find((x) => x.id === id);
    ui.toast(`${f?.name ?? 'It'} is on universe ${to} now, the pixel port (Ctrl+Z takes it back)`, 5000);
  }
  // Two lights on one channel (R63-1): said loud, with the move that fixes it. The wire is safe
  // meanwhile (engine/overlap.ts: a strobe, mode or dimmer channel keeps its own light's value), but
  // one of the two lights won't look right. Two identical lights at one address aren't said.
  const overlaps = $derived.by(() => {
    const bad = app.clashing();
    if (!bad.size) return [];
    const ls = app.show.fixtures.filter((f) => bad.has(f.id));
    return overlapPairs(ls, (i) => app.modeOf(ls[i].id)).map((p) => ({ ...p, A: ls[p.a], B: ls[p.b] }));
  });
  const overlapKey = $derived(overlaps.map((p) => `${p.A.id}:${p.B.id}:${p.B.address}`).join());
  let wavedOverlap = $state('');
  function moveOff(id: string) {
    const f = app.show.fixtures.find((x) => x.id === id);
    if (!f) return;
    const to = app.nextFree(f.universe, app.modeOf(f.id)?.channels.length ?? 1);
    if (to < 1) return;
    app.checkpoint(); f.address = to; app.markDirty(0);
    ui.toast(`${f.name} is at ${to} now, its own channels. Set the light itself to ${to} too (Ctrl+Z takes it back)`, 7000);
  }
  const freeFor = (id: string) => { const f = app.show.fixtures.find((x) => x.id === id); return f ? app.nextFree(f.universe, app.modeOf(f.id)?.channels.length ?? 1) : -1; };
  // On stage, something plays, and there's no box at all: a first show looked as if it went out
  const noBox = $derived((void app.bridgeRev, app.output === 'live' && !app.bridges.length && !app.quiet && Object.values(app.status).some((s) => s?.running)));
  // Another window of this browser sends to a box of ours while this one does too (R32-1): the box
  // gets both, the lights flicker between the two shows or mix. Only this browser is seen (app/boxShare).
  const sendsHere = $derived((void app.bridgeRev, !app.handedOver && !app.quiet && (app.output === 'live') && app.bridges.some((b) => b.state === 'ready')));
  const rivals = $derived(sendsHere ? app.senders.on(app.bridges.filter((b) => b.state === 'ready').map((b) => b.host)) : []);
  // R63-2: another computer sends to a box this laptop sends to (the box counts them); not while the
  // window bar above says it's another window of this browser (that one names it)
  const fights = $derived((void app.bridgeRev, void app.output, void app.handedOver, rivals.length ? [] : app.boxFights));
  const boxName = (h: string) => { const b = app.bridges.find((x) => x.host === h); return b ? nameOf(b) : h; };
  async function takeIt(tab: string) {
    if (await ui.confirm('Take the box from the other window?', 'It hands the box over and sends nothing from then on (it says so on its screen). The lights get only what you do here.', 'Take it', false)) app.senders.askToLetGo(tab);
  }
  // R42-1: on a tablet or phone the box page is a tab, and a tab that isn't on screen is stopped.
  // Its page gone silent there isn't "trying again by itself": it's asleep until it's on screen again.
  const tabs = boxPageIsTab(), kind = kindOf();
  const sideBySide = kind === 'desktop' ? '' : SIDE_BY_SIDE[kind];
  const asleep = (b: Bridge) => tabs && b.state === 'reconnecting' && b.asleep;
  // still connected, but its page is in the background (it said so, or its reports came slow)
  const dozing = $derived((void app.bridgeRev, tabs && app.output === 'live' ? app.bridges.filter((b) => b.backgrounded) : []));
  let howOpen = $state(false);
  const since = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  // (two boxes left with the same name: which one, by its address too)
  // (read again when any box changes: a second box of the same name connecting later makes "Fake
  // LuxDMX" ambiguous on a bar that was already up, R44-A)
  const nameOf = (b: Bridge) => (void app.bridgeRev, !b.name) ? b.host : app.bridges.some((x) => x !== b && x.name === b.name) ? `${b.name} (${b.host})` : b.name;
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
  // (trying again by itself for 10 s and nothing: a quiet Reconnect now comes, it reloads the box's
  // window. A popup that hung or shows an error page never answers, and the bar had no button for
  // good, review 16. A minute: "hasn't helped" and Reconnect as the headline. Before, that came at
  // 10 s, and a party Wi-Fi's 20 s drop had the host opening the box page when waiting would do, R61-9)
  const QUIET_MS = 10000, STUCK_MS = 60000;
  const stuck = (b: { state: string; reconnAt: number }) => (void now, b.state === 'reconnecting' && Date.now() - b.reconnAt >= STUCK_MS);
  const waiting = (b: { state: string; reconnAt: number }) => (void now, b.state === 'reconnecting' && Date.now() - b.reconnAt >= QUIET_MS && !stuck(b));
  const tried = (b: { reconnAt: number }) => { void now; const s = Math.max(0, Math.floor((Date.now() - b.reconnAt) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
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
{#if overlaps.length && wavedOverlap !== overlapKey}
  {@const p = overlaps[0]}
  {@const to = freeFor(p.B.id)}
  <div class="lost" role="alert" data-testid="overlap">
    <Icon name="warn" />
    <span><b>{p.B.name} shares channels with {p.A.name}</b> ({p.from === p.to ? `channel ${p.from}` : `channels ${p.from} to ${p.to}`}{p.uni ? `, universe ${p.uni}` : ''}){overlaps.length > 1 ? `, and ${overlaps.length - 1} more light${overlaps.length > 2 ? 's do' : ' does'} too` : ''}. Both lights would get each other's values there.{p.held.length ? ` So the safety channels keep their own light's value (${p.held.slice(0, 4).join(', ')}): the strobe limit and the modes hold, but ${p.B.name} won't look right until it has channels of its own.` : ''}</span>
    {#if to > 0 && !app.locked}<button class="primary" onclick={() => moveOff(p.B.id)}>Move {p.B.name} to {to}</button>{/if}
    <button class="ghost" onclick={() => (wavedOverlap = overlapKey)}>Leave it</button>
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
{#each fights as { b, n } (b.host)}
  <!-- R63-2: the box itself counts another computer sending (a second laptop in the room) -->
  <div class="lost" role="alert" data-testid="box-senders">
    <Icon name="warn" />
    <span><b>{n === 1 ? 'Another laptop is' : `${n} other computers are`} also sending to {nameOf(b)}</b>: the box gets both, {b.srcStatus === 2 ? 'it mixes them (the brighter wins)' : 'the lights flicker between the two'}. Only one may send. To let {n === 1 ? 'the other one' : 'another'} have the lights, hand it over here: this laptop stops sending and you keep working on the stage here. To keep them, ask {n === 1 ? 'the other laptop' : 'the others'} to press Hand it over (it says the same there). Blind isn't enough: it still sends the look it froze.</span>
    <button class="primary" onclick={() => (app.oneBoxes.length > 1 ? void app.setBoxScope(b.host, 'handed', true) : app.handOver())}>Hand it over</button>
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
    {#if b.lostAt > 0 && asleep(b)}
      <span data-testid="box-asleep"><b>{headline(b)}</b> since {since(b.lostAt)}: <b>the box page is asleep.</b> {nameOf(b)}'s page is in another tab, and a {kind === 'apple' ? 'tablet' : 'tablet or phone'} stops a page that isn't on screen. Bring it back, or use Split View with the box page beside the app.</span>
      <button class="primary big" onclick={() => b.open()}>Open the box page</button>
      <button class="ghost" aria-expanded={howOpen} onclick={() => (howOpen = !howOpen)}>How?</button>
      {#if howOpen}<p class="how">{sideBySide} After <b>Open the box page</b>, come back to this tab. No Split View? Run the show on a computer: there the box page is a small window that keeps running.</p>{/if}
    {:else if b.lostAt > 0}
      <span><b>{headline(b)}</b> since {since(b.lostAt)}: {nameOf(b)}
        {stuck(b) ? 'lost its connection, and trying again by itself hasn\'t helped. Reconnect opens its box page afresh.' : waiting(b) ? `lost its connection and is trying again by itself (${tried(b)}). A drop of the Wi-Fi often comes back within a minute.` : b.state === 'reconnecting' ? 'lost its connection and is trying again by itself.' : b.state === 'closed' ? `isn't connected any more (its box page was closed${tabs ? ': its tab' : ''}).` : 'is not answering.'}</span>
    {:else}
      <span><b>The lights aren't getting this yet</b>: {nameOf(b)} isn't connected (after a restart it needs one tap).</span>
    {/if}
    {#if (b.state !== 'reconnecting' || stuck(b)) && b.state !== 'opening' && !asleep(b)}<button class="primary" onclick={() => b.open()}>{b.lostAt > 0 ? 'Reconnect' : 'Connect'}</button>
    {:else if waiting(b) && !asleep(b)}<button class="ghost" onclick={() => b.open()}>Reconnect now</button>{/if}
    <!-- (a beginner whose lights stay dark: what the app sees, and the room's steps, R32-11; not while it
         reconnects by itself, so a short drop doesn't make the banner taller than the green one after it) -->
    {#if !app.locked && (b.state !== 'reconnecting' || stuck(b)) && b.state !== 'opening'}<button class="ghost" onclick={() => ui.basics(b.lostAt > 0 ? 'dark' : 'box')}>{b.lostAt > 0 ? 'Nothing lights up?' : "Can't find it?"}</button>{/if}
  </div>
{/each}
{#each dozing as b (b.host)}
  <div class="lost slow" role="status" data-testid="box-dozing">
    <Icon name="warn" />
    <span><b>{nameOf(b)}'s box page is in the background</b>: this {kind === 'apple' ? 'tablet' : 'device'} may stop it any moment, and the lights with it. Put it beside the app (Split View).</span>
    <button class="ghost" aria-expanded={howOpen} onclick={() => (howOpen = !howOpen)}>How?</button>
    {#if howOpen}<p class="how">{sideBySide}</p>{/if}
  </div>
{/each}
{#each slow as { b, stalled, looks } (b.host)}
  <div class="lost slow" role="alert">
    <Icon name="warn" />
    {#if busy}
      <!-- (what helps, honestly: on a big pixel rig the plan, one dot per pixel, is the heavy view; the
      3D stage with a graphics card is lighter, without one it's the heaviest of all) -->
      <span><b>This computer is too busy</b>: the lights get {stalled ? 'almost nothing' : looks}. Drawing the stage{pixelRig ? ` with its ${pixels} pixels` : ''} takes all it has (the page draws {pageFps} frames a second).{pixelRig ? ' Hiding the stage helps most (on Live: the Stage button).' : ''}</span>
      {#if ui.stage3d && !pixelRig}<button class="primary" onclick={() => ui.pick3d(false)}>Show the stage in 2D</button>{/if}
      {#if !ui.stage3d && pixelRig && draws3dFast()}<button class="primary" onclick={() => ui.pick3d(true)}>Show the stage in 3D</button>{/if}
      {#if load.quality > 0}<button onclick={() => load.setQuality(0)}>Draw it simpler</button>{/if}
    {:else}
      {#if stalled}
        <!-- (R43-3: nothing gets through, it isn't "slow". Meanwhile the box is sent the look it had,
             fog and machines off, so what comes through first when the link is back is never a look
             from a while ago, and then the newest one) -->
        <span data-testid="box-stalled"><b>Nothing reaches {nameOf(b)} right now</b>{b.stalledAt ? ` (since ${since(b.stalledAt)})` : ''}: it doesn't answer, the network to it is down or very busy (a switch, its Wi-Fi?). It keeps the look it had; when it answers again it gets the newest one.</span>
      {:else}
        <span><b>{nameOf(b)} answers slowly</b>: the lights get {looks}, the network to it is slow or busy (its Wi-Fi?). A cable, or the box nearer the router, helps.</span>
      {/if}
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
{#if hasPort}
  {#each pixelOnDmx as w (w.id)}
    {@const home = pixelHome(w.id)}
    <div class="lost" role="alert" data-testid="pixel-on-dmx">
      <Icon name="warn" />
      <span><b>Pixel data on a DMX line</b>: {w.name} is on universe {uniRanges(w.unis)}, which {portBox ? (portBox.name || portBox.host) : 'the box'} sends out of its DMX output{w.unis.length > 1 ? 's' : ''}. Every DMX light there gets LED colours as its channels: they flash and move, a fog machine or a strobe can go off.{home === undefined ? " The pixel port has no room for it: make it bigger in the box's settings." : ''}</span>
      {#if home !== undefined}<button class="primary" onclick={() => moveHome(w.id, home)}>Move it to universe {home}, the pixel port</button>{/if}
    </div>
  {/each}
{:else if pixelOnDmx.length && wavedPx !== pxKey}
  <div class="note" role="status" data-testid="pixel-on-dmx">
    <Icon name="warn" />
    <span><b>{someNames(pixelOnDmx.map((w) => w.name))} on a DMX output</b>: universe {uniRanges(pixelOnDmx.flatMap((w) => w.unis))} goes down a DMX line. Fine for a DMX pixel decoder; any other DMX light on that line gets LED colours as its channels. A strip on the box's own LED pin needs a pixel port, in the box's settings.</span>
    <button class="ghost" onclick={() => (wavedPx = pxKey)}>OK</button>
  </div>
{/if}
{#if dmxOnPixel.length}
  <div class="note" role="status" data-testid="dmx-on-pixel">
    <Icon name="warn" />
    <span><b>{someNames(dmxOnPixel.map((w) => w.name))} on the pixel port</b>: universe {uniRanges(dmxOnPixel.flatMap((w) => w.unis))} only goes to {portBox ? (portBox.name || portBox.host) : 'the box'}'s LED pins, no DMX line plays it, so {dmxOnPixel.length > 1 ? 'they get' : 'it gets'} nothing. Give {dmxOnPixel.length > 1 ? 'them' : 'it'} a universe a DMX output plays.</span>
  </div>
{/if}
{#if unserved.unis.length && waved !== unservedKey}
  <div class="note" role="status" data-testid="pixels-unserved">
    <Icon name="warn" />
    <span><b>No box plays universe {unservedText}</b>: {unserved.lights.length} light{unserved.lights.length === 1 ? '' : 's'} there get{unserved.lights.length === 1 ? 's' : ''} nothing ({someNames(unserved.lights.map((f) => f.name))}). Set a box's DMX output or pixel port to {unserved.unis.length > 1 ? 'them' : 'it'}, in the box's settings, or move those lights.{unservedCells ? " (A box on v1.0.293 or older doesn't say what its pixel ports listen to: update it.)" : ''}</span>
    {#if servedTo}<button class="primary" onclick={moveServed}>Move them to {servedSaid} (what the box plays)</button>{/if}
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
  .lost .how { flex-basis: 100%; margin: 0; font-size: .88rem; line-height: 1.45; }
  .lost .big { font-size: 1rem; padding: .5rem 1rem; }
  @media (pointer: coarse) { .lost button, .note button { min-height: 44px; } }
  .lost span, .note span { flex: 1; min-width: 12rem; }
  .note { display: flex; align-items: center; gap: .6rem; padding: .3rem .9rem; border-bottom: 1px solid var(--line); color: var(--muted); font-size: .86rem; flex-wrap: wrap; }
  .note b { color: var(--text); font-weight: 600; }
  .note > :global(svg) { color: var(--orange); flex: none; }
</style>
