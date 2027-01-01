<script lang="ts">
  import { HANDOUT_SAID } from '../model/handout';
  // The LuxDMX boxes this show plays on. Each one is a pill with its state; Connect opens the box's
  // bridge page (a popup, because only a page from the box itself may talk to it). + adds a box.
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';
  import BoxTrouble from './BoxTrouble.svelte';
  import { app } from '../app.svelte';
  import { cleanHost } from '../model/host';
  import { rig } from '../rdm/rig.svelte';
  import { dismiss, ui } from './ui.svelte';
  import { boxPageIsTab, kindOf, how, SIDE_BY_SIDE } from '../app/platform';
  import { BOX_STATE, linkSaid, pageOf } from '../app/deviceLinks';
  import { LINK, type LinkOutput, type LinkFile, type LinkManifest, type Computer, linkManifest, newestLink, LINK_BUILT, LINK_DOWNLOADS, thisComputer, downloadsFor, OS_NAME, archName, FIRST_RUN } from '../output/link';
  import { LINK_PYRO, linkNewEnough } from '../output/wire';

  let host = $state('');
  // Link's protocol universe by universe (R46-7): the universes the show's lights are on, each as
  // the rest or its own; a pyro node's universe stays as the rest
  let perUni = $state(false);
  const PROTO_NAME = { artnet: 'Art-Net', sacn: 'sACN', both: 'both' } as const;
  const linkShow = $derived(app.show.outputs.devices.find((d) => d.host === LINK));
  const ownProtos = $derived(Object.keys(linkShow?.protos ?? {}).length);
  const showUnis = $derived([...new Set(app.show.fixtures.map((f) => f.universe))].sort((a, b) => a - b));
  function sendAs(e: Event) {
    const el = e.target as HTMLSelectElement, p = el.value;
    if (p === 'own') { el.value = linkShow?.proto ?? 'artnet'; perUni = true; return; }
    app.setLinkProto(p as 'artnet' | 'sacn' | 'both');
  }
  const tabs = boxPageIsTab(), kind = kindOf();
  const sideBySide = kind === 'desktop' ? '' : SIDE_BY_SIDE[kind];
  let sideOpen = $state(false);
  // while the rig is watched: how many lights to look at (not answering, a problem, a status message)
  const rigAlert = $derived(rig.watching ? rig.goneList.length + rig.check.issues || '' : '');
  // (next to a house desk: shown on its button when something's set, so it isn't forgotten at the next venue)
  const deskSaid = $derived([app.show.outputs.priority && 'priority', app.show.outputs.yield && 'shared'].filter(Boolean).join(', '));
  let open = $state(false);
  // (asked for from elsewhere: the red bar, My lights)
  let asked = untrack(() => ui.askBox);
  $effect(() => { if (ui.askBox === asked) return; asked = ui.askBox; setTimeout(() => { if (compact && !list) toggleList(); open = true; }, 0); });
  const label = BOX_STATE;
  const hint: Record<string, string> = {
    silent: 'The box did not answer. Check the address (the one you open its web page with) and that its firmware is new enough to have the sequencer bridge (update it from its web page).',
    blocked: `The browser blocked the box page. ${how('popups')} Then Connect again.`,
    denied: 'The box page said no. Connect again and choose Allow.',
    badaddress: 'The browser can\'t open this address as it\'s written (leading zeros?). Remove it and add it again like 192.168.1.50.',
  };
  const linkHint = 'LuxDMX Link isn\'t running on this computer. Get Link offers the download; once it runs, the app finds it by itself.';
  // Chrome on a page from the internet asks before it may reach this computer (Local Network
  // Access). Said no, Link can't be reached even when it runs: the pill says so, not "not running".
  // (Chrome's names for it: "Apps on device" (Chrome 145 on, for this computer) and "Local network
  // access" (before, and for other devices on the network); both said, R42-11)
  const linkBlocked = 'The browser blocks this page from reaching programs on this computer, so it can\'t find LuxDMX Link. In the site settings (the icon left of the address), allow "Apps on device" (older Chrome: "Local network access").';
  // Link runs and no node answered its ArtPoll (R42-11): it sends to everyone, which may well work,
  // but no light reacting is then nearly always the firewall or another network
  const noNodes = '0 nodes found: Link sends to everyone on the network. No light reacts? Check the node is on and on the same network (the same router), and that Windows Firewall lets LuxDMX Link in on Private networks, with your network set to Private, not Public (Settings, Network & internet, Wi-Fi or Ethernet, Network profile).';
  const linkAccess = $derived((void app.bridgeRev, (app.bridges.find((b) => b.host === LINK) as LinkOutput | undefined)?.access ?? ''));
  // (the app from the internet, not this computer or the LAN: the browser may ask first)
  const publicPage = typeof location !== 'undefined' && !!location.hostname && !/^(localhost|127\.|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
  const isLink = (b: { host: string }) => b.host === LINK;
  const hasLink = $derived((void app.bridgeRev, app.bridges.some(isLink)));
  const linkDev = () => app.bridges.find(isLink);
  function addLink() {
    app.addDevice(LINK); open = false;
    // not running (it would be connected in a blink): offer it
    setTimeout(() => { if (linkDev() && linkDev()?.state !== 'ready') openGet(); }, 1200);
  }

  // "Get LuxDMX Link": the file for this computer (the others folded away), the first-run steps,
  // and it closes by itself once Link answers.
  let getOpen = $state(false);
  let offer = $state<{ m: LinkManifest | null; c: Computer; mine: LinkFile[]; others: LinkFile[] } | null>(null);
  let takeFocus = false;
  // asked (Get Link), or opened by itself while the focus is nowhere (the add form just closed);
  // never pulls the focus away from something the person went on to
  async function openGet(asked = false) {
    takeFocus = asked || !document.activeElement || document.activeElement === document.body;
    getOpen = true;
    if (compact && !list) toggleList();
    const [m, c] = await Promise.all([linkManifest(), thisComputer()]);
    offer = { m, c, ...(m ? downloadsFor(m, c) : { mine: [], others: [] }) };
  }
  $effect(() => {
    void app.bridgeRev;
    if (getOpen && !updating && linkDev()?.state === 'ready') { getOpen = false; ui.toast('LuxDMX Link found: connected'); }
  });
  // ---- an update (R47-5): Link runs but is too old for the show's pyro nodes. The same download;
  // the new file stops the old one and takes its place. Done when a new enough one answers; one
  // that comes back as the old version after it went away is said so, not taken as updated.
  let updating = $state(false), updFrom = $state(''), updGone = false, cameBack = $state('');
  const tooOld = (l: { state: string; version?: string } | undefined) => !!l && l.state === 'ready' && app.pyro.has && !linkNewEnough(l.version, LINK_PYRO);
  // (and older than the newest one at all, pyro or not: said on the pill with its Update, so nobody
  // finds out at the first pyro cue. The newest is this app's own Link source, or the downloads')
  let latest = $state(LINK_BUILT);
  const linkUp = $derived((void app.bridgeRev, linkDev()?.state === 'ready'));
  $effect(() => { if (linkUp) void linkManifest().then((m) => { latest = newestLink(m); }); });
  const behind = (l: { state: string; version?: string } | undefined) => !!l && l.state === 'ready' && !!latest && !linkNewEnough(l.version, latest);
  function openUpdate() { updating = true; updFrom = (linkDev() as LinkOutput | undefined)?.version ?? ''; updGone = false; cameBack = ''; void openGet(true); }
  $effect(() => {
    void app.bridgeRev;
    if (!updating) return;
    const l = linkDev() as LinkOutput | undefined;
    if (!l || l.state !== 'ready') { updGone = true; return; }
    if (linkNewEnough(l.version, latest || LINK_PYRO)) { updating = false; getOpen = false; cameBack = ''; ui.toast(`LuxDMX Link ${l.version} is connected: updated`, 6000); return; }
    if (updGone && !cameBack) { cameBack = l.version || updFrom; ui.warn(`LuxDMX Link came back as ${cameBack}, the old one: something else starts it again (a service or a startup entry of your own?). Stop that one, then run the new file again.`, 15000); }
  });
  $effect(() => { if (!getOpen) untrack(() => { updating = false; cameBack = ''; }); });
  // (asked for from elsewhere, the Pyro panel's checklist: Get Link, or the update when it's too old)
  let askedLink = untrack(() => ui.askLink);
  $effect(() => {
    if (ui.askLink === askedLink) return;
    askedLink = ui.askLink;
    untrack(() => { if (!hasLink) { addLink(); return; } if (tooOld(linkDev()) || behind(linkDev())) openUpdate(); else void openGet(true); });
  });
  const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;
  // (the panel takes the focus once its files are there: the next thing to do is the download)
  const focusFirst = (node: HTMLElement, on: boolean) => { if (on && takeFocus) queueMicrotask(() => node.focus()); };
  // added: the focus goes on to its Connect (the next thing to do)
  function add(e: Event) {
    e.preventDefault(); const h = host.trim();
    // (an address that can't be one: said, and left in the field to put right)
    const bad = app.addDevice(host);
    if (bad) { ui.toast(bad, 6000); return; }
    host = ''; open = false;
    // (and connects at once: the box's window opens from this click, so the browser lets it. Added
    // and then Connect as well was a step nobody expected)
    const key = cleanHost(h);
    app.bridges.find((b) => b.host === key)?.open();
    justAdded = key;
    setTimeout(() => document.querySelector<HTMLElement>(`[data-box="${CSS.escape(h)}"] button.primary`)?.focus(), 0);
  }
  // The box just added got through: the boxes' list goes, it covered the bar's Go on stage and
  // took the next click (on Blind) to close itself (R42-7)
  let justAdded = '';
  $effect(() => {
    void app.bridgeRev;
    if (!justAdded) return;
    const b = app.bridges.find((x) => x.host === justAdded);
    if (!b || ['denied', 'blocked', 'badaddress', 'closed'].includes(b.state)) { justAdded = ''; return; }
    if (b.state === 'ready') { justAdded = ''; untrack(() => { list = false; open = false; }); }
  });
  // (autofocus doesn't fire for a field that comes in later)
  const focusIt = (node: HTMLInputElement, on: boolean) => { if (on) queueMicrotask(() => node.focus()); };
  // On phones and tablets the boxes fold into one button with a status dot; the pills open under it.
  let w = $state(typeof window === 'undefined' ? 1200 : window.innerWidth);
  // One button with a status dot on a tablet, and on a wider screen too when the boxes' pills don't
  // fit on the top bar's row (they'd push it over the edge or squeeze the show's name away): the
  // width at which they didn't is kept, so it doesn't flip back and forth (more boxes look again)
  let wrapAt = $state(0), devEl = $state<HTMLDivElement>();
  const compact = $derived(w <= 1100 || w <= wrapAt);
  $effect(() => {
    void app.bridges.length; void w;
    if (compact || !devEl) return;
    const el = devEl;
    // (the bar keeps one row: too little room shows as the bar running over, or the show's name
    // squeezed down to a stub)
    const look = () => {
      const top = el.closest('.top'), show = top?.querySelector('.show');
      if (!top || !el.isConnected) return;
      if (top.scrollWidth - top.clientWidth > 1 || el.getBoundingClientRect().top - top.getBoundingClientRect().top > 24 || (show && show.getBoundingClientRect().width < 110)) wrapAt = w;
    };
    // (at once, the pills just put in and not shown yet: looked at only in the next frame, they
    // stood on the bar until then, and on a busy page that frame came seconds later, a click on a
    // pill that then folded away under it, R61-F2; and once more a frame later, for what settles
    // after, a font or an icon)
    look();
    requestAnimationFrame(look);
  });
  // (not while the boxes' list is open: it would fold away under the hand that just removed one)
  let lastCount = 0, looksAgain = false;
  $effect(() => { const n = app.bridges.length; if (n !== lastCount) { lastCount = n; if (untrack(() => list)) looksAgain = true; else wrapAt = 0; } });
  $effect(() => { if (!list && looksAgain) { looksAgain = false; wrapAt = 0; } });
  let list = $state(false);
  // the list opens to the left of its button, or to the right where there's no room (a top bar that
  // wrapped puts the button near the left edge)
  let boxesBtn = $state<HTMLButtonElement>();
  let listRight = $state(false);
  function toggleList() {
    const r = boxesBtn?.getBoundingClientRect();
    listRight = !!r && r.right < Math.min(360, window.innerWidth - 16) + 8;
    list = !list;
  }
  const overall = $derived.by(() => {
    void app.bridgeRev;
    const st = app.bridges.map((b) => b.state);
    // green only when every box is connected; a problem anywhere wins; some connected = orange
    return !st.length ? 'none' : st.every((s) => s === 'ready') ? 'ready' : st.some((s) => s === 'denied' || s === 'blocked' || s === 'silent' || s === 'badaddress') ? 'denied'
      : st.some((s) => s === 'asking' || s === 'opening' || s === 'ready' || s === 'reconnecting') ? 'asking' : 'closed';
  });
  // Hand the box over (R32-2): this laptop stops sending, another computer has the lights; and back
  const anyReady = $derived((void app.bridgeRev, app.bridges.some((b) => b.state === 'ready')));
  // (with two or more boxes, two stages: every box, or one of them, R43-4)
  function handOver(e: MouseEvent) {
    const one = app.oneBoxes.filter((b) => b.state === 'ready' && !app.boxIs(b.host, 'handed'));
    if (app.oneBoxes.length < 2 || !one.length) { list = false; app.handOver(); return; }
    ui.openMenu(e, [{ heading: 'Hand over' },
      { label: 'Every box', icon: 'link', run: () => { list = false; app.handOver(); } },
      ...one.map((b) => ({ label: `Only ${app.boxLabel(b)}`, icon: 'link', run: () => { list = false; void app.setBoxScope(b.host, 'handed', true); } }))]);
  }
  // (two boxes here with one name, or playing the same universes: said in the list, R43-1, R43-4)
  const clash = $derived((void app.bridgeRev, app.boxClash()));
  const clashSaid = $derived([
    ...clash.names.map((n) => `Two boxes are called ${n.name} (${n.hosts.join(' and ')}): give one another name in its settings (Art-Net short name).`),
    ...clash.shared.map((x) => `${x.hosts.join(' and ')} both play universe${x.unis.length > 1 ? 's' : ''} ${x.unis.join(', ')}: both get the same lights. Two stages? Set one box to other universes in its settings.`)]);
  // what a box on its own is (R43-4): handed over, blind, dark
  const heldSaid = (h: string) => app.boxIs(h, 'handed') ? 'handed over' : app.boxIs(h, 'blind') ? 'blind' : app.boxIs(h, 'black') ? 'blackout' : '';
  function takeBack() { list = false; void app.takeBack(); }
  // The devices' own pages (app/deviceLinks.ts): each box's pill has its link; with more than one
  // device (or a node Link found, a pyro fleet master) the list of them all, every one a real link
  const pages = $derived(app.devicePages);
  const pagesMenu = $derived(pages.length > 1 || pages.some((d) => d.kind !== 'box'));
  const pageItems = () => [{ heading: 'Their own pages (a new tab)' }, ...pages.map((d) => ({ label: d.name, sub: linkSaid(d), href: d.url, icon: 'external' }))];
  const pageOfBox = (host: string) => (pages.length ? pageOf(host) : '');
  // (folded, the boxes' button says an old Link too: the pill is out of sight then, R47-5)
  const oldLink = $derived((void app.bridgeRev, tooOld(linkDev() as LinkOutput | undefined) ? (linkDev() as LinkOutput).version || 'old' : ''));
  const behindLink = $derived((void app.bridgeRev, !oldLink && behind(linkDev() as LinkOutput | undefined) ? (linkDev() as LinkOutput).version || 'old' : ''));
  const boxesSaid = $derived(oldLink ? `Link ${oldLink}, update for pyro` : behindLink ? `Link ${behindLink}, ${latest} is out` : overall === 'none' ? 'none yet' : overall === 'ready' ? 'connected' : overall === 'denied' ? 'a problem' : overall === 'asking' ? 'not all connected' : 'not connected');
  // what a pill shows of a box, read now (`_rev`: called again whenever a box changed)
  function view(b: (typeof app.bridges)[number], _rev: number) {
    const l = isLink(b) ? (b as LinkOutput) : undefined;
    return { state: b.state, name: b.name, fps: b.fps, outputs: b.outputs, pixels: b.pixels, link: !!l, version: l?.version ?? '', nodes: l?.nodes ?? [], proto: l?.proto, access: l?.access ?? '', alarmed: app.alarmed(b), old: tooOld(l), behind: behind(l) };
  }
</script>

<svelte:window bind:innerWidth={w} />

{#snippet pills()}
  <!-- (a box isn't reactive itself: `bridgeRev` counts its changes. Each pill reads a snapshot made
       with it, so a change updates the pill in place: an open "Send as" stays open) -->
  {#each app.bridges as b (b.host)}
    {@const v = view(b, app.bridgeRev)}
    <span class="dev {v.state}" data-box={b.host} title={v.link ? (v.state === 'ready' ? `LuxDMX Link ${v.version}: ${v.nodes.length} node${v.nodes.length === 1 ? '' : 's'} found (${v.nodes.map((n) => `${n.short || n.ip}: ${(n.universes ?? []).join(', ') || 'no outputs'}`).join('; ') || 'none answers ArtPoll: sends to everyone'})` : v.access === 'denied' ? linkBlocked : linkHint)
      : v.state === 'ready' ? `${b.host}: ${v.fps} frames/s now (a still look only sends a heartbeat). Outputs universe ${v.outputs.filter((o) => o.en).map((o) => o.uni).join(', ')}${v.pixels.length ? `, pixel ports ${v.pixels.join(', ')}` : ''}` : hint[v.state] ?? b.host}>
      <span class="dot"></span>
      <b>{v.name || b.host}</b>
      <span class="st" class:zero={v.link && v.state === 'ready' && (!v.nodes.length || v.old)}>{v.old ? `Link ${v.version || '(old)'}: update for pyro` : v.state === 'ready' && app.handedOver ? 'handed over' : v.state === 'ready' && heldSaid(b.host) ? heldSaid(b.host) : v.link && v.state === 'silent' ? (v.access === 'denied' ? 'blocked by the browser' : 'not running') : v.link && v.state === 'ready' ? `connected · ${v.nodes.length} node${v.nodes.length === 1 ? '' : 's'}` : label[v.state]}</span>
      {#if v.link && v.state === 'ready' && !app.locked}
        <select class="proto" value={v.proto} aria-label="Send as" title="sACN counts universes from 1: universe 0 here goes out as sACN universe 1" onchange={sendAs}>
          <option value="artnet">Art-Net</option><option value="sacn">sACN</option><option value="both">both</option><option value="own">per universe…</option></select>
        {#if ownProtos}<button class="ghost sm ownprotos" onclick={() => (perUni = true)} title="Universes Link sends as another protocol than the rest">{ownProtos} on their own</button>{/if}
      {/if}
      {#if v.state !== 'ready' && v.state !== 'reconnecting' && !v.alarmed && !v.link}<button class="primary sm" onclick={() => b.open()}>Connect</button>{/if}
      {#if v.link && v.state !== 'ready' && !app.locked}<button class="primary sm" data-popover-toggle aria-expanded={getOpen} onclick={() => (getOpen ? (getOpen = false) : openGet(true))}>Get Link</button>{/if}
      <!-- (too old for the show's pyro nodes: the version on the pill and the way to the new one, R47-5) -->
      {#if v.old && !app.locked}<button class="primary sm" data-popover-toggle aria-expanded={getOpen} title="LuxDMX Link {v.version} gets no pyro universe: {LINK_PYRO} or newer is needed" onclick={() => (getOpen ? (getOpen = false) : openUpdate())}>Update</button>
      {:else if v.behind && !app.locked}<button class="ghost sm upd" data-testid="link-update-pill" data-popover-toggle aria-expanded={getOpen} title="LuxDMX Link {v.version} runs here, {latest} is out. The new file replaces the running one" onclick={() => (getOpen ? (getOpen = false) : openUpdate())}>Update to {latest}</button>{/if}
      {#if v.link && v.state === 'ready' && !v.nodes.length}
        <!-- (said on the pill, not only in its hover title: a touch screen and most beginners never see that, R42-11) -->
        {#if compact}<span class="zero-note" data-testid="link-no-nodes">{noNodes}</span>
        {:else}<button class="ghost sm why" data-testid="link-no-nodes" onclick={() => ui.toast(noNodes, 14000)}>0 nodes: why?</button>{/if}
      {/if}
      {#if !v.link && pageOfBox(b.host)}<a class="x page" href={pageOfBox(b.host)} target="_blank" rel="noopener noreferrer" data-no-longpress aria-label="Open {v.name || b.host}'s page"
        title="{v.name || b.host}'s own page ({pageOfBox(b.host).replace(/^http:\/\/|\/$/g, '')}): its settings, firmware, RDM. Opens in a new tab"><Icon name="external" size={12} /></a>{/if}
      {#if !v.link && !app.locked && app.oneBoxes.length > 1}<button class="ghost x more" title="This box only: hand it over, blind, blackout" aria-label="{b.name || b.host} only" data-popover-toggle onclick={(e) => ui.openMenu(e, app.boxMenu(b))}><Icon name="more" size={12} /></button>{/if}
      {#if !app.locked}<button class="ghost x" title="Remove this box from the show" aria-label="Remove {b.host}" onclick={() => app.removeDevice(b.host)}><Icon name="close" size={12} /></button>{/if}
    </span>
  {/each}
{/snippet}

{#snippet getPanel()}
  <div class="pop get" class:inline={compact} role="dialog" aria-label={updating ? 'Update LuxDMX Link' : 'Get LuxDMX Link'} use:dismiss={() => (getOpen = false)}>
    {#if updating}
      <h2 class="title">Update LuxDMX Link</h2>
      <p class="hint" data-testid="link-update">This one is {updFrom || 'an old version'}{#if app.pyro.has}: pyro needs {LINK_PYRO} or newer{:else if latest}, the newest is {latest}{/if}. Download the new one and run it: it stops the old one and takes its place, and starts when you log in as before. Nothing to remove first.</p>
      {#if cameBack}<p class="blocked" role="alert" data-testid="link-came-back">LuxDMX Link came back as {cameBack}, the old one. Something else starts it again (a service or a startup entry of your own?): stop that one, then run the new file again.</p>{/if}
    {:else}
    <h2 class="title">Get LuxDMX Link</h2>
    <p class="hint">A small helper that sends Art-Net and sACN from this computer (a browser can't). Run it once: it installs itself just for you (no admin), starts when you log in, and this page finds it.</p>
    {/if}
    {#if linkAccess === 'denied'}
      <p class="blocked" role="alert" data-testid="link-blocked">Already running it? This browser blocks the page from reaching programs on this computer. In the site settings (the icon left of the address), allow <b>Apps on device</b> (older Chrome: <b>Local network access</b>); the page finds Link by itself then.</p>
    {:else if publicPage}
      <p class="faint" data-testid="link-ask">Already running it? When the browser asks whether this site may use <b>apps on this device</b> (older Chrome: <b>devices on your local network</b>), choose Allow.</p>
    {/if}
    {#if !offer}
      <p class="faint">Looking up the downloads…</p>
    {:else if !offer.m}
      <p class="hint">The downloads aren't on this copy of the app. Get LuxDMX Link{#if latest}&nbsp;{latest}{/if} from <a href={LINK_DOWNLOADS} target="_blank" rel="noopener noreferrer">the app on GitHub Pages</a> (the boxes button there, Get Link), or build it from <code>link/</code> in the LuxDMX repo.</p>
    {:else}
      {#if offer.mine.length}
        <div class="dls">
          {#each offer.mine as f, i (f.file)}
            <a class="dl" href="./link/{f.file}" download use:focusFirst={i === 0}>
              Download for {OS_NAME[f.os]}{#if offer.mine.length > 1 || f.arch === 'arm64'}&nbsp;({archName(f)}){/if}<small>{mb(f.size)}</small></a>
          {/each}
        </div>
        <p class="hint">{FIRST_RUN[offer.mine[0].os]}</p>
        {#if offer.mine.length > 1 && offer.mine[0].os === 'macos'}<p class="faint">Not sure which Mac? Apple menu, About This Mac: "Chip" is Apple, "Processor" is Intel.</p>{/if}
      {:else}
        <p class="hint">LuxDMX Link runs on a Windows, Mac or Linux computer: open this page there to get it.</p>
      {/if}
      <details>
        <summary>Other systems</summary>
        <ul>
          {#each offer.others as f (f.file)}<li><a href="./link/{f.file}" download>{OS_NAME[f.os]}, {archName(f)}</a> <span class="faint">{mb(f.size)}</span></li>{/each}
        </ul>
        <p class="faint">First run: {OS_NAME.windows}, More info, Run anyway. {OS_NAME.macos}, right-click, Open. {OS_NAME.linux}, make it executable.</p>
      </details>
      <p class="faint">Version {offer.m.version}. It isn't signed by Apple or Microsoft yet, which is why your system asks once.</p>
    {/if}
    <p class="wait"><span class="dot"></span>{updating ? `Waiting for LuxDMX Link ${latest || LINK_PYRO} or newer…` : 'Waiting for LuxDMX Link on this computer…'}</p>
  </div>
{/snippet}

{#snippet addForm()}
  <form class="pop" class:inline={compact} onsubmit={add} use:dismiss={() => (open = false)}>
    <!-- (where a beginner finds it: the box's display, its name out of the box; no "universes" here, R32-10) -->
    <p class="faint">The address of your LuxDMX, as you'd open its web page: the number on its display, or <b>dmx-gateway.local</b> out of the box.</p>
    <!-- focused, but not in the phone list: it would pop the keyboard up every time -->
    <input placeholder="LuxDMX address, e.g. 192.168.1.50" bind:value={host} use:focusIt={!compact} aria-label="LuxDMX address"
           autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" inputmode="url" enterkeyhint="go" />
    {#if ui.boxHints.some((h) => !app.bridges.some((b) => b.host === h))}
      <!-- (a show file that named no box: the boxes the show before played on, a tap fills the address, R43-9) -->
      <p class="hints" role="group" aria-label="Boxes from the show before">
        {#each ui.boxHints.filter((h) => !app.bridges.some((b) => b.host === h)) as h (h)}<button type="button" class="ghost sm" onclick={() => (host = h)}>{h === 'link' ? 'LuxDMX Link' : h}</button>{/each}
      </p>
    {/if}
    {#if tabs}
      <!-- (R42-1: on a tablet the box page is a second tab, and the tablet only keeps a page running while it's on screen) -->
      <p class="tabnote" data-testid="box-tab-note">The box page opens in a <b>second tab</b>: tap Allow there, then come back to this tab. A {kind === 'apple' ? 'tablet' : 'tablet or phone'} only keeps a page running while it's on screen, so for the show put the two side by side (Split View). <button type="button" class="ghost linkish" aria-expanded={sideOpen} onclick={() => (sideOpen = !sideOpen)}>How?</button></p>
      {#if sideOpen}<p class="faint">{sideBySide} LuxDMX Link is for computers; a tablet can't run it.</p>{/if}
    {/if}
    <button type="submit" class="primary" disabled={!host.trim()}>Add LuxDMX</button>
    <button type="button" class="ghost" onclick={() => { open = false; list = false; ui.basics('box'); }}>Can't find your box?</button>
    <!-- any Art-Net or sACN node, through LuxDMX Link on this computer -->
    {#if !hasLink}<button type="button" class="ghost" onclick={addLink} title="Any Art-Net or sACN node on the network, through LuxDMX Link on this computer">Art-Net / sACN from this computer</button>{/if}
  </form>
{/snippet}

{#if compact}
  <span class="wrap">
    <button class="ghost boxes {oldLink ? 'denied' : overall}" class:on={list} bind:this={boxesBtn} onclick={toggleList} aria-expanded={list} data-popover-toggle
            title="Your LuxDMX boxes: {boxesSaid}" aria-label="LuxDMX boxes: {boxesSaid}">
      <!-- (a mark in the badge, not only its colour: connected and connecting were the same to someone red-green blind) -->
      <Icon name="link" size={18} /><span class="dot badge">{oldLink ? '!' : overall === 'ready' ? '✓' : overall === 'denied' ? '!' : overall === 'none' ? '' : '…'}</span>
    </button>
    {#if list}
      <div class="pop list" class:right={listRight} use:dismiss={() => (list = false)}>
        {@render pills()}
        {#each clashSaid as c (c)}<p class="clash" role="note"><Icon name="warn" size={14} />{c}</p>{/each}
        {#if getOpen && hasLink}{@render getPanel()}{/if}
        {#if !app.bridges.length}<p class="faint">No LuxDMX in this show yet. The app works without one; add your box to light the room.</p>{/if}
        {#if pagesMenu}
          <div class="pages" role="group" aria-label="Their own pages">
            <p class="ph">Their own pages (a new tab)</p>
            {#each pages as d (d.url)}<a class="pg" href={d.url} target="_blank" rel="noopener noreferrer" data-no-longpress data-kind={d.kind}><Icon name="external" size={14} /><span><b>{d.name}</b><small>{linkSaid(d)}</small></span></a>{/each}
          </div>
        {/if}
        {#if app.bridges.length && !app.locked}<button class="ghost rigbtn" onclick={() => { list = false; ui.modal = 'rig'; }}><Icon name="search" />The rig (RDM)…{#if rigAlert}<span class="alert">{rigAlert}</span>{/if}</button>{/if}
        {#if app.handedOver}<button class="ghost rigbtn handbtn" onclick={takeBack} title="Send to the box again: your look fades in from dark"><Icon name="link" />Take the box back…</button>
        {:else if anyReady && !app.locked}<button class="ghost rigbtn handbtn" onclick={handOver} title="Stop sending to the box at once, so another computer (a guest's) has the lights alone. The box lets go of this laptop within about 4 seconds."><Icon name="link" />Hand the box over</button>{/if}
        {#if app.bridges.length && !app.locked}<button class="ghost rigbtn" onclick={() => { list = false; ui.modal = 'houseDesk'; }}><Icon name="sliders" />Next to a house desk…{#if deskSaid}<span class="faint">{deskSaid}</span>{/if}</button>{/if}
        {#if !app.locked && app.guest.may('boxes')}{@render addForm()}{/if}
      </div>
    {/if}
  </span>
{:else}

<div class="devices" bind:this={devEl}>
  {@render pills()}
  {#if clashSaid.length}<button class="ghost sm clashbtn" data-testid="box-clash" title={clashSaid.join(' ')} onclick={() => ui.warn(clashSaid.join(' '), 15000)}><Icon name="warn" size={14} />{clash.names.length ? 'Same name' : 'Same universes'}</button>{/if}
  {#if pagesMenu}<button class="ghost rigbtn pagesbtn" aria-label="Their own pages" aria-haspopup="menu" data-popover-toggle title="The devices' own pages (their settings, the pyro arming): {pages.map((d) => d.name).join(', ')}" onclick={(e) => ui.openMenu(e, pageItems())}><Icon name="external" /></button>{/if}
  {#if app.bridges.length && !app.locked}<button class="ghost rigbtn" onclick={() => (ui.modal = 'rig')} title="The rig with RDM: find the real lights, check them against the patch, watch them"><Icon name="search" />Rig{#if rigAlert}<span class="alert">{rigAlert}</span>{/if}</button>{/if}
  {#if app.handedOver}<button class="ghost rigbtn handbtn" onclick={takeBack} title="Send to the box again: your look fades in from dark"><Icon name="link" />Take it back</button>
  {:else if anyReady && !app.locked}<button class="ghost rigbtn handbtn" onclick={handOver} title="Hand the box over: stop sending to it at once, so another computer (a guest's) has the lights alone. The box lets go of this laptop within about 4 seconds."><Icon name="link" />Hand over</button>{/if}
  {#if getOpen && hasLink}{@render getPanel()}{/if}
  {#if !app.locked && app.guest.may('boxes')}
  <span class="wrap">
    <button class="ghost" class:on={open} onclick={() => { if (app.handout) ui.toast(HANDOUT_SAID, 7000); else open = !open; }} title="Add a LuxDMX" aria-label="Add a LuxDMX" aria-expanded={open} data-popover-toggle>
      <Icon name="plus" />{#if !app.bridges.length}<span>LuxDMX</span>{/if}</button>
    {#if open}{@render addForm()}{/if}
  </span>
  {/if}
</div>
{/if}
<BoxTrouble />

{#if perUni && linkShow}
  {@const rest = linkShow.proto ?? 'artnet'}
  <Modal title="Send as, universe by universe" onclose={() => (perUni = false)}>
    <p class="muted">LuxDMX Link sends every universe as {PROTO_NAME[rest]} (the pill's choice) unless one has its own here: a node that only takes sACN next to ones on Art-Net. sACN counts universes from 1: universe 0 here goes out as sACN universe 1.</p>
    {#if showUnis.length}
      <ul class="perUni" aria-label="Universes">
        {#each showUnis as u (u)}
          {@const own = linkShow.protos?.[u]}
          <li><span>Universe {u}</span>
            {#if app.pyro.universes.has(u)}<span class="faint">a pyro node: {PROTO_NAME[rest === 'sacn' ? 'sacn' : 'artnet']} only, like the rest</span>
            {:else}<select aria-label="Universe {u} goes as" value={own ?? ''} onchange={(e) => { const v = (e.target as HTMLSelectElement).value; app.setLinkProtoFor(u, v ? v as 'artnet' | 'sacn' | 'both' : null); }}>
              <option value="">like the rest ({PROTO_NAME[rest]})</option><option value="artnet">Art-Net</option><option value="sacn">sACN</option><option value="both">both</option></select>{/if}
          </li>
        {/each}
      </ul>
    {:else}<p>No lights patched yet.</p>{/if}
    <div class="row"><span class="grow"></span><button class="primary" onclick={() => (perUni = false)}>Done</button></div>
  </Modal>
{/if}

<style>
  .perUni { list-style: none; margin: .5rem 0; padding: 0; max-height: 50vh; overflow: auto; display: grid; gap: .3rem; }
  .perUni li { display: flex; gap: .6rem; align-items: center; justify-content: space-between; }
  .ownprotos { font-size: .72rem; }
  .devices { display: flex; gap: .35rem; align-items: center; flex-wrap: wrap; }
  .dev { display: inline-flex; align-items: center; gap: .35rem; border: 1px solid var(--line); border-radius: 999px; padding: .12rem .2rem .12rem .55rem; font-size: .85rem; background: var(--panel); }
  .dot { width: .55rem; height: .55rem; border-radius: 50%; background: var(--muted); }
  .ready .dot { background: var(--green); box-shadow: 0 0 6px var(--green); }
  .asking .dot, .opening .dot { background: var(--orange); animation: blink 1s infinite; }
  .denied .dot, .blocked .dot, .silent .dot, .badaddress .dot { background: var(--pink); }
  .st { color: var(--muted); font-size: .78rem; }
  .st.zero { color: var(--orange); font-weight: 650; }
  .zero-note { flex-basis: 100%; order: 9; white-space: normal; font-size: .8rem; color: var(--text); padding: .2rem .3rem .3rem 0; line-height: 1.4; }
  .dev:has(.zero-note) { flex-wrap: wrap; border-radius: var(--radius); }
  .tabnote { margin: 0; font-size: .84rem; line-height: 1.45; }
  .linkish { display: inline; padding: 0 .2rem; min-height: 0; text-decoration: underline; }
  @media (pointer: coarse) { .linkish { min-height: 44px; padding: 0 .5rem; } .x, .sm, .proto { min-height: 44px; min-width: 44px; } input { min-height: 44px; } }
  .ready .st { color: var(--green); }
  .sm { padding: .05rem .5rem; font-size: .8rem; }
  .x { padding: .15rem; }
  .wrap { position: relative; }
  .rigbtn { display: inline-flex; gap: .3rem; align-items: center; font-size: .85rem; position: relative; }
  .rigbtn .alert { min-width: 1.1rem; padding: 0 .3rem; border-radius: 999px; background: var(--pink); color: #fff; font-size: .7rem; font-weight: 700; text-align: center; }
  .pop { position: absolute; right: 0; top: 2.2rem; z-index: 60; width: 300px; display: flex; flex-direction: column; gap: .4rem; padding: .7rem; background: var(--panel2); border: 1px solid var(--line2); border-radius: var(--radius); box-shadow: var(--shadow); }
  .hints { display: flex; flex-wrap: wrap; gap: .3rem; margin: 0; }
  .clash { display: flex; gap: .35rem; align-items: flex-start; margin: 0; font-size: .82rem; color: var(--orange); }
  .clashbtn { color: var(--orange); }
  .page { display: inline-flex; align-items: center; color: var(--muted); border-radius: 999px; }
  .page:hover, .page:focus-visible { color: var(--text); background: #ffffff10; }
  .page:focus-visible, .pg:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
  @media (pointer: coarse) { .page { min-height: 44px; min-width: 44px; justify-content: center; } }
  .pages { display: flex; flex-direction: column; gap: .15rem; border-top: 1px solid var(--line); padding-top: .4rem; }
  .pages .ph { margin: 0 0 .1rem; font-size: .72rem; text-transform: uppercase; letter-spacing: .08em; color: var(--faint); font-weight: 650; }
  .pg { display: flex; align-items: center; gap: .5rem; padding: .3rem .4rem; border-radius: var(--radius-s); color: var(--text); text-decoration: none; font-size: .85rem; }
  .pg:hover, .pg:focus-visible { background: #ffffff10; }
  .pg span { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
  .pg small { color: var(--muted); font-size: .76rem; }
  @media (pointer: coarse) { .pg { min-height: 44px; } }
  .boxes { gap: .25rem; padding: .3rem .45rem; position: relative; }
  @media (pointer: coarse) { .boxes { min-height: 44px; min-width: 44px; justify-content: center; } }
  .boxes .badge { position: absolute; right: 2px; top: 2px; min-width: 11px; height: 11px; border: 1.5px solid var(--bg2); font-size: 8px; line-height: 8px; font-weight: 800; color: #0b0f15; display: grid; place-items: center; }
  .boxes .dot { background: var(--muted); }
  .boxes.ready .dot { background: var(--green); box-shadow: 0 0 6px var(--green); }
  .boxes.asking .dot { background: var(--orange); animation: blink 1s infinite; }
  .boxes.denied .dot { background: var(--pink); }
  .proto { font-size: .75rem; min-height: 0; padding: 0 .2rem; }
  .pop.list { position: absolute; right: 0; top: 2.6rem; width: min(360px, calc(100vw - 1rem)); }
  .pop.list.right { right: auto; left: 0; }
  /* never past the bottom of the window (400 % zoom): it scrolls inside */
  /* (nor under the on-screen keyboard: the address typed in, Add LuxDMX stays above it, R48-10) */
  .pop:not(.inline) { max-height: calc(var(--screen-h) - 4rem - var(--sat)); overflow: auto; }
  @media (max-width: 760px) { .pop.list { position: fixed; left: calc(.5rem + var(--sal)); right: calc(.5rem + var(--sar)); top: calc(3.2rem + var(--sat)); width: auto; } }
  .pop.list .dev { justify-content: flex-start; }
  .pop.list .dev b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pop.inline { position: static; width: auto; padding: 0; border: 0; box-shadow: none; background: none; }
  .devices { position: relative; }
  .pop.get { width: 360px; top: 2.4rem; gap: .5rem; }
  .pop.get.inline { width: auto; padding: .5rem 0 0; border-top: 1px solid var(--line); border-radius: 0; }
  .get .title { margin: 0; font-size: 1rem; text-transform: none; letter-spacing: 0; color: var(--text); }
  .get p { margin: 0; }
  .get .blocked { padding: .45rem .6rem; border-radius: var(--radius-s); border: 1px solid color-mix(in srgb, var(--pink) 55%, transparent); background: color-mix(in srgb, var(--pink) 12%, transparent); font-size: .86rem; }
  .dls { display: flex; flex-direction: column; gap: .35rem; }
  .dl { display: flex; align-items: center; justify-content: space-between; gap: .5rem; padding: .5rem .7rem; border-radius: var(--radius-s); background: var(--green); color: var(--on-green); font-weight: 650; text-decoration: none; min-height: 44px; }
  .dl:hover { background: #5be070; }
  .dl:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
  .dl small { font-weight: 500; opacity: .75; white-space: nowrap; }
  .get details summary { cursor: pointer; color: var(--muted); font-size: .86rem; }
  .get ul { margin: .3rem 0; padding-left: 1.1rem; font-size: .86rem; line-height: 1.7; }
  .get a:not(.dl) { color: var(--blue-ink, #8ab8ff); }
  .get code { font-size: .8rem; }
  .wait { display: flex; align-items: center; gap: .4rem; color: var(--muted); font-size: .8rem; border-top: 1px solid var(--line); padding-top: .45rem; }
  .wait .dot { background: var(--orange); animation: blink 1s infinite; }
  @keyframes blink { 50% { opacity: .35; } }
</style>
