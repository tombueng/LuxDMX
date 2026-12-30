<script lang="ts">
  import { radios } from './radios';
  import { CONSOLE_STAGE } from '../store/kept';
  // The console: the app laid out like a lighting desk (a compact one, the size of a ChamSys
  // QuickQ), for a mouse, a keyboard or a touch screen. A command line ("1 thru 4 @ 50", "group 2
  // @ full", "1.3 thru 1.16", "go 2"), a fader with a select and a flash button for every light or
  // group, encoders for what the selection can do (intensity, position, colour as hue and
  // saturation, beam, effects), a fader with GO, Flash and Release for every cue list, and the
  // grand master. Everything goes through the programmer and the lists like anywhere else.
  import { app } from '../app.svelte';
  import { toHsv } from '../model/values';
  import { clearProgrammer } from './clear.svelte';
  import { saidTracked, sayEdit } from './recorded';
  import { setContext, untrack } from 'svelte';
  import { dialogOpen, isShortcut, spaceIsGo, ui, tablist } from './ui.svelte';
  import Knob from './Knob.svelte';
  import Help from './Help.svelte';
  import { cueNumber } from '../model/cuenum';
  import { isPlay } from '../model/library';
  import { groupNumbers } from '../model/groupnum';
  import { bindingLabel, enableMidi, learnMidi, midiSupported, sameBinding } from '../input/midi';
  import Fader from './Fader.svelte';
  import { listRiskOf } from './risk';
  import { isMachine, MARK_TITLE, RISK_LABEL, RISK_SHORT } from '../model/safety';
  import type { ChannelAttr, Color, NumAttr } from '../model/types';
  import { selection } from './selection.svelte';
  import StageView from './StageView.svelte';
  import Icon from './Icon.svelte';

  // ---- the command line
  let cmd = $state(''), said = $state(''), bad = $state(false), line = $state<HTMLInputElement>();
  // The stage beside the desk (the plan, or 3D with its button): a click on a light selects it, as
  // a desk's visualiser does. Hidden with its button; remembered in the browser.
  let showStage = $state(CONSOLE_STAGE.get() ?? (typeof window === 'undefined' || window.innerWidth > 1100));
  $effect(() => { CONSOLE_STAGE.set(showStage); });
  const history: string[] = [];
  let back = -1;
  function run() {
    const t = cmd.trim();
    if (!t) return;
    const r = app.runCommand(t);
    said = r.said; bad = !r.ok;
    if (r.ok) { history.unshift(t); history.splice(30); cmd = ''; back = -1; }
    // (it didn't work: it stays to be read and put right, and the next thing typed replaces it)
    else setTimeout(() => { if (cmd.trim() === t) line?.select(); });
  }
  function lineKey(e: KeyboardEvent) {
    if (e.key === 'Enter') { e.preventDefault(); run(); }
    else if (e.key === 'ArrowUp' && history.length) { e.preventDefault(); back = Math.min(history.length - 1, back + 1); cmd = history[back]; }
    else if (e.key === 'ArrowDown') { e.preventDefault(); back = Math.max(-1, back - 1); cmd = back < 0 ? '' : history[back]; }
    else if (e.key === 'Escape') { cmd = ''; said = ''; }
  }
  const keypad = ['7', '8', '9', 'thru', '4', '5', '6', '+', '1', '2', '3', '-', '0', '.', '@', 'full'];
  const KEY_NAME: Record<string, string> = { '+': 'plus (add)', '-': 'minus (take out)', '.': 'point (a cell: 1.3)', '@': 'at (a level)' };
  // (the last word or digit typed)
  const rubOut = () => { padTyping = true; const t = cmd.trimEnd(); cmd = /\d$/.test(t) ? t.slice(0, -1) : t.replace(/\S+$/, ''); line?.focus(); };
  // (from the keypad on a touch screen the phone's own keyboard stays down: the keypad is the keyboard)
  let padTyping = $state(false);
  // (Full ends the command, as on a desk: "1 thru 4 Full" is done, no Enter after it)
  const press = (k: string) => { padTyping = true; if (bad && line && line.selectionStart === 0 && line.selectionEnd === cmd.length) cmd = ''; cmd = /^[0-9.]$/.test(k) ? cmd + k : `${cmd.trimEnd()} ${k} `; line?.focus(); if (k === 'full') run(); };
  // typing anywhere on the console (not in a field) goes to the command line; Space is GO
  // (a fader or an encoder keeps only its own keys: arrows, Page Up/Down, Home/End, Enter)
  const OWN = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End', 'Enter']);
  function anyKey(e: KeyboardEvent) {
    if (app.view !== 'console' || isShortcut(e) || dialogOpen()) return;
    const t = e.target as HTMLElement;
    if (t.closest('input:not([type=range]), textarea, select, [contenteditable], .modal')) return;
    if (t.closest('[role="slider"], input[type=range]') && OWN.has(e.key)) return;
    // Space is GO, on the list Live plays (as there: not while it repeats; a focused button too, a
    // Flash button excepted, so Space never presses the last button clicked again)
    if (e.code === 'Space') { if (spaceIsGo(e)) { e.preventDefault(); const l = app.liveList; if (l) app.go(l.id, 'go', e.timeStamp); } else if (e.repeat) e.preventDefault(); return; }
    if (e.key.length === 1 && /[0-9a-z@+\-.,>]/i.test(e.key)) { line?.focus(); }
  }

  // ---- lights and groups: a fader, a select and a flash button each, 20 at a time
  let mode = $state<'lights' | 'groups'>('lights'), bank = $state(0);
  const PER = 20;
  const strips = $derived(mode === 'lights'
    // (lights that make light: a fog machine or a flame projector has no level fader here)
    // (in the order of their numbers, as a desk's fixture faders: fader 7 is light 7 after a sort too)
    // (no machines: fog, flames, sparks, CO2, confetti have their buttons on Live, not a level here)
    ? app.show.fixtures.flatMap((f, i) => { const c = app.caps(f.id); return c.fog || isMachine(app.modeOf(f.id)) || !(c.intensity || c.color || c.white || c.cct) ? [] : [{ key: f.id, num: f.num ?? i + 1, name: f.name, ids: [f.id] }]; }).sort((a, b) => a.num - b.num)
    : ((nums) => app.show.groups.map((g, i) => ({ key: g.id, num: nums[i], name: g.name, ids: g.fixtures })))(groupNumbers(app.show.groups)));
  const banks = $derived(Math.max(1, Math.ceil(strips.length / PER)));
  const shown = $derived(strips.slice(bank * PER, bank * PER + PER));
  $effect(() => { if (bank >= banks) bank = banks - 1; });
  const levelOf = (ids: string[]) => (ids.length ? ids.reduce((a, id) => a + (look[id]?.intensity ?? 0), 0) / ids.length : 0);
  const isSel = (ids: string[]) => ids.length > 0 && ids.every((id) => app.selected.includes(id));
  // ---- MIDI: with MIDI on, a fader's MIDI button waits for a control to be moved, and from then
  // on that control moves the fader (in every view). The button again: its control is let go.
  let midiMode = $state(false), learning = $state<string | null>(null);
  const boundTo = (to: string) => app.show.settings.consoleMidi?.find((b) => b.to === to)?.midi;
  async function midiOnOff() {
    if (midiMode) { midiMode = false; learning = null; learnMidi(null); return; }
    try { await enableMidi(); midiMode = true; } catch (e) { ui.toast((e as Error).message); }
  }
  function learnFor(to: string) {
    if (learning === to) { learning = null; learnMidi(null); return; }
    if (boundTo(to) && learning === null) { app.midiIn.unbind(to); return; }
    learning = to;
    const take = (m: Parameters<Parameters<typeof learnMidi>[0] & {}>[0]) => {
      // (a program change has no level and no let-go: a fader can't follow it)
      if (m.kind === 'pc') { ui.toast('That\'s a program change (a foot switch): a fader wants a knob, a fader or a pad', 4000); learnMidi(take); return; }
      learning = null; app.midiIn.bind(to, m);
      // (the console has it first: a live page's button or fader on the same control stops answering it)
      const on = app.show.pages.flatMap((p) => p.widgets.filter((w) => sameBinding(w.midi, m)).map((w) => w.label || p.name));
      ui.toast(`${m.kind === 'note' ? 'Note' : 'Control'} ${m.num} moves it now${on.length ? `. It was on ${on.slice(0, 2).join(', ')} on a live page: that one doesn't answer it any more` : ''}`, on.length ? 7000 : 2200);
    };
    learnMidi(take);
  }
  $effect(() => () => learnMidi(null));
  // (Add: a tap adds to the selection or takes out, as Shift does with a mouse; a finger has no Shift)
  // (the same switch as the stage's + Add on a touch screen: one way to add to the selection)
  const addMode = $derived(ui.addSel);
  function pick(ids: string[], e: MouseEvent) {
    if (e.shiftKey || e.ctrlKey || e.metaKey || addMode) app.selected = isSel(ids) ? app.selected.filter((x) => !ids.includes(x)) : [...new Set([...app.selected, ...ids])];
    else app.selected = [...ids];
  }

  // ---- encoders: the attributes the selection has, a page at a time
  const sel = $derived(selection.fixtures), attrs = $derived(selection.attrs);
  type Enc = { k: NumAttr | 'hue' | 'sat' | 'warm'; label: string; need: ChannelAttr[] };
  const PAGES: { id: string; label: string; enc: Enc[] }[] = [
    { id: 'int', label: 'Intensity', enc: [{ k: 'intensity', label: 'Intensity', need: ['intensity', 'red', 'green', 'blue', 'white', 'cyan', 'colorWheel', 'cct', 'warmWhite'] }, { k: 'strobe', label: 'Strobe', need: ['strobe', 'shutter'] }] },
    { id: 'pos', label: 'Position', enc: [{ k: 'pan', label: 'Pan', need: ['pan'] }, { k: 'tilt', label: 'Tilt', need: ['tilt'] }, { k: 'roll', label: 'Roll', need: ['roll'] },
      { k: 'panRotation', label: 'Pan spin', need: ['panRotation'] }, { k: 'tiltRotation', label: 'Tilt spin', need: ['tiltRotation'] }, { k: 'rollRotation', label: 'Roll spin', need: ['rollRotation'] },
      { k: 'speed', label: 'Move speed', need: ['speed'] }] },
    { id: 'col', label: 'Colour', enc: [{ k: 'hue', label: 'Hue', need: ['red', 'cyan', 'colorWheel'] }, { k: 'sat', label: 'Saturation', need: ['red', 'cyan'] },
      { k: 'white', label: 'White', need: ['white'] }, { k: 'amber', label: 'Amber', need: ['amber'] }, { k: 'uv', label: 'UV', need: ['uv'] }, { k: 'cct', label: 'Colour temperature', need: ['cct', 'warmWhite', 'coolWhite'] },
      // (relative, for every light that mixes colour or has a colour temperature: "10 % warmer", R22-12)
      { k: 'warm', label: 'Warmer / cooler', need: ['red', 'cyan', 'cct', 'warmWhite', 'coolWhite'] }] },
    { id: 'beam', label: 'Beam', enc: [{ k: 'zoom', label: 'Zoom', need: ['zoom'] }, { k: 'focus', label: 'Focus', need: ['focus'] }, { k: 'iris', label: 'Iris', need: ['iris'] }, { k: 'frost', label: 'Frost', need: ['frost'] },
      { k: 'prism', label: 'Prism', need: ['prism'] }, { k: 'prismRotation', label: 'Prism rotation', need: ['prismRotation'] }, { k: 'goboRotation', label: 'Gobo rotation', need: ['goboRotation'] }, { k: 'gobo2Rotation', label: 'Gobo 2 rotation', need: ['gobo2Rotation'] }] },
    // (the light's own programs, not the app's effects)
    { id: 'fx', label: 'Built-in', enc: [{ k: 'effectSpeed', label: 'Effect speed', need: ['effectSpeed'] }, { k: 'animation', label: 'Animation wheel', need: ['animation'] }, { k: 'animationRotation', label: 'Animation rotation', need: ['animationRotation'] }] },
    { id: 'fog', label: 'Fog', enc: [{ k: 'fog', label: 'Fog', need: ['fog'] }, { k: 'haze', label: 'Haze', need: ['haze'] }] },
  ];
  const pages = $derived(PAGES.map((p) => ({ ...p, enc: p.enc.filter((e) => e.need.some((a) => attrs.has(a))) })).filter((p) => p.enc.length || SLOT_ENC.some((e) => e.page === p.id && attrs.has(e.k))));
  let page = $state('int');
  const cur = $derived(pages.find((p) => p.id === page) ?? pages[0]);
  // what an encoder shows: the first selected light's value (its first picked cell's)
  const first = $derived.by(() => {
    const f = sel[0];
    return f ? app.lookFor(f.id) : undefined;
  });
  // (hue and saturation as app.nudge turns them: no colour yet is white)
  const hsvOf = (c: Color | undefined) => toHsv(c ?? { r: 1, g: 1, b: 1 });
  // Encoders that click from slot to slot: a gobo wheel, a built-in effect, a colour program. The
  // first selected light that has it says where it is (what you just set, not the last frame); each
  // light gets the one by that name (app.setSlot).
  type SlotK = 'gobo' | 'gobo2' | 'effectMacro' | 'colorMacro';
  const SLOT_ENC: { k: SlotK; label: string; page: string }[] = [
    { k: 'gobo', label: 'Gobo', page: 'beam' }, { k: 'gobo2', label: 'Gobo 2', page: 'beam' },
    { k: 'effectMacro', label: 'Built-in effect', page: 'fx' }, { k: 'colorMacro', label: 'Colour program', page: 'fx' },
  ];
  function slotInfo(k: SlotK) {
    const s = selection.slots(k);
    if (!s) return undefined;
    // (what was just set, when it's a number; a palette's reference: what it shows)
    const p = app.programmer[s.id]?.[k], v = (typeof p === 'number' ? p : typeof look[s.id]?.[k] === 'number' ? look[s.id]![k] : 0) as number;
    return { slots: s.slots, at: Math.max(0, Math.min(s.slots.length - 1, Math.round(v * (s.slots.length - 1)))) };
  }
  const slotEncs = $derived(cur ? SLOT_ENC.filter((e) => e.page === cur.id && attrs.has(e.k)) : []);
  function stepSlot(k: SlotK, d: number) {
    const s = slotInfo(k);
    if (!s) return;
    const i = Math.max(0, Math.min(s.slots.length - 1, s.at + Math.sign(d)));
    if (i !== s.at) app.setSlot(k, s.slots[i].label, i);
  }
  // the page's palettes (presets of its kind), a tap puts one on the selection, as on a desk
  const KIND: Record<string, 'intensity' | 'color' | 'position' | 'beam'> = { int: 'intensity', col: 'color', pos: 'position', beam: 'beam' };
  const palettes = $derived(cur && KIND[cur.id] ? app.show.presets.filter((p) => p.kind === KIND[cur.id]) : []);
  const swatchOf = (p: { values: { color?: unknown } }) => { const c = p.values.color as Color | undefined; return c && 'r' in c ? `rgb(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)})` : ''; };
  const valueOf = (k: Enc['k']) => (k === 'warm' ? 0.5 : k === 'hue' ? hsvOf(first?.color)[0] : k === 'sat' ? hsvOf(first?.color)[1] : (first?.[k] as number | undefined));
  // (the selection's lights at different values, a fan: the encoder says from where to where)
  const spanOf = (k: Enc['k']) => {
    if (sel.length < 2 || k === 'hue' || k === 'sat' || k === 'warm') return undefined;
    let lo = Infinity, hi = -Infinity;
    for (const f of sel) { const v = app.lookFor(f.id)?.[k] as number | undefined; if (v === undefined) continue; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return hi - lo > 0.005 ? [lo, hi] : undefined;
  };
  const fmtOf = (k: Enc['k']) => {
    if (k === 'hue') return (v: number) => `${Math.round(v * 360)}°`;
    if (k === 'warm') return () => 'up: warmer';
    const sp = spanOf(k);
    return sp ? () => `${Math.round(sp[0] * 100)}–${Math.round(sp[1] * 100)}%` : undefined;
  };
  function setAbs(k: Enc['k'], v: number) {
    if (k === 'hue' || k === 'sat') { const now = valueOf(k) ?? 0; app.nudge(k, v - now); return; }
    app.set({ [k]: v } as Record<string, number>);
  }

  async function recordPalette(kind: 'intensity' | 'color' | 'position' | 'beam') {
    const name = await ui.ask(`New ${cur?.label.toLowerCase() ?? ''} palette`, '', { body: 'Made from what the selected lights show now.', ok: 'Save palette' });
    if (!name) return;
    if (app.presetFromSelection(kind, name)) ui.toast(`Saved "${name}"`); else ui.toast('Select the lights to take it from first');
  }

  // ---- playbacks: every cue list, 10 at a time
  let pbank = $state(0);
  const PPER = 10;
  const lists = $derived(app.show.cueLists);
  const pbanks = $derived(Math.max(1, Math.ceil(lists.length / PPER)));
  const pshown = $derived(lists.slice(pbank * PPER, pbank * PPER + PPER));
  $effect(() => { if (pbank >= pbanks) pbank = pbanks - 1; });
  const st = (id: string) => status[id];
  // a list that fires machines (flames, sparks, CO2, confetti): marked, and said when it's safe
  const riskOf = (l: (typeof app.show.cueLists)[number]) => listRiskOf(app.show, l, app.showRev);
  // the cue sheet's list: the one picked here, else the one GO plays, else the first
  let sheetId = $state('');
  const sheetList = $derived(lists.find((l) => l.id === sheetId) ?? app.liveList ?? lists[0]);
  function setTime(q: (typeof app.show.cueLists)[number]['cues'][number], k: 'fade' | 'fadeOut' | 'delay', e: Event) {
    const i = e.target as HTMLInputElement, v = i.valueAsNumber;
    if (!Number.isFinite(v) || v < 0 || v > 3600) { i.value = String(k === 'fade' ? q.fade : k === 'fadeOut' ? q.fadeOut ?? q.fade : q.delay ?? 0); return; }
    app.checkpoint();
    const r = Math.round(v * 100) / 100;
    if (k === 'fade') q.fade = r;
    // (a down time the same as the fade is no down time of its own: it follows the fade from then on)
    else if (k === 'fadeOut') { if (Math.abs(r - q.fade) < 1e-6) delete q.fadeOut; else q.fadeOut = r; }
    else if (v > 0) q.delay = r; else delete q.delay;
    app.markDirty(0);
  }
  const thenOf = (a: (typeof app.show.cueLists)[number]['cues'][number]['advance']) =>
    a.mode === 'wait' ? `on after ${a.time} s` : a.mode === 'follow' ? `follow ${a.time} s` : a.mode === 'beats' ? `after ${a.beats} beats` : 'GO';
  function cuesOf(l: (typeof app.show.cueLists)[number], e: MouseEvent) {
    const on = st(l.id)?.running ? st(l.id)!.at : -1;
    ui.openMenu(e, [{ heading: `${l.name}: go to a cue` },
      ...l.cues.map((c, i) => ({ label: `${i === on ? '▶ ' : ''}${cueNumber(l, i)}  ${c.name}`, run: () => playing(l, () => app.jump(l.id, i)) })),
      ...(l.cues.length ? [] : [{ label: 'No cues yet', disabled: true, run: () => {} }])]);
  }
  function playing(l: (typeof app.show.cueLists)[number], what: () => void) {
    const r = riskOf(l);
    if ((r === 'hazard' || r === 'once') && !app.sfxArmed) ui.toast(`${l.name}: safe, nothing fires (not armed). Hold Arm, top right, to fire them.`, 4000);
    what();
  }
  // leaving the console lets go of anything still held here (a flash held while the view changed)
  const onScreen = $derived(app.view === 'console');
  // (its 3D stage gives the world up while another view is shown, as the other views' stages do)
  setContext('view-shown', () => app.view === 'console');
  // (what the faders, encoders and strips show follows the stage only while the console is shown:
  // hidden, it holds still instead of working out every strip on every frame)
  const look = $derived(onScreen ? app.look : untrack(() => app.look));
  const status = $derived(onScreen ? app.status : untrack(() => app.status));
  $effect(() => { if (!onScreen) app.releaseConsoleHolds(); });

  // flash buttons: held with a pointer (any: mouse, finger) or Space/Enter on the button
  // (the handler can change with every redraw: kept up to date, the press goes on)
  function holdBtn(node: HTMLElement, first: (down: boolean) => void) {
    let held = false, on = first;
    const d = (e: Event) => { if (e instanceof KeyboardEvent && e.key !== ' ' && e.key !== 'Enter') return; if (held) return; held = true; e.preventDefault(); on(true); };
    const u = (e: Event) => { if (e instanceof KeyboardEvent && e.key !== ' ' && e.key !== 'Enter') return; if (!held) return; held = false; on(false); };
    node.addEventListener('pointerdown', d); node.addEventListener('pointerup', u); node.addEventListener('pointercancel', u); node.addEventListener('pointerleave', u);
    node.addEventListener('keydown', d); node.addEventListener('keyup', u); node.addEventListener('blur', u);
    return { update(next: (down: boolean) => void) { on = next; }, destroy() { if (held) on(false); for (const [n, f] of [['pointerdown', d], ['pointerup', u], ['pointercancel', u], ['pointerleave', u], ['keydown', d], ['keyup', u], ['blur', u]] as const) node.removeEventListener(n, f); } };
  }
  const changed = $derived(Object.keys(app.programmer).length);
  // (Clear can be taken back for a moment, as on Live: a slip mustn't lose a half-built look)
  function step(d: 1 | -1) { const r = app.runCommand(d > 0 ? 'next' : 'prev'); said = r.said; bad = !r.ok; }
  function record() { const l = app.liveList, ok = app.record(l?.id), said = `Recorded as a new cue in ${l?.name ?? app.list?.name ?? 'a new list'}`; if (ok && saidTracked(said)) return; ui.toast(ok ? said : 'Nothing to record: set some lights first (5 @ full)'); }
  // (the list Record goes into here: its own choice of what Record keeps, R22-4)
  const recList = $derived(app.liveList ?? app.list);
  // (a laptop's short screen: the cue lists' faders shorter, their GO in view)
  let vh = $state(typeof window === 'undefined' ? 1000 : window.innerHeight);
</script>

<svelte:window onkeydown={anyKey} bind:innerHeight={vh} />

<!-- (with MIDI on: a fader's control, or a button to give it one) -->
{#snippet midiBtn(to: string, name: string)}
  {#if midiMode}
    {@const b = boundTo(to)}
    <button class="midi" class:on={learning === to} class:bound={!!b} aria-label="MIDI for {name}" onclick={() => learnFor(to)}
            title={learning === to ? 'Move a fader or knob on the controller (again: cancel)' : b ? `${bindingLabel(b)} moves it (click: let go of it)` : 'Learn: then move a fader or knob on the controller'}>{learning === to ? '…' : b ? `${b.kind === 'note' ? 'N' : 'CC'}${b.num}` : 'Learn'}</button>
  {/if}
{/snippet}

<div class="console" class:with-stage={showStage} aria-label="Console">
  {#if showStage}
    <section class="stage" aria-label="Stage">{#if onScreen || ui.stage3d}<StageView compact blindChip={false} />{/if}</section>
  {/if}
  <section class="cmd" aria-label="Command line" data-marks="show">
    <div class="line">
      <input bind:this={line} bind:value={cmd} onkeydown={lineKey} inputmode={padTyping ? 'none' : undefined} onpointerdown={() => (padTyping = false)} placeholder="1 thru 4 @ 50 · group 2 @ full · 1.3 thru 1.16 · go 2 · clear" aria-label="Command" spellcheck="false" autocomplete="off" />
      <button class="primary" onclick={run}>Enter</button>
      <button class="ghost stagebtn" class:on={showStage} aria-pressed={showStage} onclick={() => (showStage = !showStage)} aria-label="Show the stage" title={showStage ? 'Hide the stage' : 'Show the stage (the plan, or 3D)'}><Icon name="eye" /></button>
      <Help label="About the console">
        <p>The app as a small lighting desk. Type, or use the keypad:</p>
        <p><b>5 @ full</b> light 5 at full · <b>1 thru 4 @ 50</b> four lights at half · <b>@ 5</b> is 50 %, <b>@ 05</b> is 5 % · <b>1 - 3</b> is light 1 without 3 · <b>group 2 @ out</b> · <b>1.3 thru 1.8</b> cells 3 to 8 of light 1 · <b>5 pan 90 tilt -45</b> a head aimed in degrees from the middle.</p>
        <p><b>record</b> a new cue in the list Live plays, <b>record cue 5</b>, <b>update</b>, <b>goto cue 5</b>, <b>cue 5 time 3</b>, <b>cue 5 delay 2</b>, <b>go</b>, <b>back</b>, <b>clear</b>, <b>next</b> / <b>prev</b> one light of the selection at a time.</p>
        <p>For a play: <b>cue 5 time 3/5</b> up and down, <b>cue 5 follow 2</b>, <b>cue 5 note "standby fly 3"</b>, <b>cue 5 scene "Act 2"</b>, <b>cue 5 block</b>, <b>cue 5 page 34</b>, <b>record cue 12.5 empty</b>, <b>next 14</b> (GO plays 14 next), <b>hold</b>, <b>note warmer please</b> (a designer's note). <b>help</b> lists them.</p>
        <p>The numbers are the lights' own (grey, in front of their names in the fixture list; on the plan with its # button). The faders under the encoders set a light's level, or scale a group (its master). Space is GO.</p>
      </Help>
    </div>
    <p class="said" class:bad role="status" aria-live="polite">{said || `${app.selected.length} selected${changed ? `, ${changed} changed` : ''}`}</p>
    <div class="pad" aria-label="Keypad">
      <!-- (Thru and Full written as the other words on the pad are, Group, Enter; typed lowercase) -->
      {#each keypad as k (k)}<button onclick={() => press(k)} aria-label={KEY_NAME[k]}>{k === 'thru' ? 'Thru' : k === 'full' ? 'Full' : k}</button>{/each}
      <button onclick={rubOut} aria-label="Rub out the last" title="Rub out the last digit or word">⌫</button>
      <button onclick={() => { cmd = ''; said = ''; }} aria-label="Empty the command line" title="Empty the command line">Esc</button>
      <button class="wide" onclick={() => press('group')}>Group</button>
    </div>
    <div class="acts">
      <button class="rec" data-saves onclick={record} title="Record what's changed as a new cue in {app.liveList?.name ?? 'a new list'} (the list Live and GO play)">Record{app.liveList ? ` into ${app.liveList.name}` : ''}</button>
      <button onclick={() => sayEdit(app.updateOnStage())} disabled={!changed && !app.liveFx.length} title="Update the cue on stage in the list Live plays">Update</button>
      <button class:on={app.recordsChanges(recList)} aria-pressed={app.recordsChanges(recList)} disabled={!recList} onclick={() => recList && app.setRecordChanges(recList, !app.recordsChanges(recList))}
              title="Record and Update keep only what you changed in {recList?.name ?? 'the list'} (as desks do: in a play, what earlier cues set carries on through). Off: each light you touched with its whole look.">Only changes</button>
      <button onclick={() => clearProgrammer()} disabled={!changed} title="Let go of your changes: the cues take over again">Clear</button>
      <button class:on={app.highlight} aria-pressed={app.highlight} onclick={() => (app.highlight = !app.highlight)} disabled={!app.selected.length && !app.highlight}>Highlight</button>
    </div>
    <!-- one light of the selection at a time (Highlight on: each one lights up to focus it) -->
    <div class="acts step" aria-label="Step through the selection">
      <button onclick={() => step(-1)} title="The light before (of the selection; one or none selected: by number)">◀ Prev</button>
      <button onclick={() => step(1)} title="The next light (of the selection; one or none selected: by number)">Next ▶</button>
      {#if app.stepAll}<button onclick={() => { app.stepBack(); said = `${app.selected.length} selected again`; bad = false; }} title="The whole selection again">All {app.stepAll.length}</button>{/if}
      <button class:on={app.lowlight > 0} aria-pressed={app.lowlight > 0} disabled={!app.highlight} onclick={() => (app.lowlight = app.lowlight > 0 ? 0 : 0.15)} title="With Highlight on, stepping: the rest of the selection faintly on (15 %), so you see where they are">Lowlight</button>
      <button onclick={() => void app.stepAsked(false)} disabled={!app.canUndo} title="Undo the last change to the show (a recorded cue, a patch change); Clear lets go of the programmer">Undo</button>
    </div>
  </section>

  <section class="enc" aria-label="Encoders" data-marks="hide">
    <!-- (a tablist only with tabs in it: empty, it was an ARIA error; the arrows go along, R29-12) -->
    {#if pages.length}
    <div class="tabs" role="tablist" aria-label="Encoder page" use:tablist>
      {#each pages as p (p.id)}<button role="tab" aria-selected={cur?.id === p.id} class:cur={cur?.id === p.id} onclick={() => (page = p.id)}>{p.label}</button>{/each}
    </div>
    {:else}
    <div class="tabs"><span class="faint">Select lights (a strip's button, or type 1 thru 4) and their encoders show up here.</span></div>
    {/if}
    {#if cur}
      <div class="knobs">
        {#each cur.enc as e (e.k)}
          {#if e.k === 'warm'}<Knob label={e.label} value={0.5} fmt={fmtOf(e.k)} onturn={(d) => app.warmer(d)} />
          {:else}<Knob label={e.label} value={valueOf(e.k)} fmt={fmtOf(e.k)} typeMax={e.k === 'hue' ? 360 : 100} onturn={(d) => app.nudge(e.k as NumAttr | 'hue' | 'sat', d)} onset={(v) => setAbs(e.k, v)} />{/if}
        {/each}
        <!-- (these click from slot to slot, showing its name) -->
        {#each slotEncs as e (e.k)}
          {@const s = slotInfo(e.k)}
          {#if s}<Knob label={e.label} detents value={s.slots.length > 1 ? s.at / (s.slots.length - 1) : 0} fmt={() => s.slots[s.at]?.label ?? ''} onturn={(d) => stepSlot(e.k, d)} />{/if}
        {/each}
      </div>
      {#if cur && KIND[cur.id]}
        <div class="pals" aria-label="Palettes">
          {#each palettes as p (p.id)}
            <button class:on={app.usesPreset(p.id)} aria-pressed={app.usesPreset(p.id)} onclick={() => app.applyPreset(p.id)} title="{p.name}: on the selection">{#if swatchOf(p)}<span class="dot" style="background:{swatchOf(p)}"></span>{/if}{p.name}</button>
          {/each}
          <!-- (record a palette from what the selection shows now, as a desk's Record Preset) -->
          <button class="ghost" onclick={() => recordPalette(KIND[cur.id])} disabled={!app.selected.length} title="A new {cur.label.toLowerCase()} palette from what the selected lights show now">+ Palette</button>
        </div>
      {/if}
    {/if}
  </section>

  <section class="gm" aria-label="Grand master">
    {@render midiBtn('grand', 'the grand master')}
    <Fader label="Grand master" value={app.grandMaster} height={260} onset={(v) => (app.grandMaster = v)} />
    <span class="faint">Master {Math.round(app.grandMaster * 100)}%</span>
    <!-- The desk's main GO and Blackout, by the master, always in sight (R48-2): the cue lists' own GOs
         are under the faders, below the fold of an iPad on its side. On a narrow screen a bar along
         the bottom. -->
    <div class="keys">
      {#if app.liveList}{@const gl = app.liveList}<button class="go" onclick={(e) => app.go(gl.id, 'go', e.timeStamp)} disabled={!gl.cues.length} title="Next cue in {gl.name} (Space)">GO <span class="gon">{gl.name}</span></button>{/if}
      <button class="bo" class:on={app.blackout} aria-pressed={app.blackout} onclick={(e) => app.pressBlackout(e.timeStamp)}>Blackout</button>
    </div>
  </section>

  <section class="faders" aria-label={mode === 'lights' ? 'Light faders' : 'Group faders'} data-marks="hide">
    <div class="bar">
      <div class="seg" role="radiogroup" use:radios aria-label="Faders for">
        <button role="radio" aria-checked={mode === 'lights'} class:on={mode === 'lights'} onclick={() => { mode = 'lights'; bank = 0; }}>Lights</button>
        <button role="radio" aria-checked={mode === 'groups'} class:on={mode === 'groups'} onclick={() => { mode = 'groups'; bank = 0; }}>Groups</button>
      </div>
      <div class="seg">
        <button class:on={addMode} aria-pressed={addMode} onclick={() => (ui.addSel = !ui.addSel)} title="A tap on a strip's name adds it to the selection or takes it out (Shift-click does the same)">+ Add to selection</button>
        {#if midiSupported()}<button class:on={midiMode} aria-pressed={midiMode} onclick={midiOnOff} title="Put faders on a MIDI controller: then a fader's MIDI button, then move a fader or knob on the controller">MIDI</button>{/if}
      </div>
      {#if banks > 1}<span class="faint">{bank * PER + 1}–{Math.min(strips.length, bank * PER + PER)} of {strips.length}</span>
        <button onclick={() => (bank = Math.max(0, bank - 1))} disabled={bank === 0} aria-label="Previous faders">◀</button>
        <button onclick={() => (bank = Math.min(banks - 1, bank + 1))} disabled={bank >= banks - 1} aria-label="Next faders">▶</button>{/if}
    </div>
    <div class="strips">
      {#each shown as s (s.key)}
        <div class="strip" class:sel={isSel(s.ids)} data-strip={s.name}>
          <span class="num">{s.num}</span>
          {@render midiBtn(`${mode === 'groups' ? 'group' : 'light'}:${s.key}`, s.name)}
          {#if mode === 'groups'}
            <!-- a group's fader is its master: it scales what the cues give its lights (it doesn't set them) -->
            <Fader label="{s.name} master" value={app.groupMasters[s.key] ?? 1} onset={(v) => (app.groupMasters = { ...app.groupMasters, [s.key]: v })} />
          {:else}
            <Fader label="{s.name} level" value={levelOf(s.ids)} onset={(v) => app.setLevelOf(s.ids, v)} />
          {/if}
          <span class="pct">{Math.round((mode === 'groups' ? app.groupMasters[s.key] ?? 1 : levelOf(s.ids)) * 100)}</span>
          <!-- (a group: as the groups panel selects it, a group of cells picks its cells) -->
          <button class="selb" aria-pressed={isSel(s.ids)} onclick={(e) => (mode === 'groups' && !(e.shiftKey || e.ctrlKey || e.metaKey || addMode) ? app.selectGroup(s.key) : pick(s.ids, e))} title="{s.name}: select (Shift: add or take out)"><span class="nm">{s.name}</span></button>
          <button class="flash" data-own-space use:holdBtn={(down) => app.flashLights(s.key, s.ids, down, mode === 'groups' ? app.show.groups.find((g) => g.id === s.key) : undefined)} aria-label="Flash {s.name}">Flash</button>
        </div>
      {/each}
      {#if !shown.length}<p class="faint">{mode === 'lights' ? 'No lights patched yet (Program, Fixtures, Add).' : 'No groups yet.'}</p>{/if}
    </div>
  </section>

  <section class="playbacks" aria-label="Cue lists" data-marks="hide">
    <div class="bar"><b>Cue lists</b>
      {#if pbanks > 1}<button onclick={() => (pbank = Math.max(0, pbank - 1))} disabled={pbank === 0} aria-label="Previous playbacks">◀</button>
        <button onclick={() => (pbank = Math.min(pbanks - 1, pbank + 1))} disabled={pbank >= pbanks - 1} aria-label="Next playbacks">▶</button>{/if}
    </div>
    <div class="strips">
      {#each pshown as l, i (l.id)}
        {@const s = st(l.id)}
        {@const risk = riskOf(l)}
        {@const nextCue = (s?.loaded ? l.cues.find((c) => c.id === s.loaded) : undefined) ?? (s?.running ? l.cues[s.index + 1] ?? (l.end === 'loop' ? l.cues[0] : undefined) : l.cues[0])}
        <div class="strip pb" class:on={s?.running && !s?.releasing} data-list={l.name} style="--c:{l.color ?? 'var(--green)'}">
          <span class="num">{pbank * PPER + i + 1}</span>
          {@render midiBtn(`list:${l.id}`, l.name)}
          <!-- (a short mark on a strip this narrow, the whole of it in its title) -->
          {#if l.cues.some((c) => c.pyro?.length)}<span class="chip risk hazard pyro" class:armed={app.sfxArmed} aria-label="Fires pyro{app.sfxArmed ? ', armed' : ', safe'}" title={MARK_TITLE.pyro}>pyro</span>
          {:else if risk !== 'light'}<span class="chip risk {risk}" class:armed={app.sfxArmed && (risk === 'hazard' || risk === 'once')} aria-label="{RISK_LABEL[risk]}{risk === 'hazard' || risk === 'once' ? (app.sfxArmed ? ', armed' : ', safe') : ''}" title="{RISK_LABEL[risk]}{risk === 'hazard' || risk === 'once' ? (app.sfxArmed ? ': armed' : ': safe, not armed') : ''}">{RISK_SHORT[risk]}</span>{/if}
          <Fader label="{l.name} fader" height={vh <= 820 ? 76 : 130} dblFull={false} value={s?.running ? s.master : 0} onset={(v) => (v > 0.03 && !s?.running ? playing(l, () => app.playbackFader(l.id, v)) : app.playbackFader(l.id, v))} />
          <!-- (its cues, numbered: one tapped goes there, as the cue list window on a desk) -->
          <button class="name ghost" onclick={(e) => cuesOf(l, e)} title="{l.name}: its cues (pick one to go to it)" aria-label="Cues of {l.name}">{l.name}</button>
          <span class="cue faint" title="On stage">{s?.running ? (l.cues[s.at]?.name ?? '') : ''}</span>
          <!-- (what GO plays next, to see on a touch screen too) -->
          <span class="cue next faint" title="Next on GO">{nextCue ? `▸ ${nextCue.name}` : ''}</span>
          <button class="go" onclick={(e) => playing(l, () => app.go(l.id, 'go', e.timeStamp))} aria-label="GO {l.name}" title={nextCue ? `GO: ${nextCue.name}` : 'GO'}>GO</button>
          <button class="flash" data-own-space use:holdBtn={(down) => (down ? playing(l, () => app.flashList(l.id, true)) : app.flashList(l.id, false))} aria-label="Flash {l.name}">Flash</button>
          <span class="two">
            <button onclick={() => app.back(l.id)} disabled={!s?.running || s.index < 1} aria-label="Back {l.name}" title="Back: the cue before">◀</button>
            <button onclick={() => app.release(l.id)} disabled={!s?.running} aria-label="Release {l.name}" title="Release: let go of this list">■</button>
          </span>
        </div>
      {/each}
      {#if !pshown.length}<p class="faint">No cues yet: select lights (1 thru 4), set them (@ 50), then Record.</p>{/if}
    </div>
    <!-- the cue sheet, as a desk's cue list window: the list GO plays (or the one picked), its cues
         with number, name, fade, delay and what comes after; a row's Go goes there, the rest edit in place -->
    {#if sheetList}
      {@const sl = sheetList}
      {@const ss = st(sl.id)}
      <div class="sheet" aria-label="Cue sheet">
        <div class="bar"><b>Cue sheet</b>
          <select value={sl.id} onchange={(e) => (sheetId = (e.target as HTMLSelectElement).value)} aria-label="Cue sheet list">
            {#each lists as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
          </select>
          <span class="faint">{isPlay(sl) ? 'tracking' : 'cue only'}</span>
          <button class="ghost sm" onclick={() => { ui.trackList = sl.id; ui.modal = 'trackSheet'; }} title="For the selected lights: their level at every cue, where it's set and where it only tracks through">Track sheet</button>
        </div>
        <div class="sheetscroll"><table>
          <thead><tr><th>Cue</th><th>Name</th><th title="Up: how long the lights going up take">Fade</th><th title="Down: how long the lights going down take (the same as the fade unless the cue has its own, time 2/6)">Down</th><th title="Delay: how long after GO the fade starts">Delay</th><th>Then</th><th><span class="sr-only">Go to it</span></th></tr></thead>
          <tbody>
            {#each sl.cues as q, k (q.id)}
              <tr class:live={ss?.running && !ss.releasing && ss.at === k} data-cue={cueNumber(sl, k)}>
                <td class="n">{cueNumber(sl, k)}</td>
                <td><input class="nm" value={q.name} aria-label="Name of cue {cueNumber(sl, k)}" onchange={(e) => { const v = (e.target as HTMLInputElement).value.trim(); if (v && v !== q.name) { app.checkpoint(); q.name = v.slice(0, 60); app.markDirty(0); } }} /></td>
                <td><input type="number" min="0" max="3600" step="0.1" value={q.fade} aria-label="Fade of cue {cueNumber(sl, k)}" onchange={(e) => setTime(q, 'fade', e)} /></td>
                <td><input type="number" min="0" max="3600" step="0.1" value={q.fadeOut ?? q.fade} class:same={q.fadeOut === undefined} aria-label="Down time of cue {cueNumber(sl, k)}" title={q.fadeOut === undefined ? 'The same as the fade' : 'Its own down time'} onchange={(e) => setTime(q, 'fadeOut', e)} /></td>
                <td><input type="number" min="0" max="3600" step="0.1" value={q.delay ?? 0} aria-label="Delay of cue {cueNumber(sl, k)}" onchange={(e) => setTime(q, 'delay', e)} /></td>
                <td class="faint">{thenOf(q.advance)}</td>
                <td><button class="ghost sm" onclick={() => playing(sl, () => app.jump(sl.id, k))} aria-label="Go to cue {cueNumber(sl, k)}">Go</button></td>
              </tr>
            {/each}
          </tbody>
        </table></div>
      </div>
    {/if}
  </section>
</div>

<style>
  .console { flex: 1; min-height: 0; overflow: auto; display: grid; gap: .6rem; padding: .6rem;
    grid-template-columns: minmax(260px, 340px) 1fr auto; grid-template-areas: 'cmd enc gm' 'cmd faders gm' 'pb pb gm'; align-content: start; }
  @media (max-width: 900px) { .console { grid-template-columns: 1fr; grid-template-areas: 'cmd' 'enc' 'faders' 'pb' 'gm'; } }
  /* the stage on the right of the encoders and faders; on a narrow screen under the command line */
  .console.with-stage { grid-template-columns: minmax(260px, 340px) minmax(0, 1fr) minmax(320px, 38%) auto; grid-template-areas: 'cmd enc stage gm' 'cmd faders stage gm' 'pb pb pb gm'; }
  @media (max-width: 1100px) { .console.with-stage { grid-template-columns: minmax(240px, 320px) 1fr auto; grid-template-areas: 'cmd stage gm' 'enc enc gm' 'faders faders gm' 'pb pb gm'; } }
  @media (max-width: 900px) { .console.with-stage { grid-template-columns: 1fr; grid-template-areas: 'cmd' 'stage' 'enc' 'faders' 'pb' 'gm'; } }
  .stage { grid-area: stage; padding: 0; overflow: hidden; display: flex; height: min(58vh, 520px); min-height: 280px; }
  .stage :global(.stage-wrap) { flex: 1; min-width: 0; border: 0; }
  /* (an outline in the accent, the background faint: the global button.on fills it orange, and
     orange text on orange is invisible) */
  .stagebtn.on { border-color: var(--accent); color: var(--accent); background: #ffaa1c2a; }
  section { background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); padding: .5rem; min-width: 0; }
  .cmd { grid-area: cmd; display: flex; flex-direction: column; gap: .4rem; }
  .line { display: flex; gap: .3rem; }
  .line input { flex: 1; min-width: 0; font-family: ui-monospace, monospace; font-size: .95rem; }
  .said { margin: 0; font-size: .82rem; color: var(--muted); min-height: 1.1em; }
  .said.bad { color: var(--pink); }
  .pad { display: grid; grid-template-columns: repeat(4, 1fr); gap: .25rem; }
  .pad button { min-height: 40px; font-size: .95rem; }
  .pad .wide { grid-column: span 2; }
  .acts { display: flex; flex-wrap: wrap; gap: .25rem; }
  .acts button { flex: 1 0 30%; min-height: 36px; }
  .acts .on, .seg .on { border-color: var(--accent); color: var(--accent); background: #ffaa1c2a; }
  .rec { background: #f33abc1a; border-color: #f33abc77; color: var(--pink-ink, #ff7fd6); font-weight: 650; }
  .enc { grid-area: enc; display: flex; flex-direction: column; gap: .4rem; }
  .tabs { display: flex; gap: .25rem; flex-wrap: wrap; }
  .tabs .cur { border-color: var(--accent); color: var(--accent); }
  .knobs { display: flex; gap: .8rem; flex-wrap: wrap; padding: .3rem 0; }
  .pals { display: flex; gap: .25rem; flex-wrap: wrap; }
  .pals button { display: inline-flex; align-items: center; gap: .3rem; min-height: 34px; font-size: .8rem; }
  .pals button.on { border-color: var(--accent); color: var(--accent); background: #ffaa1c2a; }
  .pals .dot { width: .8rem; height: .8rem; border-radius: 50%; border: 1px solid #0006; }
  .gm { grid-area: gm; display: flex; flex-direction: column; align-items: center; gap: .4rem; position: sticky; top: 0; align-self: start; }
  .keys { display: flex; flex-direction: column; gap: .4rem; align-self: stretch; }
  .keys .go { background: var(--green); color: var(--on-green); border-color: var(--green); font-weight: 800; min-height: 48px; flex-direction: column; gap: 0; touch-action: manipulation; }
  .keys .gon { font-size: .72rem; font-weight: 600; max-width: 8rem; overflow: hidden; text-overflow: ellipsis; }
  .keys .bo { touch-action: manipulation; }
  @media (max-width: 900px) {
    .gm { position: static; }
    .keys { position: fixed; left: 0; right: 0; bottom: 0; z-index: 30; flex-direction: row; padding: .4rem max(.6rem, var(--sar)) max(.4rem, var(--sab)) max(.6rem, var(--sal)); background: var(--bg2); border-top: 1px solid var(--line); }
    .keys > * { flex: 1; }
    .console { padding-bottom: 4.5rem; }
  }
  .bo { min-height: 40px; }
  .bo.on { background: #f33abc33; border-color: var(--pink); }
  .faders { grid-area: faders; }
  .playbacks { grid-area: pb; }
  .bar { display: flex; gap: .4rem; align-items: center; margin-bottom: .35rem; flex-wrap: wrap; }
  .seg { display: inline-flex; gap: .2rem; }
  .strips { display: flex; gap: .35rem; overflow-x: auto; padding-bottom: .3rem; }
  .strip { display: flex; flex-direction: column; align-items: center; gap: .2rem; min-width: 64px; max-width: 80px; padding: .3rem .2rem; border-radius: var(--radius-s); border: 1px solid var(--line); }
  .strip.sel { border-color: var(--orange); background: #ffaa1c10; }
  .strip.pb.on { border-color: var(--c); box-shadow: inset 0 3px 0 var(--c); }
  .num { font-size: .72rem; color: var(--muted); }
  .pct { font-size: .74rem; font-variant-numeric: tabular-nums; }
  .flash { touch-action: none; }
  @media (pointer: coarse) { .strip button, .pad button, .acts button { min-height: 44px; } }
  .selb, .flash, .go, .strip button { width: 100%; font-size: .74rem; padding: .25rem .1rem; min-height: 32px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .strip.sel .selb { border-color: var(--orange); color: var(--orange); }
  /* (a long name cut at its end with an ellipsis: centred in the button it was clipped at both ends, "erfer Bühn") */
  .selb .nm { display: block; min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .go { font-weight: 700; }
  .name { font-size: .76rem; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  button.name { padding: 0 .2rem; min-height: 0; border: 0; color: var(--text); text-decoration: underline dotted; text-underline-offset: 3px; }
  .cue { font-size: .68rem; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-height: 1em; }
  .two { display: flex; gap: .45rem; width: 100%; }
  /* (as in the fixture list: what the machines on it are, armed in red) */
  .risk { font-size: .7rem; white-space: nowrap; padding-inline: .35rem; }
  .risk.atmosphere { color: var(--mist-ink, #9fb4c8); }
  .risk.once { color: var(--warm-ink, #e8c44a); border-color: #e8c44a55; }
  .risk.hazard { color: var(--hot-ink, #ff8a5c); border-color: #ff7a1c88; font-weight: 650; }
  /* armed: hazard stripes, not only a colour (filled and outlined in two reds read alike red-green blind) */
  .risk.armed { color: #fff; background: repeating-linear-gradient(135deg, #7a1d0c 0 4px, #b4400f 4px 8px); border-color: #ff7a1c; }
  .cue.next { font-size: .68rem; } .two button { flex: 1 1 0; min-width: 0; padding-inline: .2rem; }
  .midi { font-size: .66rem; padding: .05rem .2rem; min-height: 0 !important; width: 100%; }
  .midi.bound { color: var(--green); border-color: var(--green); }
  .midi.on { color: var(--orange); border-color: var(--orange); background: #ffaa1c2a; }
  /* the cue sheet: under the playbacks, its rows compact, the cue on stage marked */
  .sheet { margin-top: .5rem; border-top: 1px solid var(--line); padding-top: .4rem; }
  .sheet .bar { display: flex; gap: .5rem; align-items: center; margin-bottom: .3rem; }
  .sheetscroll { max-height: 260px; overflow: auto; }
  .sheet table { width: 100%; border-collapse: collapse; font-size: .82rem; }
  .sheet th { text-align: left; color: var(--muted); font-weight: 500; position: sticky; top: 0; background: var(--panel); }
  .sheet td { padding: .1rem .3rem; border-top: 1px solid var(--line); }
  .sheet td.n { font-variant-numeric: tabular-nums; width: 3.5em; }
  .sheet input[type=number] { width: 4.5em; }
  .sheet input.same { color: var(--muted); }
  .sheet input.nm { width: 100%; min-width: 8em; }
  .sheet tr.live td { background: #45d85c22; }
  .sheet tr.live td.n { color: var(--green); font-weight: 650; }
  /* (High Contrast: the cue on stage in the cue sheet framed and marked, palettes keep their colour dot, R29-2) */
  @media (forced-colors: active) {
    tr.live { outline: 3px solid Highlight; outline-offset: -3px; }
    tr.live .n::before { content: '▶ '; }
    .pals .dot { forced-color-adjust: none; border: 1px solid CanvasText; }
  }
</style>
