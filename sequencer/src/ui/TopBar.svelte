<script lang="ts">
  // the share sheet takes files here (phones, tablets, some desktops): offer to send the show with it
  const canShareFiles = (() => { try { return !!navigator.canShare?.({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] }); } catch { return false; } })();
  import Icon from './Icon.svelte';
  import Devices from './Devices.svelte';
  import { app } from '../app.svelte';
  import { isPyro } from '../model/pyro';
  import { tablist, ui, asPercent } from './ui.svelte';
  import NumField from './NumField.svelte';
  import { BUILD, holdUpdates, updateNow } from '../pwa';
  import BarOne from './BarOne.svelte';
  import { fieldUndo } from './fieldUndo';
  import { micInputs } from '../input/audio';
  import { MIC_SENS, MIC_INPUT } from '../store/kept';
  $effect(() => fieldUndo());
  import { tick } from 'svelte';
  import { inDemo, myOwnShow } from './opening';
  import { askLightsEarly, lightsEarlySaid } from './limits';
  import { linkSaid } from '../app/deviceLinks';
  // The way to a show of one's own stays in sight while the untouched demo is open (the intro's own
  // button went with the intro after 20 s, R32-8). (ui.modal is read so it looks again after the
  // demo's id is kept, which isn't reactive)
  const ownChip = $derived.by(() => { void ui.modal; void app.showId; void app.canUndo; return !ui.intro && !app.locked && !app.playOnly && inDemo(); });
  // a mode picked with the mouse or a finger: the focus goes into the view, not left on the tab
  // (a kid's next arrow key switched views from there). From the keyboard it stays on the tab.
  async function pickView(v: typeof app.view, e: MouseEvent) {
    app.view = v;
    if (e.detail === 0) return;
    await tick();
    document.getElementById('main')?.focus({ preventScroll: true });
  }

  // The dot blinks on every beat the microphone hears.
  async function takeOther() {
    const playing = !app.quiet;
    if (await ui.confirm('Take the other tab\'s version?', `It was saved after this one. What you changed here since then is dropped${playing ? ', and what plays here stops' : ''}.`, 'Take it', false)) await app.takeOtherTab();
  }
  let beatFlash = $state(false);
  let lastBeat = 0;
  $effect(() => {
    const b = app.music.beat;
    if (b && b !== lastBeat) { lastBeat = b; beatFlash = true; setTimeout(() => (beatFlash = false), 120); }
  });
  // a tap (or ½ / ×2) that corrected the music: said on the ♪ for a few seconds
  let tappedNow = $state(false);
  $effect(() => {
    const t = app.music.tapped;
    if (!t) return;
    tappedNow = true;
    const id = setTimeout(() => (tappedNow = false), 4000);
    return () => clearTimeout(id);
  });
  const musicTitle = $derived(!app.music.on ? 'Follow the music: the microphone finds the beat and sets the tempo (nothing is recorded or sent anywhere). Right-click: which input.'
    : !app.music.bpm ? (app.music.silent ? 'Following the music: hearing nothing on the input yet.' : 'Following the music: listening for the beat…') + ' Click to stop, right-click for which input.'
    : app.music.silent ? `Hearing nothing on the input for a few seconds: the beat runs on at ${app.music.bpm.toFixed(1)} BPM, and the sound effects sit at full until there's sound again.`
    : app.music.holding ? `No beat heard for a moment (a breakdown?): the beat runs on at ${app.music.bpm.toFixed(1)} BPM.`
    : `Following the music: ${app.music.bpm.toFixed(1)} BPM. Wrong? Tap along (or N) and it goes on from your taps. Click to stop, right-click for which input, half or twice the tempo.`);
  async function music() {
    try {
      await app.followMusic(!app.music.on);
      if (app.music.on && !app.show.effects.some((e) => e.kind === 'sound' || e.kind === 'vu'))
        ui.toast('Listening: tempo effects and Auto GO follow the beat. Lights that pulse with the bass: Effects, Add, Sound pulse or VU meter.', 7000);
    } catch (e) { ui.toast(`Can't listen: ${(e as Error).message}`, 7000); }
  }
  // Which input the music is heard from (right-click ♪): the mixer's booth out on a USB interface
  // rather than the laptop's mic. Listening again at once when it's on.
  async function musicMenu(e: MouseEvent) {
    e.preventDefault();
    const at = { clientX: e.clientX, clientY: e.clientY }, ins = await micInputs(), cur = MIC_INPUT.get();
    const pick = async (id: string) => { MIC_INPUT.set(id); if (app.music.on) { await app.followMusic(false); await music(); } };
    const bpm = app.music.on ? app.music.bpm : 0;
    ui.openMenu(at, [
      // (it read the wrong octave: 87 as 174, a half-time feel)
      ...(bpm ? [{ heading: `The tempo it hears: ${bpm.toFixed(1)} BPM` },
        { label: `Half of it (${Math.round(bpm / 2)})`, icon: 'music', run: () => app.musicTimes(0.5) },
        { label: `Twice that (${Math.round(bpm * 2)})`, icon: 'music', run: () => app.musicTimes(2) }] : []),
      { heading: 'Listen to' },
      { label: "The computer's own (the browser picks)", icon: cur ? 'music' : 'check', run: () => void pick('') },
      ...ins.map((d) => ({ label: d.label, icon: d.id === cur ? 'check' : 'music', run: () => void pick(d.id) })),
      ...(ins.length && ins.every((d) => /^Input \d+$/.test(d.label)) ? [{ heading: 'Their names show once the microphone was allowed (tap ♪)' }] : []),
      // (a quiet room: the soft beats missed; a mic by the PA in a club: every hi-hat a beat)
      // (what the sound and the light take to reach the room, R41-6)
      { label: `Lights earlier: ${lightsEarlySaid()}…`, icon: 'clock', run: () => void askLightsEarly() },
      { heading: 'Hears a beat' },
      ...(['high', 'normal', 'low'] as const).map((s) => ({ label: { high: 'Easily (a quiet input: a laptop mic across the room)', normal: 'Normally', low: 'Only the kick (loud, next to the PA)' }[s], icon: MIC_SENS.get() === s ? 'check' : 'music', run: () => { app.hearsBeat(s); ui.toast(`Hears a beat: ${{ high: 'easily', normal: 'normally', low: 'only the kick' }[s]}`, 2500); } })),
    ]);
  }
  // What goes to the stage (app.askOnStage asks first; blind is one click)
  function outputClick() { if (app.output === 'live') app.goBlind(); else void app.askOnStage(); }
  // on stage, and no box takes it (none connected, or the ones there are closed)
  const noBoxOut = $derived((void app.bridgeRev, app.output === 'live' && !app.bridges.some((b) => b.state === 'ready')));
  // on stage, but not every box gets it (R43-1, R43-4): one went quiet (its red bar), or one is
  // handed over, blind or dark on its own. Never a plain "On stage" then.
  const part = $derived((void app.bridgeRev, void app.boxScope, noBoxOut ? [] : app.partOut()));
  const partLost = $derived(part.some((p) => p.why === 'lost'));
  const WHY = { lost: 'gets nothing (its red bar)', handed: 'handed over', blind: 'blind', black: 'blackout' } as const;
  const partSaid = $derived(part.map((p) => `${p.name} ${WHY[p.why]}`).join('; '));
  // Arming the machines that fire once or are dangerous: hold for a moment (a slip can't do it);
  // one click disarms. Only on stage (blind, nothing would go out). The click that ends the hold
  // that armed isn't a disarm; any new press is, however the hold ended (a finger slid off, a key).
  let holding = $state(false), holdTimer = 0, justArmed = false;
  function holdStart(e: Event) {
    justArmed = false;
    if (app.sfxArmed || holding) return;
    e.preventDefault();
    if (app.output !== 'live') { ui.toast('Blind: nothing goes to the stage, so there is nothing to arm. Go on stage first.', 5000); return; }
    holding = true;
    holdTimer = window.setTimeout(() => { holding = false; justArmed = true; arm(); }, 1200);
  }
  function arm() {
    app.armMachines(true);
    if (app.sfxArmed) ui.toast(`Armed: ${app.gatedMachines.map((f) => f.name).join(', ')} can fire now (one that's already on waits until it has been off). Click ARMED to make them safe again.`, 7000);
  }
  function holdEnd() { if (holding) { holding = false; clearTimeout(holdTimer); } }
  function armKey(e: KeyboardEvent) {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    if (e.repeat) { e.preventDefault(); return; }       // (a held key repeats: none of those is a click)
    holdStart(e);
  }
  async function armClick(e: MouseEvent) {
    if (justArmed) { justArmed = false; return; }
    if (app.sfxArmed) { app.armMachines(false); ui.toast('Safe: confetti, flames, sparks and CO2 send nothing, winches stay where they are.'); return; }
    if (holding) return;
    // a click with no press behind it (a screen reader): ask instead of the hold
    if (e.detail === 0 && app.output === 'live') {
      if (await ui.confirm('Arm the machines?', `${app.gatedMachines.map((f) => f.name).join(', ')} can fire from now on.`, 'Arm', true)) arm();
      return;
    }
    if (app.output === 'live') ui.toast('Hold the button for a moment to arm the machines.');
  }
  // What doesn't fit folds away (R48-2), whatever the reason it doesn't: the Console's tab with its
  // name, a second box, a long show name, the interface size, Split View. The bar is measured and the
  // less important things go, in steps, until it fits: the tabs' words, then undo/redo and the note
  // (into ⋯), then the master and the open tab's word, then the tempo and ♪, then the show's name and
  // the words of On stage, then the show's button (Shows is in ⋯ then), last the Timeline's tab when
  // it isn't the one open (in ⋯ too, as the Console's is on a tablet), and at the very end (a third of
  // an iPad, armed) ARMED without its icon and the tabs a little narrower. Blind/On stage, Safe/ARMED, Blackout, ⋯ and the boxes never fold: the
  // machines' safety and the way to the stage were half past the edge of an iPad mini on its side.
  // (measured again when the bar or anything in it changes size: a frame later, never in a loop)
  const FOLDS = 8;
  let folded = 0;
  function fold(node: HTMLElement) {
    let raf = 0;
    const set = (n: number) => { for (let k = 1; k <= FOLDS; k++) node.classList.toggle(`fold-${k}`, k <= n); };
    const over = () => {
      const r = node.getBoundingClientRect(), cs = getComputedStyle(node);
      const left = r.left + parseFloat(cs.paddingLeft) - 0.5, right = r.right - parseFloat(cs.paddingRight) + 0.5;
      for (const k of node.children) {
        const s = getComputedStyle(k);
        if (s.display === 'none' || s.position === 'absolute' || s.position === 'fixed') continue;
        const b = k.getBoundingClientRect();
        if (b.width && (b.right > right || b.left < left)) return true;
      }
      return false;
    };
    const check = () => {
      raf = 0;
      let n = 0;
      set(0);
      while (n < FOLDS && over()) set(++n);
      folded = n;
      node.dataset.folded = String(n);
      node.scrollLeft = 0;
    };
    const later = () => { if (!raf) raf = requestAnimationFrame(check); };
    const ro = new ResizeObserver(later);
    const watch = () => { ro.disconnect(); ro.observe(node); for (const k of node.children) ro.observe(k); };
    const mo = new MutationObserver(() => { watch(); later(); });
    mo.observe(node, { childList: true });
    watch(); check();
    return { destroy() { ro.disconnect(); mo.disconnect(); cancelAnimationFrame(raf); } };
  }
  const groupsDown = $derived(Object.entries(app.groupMasters).filter(([, v]) => v < 0.995).flatMap(([id, v]) => { const g = app.show.groups.find((x) => x.id === id); return g ? [{ name: g.name, pct: Math.round(v * 100) }] : []; }));
  function more(e: MouseEvent) {
    // on a phone the undo buttons don't fit the bar: they're the first thing in here
    // (on a tablet, following the music: the bar has it only while it's on)
    // (a tablet held upright, up to 900 px, has them in here too)
    const w = window.innerWidth / ui.zoom;          // (as wide as it looks: the interface size counts)
    // (and whatever the bar folded away to fit, R48-2)
    const phone = w <= 900 || folded >= 2, tablet = w <= 1100 || folded >= 4;
    // (play only, the Sunday volunteer: the screen and the way out, nothing that edits, R38-9)
    if (app.playOnly) {
      ui.openMenu(e, [
        { heading: 'Play only' },
        { label: 'End play only (the person in charge)…', icon: 'unlock', run: () => void app.guest.end() },
        { label: ui.dim ? 'Dim the screen (booth) ✓' : 'Dim the screen (booth)', icon: 'moon', run: () => ui.setDim(!ui.dim) },
        { label: ui.sun ? 'Bright for the sun ✓' : 'Bright for the sun (daylight)', icon: 'sun', run: () => ui.setSun(!ui.sun) },
        { label: 'Interface size', icon: 'search', stepper: { value: () => `${Math.round(ui.zoom * 100)}%`, minus: () => ui.setZoom(ui.zoom - 0.1), plus: () => ui.setZoom(ui.zoom + 0.1), reset: () => ui.setZoom(1), minusOff: () => ui.zoom <= 0.7, plusOff: () => ui.zoom >= 1.6 } },
        { label: 'Print a cue sheet', icon: 'printer', run: () => { if (!app.printCueSheet()) ui.toast('The browser blocked the new tab: allow popups for this page'); } },
        { label: 'How it works', icon: 'help', run: () => (ui.modal = 'guide') },
      ]);
      return;
    }
    ui.openMenu(e, [
      // (the note button doesn't fit the bar there: here, at the top)
      ...(phone && !app.locked ? [{ label: 'Take a note (at the cue on stage)', icon: 'note', run: () => (ui.noteBox = { at: app.noteCueNow() }) }] : []),
      ...(phone ? [{ label: 'Undo', icon: 'undo', disabled: !app.canUndo, run: () => void app.stepAsked(false) }, { label: 'Redo', icon: 'redo', disabled: !app.canRedo, run: () => void app.stepAsked(true) }] : []),
      ...(tablet ? [{ label: app.music.on ? 'Stop following the music' : 'Follow the music', icon: 'music', run: () => void music() }, { sep: true }] : []),
      ...(folded >= 6 && !app.locked ? [{ label: 'Shows (open, new, templates)…', icon: 'folder', run: () => (ui.modal = 'shows') }] : []),
      { label: 'Find anything…', icon: 'search', keys: 'Ctrl+K', run: () => (ui.modal = 'palette') },
      // (on a tablet or a phone the console's tab doesn't fit the bar: here, near the top)
      ...(tablet && !app.locked ? [{ label: 'Console (like a lighting desk)', icon: 'sliders', run: () => (app.view = 'console') }] : []),
      ...(folded >= 7 && !app.locked && app.view !== 'timeline' ? [{ label: 'Timeline (a song with your cues on it)', icon: 'music', run: () => (app.view = 'timeline') }] : []),
      { heading: 'The rig' },
      { label: app.livingRoom ? 'Living room off: full brightness' : 'Living room: half brightness, slow strobes', icon: 'sun', run: () => app.setLivingRoom(!app.livingRoom) },
      { label: 'DMX output (every channel, live)', icon: 'grid', run: () => (ui.modal = 'monitor') },
      ...(app.pyro.has ? [{ label: `Pyro (the nodes' jacks, the runs)${app.pyro.safety ? ': safety up' : ''}…`, icon: 'warn', run: () => (ui.modal = 'pyro') }] : []),
      { label: 'Check the patch (one light at a time)', icon: 'sun', disabled: !app.show.fixtures.length, run: () => (ui.modal = 'patchCheck') },
      { label: app.remote.on ? `Phone as a remote (${app.remote.phones} connected)` : 'Phone as a remote…', icon: 'phone', run: () => (ui.modal = 'remote') },
      { label: 'Timetable (looks by the clock)…', icon: 'clock', run: () => (ui.modal = 'schedule') },
      { label: 'Rig costs and parts list…', icon: 'grid', run: () => (ui.modal = 'bom') },
      ...(!app.locked ? [{ label: 'My fixtures (the types kept in this browser)…', icon: 'folder', run: () => (ui.modal = 'myFixtures') }, { label: 'My looks (looks for every show)…', icon: 'palette', run: () => (ui.modal = 'myLooks') }] : []),
      // (the devices' own pages, real links: on a phone the boxes' list is a tap further, so here too)
      ...(app.devicePages.length ? [{ heading: 'Their own pages (a new tab)' }, ...app.devicePages.map((d) => ({ label: d.name, sub: linkSaid(d), href: d.url, icon: 'external' }))] : []),
      { heading: 'Files and paper' },
      { label: 'Save the show as a file', icon: 'download', keys: 'Ctrl+Shift+S', run: () => app.exportShow() },
      ...(!app.locked && !app.handout ? [{ label: 'Save as a class handout (no box, limits locked)…', icon: 'download', run: () => void app.saveHandout() }] : []),
      ...(!app.locked ? [{ label: 'Versions of this show (what changed, go back)…', icon: 'clock', run: () => (ui.modal = 'versions') }, { label: `Notes (the designer's)${app.show.notes?.some((n) => !n.done) ? `: ${app.show.notes.filter((n) => !n.done).length} open` : ''}…`, icon: 'note', keys: 'Alt+N', run: () => (ui.modal = 'notes') }] : []),
      ...(canShareFiles ? [{ label: 'Send the show to another device…', icon: 'upload', run: () => void app.shareShow() }] : []),
      { label: 'Print the patch (addresses, DIP switches)', icon: 'printer', run: () => { if (!app.printPatch()) ui.toast('The browser blocked the new tab: allow popups for this page'); } },
      ...(['number', 'position', 'purpose'] as const).map((by) => ({ label: `Print the channel hookup by ${by === 'number' ? 'light number' : by}`, icon: 'printer', disabled: !app.show.fixtures.length, run: () => { if (!app.printHookup(by)) ui.toast('The browser blocked the new tab: allow popups for this page'); } })),
      { label: 'Print a magic sheet (the plan with numbers and purposes)', icon: 'printer', disabled: !app.show.fixtures.length, run: () => { if (!app.printMagicSheet()) ui.toast('The browser blocked the new tab: allow popups for this page'); } },
      ...(!app.locked ? [{ label: 'The patch as a spreadsheet (CSV in and out)…', icon: 'grid', run: () => (ui.modal = 'patchCsv') }] : []),
      { label: 'Print a cue sheet', icon: 'printer', run: () => { if (!app.printCueSheet()) ui.toast('The browser blocked the new tab: allow popups for this page'); } },
      { label: 'Cue sheet as CSV (spreadsheet)', icon: 'download', run: () => app.exportCsv() },
      { label: 'The rig as MVR (Vectorworks, grandMA3, Capture)', icon: 'download', disabled: !app.show.fixtures.length, run: () => app.exportMvr() },
      { label: 'The plan as DXF (CAD drawing)', icon: 'download', disabled: !app.show.fixtures.length, run: () => app.exportDxf() },
      { heading: 'A guest at this laptop' },
      app.guest.on ? { label: 'End guest mode (the house version back)…', icon: 'unlock', run: () => void app.guest.end() } : { label: 'Guest mode: what a guest may do, the house version…', icon: 'lock', run: () => { ui.guestKind = 'guest'; ui.modal = 'guest'; } },
      ...(!app.guest.on ? [{ label: 'Sunday volunteer: play only…', icon: 'lock', run: () => { ui.guestKind = 'volunteer'; ui.modal = 'guest'; } }] : []),
      { heading: 'Help and view' },
      { label: 'What the 3D stage draws (gallery)', icon: 'image', run: () => (ui.modal = 'gallery') },
      { label: 'How it works', icon: 'help', run: () => (ui.modal = 'guide') },
      { label: 'First steps: find the box, box to light, words', icon: 'help', run: () => ui.basics('words') },
      { label: 'Keyboard shortcuts', icon: 'keyboard', keys: '?', run: () => (ui.modal = 'shortcuts') },
      { label: ui.help ? 'Hide the hints' : 'Show the hints again', icon: 'note', run: () => (ui.help = !ui.help) },
      // (which version this is; staying on it for the tour, R27-11)
      { heading: `This version: ${BUILD}${ui.newVersion ? ` (${ui.newVersion} is out)` : ''}` },
      { label: ui.holdUpdates ? 'Stay on this version: on' : 'Stay on this version (no updates by themselves)', icon: ui.holdUpdates ? 'lock' : 'unlock', run: async () => { const on = !ui.holdUpdates; ui.holdUpdates = on; ui.toast(await holdUpdates(on), 6000); } },
      { label: ui.newVersion ? 'Update now' : 'Look for an update now', icon: 'update', run: async () => ui.toast(await updateNow(), 6000) },
      { label: ui.dim ? 'Dim the screen (booth) ✓' : 'Dim the screen (booth)', icon: 'moon', run: () => { ui.setDim(!ui.dim); ui.toast(ui.dim ? 'Dimmed for the booth: this browser keeps it. The moon on Live, or here, brings it back.' : 'The screen at full brightness again', 4000); } },
      { label: ui.sun ? 'Bright for the sun ✓' : 'Bright for the sun (daylight)', icon: 'sun', run: () => { ui.setSun(!ui.sun); ui.toast(ui.sun ? 'Bright for the sun: this browser keeps it. The sun on Live, or here, takes it back.' : 'The dark screen again', 4000); } },
      { label: 'Interface size', icon: 'search', stepper: { value: () => `${Math.round(ui.zoom * 100)}%`, minus: () => ui.setZoom(ui.zoom - 0.1), plus: () => ui.setZoom(ui.zoom + 0.1), reset: () => ui.setZoom(1), minusOff: () => ui.zoom <= 0.7, plusOff: () => ui.zoom >= 1.6 } },
    ]);
  }
  function key(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    // locked: no undo of the show behind the page; a wrong press has its own way back, said
    if (app.locked) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); ui.toast(app.show.settings.lockTouch ? 'Locked: the show stays as it is. A wrong press: tap As it was.' : 'Locked: the show stays as it is. A wrong press: Backspace, or As it was, puts the stage back.', 4000); }
      return;
    }
    // On Live, Ctrl+Z took the last recorded cue out of the play mid-show and froze the stage on its
    // look: a step that takes cues out is for Program, a wrong press on Live is Backspace; in Program
    // a step that takes what's on stage out asks first (app.stepAsked, R45-1: the arrows too)
    const undoKey = (e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y');
    const redo = e.key.toLowerCase() === 'y' || e.shiftKey;
    if (undoKey) { e.preventDefault(); void app.stepAsked(redo); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (e.shiftKey) app.exportShow();
      else { app.checkpoint(); ui.toast('Saved in this browser (it saves by itself anyway). Ctrl+Shift+S saves a file.', 3500); }
    }
  }
</script>

<svelte:window onkeydown={key} />

<header class="top" class:witharm={app.gatedMachines.length > 0} use:fold>
  <h1 class="sr-only">LuxDMX Sequencer (alpha): {app.show.meta.name}</h1>
  <div class="brand" aria-hidden="true"><img class="logo" src="./luxdmx-logo.png" alt="" width="22" height="22" />Lux<span>DMX</span> <small class="alpha" title="Alpha: it works, but it's young. Things change, some are rough, keep a copy of your show (Shows, Save as file).">alpha</small></div>
  {#if app.locked}
    <!-- Service mode: the show's name and a lock, nothing that edits or leaves the page. -->
    <span class="show lockedname" title="Locked for the show: hold the padlock on the page to unlock"><Icon name="lock" /><span class="name">{app.show.meta.name || 'Untitled'}</span></span>
  {:else}
  <button class="show" onclick={() => (ui.modal = 'shows')} title="Your shows: open, new, duplicate, templates">
    <Icon name="folder" /><span class="name">{app.show.meta.name || 'Untitled'}</span>
    <!-- (not "saved" next to "changed in another tab": that one says which copy is behind) -->
    <!-- (on a tablet or a phone the word gives the name its room: the tick stays, review 25) -->
    {#if !app.otherNewer || app.saveFailed}<span class="saved" class:dirty={!app.saved} class:failed={app.saveFailed} class:loose={app.saved && !app.saveFailed && app.storageKept === false}
      title={app.saveFailed ? (app.quickOnly ? "Not really saved: the browser's storage is full and only a quick copy has the changes. Back up all shows (Shows), then free some space" : "This browser isn't keeping the show (its storage is full or blocked): save it as a file")  : !app.saved ? 'Saving…' : app.storageKept === false ? 'Saved in this browser. The browser may clear it one day: keep a copy (Shows, Save as file)' : 'Saved in this browser'}>{#if !app.saveFailed}<span class="tick" class:off={!app.saved}><Icon name="check" size={12} /></span>{/if}<span class="sw">{app.saveFailed ? 'not saved' : app.saved ? 'saved' : '…'}</span></span>{/if}
  </button>
  <!-- (a designer's note at the cue on stage, one tap from anywhere during a run: R30-5) -->
  {#if !app.playOnly}<button class="ghost notebtn" onclick={() => (ui.noteBox = { at: app.noteCueNow() })} aria-label="Take a note (Alt+N)" title="A designer's note at the cue on stage (Alt+N). All of them: the menu, Notes"><Icon name="note" /></button>{/if}

  <!-- (the other tab's save is newer: a tap takes its version; a change here would save over it) -->
  {#if app.otherNewer}<button class="chip orange warn other" onclick={takeOther} title="Another tab saved this show after this one. A tap here takes that version. Going on here saves over it, and the other one is kept in Shows.">changed in another tab</button>
  {:else if app.otherTab}<span class="chip orange warn" title="Another tab has this show open too. The last one to save wins (the other one is kept in Shows): close one of them.">open in another tab</span>{/if}
  <!-- (guest mode on: said all the time, a tap ends it, R32-4) -->
  {#if app.guest.state && app.playOnly}<button class="chip orange guestchip" onclick={() => void app.guest.end()} title="Play only: {app.guest.canSay()}. For the person in charge: click to end it{app.guest.state.pin ? ' (with the PIN)' : ''}."><Icon name="lock" size={12} />Play only</button>
  {:else if app.guest.state}<button class="chip orange guestchip" onclick={() => void app.guest.end()} title="Guest mode: {app.guest.canSay()}. Click to end it: “{app.guest.state.label}” comes back{app.guest.state.pin ? ' (with the house PIN)' : ''}."><Icon name="lock" size={12} />Guest</button>{/if}
  {#if app.handout}<button class="chip orange guestchip" data-testid="handout-chip" onclick={() => void app.endHandout()} title="A class handout: it plays on the 3D stage only, no box; the strobe and fog limits stay as the teacher set them. For the teacher: click to end it with the PIN."><Icon name="lock" size={12} />Class handout</button>{/if}
  {#if ownChip}<button class="chip own" onclick={() => myOwnShow()} title="An empty stage and These are my lights: say what lights you have, the app makes the show. The demo stays under Shows."><Icon name="plus" size={13} /><span class="olong">Start my own show</span><span class="oshort">My show</span></button>{/if}
  <div class="modes" role="tablist" aria-label="Mode" use:tablist>
    {#if !app.playOnly}<button role="tab" aria-label="Program" aria-selected={app.view === 'program'} class:cur={app.view === 'program'} onclick={(e) => pickView('program', e)}><Icon name="program" /><span class="lbl">Program</span></button>{/if}
    <button role="tab" aria-label="Live" aria-selected={app.view === 'live'} class:cur={app.view === 'live'} onclick={(e) => pickView('live', e)}><Icon name="live" /><span class="lbl">Live</span></button>
    {#if !app.locked && !app.playOnly}<button role="tab" aria-label="Timeline" aria-selected={app.view === 'timeline'} class:cur={app.view === 'timeline'} onclick={(e) => pickView('timeline', e)} title="A song with your cues on it"><Icon name="music" /><span class="lbl">Timeline</span></button>{/if}
    {#if !app.locked && !app.playOnly}<button role="tab" class="tconsole" aria-label="Console" aria-selected={app.view === 'console'} class:cur={app.view === 'console'} onclick={(e) => pickView('console', e)} title="Console: like a lighting desk, a command line, faders, encoders, playbacks"><Icon name="sliders" /><span class="lbl">Console</span></button>{/if}
  </div>
  {/if}

  <span class="grow"></span>

  <!-- not on a page locked for the service: a slip of the thumb would take the room dark -->
  {#if !app.locked}
  <label class="gm" title="Grand master: scales every light">
    <span class="lab">Master</span>
    <input type="range" min="0" max="1" step="0.01" bind:value={app.grandMaster} onpointerdown={() => app.keepMoment()} use:asPercent={app.grandMaster} aria-label="Grand master" />
    <b>{Math.round(app.grandMaster * 100)}%</b>
  </label>
  {#if app.livingRoom}<button class="chip living" onclick={() => app.setLivingRoom(false)} title="Living room: every light at half at most, strobes slow. Click to lift it">Living room: half, slow strobe ×</button>{/if}
  <!-- a group's master pulled down (the console's group faders): said here, wherever you are, so
       lights that stay dim aren't a mystery -->
  {#if groupsDown.length}
    <button class="chip gms" onclick={() => (app.view = 'console')} title="Group masters below full: {groupsDown.map((g) => `${g.name} ${g.pct}%`).join(', ')}. Their lights are scaled down. On the console's Groups faders.">
      {groupsDown.length === 1 ? `${groupsDown[0].name} ${groupsDown[0].pct}%` : `${groupsDown.length} groups down`}</button>
  {/if}
  {/if}
  <!-- in Live the GO bar has it -->
  {#if app.view !== 'live'}<button class="bo" class:on={app.blackout} aria-pressed={app.blackout} onclick={(e) => app.pressBlackout(e.timeStamp)} title="Blackout: every light off, until you press it again">Blackout</button>{/if}
  {#if !app.locked || app.music.on}
  <button class="ghost music" class:on={app.music.on} onclick={music} oncontextmenu={musicMenu} title={musicTitle}
          aria-label="Follow the music" aria-pressed={app.music.on} data-state={!app.music.on ? 'off' : app.music.silent ? 'silent' : !app.music.bpm ? 'listening' : app.music.holding ? 'holding' : 'following'}>
    <Icon name="music" />{#if app.music.on}<span class="pulse" class:beat={beatFlash}></span><b class:held={app.music.holding || app.music.silent}>{app.music.bpm ? Math.round(app.music.bpm) : '…'}</b>{#if app.music.silent}<small class="mstate">silent</small>{:else if tappedNow}<small class="mstate">tap</small>{/if}{/if}
  </button>
  {/if}
  {#if !app.locked}
  <span class="bpm" title="Tempo: beat-based cues and effects follow it. Tap along to the music.">
    <!-- following the music: the tempo shown is the one everything runs at -->
    {#if app.tempoSource !== 'show'}<input type="number" value={Math.round(app.bpm * 10) / 10} readonly class="frommusic" aria-label="BPM" title={app.tempoSource === 'music' ? 'From the music (♪). Tap corrects it. Your own tempo comes back when ♪ is off.' : app.tempoSource === 'clock' ? 'From the MIDI clock. Your own tempo comes back when it stops.' : 'From the song playing on the timeline. Your own tempo comes back when it stops.'} />
    <!-- (only a tempo that can be one goes in: typing 90 went through 9 BPM, a 1 froze the chases,
         an emptied field stopped the beat clock dead; between 20 and 300, back as it was when left empty) -->
    {:else}<NumField value={app.show.settings.bpm} min={20} max={300} required label="BPM" width="4.2em" onset={(v) => { if (v !== undefined) { app.show.settings.bpm = Math.round(v); app.markDirty(); } }} />{/if}<span class="lab">BPM</span>
    <!-- (the same Tap as everywhere else, app.tap(): the show's tempo, a correction of the music
         while ♪ listens, nothing (said) while a song or a MIDI clock sets it) -->
    <button onpointerdown={(e) => app.tap(e.timeStamp / 1000)} onclick={(e) => { if (!e.detail) app.tap(); }} disabled={app.tempoSource === 'song' || app.tempoSource === 'clock'}
            title={app.tempoSource === 'song' ? 'The song playing sets the tempo now' : app.tempoSource === 'clock' ? 'The MIDI clock sets the tempo now' : app.tempoSource === 'music' ? 'Tap along: the music follower goes on from your taps (two put the beat on them, four the tempo too). The show\'s own tempo stays.' : 'Tap along to the music to set the tempo'}>Tap</button>
    <!-- (on an upright tablet the bar has no room for it while the show's own tempo runs: the GO bar has it) -->
    <span class="onewrap" class:need={app.tempoSource === 'music' || app.tempoSource === 'clock'}><BarOne /></span>
  </span>
  <div class="toolbar">
    <button class="ghost" onclick={() => void app.stepAsked(false)} disabled={!app.canUndo} title="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" /></button>
    <button class="ghost" onclick={() => void app.stepAsked(true)} disabled={!app.canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo"><Icon name="redo" /></button>
    <button class="ghost" onclick={() => (ui.modal = 'palette')} title="Find anything (Ctrl+K)" aria-label="Find anything"><Icon name="search" /></button>
    <button class="ghost" onclick={more} title="More" aria-label="More" aria-haspopup="menu" aria-expanded={!!ui.menu}><Icon name="more" /></button>
  </div>
  {/if}
  <!-- what goes to the stage: blind (here only) or on stage; the machines that wait for arming. On a
       page locked for the service each only shows when it can make things safer or the page
       would otherwise do nothing (blind: put it on stage; armed: make them safe) -->
  {#if !app.locked || app.output !== 'live'}
  <!-- (never "On stage" while nothing goes out: a show file had closed the house box and the bar
       still said On stage, R32-3; handed over, it says so, R32-2) -->
  <button class="out" class:onair={app.output === 'live'} class:nobox={noBoxOut || partLost} class:part={part.length && !partLost} class:handed={app.handedOver} aria-pressed={app.output === 'live'} onclick={outputClick} aria-label="On stage"
          title={app.handedOver ? 'Handed over: this laptop sends nothing to the box, another computer has the lights. Click to take it back (it fades in from dark).'
            : noBoxOut ? 'On stage, but no box is connected: nothing reaches the lights. Connect a box (the boxes at the right), or click for blind.'
            : part.length ? `On stage, but not everywhere: ${partSaid}. Click for blind (every box).`
            : app.output === 'live' ? 'On stage: what you do goes out to the lights. Click for blind (they keep the look they have).' : 'Blind: you see it here, the lights don\'t get it. Click to send it to the stage.'}>
    <span class="dot"></span><span class="txt">{app.handedOver ? 'Handed over' : noBoxOut ? 'Not sent: no box' : partLost ? 'Box lost' : part.length ? 'Partly on stage' : app.output === 'live' ? 'On stage' : 'Blind'}</span><span class="short">{app.handedOver ? 'Off' : noBoxOut ? 'No box' : partLost ? 'Lost' : part.length ? 'Part' : app.output === 'live' ? 'Live' : 'Blind'}</span>
  </button>
  {/if}
  {#if app.gatedMachines.length && (!app.locked || app.sfxArmed)}
    {@const pyroSaid = app.gatedMachines.some((f) => isPyro(app.modes.get(f.id))) ? ' Pyro nodes: their jacks fire only from a GO on a cue that has them, with the node armed in its own page.' : ''}
    <!-- (data-no-longpress: a finger holding it to arm got its title in a bubble half way through, R48-7) -->
    <button class="arm" class:armed={app.sfxArmed} class:holding aria-pressed={app.sfxArmed} aria-label="Machines armed" data-no-longpress
            title={(app.sfxArmed ? 'Confetti, flames, sparks and CO2 can fire, winches move. Click to make them safe.' : app.output === 'live' ? 'Confetti, flames, sparks and CO2 send nothing, winches stay where they are (the stage view still shows them). Hold to arm.' : 'Confetti, flames, sparks and CO2 send nothing, winches stay where they are. Blind: go on stage first to arm them.') + pyroSaid}
            onpointerdown={holdStart} onpointerup={holdEnd} onpointerleave={holdEnd} onpointercancel={holdEnd}
            onkeydown={armKey} onkeyup={holdEnd} onclick={armClick}>
      <Icon name="sfx" size={14} /><span class="txt">{app.sfxArmed ? 'ARMED' : 'Safe'}</span>
    </button>
  {/if}
  <Devices />
</header>


<style>
  /* (one row on every screen: what doesn't fit gets shorter, the show's name first; a laptop's
     1366 px with the arm button and a box connected still fits) */
  .top { display: flex; align-items: center; gap: .6rem; padding: .45rem .7rem; background: var(--bg2); border-bottom: 1px solid var(--line); flex-wrap: nowrap; min-width: 0; }
  .top > :global(*) { flex-shrink: 0; }
  .brand { font-weight: 800; letter-spacing: .02em; font-size: 1.05rem; white-space: nowrap; display: inline-flex; align-items: center; } .brand span { color: var(--green); }
  .brand .logo { width: 22px; height: 22px; border-radius: 5px; margin-right: .4rem; flex: none; }
  .alpha { font-size: .62rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--on-orange); background: var(--orange); border-radius: 4px; padding: .05rem .3rem; vertical-align: .2em; }
  .show { background: none; border-color: transparent; max-width: 280px; min-width: 4.5rem; flex-shrink: 1 !important; overflow: hidden; }
  .notebtn { padding: .3rem .35rem; flex-shrink: 0; color: var(--muted); }
  /* (a phone, a tablet held upright: no room in the bar, it's the ⋯ menu's first item there) */
  @media (max-width: 900px) { .notebtn { display: none; } }
  .show .name { overflow: hidden; text-overflow: ellipsis; font-weight: 650; min-width: 2.6em; }   /* (a chip beside it squeezed it to nothing) */
  .lockedname { display: inline-flex; align-items: center; gap: .35rem; padding: .32rem .6rem; color: var(--orange); }
  .lockedname .name { color: var(--text); }
  /* (as wide saving as saved: the bar doesn't jump every time the show is saved) */
  .saved { font-size: .76rem; color: var(--green); display: inline-block; text-align: left; } .saved .sw { display: inline-block; min-width: 2.7em; } .saved.dirty { color: var(--muted); }
  .saved.failed { color: var(--pink); font-weight: 600; display: inline-block; }   /* (on a phone too) */
  .saved { white-space: nowrap; } .tick :global(svg) { vertical-align: -.1em; margin-right: .15em; } .tick.off { visibility: hidden; }   /* (its room kept while it saves: the name doesn't jump) */
  .saved.loose { color: var(--orange); }   /* (saved, but the browser may clear it: the title says, Shows has the copy) */
  .modes { display: inline-flex; background: var(--panel); border: 1px solid var(--line); border-radius: 999px; padding: 2px; }
  .modes button { border: 0; background: none; border-radius: 999px; padding: .3rem .85rem; color: var(--muted); }
  .modes button.cur { background: var(--panel2); color: var(--text); box-shadow: inset 0 0 0 1px var(--line2); }
  .modes button.tconsole { padding-inline: .55rem; }
  /* (its name only on a wide screen or while it's open: the bar stays one row on a laptop) */
  /* (the steps below are the app's width in rem, not the window's in px: at a bigger interface size
     the bar runs out of room sooner, and they come sooner; at 100 % a rem is 14 px, so 107.14rem
     is the 1500 px it was) */
  @container app (max-width: 107.14rem) {
    .modes button.tconsole:not(.cur) .lbl { display: none; }
    .gm .lab, .bpm .lab { display: none; }
    .show { max-width: 200px; }
    .top { gap: .5rem; }
  }
  @container app (max-width: 98.57rem) {
    .modes button { padding-inline: .6rem; }
    .alpha, .gm b { display: none; }
    .gm input { width: 76px; }
  }
  @container app (max-width: 85.71rem) {
    .modes button { padding-inline: .45rem; }
    .gm input { width: 64px; }
    .top { gap: .4rem; }
    .brand { display: none; }
  }
  .gms { border-color: var(--orange); color: var(--orange); max-width: 12rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .gm { display: inline-flex; align-items: center; gap: .35rem; color: var(--muted); } .gm input { width: 90px; } .gm b { width: 2.6rem; color: var(--text); font-size: .85rem; }
  .lab { color: var(--muted); font-size: .82rem; }
  .bpm { align-items: center; }
  .warn { cursor: help; }
  .music { gap: .3rem; }
  .music b { font-size: .82rem; color: var(--text); min-width: 1.6rem; }
  .music b.held { opacity: .6; }
  .music .mstate { font-size: .68rem; color: var(--muted); }
  .pulse { width: .5rem; height: .5rem; border-radius: 50%; background: var(--line2); transition: background .05s; }
  .pulse.beat { background: var(--green); box-shadow: 0 0 8px var(--green); }
  .bo.on { background: var(--pink); border-color: var(--pink); color: var(--on-pink); font-weight: 700; }
  .out .short { display: none; }                         /* (the phone's word for On stage) */
  .bpm { display: inline-flex; gap: .25rem; } .bpm :global(input) { width: 5em !important; }
  .bpm .frommusic { color: var(--green); border-color: #45d85c66; }
  .grow { flex: 1; }
  .out { display: inline-flex; align-items: center; gap: .35rem; border-radius: 999px; padding: .25rem .65rem; font-weight: 650; color: var(--muted); }
  .out .dot { width: .6rem; height: .6rem; border-radius: 50%; background: #5b6676; box-shadow: inset 0 0 0 1px #0006; }
  .out.onair { color: #fff; background: #5a1418; border-color: #c4383f; }
  .out.onair .dot { background: #ff4d55; box-shadow: 0 0 8px #ff4d55; }
  .out.onair.nobox { background: var(--warn-bg); border-color: var(--orange); color: var(--text); }
  .out.onair.nobox .dot { background: var(--orange); box-shadow: none; }
  .out.onair.part { border-color: var(--orange); }
  .chip.own { border-color: var(--orange); color: var(--text); white-space: nowrap; display: inline-flex; align-items: center; gap: .25rem; }
  .chip.own .oshort { display: none; }
  @media (max-width: 900px) { .chip.own .olong { display: none; } .chip.own .oshort { display: inline; } }
  .out.handed { color: var(--text); border-color: var(--accent, #4aa3ff); background: var(--info-bg); }
  .out.handed .dot { background: transparent; box-shadow: inset 0 0 0 2px var(--accent, #4aa3ff); }
  .arm { display: inline-flex; align-items: center; gap: .3rem; border-radius: 999px; padding: .25rem .6rem; color: var(--muted); position: relative; overflow: hidden; }
  .arm.holding::before { content: ''; position: absolute; inset: 0; background: #ff8a1c55; transform-origin: left; animation: arm 1.2s linear forwards; }
  @keyframes arm { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  .arm.armed { color: #fff; background: #7a1d0c; border-color: #ff7a1c; font-weight: 750; animation: armed 1.2s ease-in-out infinite; }
  @keyframes armed { 50% { box-shadow: 0 0 0 3px #ff7a1c55; } }
  @media (prefers-reduced-motion: reduce) { .arm.armed { animation: none; } }
  /* touch: what goes to the stage and the machines are show controls (44 px) */
  .onewrap { display: contents; }
  @media (max-width: 900px) { .onewrap:not(.need) { display: none; } }
  @media (pointer: coarse) { .out, .arm { min-height: 44px; min-width: 44px; justify-content: center; } }
  /* Tablets: one row. The name, the explanations and search move out (the ⋯ menu has them). */
  @container app (max-width: 78.57rem) {
    /* (room for Blind / On stage and the arm button: the tabs by name, no icons; Safe and ARMED
       written out, the machines' state is never just an icon) */
    .modes :global(svg) { display: none; }
    .modes button.tconsole:not(.cur) { display: none; }   /* (in the ⋯ menu on a tablet or a phone) */
    .modes button.tconsole :global(svg) { display: inline-block; }
    .bpm .lab { display: none; }
    .gm input { width: 64px; }
    .brand, .gm .lab, .gm b { display: none; }          /* (the slider shows the master; its title says it) */
    .music:not(.on) { display: none; }                   /* (in the ⋯ menu; shown while it listens) */
    .show { max-width: 10rem; }
    .saved:not(.failed) .sw { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }   /* (the name gets the room: it was "O" at 140 %; the tick says it, the word is for a screen reader) */
    .toolbar :global(button[aria-label="Explanations"]), .toolbar :global(button[aria-label="Find anything"]) { display: none; }
    .top { gap: .45rem; }
  }
  /* A tablet held upright (an iPad's 768 to 834 px) with the arm button and a box: undo and redo
     go into the ⋯ menu, the tabs are icons but the one you're on */
  @container app (max-width: 64.29rem) {
    .toolbar :global(button[aria-label="Undo"]), .toolbar :global(button[aria-label="Redo"]) { display: none; }
    .modes button { padding: .3rem .42rem; gap: .25rem; }
    .modes button:not(.cur) .lbl { display: none; }
    .modes :global(svg) { display: inline-block; }
    .bpm :global(input) { width: 4.6em !important; }
    .saved .sw { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }   /* (the tick, the word for a screen reader) */
    .gm input { width: 52px; }
    .show { min-width: 2.6rem; }                         /* (its folder icon at least: the shows) */
    .top { gap: .3rem; }
  }
  /* (after the tablets' rules: a phone is narrower than 1100 px too, and these win) */
  /* Narrow screens: one row. The grand master and tempo live on the Live page there. */
  @container app (max-width: 54.29rem) {
    .top { flex-wrap: nowrap; gap: .2rem; padding: .3rem .4rem; overflow-x: auto; }
    .top > :global(*) { flex-shrink: 1; }                 /* (as before: everything may give a little) */
    .brand, .gm, .bpm, .bo, .saved, .music, .out .txt, .arm .txt { display: none; }
    /* (but the states that matter in words: on a phone ARMED and On stage were a dot and an icon,
       the same colour to someone red-green blind; Blind in its word too, a grey dot said nothing to
       a first-timer (review 25); Safe stays its icon) */
    .out .short, .arm.armed .txt { display: inline; font-size: .78rem; font-weight: 700; }
    .top > .out, .top > .arm.armed, .top > :global(.arm.armed) { flex-shrink: 0; }   /* (the show's name gives way, not these words) */
    .gms { display: inline-block; max-width: 5.5rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex-shrink: 0; }   /* (cut at its end: squeezed it read "shes 4") */
    .out, .arm { padding: .3rem .45rem; }
    .out { gap: .2rem; padding-inline: .35rem; }   /* (room for the word Blind on a 360 px phone) */
    .toolbar { flex-wrap: nowrap; }
    .toolbar :global(button[aria-label="Undo"]), .toolbar :global(button[aria-label="Redo"]), .toolbar :global(button[aria-label="Explanations"]),
    .toolbar :global(button[aria-label="Find anything"]) { display: none; }      /* in the ⋯ menu */
    /* (the tabs as icons, the one you're on with its name too) */
    .modes button { padding: .3rem .42rem; gap: .25rem; }
    .modes button:not(.cur) .lbl { display: none; }
    .modes :global(svg) { display: inline-block; }        /* (the tablets' rule hides them; here they're the tabs) */
    /* (with the arm button there too: every tab as an icon) */
    .top.witharm .modes .lbl { display: none; }
    .show { max-width: 28vw; padding-inline: .3rem; min-width: 2.2rem; }
  }
  /* (a phone of 385 px or more has room for the saved tick by the folder: just the tick, the word for
     a screen reader; a 360 px one doesn't, review 25) */
  @container app (max-width: 54.29rem) and (min-width: 27.5rem) {
    .saved { display: inline-block; } .saved .tick :global(svg) { margin-right: 0; }
    .saved .sw { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .show { min-width: 3.6rem; } .show .name { min-width: 1.4em; }
  }
  /* The folds (R48-2, the fold action above): each step adds to the ones before. */
  .top:global(.fold-1) .modes button:not(.cur) .lbl, .top:global(.fold-1) .onewrap { display: none; }
  .top:global(.fold-1) .modes :global(svg) { display: inline-block; }
  .top:global(.fold-1) .modes button { padding: .3rem .42rem; gap: .25rem; }
  .top:global(.fold-1) .saved:not(.failed) .sw { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .top:global(.fold-2) .notebtn, .top:global(.fold-2) .toolbar :global(button[aria-label="Undo"]), .top:global(.fold-2) .toolbar :global(button[aria-label="Redo"]),
  .top:global(.fold-2) .toolbar :global(button[aria-label="Find anything"]), .top:global(.fold-2) .brand, .top:global(.fold-2) .alpha { display: none; }
  .top:global(.fold-3) .gm, .top:global(.fold-3) .modes .lbl, .top:global(.fold-3) .chip.living { display: none; }
  .top:global(.fold-3) { gap: .3rem; }
  .top:global(.fold-4) .bpm, .top:global(.fold-4) .music, .top:global(.fold-4) .gms { display: none; }
  .top:global(.fold-4) .chip.own .olong { display: none; } .top:global(.fold-4) .chip.own .oshort { display: inline; }
  .top:global(.fold-5) .show .name, .top:global(.fold-5) .saved:not(.failed), .top:global(.fold-5) .out .txt, .top:global(.fold-5) .arm:not(.armed) .txt { display: none; }
  .top:global(.fold-5) .show { min-width: 2.2rem; padding-inline: .35rem; }
  .top:global(.fold-5) .out .short { display: inline; font-size: .78rem; font-weight: 700; }
  .top:global(.fold-5) { gap: .2rem; padding-inline: .4rem; }
  .top:global(.fold-6) .show { display: none; }
  .top:global(.fold-6) { gap: .1rem; padding-inline: .25rem; }
  .top:global(.fold-7) .modes button:not(.cur)[aria-label="Timeline"] { display: none; }
  .top:global(.fold-8) .arm.armed :global(svg) { display: none; }
  .top:global(.fold-8) .modes button { min-width: 34px; padding-inline: .2rem; }
  .chip.living { border: 1px solid var(--orange); color: var(--orange); background: none; border-radius: 999px; padding: .1rem .55rem; font-size: .8rem; white-space: nowrap; }
  /* (High Contrast: Blackout on can't be a pink fill: the system's Mark colour and a heavy frame, R29-2) */
  @media (forced-colors: active) { .bo.on { forced-color-adjust: none; background: Mark; color: MarkText; border: 3px solid MarkText; outline: 3px solid Mark; outline-offset: 1px; font-weight: 800; text-decoration: none; } }
</style>
