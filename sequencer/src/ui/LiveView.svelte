<script lang="ts">
  import { canFullscreen, how, standalone } from '../app/platform';
  import { askReady } from './ready';
  import { pointer, say } from './pointer.svelte';
  import { keyOf, pageWith } from '../app/pageFor';
  import { LIVE_VIEW } from '../store/kept';
  import { pinMatches } from '../model/pin';
  import { keepLooks, looksPage, looksPages, mixPage, LOOKS_PER_PAGE } from '../content/busking';
  import Modal from './Modal.svelte';
  import { whatsNew } from '../content/whatsNew';
  import { newWidget, nothingFor, songWidgets, type NewKind } from '../content/newWidget';
  import { clearProgrammer } from './clear.svelte';
  // Live: play the show with big buttons. Starts with a page built from the show; Edit makes it
  // yours (add, move, change, remove controls; more pages). Keys on the buttons work as shortcuts,
  // Space is GO on the first cue list.
  import Icon from './Icon.svelte';
  import Help from './Help.svelte';
  import WidgetTile from './WidgetTile.svelte';
  import Lazy from './Lazy.svelte';
  import { lazy } from './lazy.svelte';
  // (the button editor isn't in the start, R52-5)
  const WidgetEditor = lazy(() => import('./WidgetEditor.svelte'));
  import StageView from './StageView.svelte';
  import ReadyBar from './ReadyBar.svelte';
  import KeepNote from './KeepNote.svelte';
  import GoStrip from './GoStrip.svelte';
  import LiveChips from './LiveChips.svelte';
  import { keepLookNow, listenNow } from './keepLook';
  import { engineNow } from '../app/clock';
  import { padsSaid, smallPlan, SMALL_KNOBS, SMALL_PADS } from '../content/smallController';
  import { fogTimer as makeFogTimer } from './actions';
  import { app, newId } from '../app.svelte';
  import { dialogOpen, isShortcut, liveSpace, spaceIsGo, spaceTypes, tablist, typesText, ui } from './ui.svelte';
  import { saidRecorded } from './recorded';
  import type { Widget } from '../model/types';
  import { MIDI_CLOCK, MIDI_CLOCK_DEV, MIDI_PC_SONG, MIDI_TC, PAD_LIGHTS } from '../store/kept';
  import { padLights } from './padLights';
  import MidiWalk from './MidiWalk.svelte';
  import StageSaid from './StageSaid.svelte';
  import { stageSaid } from '../model/stageSaid';
  import { enableMidi, midiCanLight, midiReady, midiSupported, midiSysex, onMidiInputs } from '../input/midi';
  import { SONG_NAME, holdsWhilePressed } from './widgetFace';
  import type { KeysBefore } from '../app.svelte';
  // (the phone bar's own Autopilot and Blackout when the page has none: ids of their own, never saved)
  const BAR_AUTO: Widget = { id: 'bar-autopilot', type: 'special', do: 'autopilot' };
  const BAR_BO: Widget = { id: 'bar-blackout', type: 'special', do: 'blackout' };
  import { setContext, untrack } from 'svelte';
  import { isPlay } from '../model/library';
  import { cueEntry, typeCueKey } from './cueEntry.svelte';
  import { askLightsEarly, lightsEarlySaid } from './limits';

  // App.svelte keeps this view while another is shown. Hidden, it rests: the stage isn't drawn
  // (the 3D one hands its world on), its keys are the shown view's, the screen may dim; leaving it
  // still lets go of everything held.
  const shown = $derived(app.view === 'live');
  setContext('view-shown', () => app.view === 'live');
  // the song's clock on the bar: hidden, it holds still (no update every frame for nobody)
  const songAt = $derived.by(() => (shown ? app.timeline.position : untrack(() => app.timeline.position)));
  // A first visit draws the frame (the bar, the pages) at once, the buttons and the GO strip a
  // moment later, in a task of their own once the frame is on screen (built hidden, the same)
  let built = $state(false);
  $effect(() => { const id = requestAnimationFrame(() => setTimeout(() => (built = true))); return () => cancelAnimationFrame(id); });

  const pages = $derived(app.pages);
  // locked for the service: the page it was locked on, and no other (also after a restart)
  // nothing edited here: locked for the service, or play only for the Sunday volunteer (R38-9)
  const noEdit = $derived(app.locked || app.playOnly);
  const lockedOn = $derived(app.locked ? pages.find((p) => p.id === app.show.settings.lockPage) : undefined);
  const page = $derived(lockedOn ?? pages.find((p) => p.id === app.page) ?? pages[0]);
  const PLAYS = ['cue', 'cuelist', 'list', 'effect', 'song', 'fog', 'group', 'preset'];   // (a By hand page of colours and positions plays, R45-11)
  const playable = $derived(page?.widgets.some((w) => PLAYS.includes(w.type) || (w.type === 'fader' && (w.target === 'list' || w.target === 'effect'))) ?? false);
  // (something on the page strobes: the strobe limit is said beside it, R45-2)
  const strobes = $derived(page?.widgets.some((w) => (w.type === 'special' && (w.do === 'drop' || w.do === 'strobe')) || (w.type === 'group' && !!w.strobe)) ?? false);
  const tabs = $derived(lockedOn ? [lockedOn] : pages);
  let selW = $state<string | null>(null);
  let drag = $state<string | null>(null);
  let dropAt = $state<string | null>(null);
  // the stage next to the buttons on a big screen; on a tablet the buttons get the room (the eye shows it)
  // the button size and the stage: remembered on this device (a reload by the cleaner keeps them)
  const saved = LIVE_VIEW.get();
  // (a phone's own: the laptop's "show the stage" put a 3D stage above the buttons on the phone, the
  // Blinder and Drop a long scroll down; on a phone the stage is hidden unless shown there)
  const onPhone = typeof window !== 'undefined' && window.innerWidth <= 760;
  // (W: what's on stage, said once in the toast's live region; the same words as What's on stage)
  function sayStage() {
    const fx = Object.entries(app.fx).filter(([, v]) => v > 0.05).map(([k]) => app.show.effects.find((x) => x.id === k)?.name).filter((n): n is string => !!n);
    const r = stageSaid(app.show.fixtures, app.show.groups, app.blackout ? app.look : app.drawn, { blackout: app.blackout, effects: fx, max: 4 });
    ui.toast([r.head, ...r.lines].join('. '), 8000);
  }
  let showStage = $state((onPhone ? saved.stagePhone : saved.stage) ?? (typeof window === 'undefined' || window.innerWidth > 1100));
  let tile = $state(saved.tile ?? 130);
  $effect(() => { LIVE_VIEW.set({ ...LIVE_VIEW.get(), [onPhone ? 'stagePhone' : 'stage']: showStage, tile }); });
  const selected = $derived(page?.widgets.find((w) => w.id === selW));
  const progHeld = $derived(Object.keys(app.programmer).length);
  // Look buttons name their list only when this page has looks from more than one list.
  const manyLists = $derived(new Set(page?.widgets.filter((x) => x.type === 'cue').map((x) => (x as { list: string }).list)).size > 1);
  // The editor goes to the left when the control being changed is on the right half.
  let editLeft = $state(false);
  $effect(() => {
    const id = selW;
    if (!id) return;
    queueMicrotask(() => {
      const el = document.querySelector(`.live [data-widget="${id}"]`), body = document.querySelector('.live .body');
      if (!el || !body) return;
      const r = el.getBoundingClientRect(), b = body.getBoundingClientRect();
      editLeft = r.left + r.width / 2 > b.left + b.width * 0.55;
    });
  });
  const held = new Map<string, Widget>();
  // Leaving the live page lets go of everything held (a flash or fog must never stay on): going to
  // another view, or the page going away.
  const letGo = () => { for (const w of held.values()) app.fireWidget(w, false); held.clear(); app.releaseHolds(); };
  let wasShown = false;
  $effect(() => { const on = shown; untrack(() => { if (wasShown && !on) letGo(); wasShown = on; }); });
  $effect(() => () => untrack(() => { if (wasShown) letGo(); }));
  // The screen stays on while playing (a tablet that dims mid-song is no fun). The browser drops
  // the lock when the tab is hidden, so it is taken again when the tab comes back.
  // MIDI: switched on by hand once (the browser asks), or quietly when it already may.
  let midiNames = $state<string[]>([]);
  let midiOn = $state(false);
  const usesMidi = $derived(pages.some((p) => p.widgets.some((w) => w.midi)));
  $effect(() => onMidiInputs((n) => { midiNames = n; midiOn = midiReady(); }));
  $effect(() => {
    if (!shown || !usesMidi || midiOn || !midiSupported()) return;      // (on the first visit, as it always was)
    navigator.permissions?.query({ name: 'midi' as PermissionName }).then((r) => { if (r.state === 'granted') midi(); }).catch(() => { /* no permissions API for MIDI: the MIDI button asks */ });
  });
  async function midi() {
    try { await enableMidi(); midiOn = true; return true; } catch (e) { ui.toast((e as Error).message); return false; }
  }
  // the whole page learned in one go (MidiWalk.svelte): the control it's waiting for lit up
  let walking = $state<string | null>(null), walkAt = $state<string | null>(null);
  $effect(() => { if (walking && (page?.id !== walking || app.locked || !shown)) { walking = null; walkAt = null; } });
  async function learnPage() {
    if (!await midi() || !page) return;
    if (page.locked) { ui.toast('This page is locked. Unlock it first (padlock).'); return; }
    app.ownPages();
    app.editPage = false; selW = null;
    walkOnly = undefined;
    walking = page.id;
  }
  // a small controller (R45-5): asked what goes on the pads, the page gets what it lacks, then pad
  // after pad and knob after knob
  let walkOnly = $state<string[] | undefined>(undefined);
  async function learnSmall() {
    if (!await midi() || !page) return;
    if (page.locked) { ui.toast('This page is locked. Unlock it first (padlock).'); return; }
    const pick = await ui.choose(`A small controller: ${SMALL_PADS} pads, ${SMALL_KNOBS} knobs`, `On the pads: ${padsSaid('moves')}. On the knobs: the Master, effect speed and size, the tempo, then your lists' levels. Whatever this page doesn't have yet is added to it. Skip any you don't want.`, 'Learn it like that', `Only looks on the pads (${padsSaid('looks')})`);
    if (!pick) return;
    const at = page.id;
    app.ownPages();
    const pg = app.show.pages.find((p) => p.id === at);
    if (!pg) return;
    const plan = smallPlan(app.show, pg.widgets, app.liveList, pick === 'ok' ? 'moves' : 'looks', (id) => app.isMachineFx(id));
    if (plan.add.length) { app.checkpoint(); pg.widgets.push(...plan.add); app.markDirty(0); }
    app.editPage = false; selW = null;
    walkOnly = plan.order;
    walking = at;
  }
  // (a pad that isn't on anything: the hint's Learn button asks here, R45-5)
  let learnSeen = ui.learnAsk;
  $effect(() => { if (ui.learnAsk !== learnSeen && shown && !app.locked) { learnSeen = ui.learnAsk; void learnSmall(); } });
  const midiItems = () => [
    { heading: midiNames.length ? midiNames.join(', ') : 'No controller plugged in yet' },
    { label: 'Learn this page: touch a pad for each button…', icon: 'live', run: learnPage },
    { label: `Learn a small controller (${SMALL_PADS} pads, ${SMALL_KNOBS} knobs)…`, icon: 'live', run: learnSmall },
    // (the DAW, a drum machine, the band's sequencer: their tempo, chases on their beats)
    { label: MIDI_CLOCK.get() ? "Don't follow the MIDI clock" : 'Follow the MIDI clock (tempo from the DAW or drum machine)', icon: 'clock', run: () => { const on = !MIDI_CLOCK.get(); MIDI_CLOCK.set(on); if (!on) app.midiBpm = null; ui.toast(on ? 'Following the MIDI clock: send clock from the DAW or drum machine (it shows as Clock next to GO)' : 'Back to the show\'s own tempo', 3500); } },
    // (whose clock: the first input that sends, or one picked; a second one sending is left out, R41-1)
    ...(MIDI_CLOCK.get() ? [{ heading: `MIDI clock from${app.clockDev !== null ? ` (now: ${app.clockDev || 'an input with no name'})` : ''}` },
      ...[['', 'The first input that sends clock'], ...[...new Set([...midiNames, ...app.clockOthers, ...(MIDI_CLOCK_DEV.get() ? [MIDI_CLOCK_DEV.get()] : [])])].filter(Boolean).map((n) => [n, n])].map(([v, label]) => ({
        label: `${label}${app.clockOthers.includes(v) ? ' (sends clock too)' : ''}`, icon: MIDI_CLOCK_DEV.get() === v ? 'check' : 'clock',
        run: () => { MIDI_CLOCK_DEV.set(v); ui.toast(v ? `The tempo follows ${v}'s clock only` : 'The tempo follows the first input that sends clock', 3500); } }))] : []),
    ...(MIDI_CLOCK.get() || MIDI_TC.get() ? [{ label: `Lights earlier: ${lightsEarlySaid()}…`, icon: 'clock', run: () => void askLightsEarly() }] : []),
    // (a DAW's scene or a pedal saying which song: Program 1 is the first song of the set, R40-3;
    // Song Select always picks it)
    { label: MIDI_PC_SONG.get() >= 0 ? "Program Change doesn't pick the song" : 'Program Change picks the song (Program 1 = the first of the set)', icon: 'note', run: () => { const on = MIDI_PC_SONG.get() < 0; MIDI_PC_SONG.set(on ? 0 : -1); ui.toast(on ? 'Program Change picks the song now: Program 1 the first of the set, 2 the second. One learned on a button stays that button\'s' : 'Program Change is for the buttons again (Song Select still picks the song)', 4500); } },
    // (the playback rig's MIDI timecode says where the song is, R40-4; its full frames are SysEx,
    // which the browser asks for on its own)
    { label: MIDI_TC.get() ? "Don't follow MIDI timecode" : 'Follow MIDI timecode (MTC from the playback rig)', icon: 'clock', run: tcToggle },
    ...(MIDI_TC.get() && app.show.timeline ? [
      { label: `Timecode start of the set… (${app.show.setlist?.tc || '00:00:00:00'})`, icon: 'clock', run: () => void app.tc.askStart('set') },
      { label: `Timecode start of this song…${app.show.timeline.tc ? ` (${app.show.timeline.tc})` : ''}`, icon: 'clock', run: () => void app.tc.askStart('song') },
    ] : []),
    ...(midiCanLight() ? [{ label: PAD_LIGHTS.get() ? "Don't light the pads" : 'Light the pads of what\'s on', icon: 'star', run: () => padLights(!PAD_LIGHTS.get()) }] : []),
    ...(page?.widgets.some((w) => w.midi) ? [{ label: 'Forget this page\'s MIDI', icon: 'close', run: () => { app.checkpoint(); for (const w of page!.widgets) delete w.midi; app.markDirty(0); ui.toast('No pad or fader plays this page now', 5000, { label: 'Undo', run: () => app.undo() }); } }] : []),
  ];
  async function tcToggle() {
    const on = !MIDI_TC.get();
    MIDI_TC.set(on);
    if (!on) { app.tc.off(); ui.toast('The song runs on its own clock again', 3000); return; }
    try { await enableMidi(true); } catch (e) { ui.toast((e as Error).message); return; }
    ui.toast(midiSysex() ? 'Following MIDI timecode: the song goes where the rig\'s timecode says (Live shows it next to GO)' : 'Following MIDI timecode from its quarter frames. The browser gave no SysEx, so a locate while the rig stands isn\'t seen', 5000);
  }
  async function midiMenu(e: MouseEvent) {
    const at = { clientX: e.clientX, clientY: e.clientY };
    if (midiOn || await midi()) ui.openMenu(at, midiItems());
  }

  // Lock and unlock (the unlock needs a hold).
  const HOLD_MS = 1000;
  let unlockAt = $state(0);
  let unlockTimer: ReturnType<typeof setTimeout> | undefined;
  // the lock is for the whole show (every page), so another page tab can't be a way out
  // Locking is one tap. With a PIN set (Lock with a PIN…, so staff can't hold their way out)
  // unlocking asks for it.
  async function pinLock() {
    if (!(await app.pinLock())) return;
    selW = null;
    // (the focus came back to the padlock from the question: Space there is the padlock's, not GO)
    setTimeout(() => { const el = document.activeElement as HTMLElement | null; if (el?.closest?.('.lockbtn')) el.blur(); }, 60);
  }
  // Lock for a party (R61-5): the PIN, and the keys do nothing (a tap still plays)
  async function partyLock() {
    app.checkpoint();
    if (!app.show.settings.lockTouch) { app.show.settings.lockTouch = true; app.markDirty(0); }
    await pinLock();
    if (app.locked) ui.toast('Locked for a party: the keys do nothing, the buttons play, the PIN unlocks', 5000);
  }
  // `keys`: locked from the keyboard (the focus stays on the padlock; after a click Space is GO again)
  function lockMenu(e: MouseEvent) {
    const keys = e.detail === 0;
    // (play only, the Sunday volunteer: only the way out for the person in charge, R38-9)
    if (app.playOnly) { ui.openMenu(e, [{ heading: 'Play only' }, { label: 'End play only (the person in charge)…', icon: 'unlock', run: () => void app.guest.end() }]); return; }
    ui.openMenu(e, [
      // (a party with the phone remote on: the laptop sits on a shelf in reach of the guests, R61-5)
      ...(app.remote.on && !app.locked ? [{ heading: 'A party' }, { label: 'Lock for a party (PIN, keys do nothing)…', icon: 'lock', run: partyLock }] : []),
      { heading: 'Lock for the show: only playing' },
      { label: app.show.settings.lockPin ? 'Lock with the PIN…' : 'Lock with a PIN…', icon: 'lock', run: pinLock },
      { label: 'Lock without a PIN (hold the padlock to unlock)', icon: 'lock', run: () => { delete app.show.settings.lockPin; void setLocked(true, keys); } },
      // (a laptop keyboard in reach of the kids, or a cleaning cloth on it: 1, 2 switched the looks)
      { label: app.show.settings.lockTouch ? 'Locked, keys do nothing (touch only) ✓' : 'Locked, keys do nothing (touch only)', icon: 'keyboard', run: () => { if (app.show.settings.lockTouch) delete app.show.settings.lockTouch; else app.show.settings.lockTouch = true; app.markDirty(0); ui.toast(app.show.settings.lockTouch ? 'Locked, the keyboard\'s button keys do nothing: only taps (Space is still GO)' : 'Locked, the keys work again', 4000); } },
      // (between the two: a guest at the house laptop, with a house version to come back to, R32-4)
      { heading: 'A guest at this laptop' },
      app.guest.on ? { label: 'End guest mode (the house version back)…', icon: 'unlock', run: () => void app.guest.end() } : { label: 'Guest mode…', icon: 'lock', run: () => { ui.guestKind = 'guest'; ui.modal = 'guest'; } },
      ...(!app.guest.on ? [{ label: 'Sunday volunteer: play only…', icon: 'lock', run: () => { ui.guestKind = 'volunteer'; ui.modal = 'guest'; } }] : []),
      // (a locked page still has the machines and Blackout on it: for staff, a page of just the looks)
      { sep: true },
      { label: forPlay() ? 'First, a page with just GO for the play (for staff)' : 'First, a page with just the looks (for staff)', icon: 'plus', run: looksOnly },
      { label: 'Hand over to somebody else…', icon: 'printer', run: () => (ui.modal = 'handover') },
    ]);
  }
  async function setLocked(on: boolean, keys = false) {
    if (!on && app.show.settings.lockPin) {
      // a wrong PIN: the question again, saying so (no holding the padlock all over)
      for (let tries = 0; ; tries++) {
        const pin = await ui.ask('Unlock', '', { label: 'PIN', ok: 'Unlock', pin: true, body: tries ? "That wasn't it. Try again." : undefined });
        if (pin === null) return;
        if (pinMatches(app.show.settings.lockPin, pin)) break;
        if (tries >= 4) { ui.toast('Wrong PIN', 2500); return; }
      }
    }
    app.lockShow(on);
    if (on) { selW = null; if (!keys && (document.activeElement as HTMLElement | null)?.closest?.('.lockbtn')) (document.activeElement as HTMLElement).blur(); }
    ui.toast(on ? 'Locked for the show: only playing. Hold the padlock to unlock.' : 'Unlocked', 3000);
  }
  let justUnlocked = false;            // the click that ends the hold mustn't lock it again
  function startUnlock(byPointer = true) {
    unlockAt = performance.now(); clearTimeout(unlockTimer);
    unlockTimer = setTimeout(() => { unlockAt = 0; justUnlocked = byPointer; try { navigator.vibrate?.(30); } catch { /* fine */ } setLocked(false); }, HOLD_MS);
  }
  function stopUnlock() { if (unlockAt) { clearTimeout(unlockTimer); unlockAt = 0; } }
  function edit() {
    if (page?.locked) return ui.toast('This page is locked. Unlock it first (padlock).');
    app.ownPages();
    app.editPage = !app.editPage;
    selW = null;
  }
  // a new control (content/newWidget.ts makes it from what the show has), after the one picked
  function add(kind: NewKind) {
    const p = app.ownPages().find((x) => x.id === (app.page || app.show.pages[0].id)) ?? app.show.pages[0];
    const at = selW ? p.widgets.findIndex((x) => x.id === selW) + 1 : p.widgets.length;
    const id = () => newId('w');
    if (kind === 'song') {
      const three = songWidgets(id);
      p.widgets.splice(at, 0, ...three);
      selW = three[0].id;
      if (!app.show.timeline) ui.toast('Put a song on the Timeline (or a few: the set list) for these to play', 5000);
      return;
    }
    const w = newWidget(app.show, kind, { list: app.liveList, fog: app.show.fixtures.filter((f) => app.caps(f.id).fog).map((f) => f.id), id });
    if (!w) return ui.toast(nothingFor(kind));
    p.widgets.splice(at, 0, w);
    selW = w.id;
  }
  // the page before and after, as buttons (a pedal or a pad learns them like any other)
  function addPageButtons() {
    const p = app.ownPages().find((x) => x.id === (app.page || app.show.pages[0].id)) ?? app.show.pages[0];
    const at = selW ? p.widgets.findIndex((x) => x.id === selW) + 1 : p.widgets.length;
    const two: Widget[] = [{ id: newId('w'), type: 'special', do: 'prevPage' }, { id: newId('w'), type: 'special', do: 'nextPage' }];
    p.widgets.splice(at, 0, ...two);
    selW = two[1].id;
  }
  function addMenu(e: MouseEvent) {
    ui.openMenu(e, [
      { label: 'Cue list button (GO, toggle, flash…)', icon: 'play', run: () => add('list') },
      { label: 'Scene button (one cue)', icon: 'record', run: () => add('cue') },
      { label: 'Effect button', icon: 'effect', run: () => add('effect') },
      { label: 'Colour or position of a group', icon: 'palette', run: () => add('preset') },
      { label: 'Flash a group', icon: 'bolt', run: () => add('group') },
      { label: 'Fader', icon: 'sun', run: () => add('fader') },
      { label: 'Fog (hold, with a maximum)', icon: 'fog', run: () => add('fog') },
      { label: 'Fog timer (a few seconds every few minutes)…', icon: 'fog', run: fogTimer },
      { label: 'Drop: white, strobe and fog while held', icon: 'bolt', run: () => add('drop') },
      { label: 'Blackout, tap, release all, blinder…', icon: 'moon', run: () => add('special') },
      { label: 'Previous and next page (PageUp / PageDown)', icon: 'right', run: addPageButtons },
      { label: 'A whole cue list (for running a play)', icon: 'note', run: () => add('cuelist') },
      { label: 'Songs: play, next song, next part (the set list)', icon: 'music', run: () => add('song') },
      { label: 'Section heading', icon: 'note', run: () => add('label') },
    ]);
  }
  function fogTimer() { app.ownPages(); makeFogTimer(); }
  function removeW(id: string) {
    const p = app.show.pages.find((x) => x.id === page.id);
    if (p) p.widgets = p.widgets.filter((w) => w.id !== id);
    if (selW === id) selW = null;
  }
  // picked by the keyboard (Enter): straight into its settings; Esc there comes back to the control
  function pick(id: string, e?: MouseEvent) {
    selW = id;
    if (e?.detail === 0) setTimeout(() => document.querySelector<HTMLElement>('.live .float :is(input, select, textarea)')?.focus(), 0);
  }
  function closeEditor() {
    const id = selW;
    selW = null;
    if (id) queueMicrotask(() => document.querySelector<HTMLElement>(`.live .grid [data-widget="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }));
  }
  function tileMenu(e: MouseEvent, w: Widget) {
    if (page?.locked || app.playOnly) return;
    const i = page?.widgets.findIndex((x) => x.id === w.id) ?? -1, n = page?.widgets.length ?? 0;
    ui.openMenu(e, [
      { label: 'Change this control…', icon: 'edit', run: () => { app.ownPages(); app.editPage = true; selW = w.id; } },
      { label: 'Move earlier', icon: 'left', keys: 'Alt+←', disabled: i <= 0, run: () => moveBy(w.id, -1) },
      { label: 'Move later', icon: 'right', keys: 'Alt+→', disabled: i < 0 || i >= n - 1, run: () => moveBy(w.id, 1) },
      { label: 'Remove it', icon: 'trash', danger: true, run: () => { app.ownPages(); app.checkpoint(); removeW(w.id); app.markDirty(0); app.toastUndo('Removed'); } },
    ]);
  }
  // A page made your own doesn't follow the show by itself: what's new there (a look, a list, an
  // effect, a group made since) is offered, and goes on this page in one tap (keys already taken
  // elsewhere left off). Nothing for the generated page: it follows anyway.
  // (what's new in the show for the pages: once per change of the show, from its plain copy, and
  // only while Live is shown. On every edit, through the proxies, in every view, it was 11 ms)
  const fresh = $derived.by(() => {
    const s = shown ? app.plain : untrack(() => app.plain);
    return s?.pages.length && !app.locked ? whatsNew(s, s.pages) : [];
  });
  const nameOf = (w: Widget) => w.label || (w.type === 'cue' ? app.show.cueLists.find((l) => l.id === w.list)?.cues.find((c) => c.id === w.cue)?.name
    : w.type === 'list' || w.type === 'cuelist' ? app.show.cueLists.find((l) => l.id === w.list)?.name : w.type === 'effect' ? app.show.effects.find((e) => e.id === w.effect)?.name
    : w.type === 'group' ? app.show.groups.find((g) => g.id === w.group)?.name : w.type === 'song' ? SONG_NAME[w.do] : 'Fog') || '?';
  const freshNames = $derived(fresh.slice(0, 4).map(nameOf).join(', ') + (fresh.length > 4 ? ` and ${fresh.length - 4} more` : ''));
  function addNew() {
    const add = whatsNew(app.show, app.show.pages), p = app.show.pages.find((x) => x.id === page.id);
    if (!add.length || !p) return;
    app.checkpoint();
    const used = new Set(app.show.pages.flatMap((x) => x.widgets.map((w) => w.key).filter(Boolean)));
    p.widgets = [...p.widgets, ...add.map((w) => { const { key, ...rest } = w; return { ...rest, id: newId('w'), ...(key && !used.has(key) ? { key } : {}) } as Widget; })];
    app.markDirty(0);
    app.toastUndo(`Added to "${p.name}": ${add.slice(0, 4).map(nameOf).join(', ')}${add.length > 4 ? ` and ${add.length - 4} more` : ''}`);
  }
  // a page with just the looks, for staff (one tap instead of deleting everything else)
  // (which looks: the church volunteer's own three went in after ten starters and Party; ticked here,
  // not deleted in Program first)
  let picking = $state<import('../model/types').Page | null>(null), keep = $state<string[]>([]);
  const pickable = $derived(picking ? picking.widgets.flatMap((w) => w.type === 'cue' ? [{ cue: w.cue, name: app.show.cueLists.find((l) => l.id === w.list)?.cues.find((c) => c.id === w.cue)?.name ?? '' }] : []) : []);
  // (a play's staff page is its GO and its list, not looks: said so, it was called Looks with none in it)
  const forPlay = () => looksPage(app.show, 'x').widgets[0]?.type === 'cuelist';
  function looksOnly() {
    const p = looksPage(app.show, newId('pg'));
    if (!p.widgets.length) { ui.toast('No looks yet: record one in Program first'); return; }
    const cues = p.widgets.filter((w) => w.type === 'cue');
    if (cues.length <= 4) { putLooks(p); return; }
    picking = p; keep = cues.map((w) => (w as { cue: string }).cue);
    // (the house lights' group or list ticked to begin with: the one fader a volunteer needs, review 28)
    faders = faderChoices.filter((c) => /house/i.test(c.name)).map((c) => c.id);
  }
  // Faders for the staff page that still work once it's locked: the house lights for the video, a
  // master. Whoever sets up the lock picks them; every other level stays out of reach.
  let faders = $state<string[]>([]);
  const faderChoices = $derived([
    ...app.show.cueLists.filter((l) => (l.priority ?? 'normal') === 'high' && l.cues.length).map((l) => ({ id: `list:${l.id}`, name: l.name })),
    ...app.show.groups.map((g) => ({ id: `group:${g.id}`, name: g.name })),
    { id: 'grand', name: 'Grand master' },
  ]);
  function withFaders(p: import('../model/types').Page): import('../model/types').Page {
    const pick = faderChoices.filter((c) => faders.includes(c.id));
    if (!pick.length) return p;
    const w: Widget[] = pick.map((c) => {
      const [t, ref] = c.id.split(':') as ['list' | 'group' | 'grand', string?];
      return { id: newId('w'), type: 'fader', target: t, ...(ref ? { ref } : {}), ...(t === 'grand' ? { label: 'Grand master' } : {}), whileLocked: true };
    });
    return { ...p, widgets: [...p.widgets, { id: newId('w'), type: 'label', label: 'Faders (work while locked)' }, ...w] };
  }
  function putLooks(p: import('../model/types').Page) {
    picking = null;
    app.ownPages();
    app.checkpoint();
    // (more looks than a page holds: the rest on Looks 2, Looks 3..., none left out, and said)
    const all = looksPages(app.show, p, () => newId('pg')), n = p.widgets.filter((w) => w.type === 'cue').length;
    app.show.pages.push(...all);
    app.page = p.id;
    app.markDirty(0);
    const more = all.length > 1 ? ` ${n} looks: ${LOOKS_PER_PAGE} here, the other ${n - LOOKS_PER_PAGE} on ${all.slice(1).map((x) => `"${x.name}"`).join(', ')} (PageDown).` : '';
    ui.toast(p.widgets[0]?.type === 'cuelist' ? `A page with just GO for ${p.name}. Lock it (the padlock) before you hand the tablet over.` : `A page with just the looks.${more} Lock it (the padlock) before you hand the tablet over.`, more ? 8000 : 5000);
  }
  // colours, positions and effects per group, to play by hand over the looks
  function byHand() {
    app.ownPages();
    const p = mixPage(app.show, newId('pg'), (f) => { const c = app.caps(f), k = app.kinds[f]; return { color: c.color, position: c.position, lamp: k !== 'fog' && k !== 'sfx' && k !== 'laser' }; });
    if (!p.widgets.length) { ui.toast('Nothing for it yet: add lights, and presets for them, in Program'); return; }
    app.checkpoint();
    app.show.pages.push(p);
    app.page = p.id;
    app.markDirty(0);
    ui.toast('A page to play by hand: what you tap stays over the looks until you tap it again', 5000);
  }
  $effect(() => { const f = () => looksOnly(); window.addEventListener('luxdmx-looks-page', f); return () => window.removeEventListener('luxdmx-looks-page', f); });
  function newPage() {
    const p = { id: newId('pg'), name: `Page ${app.ownPages().length + 1}`, widgets: [] };
    app.show.pages.push(p);
    app.page = p.id;
    app.editPage = true;
  }
  const newPageMenu = (e: MouseEvent) => ui.openMenu(e, [{ label: 'Empty page', icon: 'plus', run: newPage }, { label: 'Colours and positions by group', icon: 'palette', run: byHand }, { label: forPlay() ? 'Just GO for the play (for staff)' : 'Just the looks (for staff)', icon: 'plus', run: looksOnly }]);
  function movePage(id: string, by: number) {
    app.checkpoint();
    const own = app.ownPages(), i = own.findIndex((x) => x.id === id), j = i + by;
    if (i < 0 || j < 0 || j >= own.length) return;
    const [p] = own.splice(i, 1);
    own.splice(j, 0, p);
    app.markDirty(0);
  }
  // (the page's menu and a double-click on its tab: one step to undo; a page made from the show
  // becomes your own first)
  async function renamePage(id: string, was: string) {
    const n = await ui.ask('Rename the page', was);
    if (!n || n === was) return;
    app.checkpoint(); app.ownPages();
    const q = app.show.pages.find((x) => x.id === id);
    if (q) q.name = n;
    app.markDirty(0);
  }
  function pageMenu(e: MouseEvent, id: string) {
    const p = pages.find((x) => x.id === id)!;
    ui.openMenu(e, [
      { label: 'Rename', icon: 'edit', run: () => renamePage(id, p.name) },
      { label: 'Duplicate', icon: 'duplicate', run: () => { app.ownPages(); const q = app.show.pages.find((x) => x.id === id)!; const c = { ...JSON.parse(JSON.stringify(q)), id: newId('pg'), name: `${q.name} (copy)`, locked: false }; c.widgets.forEach((w: Widget) => (w.id = newId('w'))); app.show.pages.push(c); app.page = c.id; } },
      // (the pages in another order: there was no way to)
      { label: 'Move left', icon: 'left', disabled: pages.findIndex((x) => x.id === id) < 1, run: () => movePage(id, -1) },
      { label: 'Move right', icon: 'right', disabled: pages.findIndex((x) => x.id === id) >= pages.length - 1, run: () => movePage(id, 1) },
      { label: fresh.length ? `Add what's new from the show (${fresh.length})` : "Nothing new in the show for it", icon: 'plus', disabled: !fresh.length, run: addNew },
      { label: 'Rebuild all pages from the show…', icon: 'update', disabled: !app.show.pages.length, run: async () => {
        if (!(await ui.confirm('Rebuild the pages?', 'Your pages are replaced by one built from the show (your own buttons, keys and MIDI go). Undo brings them back.', 'Rebuild', false))) return;
        const lock = app.show.pages.some((x) => x.locked);
        app.checkpoint(); app.show.pages = []; app.page = ''; app.editPage = false;
        if (lock) app.ownPages()[0].locked = true;                  // a locked show stays locked
        app.markDirty(0); app.toastUndo('Pages rebuilt from the show');
      } },
      { sep: true },
      // (the page next to it comes up, not the first; undo brings it back; it's saved: it wasn't)
      { label: 'Delete page', icon: 'trash', danger: true, disabled: app.show.pages.length < 2, run: () => {
        const i = app.show.pages.findIndex((x) => x.id === id), name = app.show.pages[i]?.name ?? 'The page';
        app.checkpoint();
        app.show.pages = app.show.pages.filter((x) => x.id !== id);
        app.page = (app.show.pages[i] ?? app.show.pages[i - 1])?.id ?? '';
        app.markDirty(0); app.toastUndo(`${name} deleted`);
      } },
    ]);
  }
  function drop(e: DragEvent, target: string) {
    e.preventDefault();
    if (drag) moveTo(drag, target);
    drag = null; dropAt = null;
  }
  // a control goes where `target` is (the ones from there on move up one)
  function moveTo(id: string, target: string) {
    app.ownPages();
    const p = app.show.pages.find((x) => x.id === page.id);
    if (!p || id === target) return;
    const w = p.widgets.find((x) => x.id === id), rest = p.widgets.filter((x) => x.id !== id), at = rest.findIndex((x) => x.id === target);
    if (!w || at < 0) return;
    app.checkpoint();
    const from = p.widgets.indexOf(w);
    rest.splice(from <= at ? at + 1 : at, 0, w);
    p.widgets = rest;
    app.markDirty(0);
  }
  // one place earlier or later (the menu, Alt+arrows); the focus stays on it
  // (Alt+Up and Alt+Down: a row, as many places as the grid has columns; they went one place, like left and right)
  const gridCols = () => { const g = document.querySelector('.live .grid'); return g ? Math.max(1, getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length) : 1; };
  function moveBy(id: string, by: number) {
    app.ownPages();
    const p = app.show.pages.find((x) => x.id === page.id);
    const i = p?.widgets.findIndex((x) => x.id === id) ?? -1;
    if (!p || i < 0) return;
    const j = Math.max(0, Math.min(p.widgets.length - 1, i + by));
    if (j === i) return;
    app.checkpoint();
    const list = [...p.widgets];
    const [it] = list.splice(i, 1);
    list.splice(j, 0, it);
    p.widgets = list;
    app.markDirty(0);
    queueMicrotask(() => document.querySelector<HTMLElement>(`.live .grid [data-widget="${CSS.escape(id)}"]`)?.focus());
  }
  // A finger moves a control by its grip (touch screens send no drag and drop): over another
  // control, it goes there when let go.
  function gridGrip(e: PointerEvent, id: string) {
    if (e.pointerType === 'mouse') return;               // the mouse drags the control itself
    e.preventDefault(); e.stopPropagation();
    const grip = e.currentTarget as HTMLElement;
    grip.setPointerCapture(e.pointerId);
    drag = id;
    const move = (ev: PointerEvent) => {
      const cell = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>('.live .grid .cell[data-w]');
      dropAt = cell && cell.dataset.w !== id ? cell.dataset.w! : null;
    };
    const end = (ok: boolean) => () => {
      grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', cancel);
      if (ok && dropAt) moveTo(id, dropAt);
      drag = null; dropAt = null;
    };
    const up = end(true), cancel = end(false);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', cancel);
  }
  // Keyboard: a widget's key presses it (held keys hold flash and fog), Space is GO, always (R36-1:
  // also on a button reached by Tab; Enter presses that one).
  $effect(() => { liveSpace.on = app.view === 'live' && !app.editPage; return () => { liveSpace.on = false; }; });
  let keyToldAt = 0;
  // A keyboard mashed (R61-5, a guest leaning on the shelf laptop): eight different keys within
  // two seconds are nobody playing (by when they were pressed, not when the page got to them). The keys wait while it goes on (and 2.5 s after), and one
  // tap puts back what the first of them did: looks kept, Blackout, the haze, effects, the Autopilot.
  const MASH_KEYS = 8, MASH_MS = 2000, MASH_QUIET_MS = 2500, MASH_GAP_MS = 1500;
  let keyLog: { code: string; t: number }[] = [], mashTill = 0, mashSaidAt = 0, keysWere: KeysBefore | null = null, mashWere: KeysBefore | null = null;
  function mashed(e: KeyboardEvent): boolean {
    const t = e.timeStamp || performance.now();
    if (e.repeat || ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return t < mashTill;
    if (t < mashTill) { mashTill = t + MASH_QUIET_MS; if (t - mashSaidAt > 5000) sayMash(t); return true; }
    if (!keyLog.length || t - keyLog[keyLog.length - 1].t > MASH_GAP_MS) keysWere = app.keysBefore();
    keyLog = [...keyLog.filter((k) => t - k.t < MASH_MS), { code: e.code, t }];
    if (new Set(keyLog.map((k) => k.code)).size < MASH_KEYS) return false;
    mashTill = t + MASH_QUIET_MS; keyLog = []; mashWere = keysWere;
    sayMash(t);
    return true;
  }
  // (said again every 5 s while the keys go on: the message stays 20 s after they stop)
  function sayMash(t: number) {
    mashSaidAt = t;
    const b = mashWere;
    ui.warn(`Lots of keys at once: somebody on the keyboard? The keys wait until it stops.${app.locked ? '' : ' For a party: the padlock, Lock for a party.'}`, 20000,
      b ? { label: 'Put back what the keys did', run: () => { const said = app.keysPutBack(b); ui.toast(said ? `Put back: ${said}` : 'The keys changed nothing to put back', 5000); } } : undefined);
  }
  function keydown(e: KeyboardEvent) {
    if (app.view !== 'live' || app.editPage || dialogOpen() || isShortcut(e)) return;
    // (Enter ticks a tick box here: Space, which does it elsewhere, is GO on Live)
    if (e.key === 'Enter' && !e.repeat && (e.target as HTMLElement).matches?.('input[type=checkbox], input[type=radio]')) { e.preventDefault(); (e.target as HTMLElement).click(); return; }
    // (B takes the room dark from a list that has the focus too: it's the one key that always works)
    if (typesText(e.target) && !(e.code === 'Space' && !spaceTypes(e.target)) && !((e.target as HTMLElement).tagName === 'SELECT' && e.key.toLowerCase() === 'b' && !e.repeat)) return;   // (a fader, e.g. the master, takes no keys: the page's work there)
    if (e.key === 'Enter' && (e.target as HTMLElement).closest?.('.tile')) return;   // Enter presses the focused button
    if (mashed(e)) { e.preventDefault(); return; }
    if (e.code === 'Space') {
      if (!spaceIsGo(e)) { if (e.repeat) e.preventDefault(); return; }
      e.preventDefault();
      if (typesText(e.target)) (e.target as HTMLElement).blur();   // (off the pick list or the number: the next Space is GO too)
      const l = app.liveList;
      if (l && page?.go !== false) app.go(l.id, 'go', e.timeStamp);                    // (a staff page of looks: tapped, not stepped through)
      return;
    }
    // PageUp / PageDown: the page before or after (not on a page locked for the service: that one only)
    // (a fader or knob in focus takes them itself: ten steps up or down)
    if ((e.key === 'PageUp' || e.key === 'PageDown') && !e.defaultPrevented && !(e.target as HTMLElement).closest?.('input[type=range], [role="slider"], [role="listbox"], [role="grid"]')) {
      e.preventDefault();
      if (!e.repeat && !lockedOn) { app.stepPage(e.key === 'PageDown' ? 1 : -1); selW = null; }
      return;
    }
    // a key nothing on this page has plays it on the first other page that has it, as MIDI does
    // (B stays Blackout unless this page took it: another page's B mustn't take that away)
    // (Shift with a number: the 11th to the 20th look, by the key's place, whatever symbol the layout puts there, R45-3)
    // (` held, the key left of 1, with a number: the 21st to the 30th, with Shift too the 31st to the 40th, R49-8)
    if (e.code === 'Backquote') { bq = true; e.preventDefault(); return; }
    const digit = /^Digit\d$/.test(e.code) ? e.code.slice(5) : '';
    const k = digit && bq ? `\`${e.shiftKey ? '⇧' : ''}${digit}` : digit && e.shiftKey ? `⇧${digit}` : e.key;
    const has = keyOf(k), mine = page?.widgets.find(has), own = ['b', 'h', 'w', 'p', 'm', 'k', 'backspace'].includes(k.toLowerCase());
    const w = mine ?? (own ? undefined : pageWith(pages, page?.id, has)?.widgets.find(has));
    // a page that plays a play: digits (and a point) are "Go to cue 47", Enter or G goes there (R51-6),
    // unless this page gave the key to a button of its own
    { const gl = app.liveList;
      if (!mine && !e.repeat && !e.defaultPrevented && !bq && !e.ctrlKey && !e.metaKey && !e.altKey && gl && isPlay(gl) && page?.go !== false && !(app.locked && app.show.settings.lockTouch)) {
        const k2 = /^[0-9.,]$/.test(e.key) ? (e.shiftKey ? '' : e.key) : cueEntry.text && ['Enter', 'Backspace', 'Escape', 'g', 'G'].includes(e.key) ? e.key : '';
        if (k2 && typeCueKey(k2)) { e.preventDefault(); return; }
      } }
    // B is blackout (the button on the GO bar), unless a button of this page took B for itself
    if (!w && e.key.toLowerCase() === 'b' && !e.repeat) {
      e.preventDefault();
      if (app.locked && !app.blackout) { ui.toast('Locked for the show: hold the Blackout button to black out', 3000); return; }
      // (held: dark only while it's held, R45-12; a tap stays a toggle)
      const t = engineNow() * 1000;   // (the engine's clock: performance.now in a show, stepped by the e2e clock hook)
      if (app.pressBlackout(t, true) && app.blackout) boHold = t; else boHold = null;
      return;
    }
    // W says what's on stage once, in words (R36-7)
    if (!w && e.key.toLowerCase() === 'w' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); sayStage(); return; }
    // H holds the running fades (R36-11), unless a button of this page took H for itself
    if (!w && e.key.toLowerCase() === 'h' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); const r = app.holdFades(); ui.toast(r.said, 4000); return; }
    // (a wrong press: the stage as it was before it; a staff page too, locked or not: it never
    // changes the show. Touch only means touch only.)
    // P, M, K (R45-4, R45-3), unless a button of this page took the key: the Autopilot on or off, follow
    // the music (♪) or not, keep what's on stage as a new look
    const plainKey = !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (!w && plainKey && k.toLowerCase() === 'p' && !app.locked) { e.preventDefault(); void app.setAutopilot(!app.autopilot).then((m) => { if (m) ui.toast(m, 5000); }); return; }
    if (!w && plainKey && k.toLowerCase() === 'm' && !app.locked) { e.preventDefault(); void listenNow(); return; }
    if (!w && plainKey && k.toLowerCase() === 'k' && !noEdit) { e.preventDefault(); keepLookNow(); return; }
    // (again: back to the one it came from, the last two in turn; Shift+Backspace walks further back, R45-9)
    if (!w && e.key === 'Backspace' && !(app.locked && app.show.settings.lockTouch)) { e.preventDefault(); if (!e.repeat) app.putBack(e.shiftKey); return; }
    if (!w || e.repeat) return;
    e.preventDefault();
    if (app.locked && app.show.settings.lockTouch) { if (!keyToldAt || Date.now() - keyToldAt > 8000) { keyToldAt = Date.now(); ui.toast('Locked, touch only: tap the buttons', 2500); } return; }
    // (locked: a key never leaves something running, an effect or the haze: those are a tap, R61-5)
    if (app.locked && !holdsWhilePressed(w) && (w.type === 'effect' || (w.type === 'special' && (w.do === 'haze' || w.do === 'autopilot' || w.do === 'energy')))) {
      if (!keyToldAt || Date.now() - keyToldAt > 8000) { keyToldAt = Date.now(); ui.toast('Locked: effects, the haze and the Autopilot only by a tap on their buttons', 3000); }
      return;
    }
    held.set(e.code, $state.snapshot(w) as Widget);   // by key position (Shift can't change it on the way up); a copy, so an edit meanwhile still lets go
    app.fireWidget(w, true, false, e.timeStamp);       // (when it was pressed: Tap times the tempo by it)
  }
  // B held down (R45-12): the blackout it switched on goes again as it's let go; a tap stays a toggle
  // (held longer than this: dark only while held; timed on the engine's clock, which the e2e clock hook steps)
  const BO_HOLD_MS = 400;
  let boHold: number | null = null;
  let bq = false;   // the ` key held (R49-8)
  function keyup(e: KeyboardEvent) {
    if (e.code === 'Backquote') bq = false;
    if (boHold !== null && e.key.toLowerCase() === 'b') { const long = engineNow() * 1000 - boHold >= BO_HOLD_MS; boHold = null; if (long && app.blackout) app.setBlackout(false); }
    const w = held.get(e.code);
    if (w) { held.delete(e.code); app.fireWidget(w, false); }
  }
  let winW = $state(typeof window === 'undefined' ? 1200 : window.innerWidth);
  const narrow = $derived(winW <= 560);
  // (Split View's third, a small phone: no room for the moon and the sun in the bar, they're in its ⋯
  // menu; Edit went past the screen's edge there, R48-9)
  const tiny = $derived(winW <= 400);
  // A phone (R35-8): the hits in a bar along the bottom, always in reach of a thumb, as on the phone
  // remote: the Autopilot, Blinder, Drop, Fog or Haze, Blackout. The same controls as on the page
  // (the same ids: pressed here, lit there too). The page keeps room for it under its last button.
  const phoneBar = $derived(winW <= 700 && built && !app.editPage && !!page);
  let hitsH = $state(0);   // (the bar's own height: the page is padded by it, so its last row scrolls clear)
  // A laptop with a big page of looks (R49-8: 24 and more): the hits and the grand master move into a
  // bar along the bottom, so Blinder or the master aren't two screens of looks down. Moved, not twice:
  // the page leaves them out while the bar has them.
  const DESK_LOOKS = 24;
  const deskBar = $derived(winW > 700 && built && !app.editPage && !!page && page.widgets.filter((w) => w.type === 'cue').length >= DESK_LOOKS);
  const deskHits = $derived.by((): Widget[] => {
    if (!deskBar || !page) return [];
    const ws = page.widgets;
    const hit = (w: Widget) => (w.type === 'special' && (w.do === 'blinder' || w.do === 'drop' || w.do === 'strobe' || w.do === 'blackout')) || (w.type === 'fader' && w.target === 'grand');
    return ws.filter(hit);
  });
  const moved = $derived(new Set(deskHits.map((w) => w.id)));
  const hits = $derived.by((): Widget[] => {
    if (deskBar) return deskHits;
    if (!phoneBar || !page) return [];
    const ws = page.widgets;
    const rank = (w: Widget) => (w.type === 'special' && (w.do === 'blinder' || w.do === 'drop') ? 0 : w.type === 'fog' || (w.type === 'special' && w.do === 'haze') ? 1 : -1);
    const big = ws.map((w, i) => [rank(w), i, w] as const).filter(([r]) => r >= 0).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 3).map(([, , w]) => w);
    const l = app.liveList, ap = ws.find((w) => w.type === 'special' && w.do === 'autopilot');
    // A play (R36-10): GO and Back under the thumb, nothing that fogs or blacks out in one tap where a
    // hand holding a tablet rests. Blackout stays once, in the GO strip (a hold there when locked).
    if (page.go !== false && l && isPlay(l)) return [{ id: 'bar-go', type: 'list', list: l.id, action: 'go', label: 'GO' }, { id: 'bar-back', type: 'list', list: l.id, action: 'back', label: 'Back' }];
    const canAuto = page.go !== false && !!l && !isPlay(l) && l.cues.length > 1 && (!app.locked || app.autopilot);
    return [...(ap ? [ap] : canAuto ? [BAR_AUTO] : []), ...big, ...(app.locked ? [] : [BAR_BO])];
  });
  function soundHere() {
    const on = !app.timeline.soundHere;
    app.timeline.setSoundHere(on);
    ui.toast(on ? 'Sound here: the song plays out of this device again' : "No sound here: the song's clock runs on silently, the lights follow it (a video of the 3D stage still gets the song). This browser remembers it.", 5000);
  }
  // (by the hand in use: a laptop with a touch screen gets the words of the one it's used with)
  const touchy = $derived(pointer.touch);
  function pageExtras(e: MouseEvent) {
    ui.openMenu(e, [
      ...(app.playOnly ? [{ label: 'End play only (the person in charge)…', icon: 'unlock', run: () => void app.guest.end() }] : []),
      ...(midiSupported() && !noEdit ? [{ label: 'MIDI controller: learn this page…', icon: 'live', run: learnPage }] : []),
      { label: showStage ? 'Hide the stage' : 'Show the stage', icon: 'eye', run: () => (showStage = !showStage) },
      ...(tiny ? [{ label: ui.dim ? 'Dim the screen (booth) ✓' : 'Dim the screen (booth)', icon: 'moon', run: () => ui.setDim(!ui.dim) },
        { label: ui.sun ? 'Bright for the sun ✓' : 'Bright for the sun (daylight)', icon: 'sun', run: () => ui.setSun(!ui.sun) }] : []),
      { label: app.remote.on ? `Phone as a remote (${app.remote.phones} connected)` : 'Phone as a remote…', icon: 'phone', run: () => (ui.modal = 'remote') },
      { label: 'Timetable (looks by the clock)…', icon: 'clock', run: () => (ui.modal = 'schedule') },
      ...(app.show.timeline ? [{ label: app.timeline.soundHere ? 'No sound here (the band plays live)' : 'Sound here again', icon: 'music', run: soundHere }] : []),
      ...(!noEdit && !app.recPresses ? [{ label: 'Record the set (what you press goes onto the timeline)', icon: 'record', run: () => void app.recordSet() }] : []),
      ...(!noEdit ? [{ label: 'Ready for the next performance…', icon: 'stop', run: () => void readyAsk() }] : []),
      ...(!noEdit ? [{ label: 'New page: colours and positions by group', icon: 'palette', run: byHand }, { label: 'New page with just the looks (for staff)', icon: 'plus', run: looksOnly },
        { label: 'Hand over to somebody else…', icon: 'printer', run: () => (ui.modal = 'handover') },
        app.guest.on ? { label: 'End guest mode…', icon: 'unlock', run: () => void app.guest.end() } : { label: 'Guest mode…', icon: 'lock', run: () => { ui.guestKind = 'guest'; ui.modal = 'guest'; } },
        ...(!app.guest.on ? [{ label: 'Sunday volunteer: play only…', icon: 'lock', run: () => { ui.guestKind = 'volunteer'; ui.modal = 'guest'; } }] : []),
        { label: app.show.settings.lockPin ? 'Lock with the PIN…' : 'Lock with a PIN…', icon: 'lock', run: pinLock }] : []),
      ...(fullOk || !standalone() ? [{ label: 'Full screen', icon: 'live', run: full }] : []),
      { label: 'How live pages work', icon: 'help', run: () => (ui.modal = 'guide') },
    ]);
  }
  // (where the browser can't, an iPhone or an older iPad: said, with the way that does work, R42-9;
  // it did nothing at all)
  const fullOk = canFullscreen();
  function full() {
    if (!fullOk) { ui.toast(how('fullscreen'), 9000); return; }
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
    if (document.fullscreenElement || d.webkitFullscreenElement) { if (document.exitFullscreen) void document.exitFullscreen().catch(() => {}); else d.webkitExitFullscreen?.(); return; }
    if (el.requestFullscreen) el.requestFullscreen().catch(() => ui.toast(how('fullscreen'), 9000)); else el.webkitRequestFullscreen?.();
  }
  function noMidi() { ui.toast(how('midi'), 10000); }
  // the song out of this device's speakers, or not (kept in this browser)
  // Del removes the selected control while editing.
  function editKeys(e: KeyboardEvent) {
    if (app.view !== 'live' || !app.editPage || !selW || dialogOpen()) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeW(selW); }
  }
  // between performances: everything off, the play before its cue 1 (asked: it takes the stage dark)
  async function readyAsk() { if (await askReady()) ui.toast(app.readyForShow(), 6000); }
</script>

{#if picking}
  <Modal title="Which looks go on the page" onclose={() => (picking = null)}>
    <div class="pickl">
      <p class="faint">Only these are on the staff page (keys 1, 2, 3… in this order). The others stay in the show.</p>
      <div class="row"><button class="ghost" onclick={() => (keep = pickable.map((x) => x.cue))}>All</button><button class="ghost" onclick={() => (keep = [])}>None</button></div>
      <ul>{#each pickable as x (x.cue)}<li><label class="ck"><input type="checkbox" checked={keep.includes(x.cue)} onchange={(e) => { keep = (e.target as HTMLInputElement).checked ? [...keep, x.cue] : keep.filter((c) => c !== x.cue); }} /> {x.name}</label></li>{/each}</ul>
      <p class="faint">Faders on it that still work once it's locked (the house lights for a video, a master); every other level stays out of reach:</p>
      <ul class="fad" aria-label="Faders that work while locked">{#each faderChoices as c (c.id)}<li><label class="ck"><input type="checkbox" checked={faders.includes(c.id)} onchange={(e) => { faders = (e.target as HTMLInputElement).checked ? [...faders, c.id] : faders.filter((x) => x !== c.id); }} /> {c.name}</label></li>{/each}</ul>
      <div class="row end"><button onclick={() => (picking = null)}>Cancel</button><button class="primary" disabled={!keep.length} onclick={() => putLooks(withFaders(keepLooks(picking!, new Set(keep))))}>Make the page with {keep.length}</button></div>
    </div>
  </Modal>
{/if}
<svelte:window bind:innerWidth={winW} onkeydown={(e) => { keydown(e); editKeys(e); }} onkeyup={keyup} onblur={() => { bq = false; for (const w of held.values()) app.fireWidget(w, false); held.clear(); }} />

<div class="live" class:has-hits={hits.length > 0} style:--hits-h={hits.length ? `${hitsH}px` : undefined}>
  <ReadyBar />
  <div class="keepwrap"><KeepNote /></div>
  {#if app.playOnly}
    <!-- (the Sunday volunteer: what this screen is for, and who to ask, R38-9) -->
    <div class="playonly" role="status"><Icon name="lock" /><span><b>Play only.</b> GO (or Space) plays the next look, the buttons play the looks. Nothing in the show can be changed here.{#if app.guest.state?.boss}{' '}Ask {app.guest.state.boss} for changes.{/if}</span>
      <button class="sm ghost" onclick={() => void app.guest.end()}>End play only…</button></div>
  {/if}
  <div class="bar row" data-zone class:unlocking={unlockAt > 0} style="--hold:{HOLD_MS}ms">
    <div class="pages" role="tablist" aria-label="Pages" use:tablist>
      {#each tabs as p (p.id)}
        <button role="tab" aria-selected={p.id === page?.id} class:cur={p.id === page?.id} onclick={() => { app.page = p.id; selW = null; }} oncontextmenu={(e) => { if (noEdit) e.preventDefault(); else pageMenu(e, p.id); }}
                ondblclick={() => { if (!noEdit) void renamePage(p.id, p.name); }} title={say(`${p.name}: double-click to rename, right-click for more (move it, duplicate...)`)}>
          {#if p.locked}<Icon name="lock" size={12} />{/if}{p.name}</button>
      {/each}
    </div>
    {#if !noEdit}<button class="ghost" onclick={newPageMenu} title="New page" aria-haspopup="menu" aria-label="New page"
      oncontextmenu={(e) => { e.preventDefault(); newPageMenu(e); }}><Icon name="plus" /></button>{/if}
    <!-- (editing with nothing picked: what to do, here in the bar's free room: above the controls it
         pushed them all down as Edit was pressed, floating over them it covered some; on a phone,
         where the bar has no room, above the controls) -->
    <span class="grow">{#if app.editPage && !narrow}<button onclick={addMenu} aria-label="Add"><Icon name="plus" />Add</button>{/if}{#if app.editPage && !selected && !narrow}<span class="ehint">{#if touchy}Tap a control to change it, drag its <Icon name="grip" size={12} /> to move it, hold it for more{:else}Click a control to change it, drag to move it (or Alt+arrows){/if}, <b>Add</b> for new ones.</span>{#if fresh.length}<button class="chip" onclick={addNew} title="New in the show, not on a page yet: {freshNames}">Add the {fresh.length} new here</button>{/if}{/if}</span>
    <LiveChips {narrow} {shown} {songAt} fresh={app.playOnly ? [] : fresh} {freshNames} onaddnew={addNew} onsound={soundHere} {strobes} />
    {#if narrow}
      {#if app.remote.on}<span class="chip" class:green={app.remote.phones > 0} title={app.remote.phones ? 'Phones playing this show' : 'The phone remote is on; no phone is connected yet'}>{app.remote.phones} <Icon name="phone" size={14} /><span class="sr-only">phone{app.remote.phones === 1 ? '' : 's'} connected</span></span>{/if}
      <!-- a phone: the extras in one menu, so the padlock and Edit / Done always fit -->
      <button class="ghost" onclick={pageExtras} aria-label="More for this page" title="More"><Icon name="more" /></button>
    {:else}
    <Help label="About live pages">
      <p><b>Live</b> is for playing the show: big buttons that work with a mouse, a touch screen or the keyboard (the small letter on a button is its key, Space is GO).</p>
      <p>The first page is built from your show. Press <b>Edit</b> to make it your own: add buttons for cue lists (GO, on/off, flash, solo), single scenes, effects, faders and fog; drag to rearrange; more pages for more songs.</p>
      <p>Fog only runs while you hold it, and never longer than its maximum.</p>
      <p>Songs on the Timeline (a set list): Play, Next song, Next part and Hold part come first (keys <b>,</b> <b>.</b> <b>-</b> <b>=</b>, or a MIDI pedal). Next song never darkens the stage; Sound here switches the song off on this device when the band plays live.</p>
    </Help>
    {#if !midiSupported() && !noEdit && !narrow}
      <!-- (no MIDI in this browser: said, not hidden: a band on an iPad never learnt why, R42-9) -->
      <button class="ghost midi off" onclick={noMidi} title={how('midi')} data-testid="no-midi">MIDI?</button>
    {:else if midiSupported() && !noEdit}
      <button class="ghost midi" class:green={midiNames.length > 0} onclick={midiMenu} aria-haspopup="menu" title={midiOn ? midiNames.join(', ') || 'No MIDI controller plugged in' : 'Use a MIDI controller (pads, faders) with this page'}>MIDI{midiOn ? ` · ${midiNames[0] ?? 'nothing plugged in'}` : ''}</button>
    {/if}
    <button class="ghost" class:on={app.remote.on} onclick={() => (ui.modal = 'remote')} title="Play this show from a phone" aria-label="Phone as a remote"><Icon name="phone" /><span>{app.remote.on ? `Phone · ${app.remote.phones}` : 'Phone'}</span></button>
    {#if pointer.coarse}<button class="ghost" onclick={pageExtras} aria-label="More for this page" title="More: lock with a PIN, a page of just the looks, the timetable"><Icon name="more" /></button>{/if}
    {#if !app.locked}
    <label class="zoom" title="Button size"><Icon name="search" size={14} /><input type="range" min="96" max="220" step="2" bind:value={tile} aria-label="Button size" /></label>
    <button class="ghost" class:on={showStage} onclick={() => (showStage = !showStage)} title={showStage ? 'Hide the stage' : 'Show the stage'} aria-label="Show the stage" aria-pressed={showStage}><Icon name="eye" /><span>Stage</span></button>
    {/if}
    {/if}
    {#if page}
      <!-- Locking: a tap gives the choice, with or without a PIN (the PIN was only on a right-click,
           which a tablet doesn't have); unlocking takes holding the padlock for a second (so a stray
           tap during the service can't do it). -->
      <button class="ghost lockbtn" class:holding={unlockAt > 0} style="--hold:{HOLD_MS}ms" data-no-longpress
              onclick={(e) => { if (justUnlocked) { justUnlocked = false; return; } if (!page.locked) lockMenu(e); else if (!unlockAt) ui.toast('Hold the padlock for a second to unlock', 2500); }}
              onpointerdown={() => { justUnlocked = false; if (page.locked) startUnlock(); }} onpointerup={stopUnlock} onpointerleave={stopUnlock} onpointercancel={stopUnlock}
              onkeydown={(e) => { if (page.locked && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); if (!e.repeat) startUnlock(false); } }} onkeyup={stopUnlock}
              oncontextmenu={(e) => { e.preventDefault(); if (!page.locked) lockMenu(e); }}
              title={page.locked ? 'Locked for the show: hold to unlock' : 'Lock the page for the show: only playing, no editing (with a PIN or without)'} aria-label={page.locked ? 'Unlock page (hold)' : 'Lock page'}>
        <Icon name={page.locked ? 'lock' : 'unlock'} /></button>
    {/if}
    <!-- (a dark booth: the whole screen dimmed, quick to reach, locked or not; this browser keeps it) -->
    {#if !tiny}
    <button class="ghost" class:on={ui.dim} aria-pressed={ui.dim} onclick={() => ui.setDim(!ui.dim)} title={ui.dim ? 'Dimmed for the booth: back to full brightness' : 'Dim the screen for a dark booth (this browser keeps it)'} aria-label="Dim the screen"><Icon name="moon" /></button>
    <!-- (and the other way: a laptop in the afternoon sun at an open-air stage, R32-7) -->
    <button class="ghost" class:on={ui.sun} aria-pressed={ui.sun} onclick={() => ui.setSun(!ui.sun)} title={ui.sun ? 'Bright for the sun: back to the dark screen' : 'Bright for the sun: a light screen with black words and a bigger GO, for daylight (this browser keeps it)'} aria-label="Bright for the sun"><Icon name="sun" /></button>
    {/if}
    {#if !narrow && fullOk}<button class="ghost" onclick={full} title="Full screen" aria-label="Full screen"><Icon name="live" /></button>{/if}
    <!-- (on a phone Add sits by Done; elsewhere it's in the bar's free room with the hint, so pressing
         Edit moves none of the buttons on the right) -->
    {#if app.editPage && narrow}<button onclick={addMenu} aria-label="Add"><Icon name="plus" /></button>{/if}
    {#if !noEdit}<button class="editbtn" class:on={app.editPage} onclick={edit}><Icon name="edit" />{app.editPage ? 'Done' : 'Edit'}</button>{/if}
  </div>

  {#if walking}<MidiWalk page={walking} names={midiNames} only={walkOnly} bind:at={walkAt} onclose={() => { walking = null; walkAt = null; }} />{/if}
  {#if built}<GoStrip />{/if}
  <!-- Changes made in Program that weren't recorded sit on top of everything: say so, one tap clears. -->
  {#if progHeld > 0}
    <div class="held" role="status">
      <Icon name="edit" size={16} />
      {#if app.onlyTapped}<span><b>{progHeld} light{progHeld > 1 ? 's keep' : ' keeps'}</b> what you tapped here, whatever look you play. Tap it again, or Clear, to let go.</span>
      {:else}<span><b>{progHeld} light{progHeld > 1 ? 's' : ''}</b> you changed in Program {progHeld > 1 ? 'override' : 'overrides'} the show here. Not recorded yet.</span>{/if}
      {#if !noEdit}<button data-saves onclick={() => { const l = app.liveList; saidRecorded(app.record(l?.id), `Recorded into ${l?.name ?? app.list?.name ?? 'the cue list'}`, 'Nothing to record'); }}>Record</button>{/if}
      <button onclick={() => clearProgrammer('The show has its lights back')}>Clear</button>
    </div>
  {/if}

  <div class="body" class:with-stage={showStage} class:editing={app.editPage}>
    {#if showStage}<div class="stagebox">{#if shown || ui.stage3d}<StageView compact readonly blindChip={false} />{/if}</div>
    {:else}<StageSaid />{/if}
    <div class="grid" data-zone style="--tile:{app.playOnly ? Math.max(tile, 180) : tile}px" role="list">
      <!-- (on a phone: what to do while editing, above the controls; elsewhere it's in the bar) -->
      {#if app.editPage && !selected && narrow}
        {#if fresh.length}<aside class="hint pick inflow">New in the show, not on a page yet: {freshNames}. <button class="ghost" onclick={addNew}>Add them here</button></aside>{/if}
        <aside class="hint pick inflow">{#if touchy}Tap a control to change it, drag its <Icon name="grip" size={12} /> to move it, hold it for more{:else}Click a control to change it, drag to move it (or Alt+arrows){/if}, <b>Add</b> for new ones.</aside>
      {/if}
      <!-- (a new show's page has only its masters: nothing said where the buttons would come from) -->
      <!-- (and only when the show has cues: with none the GO bar above already says what to do, it asked three times) -->
      {#if built && page?.widgets.length && !playable && !app.editPage && !noEdit && app.show.cueLists.some((l) => l.cues.length)}
        <div class="empty">Nothing to play yet: your cues, effects and machines get their buttons here once you make them in Program.
          <button class="ghost link" onclick={() => (app.view = 'program')}>Go to Program</button></div>
      {/if}
      {#each built ? (page?.widgets ?? []).filter((w) => !moved.has(w.id)) : [] as w (w.id)}
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions (Alt+arrows come from the control inside it) -->
        <div class="cell" class:wide={w.size === 2} class:full={w.type === 'label' || w.type === 'cuelist'} class:song={w.type === 'song'} class:drop={dropAt === w.id} class:dragging={drag === w.id} role="listitem" data-w={w.id}
             draggable={app.editPage} ondragstart={() => (drag = w.id)} ondragover={(e) => { if (drag) { e.preventDefault(); dropAt = w.id; } }}
             ondrop={(e) => drop(e, w.id)} ondragend={() => { drag = null; dropAt = null; }}
             onkeydown={(e) => { if (app.editPage && e.altKey && /^Arrow/.test(e.key)) { e.preventDefault(); moveBy(w.id, e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : (e.key === 'ArrowUp' ? -1 : 1) * gridCols()); } }}>
          <WidgetTile {w} {manyLists} editing={app.editPage} selected={(walking ? walkAt : selW) === w.id} onselect={(e) => pick(w.id, e)} onmenu={(e) => tileMenu(e, w)} />
          {#if app.editPage}<span class="grip" onpointerdown={(e) => gridGrip(e, w.id)} aria-hidden="true" title="Drag to move"><Icon name="grip" size={14} /></span>{/if}
        </div>
      {/each}
      {#if built && !page?.widgets.length}
        <div class="empty">This page is empty. {app.editPage ? 'Add controls with the Add button.' : 'Press Edit to add buttons and faders.'}</div>
      {/if}
    </div>
    {#if hits.length}
      <!-- (the phone's hits, fixed at the bottom; Tab reaches them after the page's buttons) -->
      <div class="hits" class:desk={deskBar} role="group" aria-label="Hits" bind:offsetHeight={hitsH}>
        {#each hits as w (w.id)}<div class="hit" class:fader={w.type === 'fader'}><WidgetTile {w} {manyLists} /></div>{/each}
      </div>
    {/if}
    {#if app.editPage && shown && selected}
      <!-- Floats over the page (the buttons don't move), on the side away from the one being changed. -->
      <div class="float" class:left={editLeft}>
        {#key selected.id}<Lazy of={WidgetEditor} page={page.id} id={selected.id} onremove={() => removeW(selected.id)} onclose={closeEditor} />{/key}
      </div>
    {/if}
  </div>
</div>

<style>
  .live { flex: 1; min-height: 0; display: flex; flex-direction: column; padding: .55rem; gap: .5rem; }
  @media (max-height: 420px) {
    .live { flex: none; }
    .body { flex: none; min-height: max(12rem, 75vh); }
    .grid { overflow: visible; }
  }
  .bar { flex-wrap: wrap; }
  .pages { display: flex; gap: .25rem; flex-wrap: wrap; }
  /* (a long name ends in …, the whole of it on hover: it pushed the bar onto a second row) */
  .pages button { border-radius: 999px; padding: .25rem .8rem; max-width: 16rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: inline-block; }
  .pages button.cur { border-color: var(--green); background: #45d85c14; }
  .zoom { display: inline-flex; align-items: center; gap: .3rem; color: var(--muted); } .zoom input { width: 90px; }
  .body { flex: 1; min-height: 0; display: grid; grid-template-columns: 1fr; gap: .6rem; position: relative; }
  .body.with-stage { grid-template-columns: minmax(260px, 34%) 1fr; }
  .float { position: absolute; top: 0; right: 0; z-index: 20; max-height: 100%; overflow: auto; border-radius: var(--radius);
    box-shadow: 0 10px 40px #000a, 0 0 0 1px var(--line2); background: var(--panel); }
  .float.left { right: auto; left: 0; }
  .pick.inflow { grid-column: 1 / -1; margin: 0; }
  .grow { display: flex; align-items: center; gap: .5rem; min-width: 0; }
  .editbtn { min-width: 5.4rem; justify-content: center; }     /* (Edit and Done the same width: nothing next to it moves) */
  .ehint { color: var(--muted); font-size: .82rem; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ehint :global(b) { color: var(--text); }
  .stagebox { min-height: 0; display: flex; align-self: start; height: min(62vh, 460px); }
  /* (the stage's own least height is for a page of its own: in this box it fits the box, it ran
     40 px over the heading under it on a phone) */
  .stagebox > :global(.stage-wrap) { min-height: 0; }
  .pick { align-self: start; padding: .8rem; border: 1px dashed var(--line2); border-radius: var(--radius); }
  .playonly { display: flex; align-items: center; gap: .6rem; padding: .45rem .9rem; background: var(--info-bg); border-bottom: 1px solid var(--cyan); flex-wrap: wrap; font-size: 1rem; }
  .playonly > :global(svg) { color: var(--cyan); flex: none; }
  .playonly span { flex: 1; min-width: 14rem; }
  .grid { min-height: 0; overflow: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--tile), 1fr)); gap: .5rem; align-content: start; padding: 2px; }
  .cell { display: grid; position: relative; }
  .cell.wide { grid-column: span 2; }
  .cell.full { grid-column: 1 / -1; }
  /* (a phone: the song's buttons (Play, Next song, Next part, Hold part) in one row, so the looks come up on the first screen) */
  @media (max-width: 560px) {
    .grid { grid-template-columns: repeat(12, minmax(0, 1fr)); }
    .cell { grid-column: span 6; } .cell.wide { grid-column: span 12; } .cell.song, .cell.song.wide { grid-column: span 3; }
  }
  .cell.drop { box-shadow: -4px 0 0 var(--accent); border-radius: 12px; }
  .cell.dragging { opacity: .5; }
  /* a finger's handle in Edit (the tile itself still taps to change it) */
  .grip { position: absolute; top: 2px; right: 2px; width: 34px; height: 34px; display: grid; place-items: center; touch-action: none; cursor: grab;
    color: var(--muted); border-radius: 8px; background: #0b0f15aa; z-index: 1; }
  @media (pointer: fine) { .grip { display: none; } }
  .cell :global(.tile) { min-height: calc(var(--tile) * .72); }
  .empty { grid-column: 1 / -1; color: var(--muted); padding: 2rem; text-align: center; border: 1px dashed var(--line2); border-radius: var(--radius); }
  /* phones: the controls above the buttons in one row that scrolls sideways, no button-size slider */
  /* (the page tabs scroll on their own and the controls stay: when the whole row scrolled, Lock and
     Edit were past the edge with nothing to say so) */
  @media (max-width: 700px) {
    .bar { flex-wrap: nowrap; }
    .bar > :global(*) { flex: none; }             /* nothing squeezed under its neighbour */
    .bar > .pages { flex: 1 1 auto; min-width: 3rem; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
    .bar .zoom { display: none; }
    /* the bar scrolls: the hold-to-unlock line goes along the top of the screen instead */
    .bar.unlocking::after { position: fixed; top: 0; bottom: auto; z-index: 50; }
  }
  @media (max-width: 900px) {
    .body, .body.with-stage { grid-template-columns: 1fr; grid-auto-rows: auto; overflow: auto; }
    /* phones: the editor is a sheet at the bottom */
    .float, .float.left { position: fixed; left: calc(.4rem + var(--sal)); right: calc(.4rem + var(--sar)); top: auto; bottom: calc(.4rem + var(--sab)); max-height: 55vh; }
    .stagebox { height: 220px; align-self: stretch; }
    .grid { overflow: visible; }
  }
  .lockbtn { position: relative; overflow: hidden; }
  /* holding the padlock: a bar fills across the whole header, so a thumb on the button still sees it */
  .bar { position: relative; }
  .bar.unlocking::after { content: ''; position: absolute; left: 0; right: 0; bottom: -4px; height: 3px; background: var(--orange); transform-origin: left; animation: hold var(--hold) linear forwards; }
  .lockbtn.holding::after { content: ''; position: absolute; left: 0; bottom: 0; height: 3px; width: 100%; background: var(--orange); transform-origin: left; animation: hold var(--hold) linear forwards; }
  @keyframes hold { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  .held { display: flex; align-items: center; gap: .6rem; padding: .45rem .7rem; border-radius: var(--radius); border: 1px solid #ffaa1c66; background: #ffaa1c14; color: var(--text); font-size: .9rem; }
  .held span { flex: 1; min-width: 0; }
  /* sized like the buttons next to them */
  /* fingers: the Stop and the next-up chip as big as the buttons next to them */
  .pickl { display: flex; flex-direction: column; gap: .5rem; width: min(380px, 100%); } .pickl p { margin: 0; } .pickl ul.fad { max-height: 22vh; } .pickl ul { list-style: none; margin: 0; padding: 0; max-height: 50vh; overflow: auto; display: flex; flex-direction: column; gap: .15rem; } .pickl .ck { display: flex; gap: .4rem; align-items: center; }
  /* the phone's hits (R35-8): along the bottom, 44 px and more to a target, above the home bar */
  .hits { position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; display: flex; gap: .35rem; padding: .35rem max(.4rem, var(--sar)) max(.4rem, var(--sab)) max(.4rem, var(--sal));
    background: color-mix(in srgb, var(--bg, #0b0f15) 92%, transparent); border-top: 1px solid var(--line2); box-shadow: 0 -8px 24px #0008; }
  .hit { flex: 1 1 0; min-width: 0; display: grid; }
  .hits :global(.tile) { min-height: 56px; padding: .3rem .4rem; justify-content: center; align-items: center; text-align: center; }
  .hits :global(.tile:has(> .glyph)) { padding-top: .3rem; }
  .hits :global(.tile .glyph), .hits :global(.tile .key), .hits :global(.tile .burst) { display: none; }
  .hits :global(.tile .t) { font-size: .85rem; }
  .hits :global(.tile .sub) { font-size: .62rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  /* (a laptop's: under the page, not over the side menu; the keys stay shown, the master gets room) */
  .hits.desk { left: auto; right: max(.4rem, var(--sar)); bottom: max(.4rem, var(--sab)); width: min(760px, calc(100vw - 1rem)); border: 1px solid var(--line2); border-radius: var(--radius); }
  .hits.desk :global(.tile .key) { display: inline; }
  .hits.desk .hit.fader { flex: 2 1 0; }
  /* (the page's last buttons stay above it) */
  /* (the bar's height has the home bar in it, and the app already keeps clear of that: not twice) */
  .live.has-hits { padding-bottom: calc(var(--hits-h, 4.8rem) + .4rem - var(--sab)); scroll-padding-bottom: calc(var(--hits-h, 4.8rem) + .4rem - var(--sab)); }
  .keepwrap { padding: .4rem .6rem 0; } .keepwrap:empty { display: none; }
</style>
