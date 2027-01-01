<script lang="ts">
  import { pointer, say } from './pointer.svelte';
  import { isLooks, isPlay } from '../model/library';
  import { cueMarkOf } from './risk';
  import { colourMix } from '../model/colourName';
  import { listMarksAt } from './marks';
  import { DEFAULT_MARK_DELAY } from '../engine/markMoves';
  import { revealIn } from './reveal';
  import { cueNumber, fmtNum, numbered, outOfOrder } from '../model/cuenum';
  // Cue lists as decks of cards. Every card shows a picture of the look at that cue, its timing and
  // what happens next. Select like files, drag to reorder, copy / cut / paste / duplicate, right-click
  // for everything else; the selected cue's details sit on the right.
  import Icon from './Icon.svelte';
  import NumField from './NumField.svelte';
  import Help from './Help.svelte';
  import CueInspector from './CueInspector.svelte';
  import { editUnseen, newUnseen } from './unseen';
  import { app } from '../app.svelte';
  import { dialogOpen, spaceIsGo, spaceTypes, ui, listKeys, menuKey, asPercent, tablist, roving } from './ui.svelte';
  import { partials } from './partialLooks';
  import { othersDark, saidPasted, saidRecorded, saidTracked, sayEdit } from './recorded';
  import { layoutKey, lookSvg } from './thumb';
  import { holdRelease } from './holdRelease';
  import CueCard from './CueCard.svelte';
  import type { CardHands } from './cueWords';
  import { CardInfo } from './cardInfo.svelte';
  import type { Cue, CueList } from '../model/types';
  import { whileShown } from './shown.svelte';
  import { untrack } from 'svelte';

  const list = $derived(app.list);
  // Only some cues (R57-F1, a swap's Show them): the cards of those, a bar that says what they are
  // with Show all. The deck opens on a list that has some of them, once per filter; another list can
  // still be picked (it says none of them is there).
  const filt = $derived(ui.cueFilter && ui.cueFilter.show === app.showId ? new Set(ui.cueFilter.ids) : null);
  const filtIn = $derived(filt ? app.show.cueLists.map((l) => ({ name: l.name, id: l.id, n: l.cues.filter((c) => filt.has(c.id)).length })).filter((x) => x.n) : []);
  const shownHere = (c: Cue) => !filt || filt.has(c.id);
  let filtFor: unknown = null;
  $effect(() => {
    const f = ui.cueFilter;
    if (!f || f === filtFor || !filt) return;
    filtFor = f;
    untrack(() => { if (filtIn.length && !filtIn.some((x) => x.id === app.currentList)) app.currentList = filtIn[0].id; app.cueSel = []; });
  });
  // what plays (held while the view is hidden; it's read again the moment it's shown)
  const status = whileShown(() => app.status);
  const st = $derived(list ? status()[list.id] : undefined);
  // move in black: what each cue moves in the dark (the cards' M chip), and on the cue on stage the
  // lights it leaves alone because another list lit them at the GO
  const blackMoves = $derived(list ? listMarksAt(app.show, list, app.showRev) : []);
  const blackHeld = $derived(list && st?.running ? (st.cue, app.engine.markHeld(list.id)) : {});
  // the cue on stage stays in view as the show goes on (a long list in a short panel)
  const liveId = $derived(st?.running ? st.cue : '');
  $effect(() => {
    if (!liveId || !cardsEl || !app.followSel) return;
    revealIn(cardsEl, cardsEl.querySelector(`[data-id="${CSS.escape(liveId)}"]`) as HTMLElement | null);   // the cards only, not the page
  });
  const thumbs = $derived.by(() => {
    if (!list) return [];
    // From the plain copy of the show (refreshed after each burst of edits), not the live one:
    // dragging a light on the stage mustn't redraw every card on every mouse move.
    const looks = app.cueLooksOf.get(list.id) ?? [];
    const fixtures = app.plain?.fixtures ?? [];
    const own = isLooks(list);                // a look's card: what it names, the rest as outlines
    const at = layoutKey(fixtures, app.kinds);
    return looks.map((l) => lookSvg(fixtures, at, l, app.kinds, 160, 90, own, (id) => app.placesOf(id), (id) => app.caps(id).cells));
  });
  // each cue's colours in words, from the same looks the pictures are drawn from (lit lights only):
  // the card's name and its picture's alt say them (R29-3)
  const colours = $derived.by(() => (list ? app.cueLooksOf.get(list.id) ?? [] : []).map((l) => colourMix(Object.values(l).filter((r) => (r.intensity ?? 1) > 0.02).map((r) => r.color))));
  // how many lights each cue sets, from the plain copy (R46-4: counted through the live show's
  // proxies, every card's text read all of its cue's lights, 75 cards of 173 lights again after each
  // Record; a cue the copy hasn't got yet is counted once, untracked)
  const lightsIn = $derived(new Map((app.plain?.cueLists.find((l) => l.id === list?.id)?.cues ?? []).map((c) => [c.id, Object.keys(c.values).length])));
  const lightsOf = (c: Cue) => lightsIn.get(c.id) ?? untrack(() => Object.keys(c.values).length);
  // (R51-5) what each card shows, worked out once for the whole deck as plain values: a card
  // (CueCard.svelte) is redrawn only when one of its own changes, not on every edit or frame
  const curAt = $derived(st?.running ? st.at : -1);
  const nextAt = $derived(!list ? -1 : st?.loaded ? list.cues.findIndex((c) => c.id === st.loaded) : st?.running ? st.index + 1 : -1);
  const picked = $derived(new Set(app.cueSel));
  const risks = $derived(list ? list.cues.map((c) => cueMarkOf(app.show, c, app.showRev) as string) : []);
  const NONE: string[] = [];
  // each card's values as signals of its own (ui/cardInfo.svelte.ts), set here only where they changed
  const infos = new Map<string, CardInfo>();
  const infoOf = (id: string) => { let x = infos.get(id); if (!x) infos.set(id, (x = new CardInfo())); return x; };
  $effect.pre(() => {
    if (!list) return;
    const th = thumbs, co = colours, rk = risks, bm = blackMoves, ca = curAt, na = nextAt, pk = picked, seen = new Set<string>();
    list.cues.forEach((c, i) => {
      const x = infoOf(c.id);
      seen.add(c.id);
      x.num = cueNumber(list, i); x.cur = ca === i; x.next = na === i; x.sel = pk.has(c.id); x.n = lightsOf(c);
      x.risk = rk[i] ?? ''; x.thumb = th[i] ?? ''; x.colour = co[i] ?? ''; x.setMark(bm[i]);
    });
    untrack(() => { if (infos.size > seen.size + 200) for (const id of [...infos.keys()]) if (!seen.has(id)) infos.delete(id); });
  });
  const heldNow = $derived.by(() => { const m = curAt >= 0 ? blackMoves[curAt] : undefined; return m ? Object.entries(blackHeld).filter(([id]) => m.lights.includes(id)).map(([, by]) => by as string) : NONE; });
  // (what a card does when it's clicked, dragged, renamed: one object for all of them)
  const h: CardHands = {
    click: (e, id) => click(e, id), menu: (e, id, i) => menu(e, id, i), jump: (i) => { if (list) app.jump(list.id, i); },
    dragStart: (e, id) => dragStart(e, id), dragOver: (e, i) => dragOver(e, i), drop: (e) => drop(e), dragEnd: () => { drag = null; dropAt = null; },
    dragLeave: (id) => { if (fxDrop === id) fxDrop = null; }, rename: (id) => { renaming = id; },
    named: (id, name) => { const c = list?.cues.find((x) => x.id === id); if (c && c.name !== name) { c.name = name; app.markDirty(0); } }, refocus: () => cardsEl?.focus({ preventScroll: true }),
  };
  const rel = holdRelease(() => !!list && isPlay(list), () => app.release());
  let settings = $state(false);
  let renaming = $state<string | null>(null);
  // (from what Record says: Name it. Left in ui as a request: the toast's button outlives the deck it
  // was said in, a phone may show another tab by then; the deck takes it when it's there, once)
  $effect(() => { const id = ui.renameCue; if (id) { ui.renameCue = null; renaming = id; } });
  // what looks are called most: typed or picked, the ones this list has already left out
  const NAMES = ['Intro', 'Verse', 'Chorus', 'Bridge', 'Solo', 'Break', 'Drop', 'Build', 'Outro', 'Ballad', 'Walk-in', 'Between songs', 'Talking', 'Applause', 'Finale', 'Encore'];
  const nameIdeas = $derived(renaming ? NAMES.filter((n) => !list?.cues.some((c) => c.id !== renaming && c.name === n)) : []);
  let drag = $state<string[] | null>(null);
  let dropAt = $state<{ index: number; after: boolean } | null>(null);


  function record() {
    saidRecorded(app.record());
  }
  // The selection follows playback (the app moves it on GO, Back, a jump), unless you picked a
  // card yourself. Update goes into the selected card (the last one picked of several): after a
  // GO that's the cue on stage; pick another and it goes there, with a warning that the stage
  // shows something else. The live cue by id: while cues are added or removed the index can be a
  // tick behind, the id never is.
  const liveCue = $derived(list && st?.running ? list.cues.find((c) => c.id === st.cue) : undefined);
  // (where it goes is the app's, the U key's too, R30-14; read again when the stage or the pick moves)
  const updateTarget = $derived.by(() => { void liveCue; void app.cueSel; void app.unseen; return list ? app.updateTarget()?.cue : undefined; });
  const updateElsewhere = $derived(!app.unseen && !!updateTarget && !!liveCue && updateTarget.id !== liveCue.id);
  // (its number with its name: copies share names, R55-10)
  const updateNum = $derived.by(() => { const l = app.updateTarget()?.list, c = updateTarget; if (!l || !c) return ''; const i = l.cues.findIndex((x) => x.id === c.id); return i >= 0 ? cueNumber(l, i) : ''; });
  function update(on?: Cue) { sayEdit(app.update(on && list ? { list: list.id, cue: on.id } : undefined)); }
  // A part cue: the selected lights of the cue with a fade and delay of their own (R30-7)
  async function part(c: Cue) {
    const two = (v: string) => v.trim().split(/[\s,;]+/).map(Number);
    const ok = (v: string) => { const n = two(v); return n.length >= 1 && n.length <= 2 && n.every((x) => Number.isFinite(x) && x >= 0) ? '' : 'Type the fade, and the delay if you want one, in seconds: 3 1'; };
    const v = await ui.ask(`Make a part cue of "${c.name}"`, `${c.fade} 0`, { label: 'Fade, then delay (seconds)', ok: 'Make it', body: `The selected lights move into a new cue right after it that starts with it, with this fade and delay. One GO runs both.`, check: ok });
    if (v === null || ok(v)) return;
    const [fade, delay = 0] = two(v);
    sayEdit(app.makePart(list!.id, c.id, fade, delay));
  }
  const copy = async () => { const n = await app.copyCues(); if (n) ui.toast(`Copied ${n} cue${n > 1 ? 's' : ''}`); };
  const cut = async () => { const n = await app.cutCues(); if (n && !saidTracked(`Cut ${n} cue${n > 1 ? 's' : ''}`)) ui.toast(`Cut ${n} cue${n > 1 ? 's' : ''}`); };
  const paste = async () => { const n = await app.pasteCues(); if (n) saidPasted(n); else ui.toast('Nothing to paste'); };
  // (in a play the moved cues can look different where they go: said, R22-5)
  // (a moved cue keeps its number, R22-2: when that leaves the list reading 1, 3, 2 it's said, with
  // one tap to give the moved ones numbers that fit; the bar over the cards offers it too, R29-8)
  const move = (ids: string[], to: number) => {
    const l = list, k = ids.length, what = `Moved ${k} cue${k > 1 ? 's' : ''}`;
    app.moveCues(ids, to);
    if (saidTracked(what) || !l || !outOfOrder(l)) return;
    const first = l.cues.findIndex((c) => ids.includes(c.id));
    ui.toast(`${what}. ${k > 1 ? 'They keep their numbers' : `It keeps its number ${cueNumber(l, first)}`}, so the list reads ${shownOrder(l, first)}`, 10000, { label: k > 1 ? 'Number them to fit' : 'Number it to fit', run: () => fit(l.id) });
  };
  // the numbers round a place in the list as they read now ("1, 3, 2, 4")
  function shownOrder(l: CueList, at: number) {
    const a = Math.max(0, at - 1), b = Math.min(l.cues.length, at + 3);
    return `${a > 0 ? '…, ' : ''}${Array.from({ length: b - a }, (_, k) => cueNumber(l, a + k)).join(', ')}${b < l.cues.length ? ', …' : ''}`;
  }
  function fit(id: string) {
    const ch = app.fitCueNumbers(id);
    if (!ch.length) { ui.toast('The numbers are in order already', 2500); return; }
    app.toastUndo(ch.length === 1 ? `Cue ${fmtNum(ch[0].from)} is cue ${fmtNum(ch[0].to)} now, the others kept theirs` : `${ch.length} cues have numbers that fit now (${ch.slice(0, 3).map((c) => `${fmtNum(c.from)} to ${fmtNum(c.to)}`).join(', ')}${ch.length > 3 ? ', …' : ''}), the others kept theirs`);
  }
  const renumberAll = (id: string) => { app.renumberCues(id); app.toastUndo('Renumbered the cues 1, 2, 3…'); };
  const dup = async () => { await app.duplicateCues(); };
  const del = async () => { const n = app.cueSel.length; if (!n) return; const q = app.deleteAsk(); if (q && !(await ui.confirm(q.title, q.body, 'Delete'))) return; { const also = app.deleteCues(); if (!also && saidTracked(`Deleted ${n} cue${n > 1 ? 's' : ''}`)) return; ui.toast(`Deleted ${n} cue${n > 1 ? 's' : ''}${also ? ` and what played ${n > 1 ? 'them' : 'it'}: ${also}` : ''} (Ctrl+Z brings ${n > 1 ? 'them' : 'it'} back)`, also ? 6000 : undefined); } };

  function click(e: MouseEvent, id: string) {
    app.selectCue(id, e.shiftKey ? 'range' : e.ctrlKey || e.metaKey ? 'toggle' : 'only');
    // the list keeps the keyboard focus (arrows move the selection), not the card that was clicked
    if (!(e.target as HTMLElement).closest('input')) cardsEl?.focus({ preventScroll: true });
  }
  function menu(e: MouseEvent, id: string, i: number) {
    if (!app.cueSel.includes(id)) app.selectCue(id, 'only');
    const others = app.show.cueLists.filter((l) => l.id !== list?.id);
    const out = list ? new Set(app.cueSel.flatMap((c) => partials(app, list!.id).get(c)?.left ?? [])).size : 0;
    ui.openMenu(e, [
      { label: 'Go to this cue', icon: 'play', keys: 'Enter', run: () => app.jump(list!.id, i) },
      { label: 'Edit off stage', icon: 'edit', run: () => editUnseen(list!.id, id) },
      { label: 'Update with my changes', icon: 'update', run: () => update(list!.cues[i]) },
      { label: 'Rename', icon: 'edit', keys: 'F2', run: () => (renaming = id) },
      { label: 'Make a part cue…', icon: 'fade', disabled: app.cueSel.length !== 1, run: () => part(list!.cues[i]) },
      { label: app.selected.length ? `Track sheet of the ${app.selected.length === 1 ? 'selected light' : `${app.selected.length} selected lights`}…` : 'Track sheet…', icon: 'sliders', run: () => { ui.trackList = list!.id; ui.modal = 'trackSheet'; } },
      { label: 'Keep in My looks (for other shows)', icon: 'palette', disabled: app.cueSel.length !== 1, run: () => app.keepCueLook(list!.id, id) },
      { sep: true },
      { label: 'Copy', icon: 'copy', keys: 'Ctrl+C', run: copy },
      { label: 'Cut', icon: 'cut', keys: 'Ctrl+X', run: cut },
      { label: 'Paste after', icon: 'paste', keys: 'Ctrl+V', run: paste },
      { label: 'Duplicate', icon: 'duplicate', keys: 'Ctrl+D', run: dup },
      ...(out ? [{ label: out === 1 ? 'The light it leaves as it is: dark' : `The ${out} lights it leaves as they are: dark`, icon: 'moon', run: () => app.toastUndo(`${othersDark(list!, app.cueSel)} more lights are dark in it now`) }] : []),
      { label: 'Move earlier', icon: 'left', keys: 'Alt+←', disabled: i === 0, run: () => move(app.cueSel, Math.max(0, i - 1)) },
      { label: 'Move later', icon: 'right', keys: 'Alt+→', disabled: i === list!.cues.length - 1, run: () => move(app.cueSel, i + 2) },
      ...others.map((l) => ({ label: `Move to "${l.name}"`, icon: 'folder', run: () => app.moveCuesToList(app.cueSel, l.id) })),
      { sep: true },
      { label: 'Delete', icon: 'trash', keys: 'Del', danger: true, run: del },
    ]);
  }
  // (the tab's menu and its double-click: one step to undo)
  async function renameList(l: CueList) {
    const n = await ui.ask('Rename the list', l.name);
    if (!n || n === l.name) return;
    app.checkpoint(); l.name = n; app.markDirty(0);
  }
  function tabMenu(e: MouseEvent, id: string) {
    const l = app.show.cueLists.find((x) => x.id === id)!;
    app.currentList = id;
    ui.openMenu(e, [
      { label: app.status[id]?.running ? 'Release (fade out)' : 'Start', icon: app.status[id]?.running ? 'stop' : 'play', run: () => (app.status[id]?.running ? app.release(id) : app.engine.start(id)) },
      { label: 'Rename…', icon: 'edit', run: () => renameList(l) },
      { label: 'Settings', icon: 'gear', run: () => { settings = true; } },
      { label: l.end === 'loop' ? 'Stop looping' : 'Loop', icon: 'loop', run: () => { l.end = l.end === 'loop' ? 'stop' : 'loop'; app.markDirty(0); } },
      { label: 'Track sheet: where the levels come from…', icon: 'sliders', disabled: !l.cues.length, run: () => { ui.trackList = id; ui.modal = 'trackSheet'; } },
      { label: `Print ${l.name}'s cue sheet`, icon: 'printer', disabled: !l.cues.length, run: () => { if (!app.printCueSheet(id)) ui.toast('The browser blocked the window: allow pop-ups for this page'); } },
      ...(numbered(l) ? [{ label: 'Renumber the cues 1, 2, 3…', icon: 'note', run: () => { app.renumberCues(id); app.toastUndo('Renumbered the cues'); } }] : []),
      { sep: true },
      { label: 'Delete the list', icon: 'trash', danger: true, run: () => { const also = app.removeList(id); app.toastUndo(`Deleted the list "${l.name}"${also ? ` (and what played it: ${also})` : ''}`); } },
    ]);
  }
  let cardsEl = $state<HTMLElement>();
  function arrows(e: KeyboardEvent) {
    if (!list || !list.cues.length) return;
    if (menuKey(e, cardsEl, app.cueSel[app.cueSel.length - 1], (p, id) => menu(p as MouseEvent, id, list!.cues.findIndex((c) => c.id === id)))) return;
    if (e.key === 'F2' && app.cueSel.length) { e.preventDefault(); renaming = app.cueSel[app.cueSel.length - 1]; return; }
    const ids = list.cues.map((c) => c.id), cur = ids.indexOf(app.cueSel[app.cueSel.length - 1]);
    // (with a filter the arrows, Home, End and Ctrl+A go over the cards shown)
    const vis = list.cues.filter(shownHere).map((c) => c.id), vcur = vis.indexOf(app.cueSel[app.cueSel.length - 1]);
    if (e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && app.cueSel.length) {
      e.preventDefault();
      const idx = app.cueSel.map((x) => ids.indexOf(x)), lo = Math.min(...idx), hi = Math.max(...idx);
      if (e.key === 'ArrowLeft' && lo > 0) move(app.cueSel, lo - 1);
      else if (e.key === 'ArrowRight' && hi < ids.length - 1) move(app.cueSel, hi + 2);
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      if (!vis.length) return;
      const n = Math.max(0, Math.min(vis.length - 1, vcur + (e.key === 'ArrowRight' ? 1 : -1)));
      app.selectCue(vis[n], e.shiftKey && !filt ? 'range' : 'only');
    } else if ((e.key === 'Home' || e.key === 'End') && !e.altKey && !e.ctrlKey && !e.metaKey) {
      // (the first or the last card, as a listbox has it; Shift takes the cards on the way, R36-13)
      e.preventDefault();
      if (!vis.length) return;
      app.selectCue(vis[e.key === 'Home' ? 0 : vis.length - 1], e.shiftKey && !filt ? 'range' : 'only');
    } else if (e.key === 'Enter' && cur >= 0) { e.preventDefault(); app.jump(list.id, cur); }
    else listKeys({ copy, cut, paste, duplicate: dup, del, all: () => { app.cueSel = [...vis]; } })(e);
  }
  function dragStart(e: DragEvent, id: string) {
    if (!app.cueSel.includes(id)) app.selectCue(id, 'only');
    drag = [...app.cueSel];
    e.dataTransfer?.setData('text/plain', 'luxdmx-cues');
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }
  // An effect dragged in from the Effects panel goes into the cue it's dropped on.
  let fxDrop = $state<string | null>(null);
  const isEffect = (e: DragEvent) => e.dataTransfer?.types.includes('application/x-luxdmx-effect');
  function dragOver(e: DragEvent, index: number) {
    if (isEffect(e) && list) { e.preventDefault(); fxDrop = list.cues[index]?.id ?? null; return; }
    if (!drag) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    dropAt = { index, after: e.clientX > r.left + r.width / 2 };
  }
  function drop(e: DragEvent) {
    e.preventDefault();
    const fx = e.dataTransfer?.getData('application/x-luxdmx-effect');
    if (fx && fxDrop) {
      const name = app.show.effects.find((x) => x.id === fx)?.name;
      ui.toast(app.addEffectToCue(fx, fxDrop) ? `${name} runs with this cue now` : `${name} is in this cue already`);
      fxDrop = null;
      return;
    }
    if (drag && dropAt) move(drag, dropAt.index + (dropAt.after ? 1 : 0));
    drag = null; dropAt = null;
  }
  let spaceSaid = false;
  function global(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement).tagName;
    if (!list || app.view !== 'program' || dialogOpen()) return;
    if ((tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') && !(e.code === 'Space' && !spaceTypes(e.target))) return;
    if (e.code === 'Space') {
      if (!spaceIsGo(e)) { if (e.repeat) e.preventDefault(); return; }
      e.preventDefault();
      if (tag === 'INPUT' || tag === 'SELECT') (e.target as HTMLElement).blur();
      // (a play on stage: Space goes on with it, whatever list the deck shows; the Looks tab opened to
      // borrow a colour put Warm wash over cue 1 of the play at tech. The deck's own GO plays the deck's)
      const live = app.liveList;
      if (live && live.id !== list.id && isPlay(live) && app.engine.status(live.id).running) {
        app.go(live.id, 'go', e.timeStamp);
        if (!spaceSaid) { spaceSaid = true; ui.toast(`Space: GO on ${live.name} (it's on stage). The GO button here plays ${list.name}.`, 5000); }
        return;
      }
      app.go(undefined, 'go', e.timeStamp);
    }
    // F2 renames the cue just recorded (or picked), wherever the focus is (after R it's on the colour you set)
    else if (e.key === 'F2' && !e.defaultPrevented && app.cueSel.length && !(e.target as HTMLElement).closest?.('.olist, .gp, .pp, [role="listbox"]')) {
      e.preventDefault(); renaming = app.cueSel[app.cueSel.length - 1];
    }
  }
</script>

<svelte:window onkeydown={global} />

<div class="panel deck" data-marks="hide">
  <div class="row tabs">
    <h2>Cues</h2>
    <Help about="cues">
      <p>A <b>cue</b> is a look: how your lights are set at one moment, plus how long it takes to fade in. A <b>cue list</b> plays them in order: press <b>GO</b> (or Space) for the next one, or let them run on their own (a chase).</p>
      <p>Set some lights, press <b>Record</b>: only the lights you changed go into the cue, everything else is left alone. That's what lets several lists run at once, e.g. house lights and a fog timer next to the show.</p>
      <p><b>Update</b> puts your changes into the selected cue (after a GO, that's the one on stage); the button says which, and turns orange when the stage is showing a different cue.</p>
      <p><b>Edit off stage</b> opens the selected cue here only: the lights go on with what they play until you save it. <b>New off stage</b> does the same for a new look: it starts dark, and Save (or Record) puts it in as a new cue without showing it.</p>
      <p>{say('Cards: drag to reorder, Ctrl+C / X / V / D to copy, cut, paste, duplicate, Del to delete, right-click (or the Menu key) for more. Double-click a picture to go to that cue, a name to rename it.')}</p>
    </Help>
    <!-- the lists as tabs: the open one said (aria-selected), "19" said as cues, playing said in words
         and not only by the dot (R29-5); one Tab stop, the arrows go along -->
    <div class="lists" role="tablist" aria-label="Cue lists" use:tablist>
    {#each app.show.cueLists as l (l.id)}
      {@const on = !!status()[l.id]?.running}
      <button class="tab" role="tab" aria-selected={l.id === app.currentList} aria-label="{l.name}, {l.cues.length} cue{l.cues.length === 1 ? '' : 's'}{on ? ', playing' : ''}" class:cur={l.id === app.currentList} onclick={() => { app.currentList = l.id; app.cueSel = []; }} oncontextmenu={(e) => tabMenu(e, l.id)}
              ondblclick={() => renameList(l)} title={say('Double-click to rename, right-click for more')}>
        <span class="dot" class:on style={l.color ? `--c:${l.color}` : ''}></span>{l.name}
        <span class="faint">{l.cues.length}</span>
      </button>
    {/each}
    </div>
    <button class="ghost" onclick={() => app.newList()} title="A separate cue list that can run at the same time (house lights, a fog timer, a chase)"><Icon name="plus" />List</button>
  </div>

  <div class="row bar">
    <button class="record" data-saves onclick={record} title="Store the lights you changed as a new cue{list ? ` in ${list.name}` : ''}"><Icon name="record" />Record{#if app.show.cueLists.length > 1 && list}<span class="tgt">into {list.name}</span>{/if}</button>
    <button class="upd" class:elsewhere={updateElsewhere} onclick={() => update()} disabled={!updateTarget}
            title={!updateTarget ? 'Play or select a cue first' : updateElsewhere ? `Put your changes into cue ${updateNum} "${updateTarget.name}" (selected). The stage shows "${liveCue!.name}"` : `Put your changes into cue ${updateNum} "${updateTarget.name}"`}>
      <Icon name="update" />Update{#if updateTarget}<span class="faint tgt">{updateNum ? `${updateNum} ` : ''}"{updateTarget.name}"</span>{/if}</button>
    <button class="ghost" class:on={!!app.unseen} onclick={() => editUnseen(list!.id, updateTarget!.id)} disabled={!list || !updateTarget || !!app.unseen} aria-label="Edit off stage"
            title={updateTarget ? `Change "${updateTarget.name}" while the stage goes on as it is` : 'Select a cue first'}><Icon name="edit" />Edit off stage</button>
    {#if list && (isPlay(list) || app.recordsChanges(list))}
      <!-- (what Record and Update keep, right where you record: in a play only the changes track through, R22-4) -->
      <label class="recmode" title="What Record and Update keep in {list.name}. Only changes: just what you changed, as desks do, so in a play the cues track (a light recorded at half in cue 5 keeps the colour cue 1 gave it, and a change to cue 1 shows in cue 5 too). Whole looks: each light you touched goes in with everything it shows, so the cue looks the same whatever played before it (and stops what earlier cues set from tracking through)">
        <span class="faint">Keeps</span>
        <select value={app.recordsChanges(list) ? 'changes' : 'looks'} onchange={(e) => app.setRecordChanges(list, (e.target as HTMLSelectElement).value === 'changes')} aria-label="What Record keeps">
          <option value="changes">only changes</option><option value="looks">whole looks</option></select></label>
    {/if}
    <button class="ghost" class:on={!!app.unseen?.fresh} onclick={() => newUnseen(list?.id)} disabled={!!app.unseen} aria-label="New look off stage"
            title="Build a new look from dark while the stage goes on as it is: Save puts it in{list ? ` ${list.name}` : ''} as a new cue, the lights only get it when you fire it"><Icon name="plus" />New off stage</button>
    <span class="sep"></span>
    <div class="toolbar" role="toolbar" aria-label="Copy, cut, paste cues" use:roving>
      <button class="ghost" onclick={copy} disabled={!app.cueSel.length} title="Copy (Ctrl+C)" aria-label="Copy cues"><Icon name="copy" /></button>
      <button class="ghost" onclick={cut} disabled={!app.cueSel.length} title="Cut (Ctrl+X)" aria-label="Cut cues"><Icon name="cut" /></button>
      <button class="ghost" onclick={paste} title="Paste (Ctrl+V)" aria-label="Paste cues"><Icon name="paste" /></button>
      <button class="ghost" onclick={dup} disabled={!app.cueSel.length} title="Duplicate (Ctrl+D)" aria-label="Duplicate cues"><Icon name="duplicate" /></button>
      <button class="ghost danger" onclick={del} disabled={!app.cueSel.length} title="Delete (Del)" aria-label="Delete cues"><Icon name="trash" /></button>
    </div>
    <span class="grow"></span>
    {#if list}
      <label class="lvl" title="This list's level (scales its intensity)"><span class="faint">Level</span>
        <input type="range" min="0" max="1" step="0.01" value={st?.master ?? 1} use:asPercent={st?.master ?? 1} oninput={(e) => app.setMaster(list.id, +(e.target as HTMLInputElement).value)} aria-label="List level" /></label>
      <button onclick={() => app.back()} disabled={!list.cues.length} title="Previous cue" aria-label="Back"><Icon name="back" /></button>
      <button class="go" onclick={(e) => app.go(undefined, 'go', e.timeStamp)} disabled={!list.cues.length} title="Next cue (Space)">GO <Icon name="play" /></button>
      <!-- (a play: held, as on Live; it sat one click from GO and the next GO brought the house lights up, R51-2) -->
      <button onclick={rel.click} onpointerdown={rel.down} onpointerup={rel.up} onpointerleave={rel.leave} disabled={!st?.running} title={isPlay(list) ? 'Hold to fade the play out' : 'Fade this list out'}>Release</button>
      <button class="ghost" class:on={list.end === 'loop'} aria-pressed={list.end === 'loop'} onclick={() => (list.end = list.end === 'loop' ? 'stop' : 'loop')} title="Loop: start over after the last cue" aria-label="Loop"><Icon name="loop" /></button>
      <button class="ghost" class:on={settings} onclick={() => (settings = !settings)} title="List settings" aria-label="List settings"><Icon name="gear" /></button>
    {/if}
  </div>

  {#if list && settings}
    <div class="row settings">
      <label>Name <input bind:value={list.name} aria-label="List name" /></label>
      <label>At the end <select bind:value={list.end} aria-label="At the end">
        <option value="stop">stay on the last cue</option><option value="loop">start over (loop)</option><option value="release">fade out</option></select></label>
      <label>Priority <select value={list.priority ?? 'normal'} onchange={(e) => (list.priority = (e.target as HTMLSelectElement).value as 'low' | 'normal' | 'high')} aria-label="Priority">
        <option value="low">low</option><option value="normal">normal</option><option value="high">high: wins over newer lists</option></select></label>
      <!-- (a German browser took "1." as no number: it wrote 0 back while you typed and "1.5" became 5 s) -->
      <label>Release time <NumField value={list.releaseTime ?? 2} min={0} max={60} step={0.5} required label="Release time" width="4.5em" onset={(v) => { if (v !== undefined) { list.releaseTime = v; app.markDirty(0); } }} /> s</label>
      <label title="The song's tempo: picking this list in Live (or with a set list button) sets the show to it">Tempo
        <input type="number" min="20" max="300" placeholder="keep" value={list.bpm ?? ''} style="width:4.5em" aria-label="List tempo"
          onchange={(e) => { const v = (e.target as HTMLInputElement).valueAsNumber; if (Number.isFinite(v) && v >= 20 && v <= 300) list.bpm = Math.round(v); else delete list.bpm; app.markDirty(0); }} /> BPM</label>
      <label class="ck" title="A play, tracking as on a desk: each cue builds on the one before (a light a cue doesn't touch keeps what it had), Record goes after the cue on stage, and the live page shows the whole list (hold a cue to jump). Off: a list of looks, each sets the lights it names and leaves the others as they are">
        <input type="checkbox" checked={isPlay(list)} onchange={(e) => { list.play = (e.target as HTMLInputElement).checked; if (list.play) { if (!list.cues.length && !list.record) list.record = 'changes'; app.chooseLiveList(list.id); ui.toast(`On Live, GO and Space play "${list.name}" now`, 4000); } app.markDirty(0); }} aria-label="Run as a play" /> Run as a play <span class="faint">(tracking)</span></label>
      {#if isPlay(list)}
        <label class="ck" title="Move in black: a head that's dark in a cue already moves to the position, colour and beam of the next cue where it comes up, so the audience never sees it swing in. Only lights that are out (and a moment after they went out); never a level, a winch or a machine. The cards say which cue moves which lights (M).">
          <input type="checkbox" checked={!!list.markMoves} onchange={(e) => app.setMarkMoves(list, (e.target as HTMLInputElement).checked)} aria-label="Move in black" /> Move in black</label>
        {#if list.markMoves}
          <label title="How long after a light has gone out it starts to move (one that's dark at the GO moves at once)">after <NumField value={list.markDelay ?? DEFAULT_MARK_DELAY} min={0} max={60} step={0.5} required label="Move in black after" width="4em" onset={(v) => { if (v !== undefined) app.setMarkMoves(list, true, v); }} /> s</label>
        {/if}
      {/if}
      <label class="ck" title="When this list starts, the other lists playing fade out in their release time: scenes one after another (the groups of a class, a band's songs) don't shine through each other. Lists started at the same moment stay.">
        <input type="checkbox" checked={!!list.solo} onchange={(e) => { if ((e.target as HTMLInputElement).checked) list.solo = true; else delete list.solo; app.markDirty(0); }} aria-label="When it starts, the other lists let go" /> When it starts, the others let go</label>
      <label>Colour <input type="color" value={list.color ?? '#45d85c'} oninput={(e) => (list.color = (e.target as HTMLInputElement).value)} aria-label="List colour" /></label>
      <button class="ghost danger" onclick={() => { const id = list.id, name = list.name, also = app.removeList(id); app.toastUndo(`Deleted the list "${name}"${also ? ` (and what played it: ${also})` : ''}`); }}><Icon name="trash" />Delete list</button>
    </div>
  {/if}

  {#if list && list.cues.length > 1 && outOfOrder(list)}
    <!-- (a cue moved kept its number: the paper and the screen read 1, 3, 2. Said here until it's fixed or kept, R29-8) -->
    <div class="row orderbar" role="note">
      <Icon name="warn" size={14} /><span>Cue numbers out of order: {list.cues.slice(0, 12).map((_, i) => cueNumber(list, i)).join(', ')}{list.cues.length > 12 ? ', …' : ''}</span>
      <button class="sm" onclick={() => fit(list.id)} title="Only the cues out of place get new numbers (3 moved before 2 becomes 1.5); every other cue keeps its number, so the script stays right">Number to fit</button>
      <button class="sm ghost" onclick={() => renumberAll(list.id)} title="Every cue of this list numbered 1, 2, 3 by its place (the script's numbers change)">Renumber this list</button>
    </div>
  {/if}

  {#if filt}
    <div class="row filterbar" role="status" aria-label="Cue filter">
      <Icon name="search" size={14} /><span>Only the cues with: {ui.cueFilter?.says}{filtIn.length > 1 ? ` (${filtIn.map((x) => `${x.n} in ${x.name}`).join(', ')})` : ''}{!filtIn.length ? ' (none of them is here any more)' : list && !list.cues.some(shownHere) ? ` (none in ${list.name})` : ''}</span>
      <button class="sm" onclick={() => (ui.cueFilter = null)} title="Every cue again">Show all</button>
    </div>
  {/if}

  <div class="body">
    {#if !list || !list.cues.length}
      <div class="empty">
        {#if !app.show.fixtures.length}
          <p class="faint">No cues yet: add lights, set them, then press Record. Each cue shows up here as a card.</p>
        {:else}
          <Icon name="record" size={30} />
          <p><b>No cues yet.</b> Select lights, set them (a colour, a level), then press <b>Record</b>.</p>
          <p class="hint">Each Record makes one card here. GO (or Space) steps from one to the next with a fade.</p>
          <button class="sm" onclick={() => { const n = app.makeStarterLooks(); if (n) app.toastUndo(`${n} starter looks for your rig. Change them, or keep the ones you like.`); }}>
            <Icon name="palette" size={14} />Or make starter looks for my rig</button>
        {/if}
      </div>
    {:else}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <!-- (the arrows move the selection: the reader is told which card through aria-activedescendant) -->
      <!-- (the cards and the finger's hint in a column: beside the cards the hint took half the row and
           left one cue in sight on an iPad held upright, R48-1) -->
      <div class="cardcol">
      <div class="cards" tabindex="0" role="listbox" aria-label="Cues" aria-multiselectable="true" aria-activedescendant={list.cues.some((c) => c.id === app.cueSel[app.cueSel.length - 1]) ? `cueopt-${app.cueSel[app.cueSel.length - 1]}` : undefined} onkeydown={arrows} bind:this={cardsEl}>
        {#each list.cues as c, i (c.id)}{#if shownHere(c)}
          {@const info = infoOf(c.id)}
          <CueCard {c} {i} {info} held={info.cur ? heldNow : NONE} progress={info.cur ? (st?.progress ?? 0) : 0}
                   renaming={renaming === c.id} nameIdeas={renaming === c.id ? nameIdeas : NONE} dropBefore={dropAt?.index === i && !dropAt.after} dropAfter={dropAt?.index === i && !!dropAt.after}
                   fxdrop={fxDrop === c.id} {h} />
        {/if}{/each}
      </div>
      <!-- (a finger sees no hover help: what a card does, said under the deck) -->
      {#if pointer.touch && list.cues.length}<p class="touchhint">Tap a card to pick it, double tap to go to it, hold it for more.</p>{/if}
      </div>
      <CueInspector />
    {/if}
  </div>
</div>

<style>
  .orderbar { gap: .5rem; align-items: center; padding: .3rem .55rem; border: 1px solid color-mix(in srgb, var(--orange) 50%, transparent); border-radius: var(--radius); font-size: .84rem; flex-wrap: wrap; }
  .orderbar :global(svg) { color: var(--orange); flex: none; }
  .filterbar { gap: .5rem; align-items: center; padding: .3rem .55rem; border: 1px solid var(--line2); border-radius: var(--radius); font-size: .84rem; flex-wrap: wrap; }
  .filterbar span { flex: 1; min-width: 12rem; }
  .touchhint { margin: .25rem 0 0; font-size: .78rem; color: var(--muted); flex: none; }
  .deck { height: 100%; display: flex; flex-direction: column; min-height: 0; gap: .35rem; padding: .55rem; }
  .tabs h2 { margin-right: .2rem; }
  .lists { display: flex; gap: .4rem; align-items: center; flex-wrap: wrap; min-width: 0; }
  .tab { padding: .2rem .6rem; border-radius: 999px; font-size: .86rem; }
  /* the list open: its name bold too; a running one: its dot a ring, not only lit (by colour alone, a grey
     list's light dot and dark dot were all there was) */
  .tab.cur { border-color: var(--green); background: #45d85c12; font-weight: 650; }
  .dot { display: inline-block; width: .5rem; height: .5rem; border-radius: 50%; background: var(--line2); }
  .dot.on { background: var(--c, var(--green)); box-shadow: 0 0 0 2px var(--bg2), 0 0 0 3.5px var(--c, var(--green)), 0 0 6px var(--c, var(--green)); }
  .bar .sep { width: 1px; height: 1.4rem; background: var(--line); }
  .upd .tgt, .record .tgt { max-width: 9rem; overflow: hidden; text-overflow: ellipsis; }
  .record .tgt { font-weight: 400; opacity: .8; font-size: .8rem; }
  .record { background: #f33abc1a; border-color: #f33abc77; color: var(--pink-ink, #ff7fd6); font-weight: 650; }
  .record :global(svg) { fill: currentColor; }
  .go { background: var(--green); color: var(--on-green); border-color: var(--green); font-weight: 750; padding: .35rem 1.3rem; }
  :global(html.sun) .go { font-size: 1.25rem; padding: .45rem 1.6rem; }
  .go:hover:not(:disabled) { background: #5be070; border-color: #5be070; }     /* a GO that greys under the mouse looks disabled */
  .recmode { display: inline-flex; align-items: center; gap: .3rem; font-size: .85rem; }
  .lvl { display: inline-flex; align-items: center; gap: .3rem; } .lvl input { width: 80px; accent-color: var(--green); }
  .settings { padding: .4rem .5rem; border: 1px dashed var(--line2); border-radius: var(--radius-s); font-size: .88rem; gap: .5rem .9rem; }
  .settings label { color: var(--muted); display: inline-flex; gap: .3rem; align-items: center; }
  .body { flex: 1; min-height: 0; display: flex; gap: .6rem; }
  .cardcol { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
  .cards { flex: 1; min-height: 0; overflow: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: .5rem; align-content: start; outline: none; padding: 2px; }
  .empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; color: var(--muted); gap: .3rem; }
  @media (max-width: 760px) {
    .body { flex-direction: column; }
    .cardcol { flex: none; }
    .cards { flex: none; max-height: 52vh; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); }
    .bar { gap: .3rem; }
    .lvl { display: none; }
  }
  .upd.elsewhere { border-color: var(--orange); color: var(--orange); }
  /* High Contrast drops fills and glows: the running dot keeps its colour and a ring, the open list
     and the picked, live and next cards get frames of their own (R29-2) */
  @media (forced-colors: active) {
    .dot { forced-color-adjust: none; background: Canvas; border: 1px solid CanvasText; }
    .dot.on { background: var(--c, var(--green)); border: 2px solid CanvasText; }
  }
  .upd.elsewhere .tgt { color: var(--orange); }
</style>
