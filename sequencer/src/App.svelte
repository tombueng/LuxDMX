<script lang="ts">
  import { isFogTimer } from './model/library';
  import TopBar from './ui/TopBar.svelte';
  import ProgramView from './ui/ProgramView.svelte';
  // (the views are in the start: their keys (Space, GO, the pads) must work the moment a view is
  // open; the dialogs are fetched when first opened, ui/lazy.svelte.ts, R37-7)
  import LiveView from './ui/LiveView.svelte';
  import TimelineView from './ui/TimelineView.svelte';
  import ConsoleView from './ui/ConsoleView.svelte';
  import { warmParts } from './ui/lazy.svelte';
  import Overlays from './ui/Overlays.svelte';
  import CountdownBig from './ui/CountdownBig.svelte';
  import Modals from './ui/Modals.svelte';
  import ConnectionBanner from './ui/ConnectionBanner.svelte';
  import UnseenBar from './ui/UnseenBar.svelte';
  import HandoverBar from './ui/HandoverBar.svelte';
  import { app } from './app.svelte';
  import { ui } from './ui/ui.svelte';
  import Intro from './ui/Intro.svelte';
  import { onMount, tick, untrack } from 'svelte';
  import { nudgeOff, nudgeText, risky, saidToday, sayingNow } from './ui/backupNudge';
  import { appleTouch, boxPageIsTab, standalone } from './app/platform';
  import { HOME_SCREEN_EMPTY, offerBackupHere } from './ui/homeScreen';
  import { pickBackup } from './ui/pickBackup';
  import { DEMO_SHOW, HOMESCREEN_SAID, OPENED } from './store/kept';
  type View = typeof app.view;
  // A view is built the first time it's opened and stays (hidden) when another one is shown, so
  // going back to it is instant and it is as it was left: the timeline's scroll, the live page,
  // the 3D camera. Hidden, it costs next to nothing a frame: each view knows whether it's shown
  // (`app.view`) and pauses its own drawing (the 3D stage, the plan, the playhead). The other two
  // are built in quiet moments after the start, so even the first switch finds them ready.
  const built = new Set<View>();
  let warm = $state<View[]>([]);
  const open = $derived.by(() => { built.add(app.view); for (const v of warm) built.add(v); return new Set(built); });
  // play only, the Sunday volunteer (R38-9): Live and nothing else, never editing
  $effect(() => { if (app.playOnly) { if (app.view !== 'live') app.view = 'live'; if (app.editPage) app.editPage = false; } });
  // (focus never stays in a view that went away: it goes to the page, as when it was taken down)
  $effect(() => {
    const v = app.view;
    void tick().then(() => { const a = document.activeElement as HTMLElement | null; if (a?.closest('.pane[hidden]') && v === app.view) a.blur(); });
  });
  // Warming up: once the page has settled, in a quiet moment, the next view not built yet
  // is built hidden, a moment later laid out once (invisible: a hidden view keeps its layout, so
  // showing it is then as quick as any other time), then the next one. One at a time, so it never
  // takes much from the show running.
  let laying = $state<View | null>(null);
  onMount(() => {
    const idle = (f: () => void) => (window.requestIdleCallback ? window.requestIdleCallback(f, { timeout: 4000 }) : window.setTimeout(f, 300));
    let gone = false, timer = 0;
    const later = (ms: number, f: () => void) => { timer = window.setTimeout(() => idle(() => { if (!gone) f(); }), ms); };
    const next = () => {
      const v = (['program', 'live', 'timeline'] as const).find((x) => !open.has(x) && (x !== 'timeline' || !app.locked));
      if (!v) return;
      warm = [...warm, v];
      later(600, () => {
        if (app.view !== v) laying = v;
        requestAnimationFrame(() => requestAnimationFrame(() => { laying = null; later(1200, next); }));
      });
    };
    later(1500, next);
    // (and the dialogs not fetched yet, one at a time in quiet moments)
    warmParts();
    return () => { gone = true; clearTimeout(timer); };
  });
  // The backup nudge (R34-10), once a while after the start: only in a quiet moment (nothing playing,
  // not on Live, not locked, no guest, no dialog), and not again for a week after Not now
  onMount(() => {
    const t = window.setTimeout(async () => {
      if (nudgeOff() || saidToday() || app.locked || app.guest.on || app.view === 'live' || ui.modal || !app.quietForUpdate()) return;
      await app.refreshShows();
      const r = risky(app.shows);
      if (!r.length) return;
      sayingNow();
      ui.warn(`${nudgeText(r)}.`, 20000, { label: 'Back up now', run: () => void app.backupAll() });
    }, 12000);
    return () => clearTimeout(t);
  });
  // The Home Screen app's first start with none of the person's shows (R42-2): Safari's aren't here
  onMount(() => {
    if (!appleTouch() || !standalone() || HOMESCREEN_SAID.get()) return;
    const t = window.setTimeout(async () => {
      await app.refreshShows();
      if (!offerBackupHere({ apple: true, standalone: true, said: HOMESCREEN_SAID.get(), shows: app.shows, demoId: DEMO_SHOW.get() })) return;
      HOMESCREEN_SAID.set(true);
      ui.warn(HOME_SCREEN_EMPTY, 30000, { label: 'Open a backup', run: pickBackup });
    }, 2500);
    return () => clearTimeout(t);
  });
  onMount(() => {
    if (app.loadError) ui.warn(app.loadError, 12000);
    app.sayLost();              // (the browser cleared the saved shows: said at once, R38-2)
    // (installed as an app: the browser may well keep the shows for good now, asked again, R38-7)
    const installed = () => void app.keepShows('install');
    window.addEventListener('appinstalled', installed);
    // the way out of a forgotten PIN: the app's address with #unlock (opened, or typed onto the open tab)
    const unlock = () => { if (location.hash === '#unlock') { history.replaceState(null, '', location.pathname + location.search); void app.unlockByLink(); } };
    unlock();
    window.addEventListener('hashchange', unlock);
    // a show handed out as a link (#show=, R63-10): opened as its file would be, the address cleaned
    // (a reload doesn't open it again). Not on a locked show night, nor in play only
    const link = () => {
      if (!location.hash.startsWith('#show=')) return;
      const h = location.hash;
      history.replaceState(null, '', location.pathname + location.search);
      if (app.locked || app.playOnly) { ui.warn('A show link, but this browser is locked for the show: it opens nothing. Ask whoever runs it.', 10000); return; }
      OPENED.set(true);                // (the first visit's demo doesn't start over it)
      void app.openShowLink(h);
    };
    link();
    window.addEventListener('hashchange', link);
    return () => { window.removeEventListener('hashchange', link); window.removeEventListener('hashchange', unlock); window.removeEventListener('appinstalled', installed); };
  });
  // a new selection (or picked cells): the 3D frame round the lights is back, to show what it is
  // (an effect on purpose: every way of selecting does it, the app's setters don't know about the 3D;
  // the write is untracked, so it can't loop)
  $effect(() => { void app.selected; void app.cellSel; untrack(() => { ui.selMarks = true; }); });
  $effect(() => { void app.view; void app.showId; untrack(() => app.noteView()); });
  function skip(e: MouseEvent) {
    e.preventDefault();
    const main = document.getElementById('main');
    const first = [...(main?.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), [tabindex="0"]') ?? [])].find((el) => el.offsetParent !== null);
    (first ?? main)?.focus();
  }
  // The screen kept awake while Live shows or anything runs by itself (Auto GO, the song, the music,
  // a fog timer): away from Live the party went on and a laptop on battery could sleep mid-party
  const awake = $derived(app.view === 'live' || app.autoGo > 0 || app.timeline.playing || app.music.on
    || app.show.cueLists.some((l) => isFogTimer(l) && app.status[l.id]?.running)
    // (and on stage with anything running, whatever the view: a chase lighting the room from the
    // Program view let the laptop sleep, and the box held the last frame, review 16)
    || (app.output === 'live' && Object.values(app.status).some((s) => s?.running)));
  $effect(() => {
    if (!awake) { ui.awakeFailed = ''; return; }
    let lock: WakeLockSentinel | null = null, gone = false;
    // (said when it doesn't hold, R42-4: on a tablet that's Auto-Lock mid-show, and with it the app
    // and the box page stopped. Only while the page is shown: hidden, every browser says no)
    const take = () => {
      if (gone || document.visibilityState !== 'visible') return;
      if (!navigator.wakeLock?.request) { ui.awakeFailed = 'none'; return; }
      navigator.wakeLock.request('screen').then((l) => { if (gone) { void l.release(); return; } lock = l; ui.awakeFailed = ''; })
        .catch(() => { if (!gone && document.visibilityState === 'visible') ui.awakeFailed = 'refused'; });
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => { gone = true; ui.awakeFailed = ''; document.removeEventListener('visibilitychange', take); lock?.release().catch(() => { /* already let go by the browser */ }); };
  });
  // This page off screen on a tablet or phone while it was sending to the stage (R42-1): the tablet
  // stops a page it doesn't show, and the lights held their last look meanwhile. Said on the way back.
  onMount(() => {
    if (!boxPageIsTab()) return;
    let hiddenAt = 0;
    const seen = () => {
      if (document.visibilityState === 'hidden') { hiddenAt = app.output === 'live' && app.bridges.some((b) => b.state === 'ready' || b.state === 'reconnecting') ? Date.now() : 0; return; }
      const s = hiddenAt ? Math.round((Date.now() - hiddenAt) / 1000) : 0;
      hiddenAt = 0;
      if (s >= 3) ui.warn(`This page was off screen for ${s} s: a tablet stops a page it doesn't show, and the lights may have held their last look meanwhile. For the show, keep this page and the box page on screen side by side (Split View).`, 15000);
    };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  });
</script>

<!-- where the pointer (or the keyboard) is says whether the 3D selection frame shows (ui.marksFrom) -->
<svelte:document onpointerover={(e) => ui.marksFrom(e.target)} onfocusin={(e) => ui.marksFrom(e.target)} />

<div class="app" class:in-live={app.view === 'live'}>
  <!-- the first Tab stop: past the top bar's 25 controls to the view itself (Add lights on an empty stage) -->
  <a class="skip" href="#main" onclick={skip}>Skip to the {app.view === 'program' ? 'stage and cues' : app.view}</a>
  <TopBar />
  <ConnectionBanner />
  <UnseenBar />
  <HandoverBar />
  <!-- menus and messages sit in the main region too (they float, but a screen reader finds them) -->
  <main class="view" id="main" tabindex="-1" aria-label={app.view === 'program' ? 'Program' : app.view === 'timeline' ? 'Timeline' : app.view === 'console' ? 'Console' : 'Live'}>
    {#if open.has('program')}<div class="pane" class:laying={laying === 'program'} hidden={app.view !== 'program'} inert={app.view !== 'program'}><ProgramView /></div>{/if}
    {#if open.has('timeline')}<div class="pane" class:laying={laying === 'timeline'} hidden={app.view !== 'timeline'} inert={app.view !== 'timeline'}><TimelineView /></div>{/if}
    {#if open.has('live')}<div class="pane" class:laying={laying === 'live'} hidden={app.view !== 'live'} inert={app.view !== 'live'}><LiveView /></div>{/if}
    {#if open.has('console')}<div class="pane" class:laying={laying === 'console'} hidden={app.view !== 'console'} inert={app.view !== 'console'}><ConsoleView /></div>{/if}
    <Overlays /><CountdownBig /></main>
</div>
<Modals />
<Intro />
<!-- Blackout must never be missed: a frame round the whole screen while it's on. -->
{#if app.blackout}<div class="bo-frame" aria-hidden="true"><span>Blackout</span></div>{/if}

<style>
  /* (a container: the top bar's steps go by its width in rem, so the interface size counts) */
  /* (clear of the notch, the rounded corners and the home bar: viewport-fit=cover lets the page under
     them, R48-10; the container is the room inside, so the top bar's steps count what's left) */
  .app { height: 100%; display: flex; flex-direction: column; min-height: 0; overflow: hidden; container: app / inline-size; padding: var(--sat) var(--sar) var(--sab) var(--sal); }
  .view { flex: 1; min-height: 0; display: flex; flex-direction: column; position: relative; }
  .pane { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  /* A hidden view keeps its boxes laid out (content-visibility skips drawing and laying out what's
     inside, and keeps it): shown again, the browser doesn't build thousands of boxes anew. It sits
     under the shown one, invisible, out of the way of the mouse, the keys and screen readers. */
  .pane[hidden] { display: flex; position: absolute; inset: 0; visibility: hidden; content-visibility: hidden; pointer-events: none; }
  /* (warming up: laid out once, still invisible) */
  .pane[hidden].laying { content-visibility: visible; }
  /* Live in a very short window (400 % zoom, a phone on its side): the page scrolls as one, so the
     buttons don't get squeezed to nothing under the GO strip */
  @media (max-height: 420px) {
    .app.in-live { height: auto; min-height: 100%; overflow: visible; }
    .app.in-live .view, .app.in-live .pane:not([hidden]) { flex: none; }
  }
  .bo-frame { position: fixed; inset: 0; pointer-events: none; z-index: 90; box-shadow: inset 0 0 0 3px var(--pink), inset 0 0 40px #f33abc33; }
  .bo-frame span { position: absolute; left: 50%; bottom: var(--sab); transform: translateX(-50%); background: var(--pink); color: var(--on-pink); font-weight: 800;
    font-size: .68rem; letter-spacing: .12em; text-transform: uppercase; padding: .1rem .7rem; border-radius: 6px 6px 0 0; }
  /* High Contrast drops the pink glow: a thick frame in the system's Mark colour and a big word (R29-2) */
  @media (forced-colors: active) {
    .bo-frame { box-shadow: none; border: 8px solid Mark; forced-color-adjust: none; }
    .bo-frame span { background: Mark; color: MarkText; font-size: 1rem; padding: .2rem 1.2rem; border: 2px solid MarkText; border-bottom: 0; }
  }
  .view:focus { outline: none; }
  .skip { position: absolute; left: .5rem; top: -3rem; z-index: 100; padding: .4rem .7rem; background: var(--panel, #222); border: 1px solid var(--accent, #6af); border-radius: 6px; }
  .skip:focus { top: .5rem; }
</style>
