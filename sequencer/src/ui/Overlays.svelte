<script lang="ts">
  import { app } from '../app.svelte';
  // The context menu and the toast, rendered once at the top of the app. Also: a long press with a
  // finger opens the context menu, like a right-click (some touch browsers never send one).
  import Icon from './Icon.svelte';
  import { ui } from './ui.svelte';
  import { say } from './pointer.svelte';

  let press: { x: number; y: number; t: ReturnType<typeof setTimeout>; native: boolean; target: EventTarget | null } | null = null;
  let swallowClick = false;
  function down(e: PointerEvent) {
    swallowClick = false;
    viaKeys = false;
    if (tip && !(e.target as HTMLElement).closest?.('.holdtip')) tip = null;
    if (ui.menu && !(e.target as HTMLElement).closest('.ctx')) ui.closeMenu();
    // A finger on something draggable (a cue card, a light, a group, a preset, a song): no native
    // drag for it. iPad Safari lifts a draggable item on a long press and cancels the pointer, so
    // "hold it for more" gave a ghost card, not the menu (R42-5). The mouse still drags; a finger
    // reorders with the grips or the held menu's Move items. Put back when the finger lets go.
    if (e.pointerType !== 'mouse') holdDrag(e.target);
    if (e.pointerType !== 'touch' || (e.target as HTMLElement).closest?.('[data-no-longpress]')) return;
    const p = { x: e.clientX, y: e.clientY, native: false, target: e.target, t: setTimeout(() => {
      if (!press || press.native) return;
      press.target?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: press.x, clientY: press.y }));
      swallowClick = true;
      press = null;
    }, 550) };
    press = p;
  }
  let heldDrag: HTMLElement[] = [];
  function holdDrag(t: EventTarget | null) {
    letDrag();
    for (let el = (t as HTMLElement | null)?.closest?.<HTMLElement>('[draggable="true"]'); el; el = el.parentElement?.closest<HTMLElement>('[draggable="true"]') ?? null) {
      el.draggable = false; el.dataset.dragHeld = '1'; heldDrag.push(el);
    }
  }
  function letDrag() {
    for (const el of heldDrag) if (el.dataset.dragHeld) { delete el.dataset.dragHeld; el.draggable = true; }
    heldDrag = [];
  }
  const fingerUp = (e: PointerEvent) => { if (e.pointerType !== 'mouse' && heldDrag.length) setTimeout(letDrag, 0); };
  $effect(() => {
    window.addEventListener('pointerup', fingerUp, true); window.addEventListener('pointercancel', fingerUp, true);
    return () => { window.removeEventListener('pointerup', fingerUp, true); window.removeEventListener('pointercancel', fingerUp, true); };
  });
  // The menu from the keyboard (Menu key, Shift+F10, Enter on a ⋯ button): the first item gets the
  // focus, arrows move, Home/End jump, Enter runs, Escape closes and gives the focus back.
  let menuEl = $state<HTMLDivElement>();
  let viaKeys = false;
  let returnTo: HTMLElement | null = null;
  const items = () => [...(menuEl?.querySelectorAll<HTMLElement>('button[role=menuitem]:not(:disabled), a[role=menuitem]') ?? [])];
  $effect(() => {
    if (!ui.menu || !menuEl) return;
    returnTo = document.activeElement as HTMLElement | null;
    if (viaKeys) items()[0]?.focus();
  });
  // Messages go where they cover nothing you'd press: on the stage's floor just under its
  // toolbar (or the top of the Live buttons), and on a phone just above the bottom bar (at the top
  // while a dialog is open).
  let toastAt = $state('');
  $effect(() => {
    if (!ui.toastText && !ui.warns.length) return;
    if (window.innerWidth <= 760) {
      // (a dialog open: its buttons are at the bottom, so the message goes to the top)
      if (ui.modal || document.querySelector('[role=dialog][aria-modal=true]')) { toastAt = 'top:calc(8px + var(--sat));bottom:auto'; return; }
      const bar = document.querySelector('.prog .actionbar, .prog .bottom');
      toastAt = bar ? `top:auto;bottom:${window.innerHeight - bar.getBoundingClientRect().top + 8}px` : 'top:auto;bottom:calc(12px + var(--sab))';
      return;
    }
    // (Live: in the GO bar's widest empty gap, when it has room; over the buttons it hid the top row)
    // (a warning has its own row and long words: not squeezed into the gap, it went over the top bar, R45-11)
    const strip = app.view === 'live' && !ui.modal && !ui.warns.length ? document.querySelector('.live .strip') : null;   // (Live stays laid out behind other views)
    if (strip) {
      // (a spacer between the controls is the gap: it has nothing in it)
      const sr = strip.getBoundingClientRect(), kids = [...strip.children].filter((k) => k.childElementCount || k.textContent?.trim()).map((k) => k.getBoundingClientRect()).filter((r) => r.width > 0).sort((a, b) => a.left - b.left);
      let gap = { l: 0, w: 0 };
      for (let i = 0; i + 1 < kids.length; i++) { const w = kids[i + 1].left - kids[i].right; if (w > gap.w) gap = { l: kids[i].right, w }; }
      if (gap.w >= 280) { toastAt = `top:${Math.round(sr.top + sr.height / 2)}px;left:${Math.round(gap.l + gap.w / 2)}px;max-width:${Math.round(gap.w - 16)}px;transform:translate(-50%,-50%)`; return; }
    }
    const at = document.querySelector('.stage-wrap svg, .live .body')?.getBoundingClientRect();
    toastAt = at && at.height > 120 ? `top:${Math.round(at.top + 10)}px;left:${Math.round(at.left + at.width / 2)}px` : '';
  });
  // Always inside the window (8 px margin), measured for real: after it's drawn, when the window
  // changes, and when the interface size changes under it. Phones get it as a sheet (CSS).
  let shift = $state({ x: 0, y: 0 });
  function clampMenu() {
    if (!menuEl || !ui.menu) return;
    shift = { x: 0, y: 0 };
    queueMicrotask(() => {
      if (!menuEl) return;
      const r = menuEl.getBoundingClientRect();
      shift = { x: Math.min(0, window.innerWidth - 8 - r.right) + Math.max(0, 8 - r.left), y: Math.min(0, window.innerHeight - 8 - r.bottom) + Math.max(0, 8 - r.top) };
    });
  }
  $effect(() => { void ui.menu; void ui.zoom; clampMenu(); });
  function closeMenu(refocus: boolean) { ui.closeMenu(); if (refocus) returnTo?.focus?.({ preventScroll: true }); returnTo = null; }
  function menuKeys(e: KeyboardEvent) {
    if (!ui.menu) { viaKeys = true; return; }
    const list = items(), i = list.indexOf(document.activeElement as HTMLElement);
    const to = e.key === 'ArrowDown' ? (i + 1) % list.length : e.key === 'ArrowUp' ? (i <= 0 ? list.length - 1 : i - 1)
      : e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : -1;
    if (to >= 0) { e.preventDefault(); e.stopPropagation(); list[to]?.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
    // (Tab: closed, and on from the button that opened it, as from any popup; it fell to the page)
    else if (e.key === 'Tab') closeMenu(true);
    else if (i >= 0 && (e.key === 'Enter' || e.key === ' ')) e.stopPropagation();      // the item's own, not GO
    else if (i < 0 && e.key !== 'Enter' && e.key !== ' ') e.stopPropagation();   // keys meant for the menu don't reach the list behind
  }
  function move(e: PointerEvent) { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) { clearTimeout(press.t); press = null; } }
  function up(e: PointerEvent) { if (press) { clearTimeout(press.t); press = null; } if (e.type === 'pointerup') tapped(e); }
  // A double tap does what a double-click does (go to a cue, rename a tab): touch browsers send a
  // dblclick for it only sometimes (iPad Safari hardly ever). Two taps close in time and place on the
  // same thing: a dblclick there, after the second tap's own click, as a mouse has it; the browser's
  // own one, if it sends it too, is dropped. `data-no-dbltap` keeps it out where a double tap mustn't
  // count (a fader checks the pointer itself: a slip of the finger mustn't jump it to full).
  let lastTap: { at: number; x: number; y: number; el: Element } | null = null, madeAt = -1e9;
  function tapped(e: PointerEvent) {
    if (e.pointerType !== 'touch' || swallowClick) { lastTap = null; return; }
    const el = e.target as Element, now = e.timeStamp, l = lastTap;   // (when the finger lifted, not when a busy page got to it)
    if (!el?.closest) return;
    if (l && now - l.at < 450 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 30 && (l.el === el || l.el.contains(el) || el.contains(l.el))) {
      lastTap = null;
      if (el.closest('[data-no-dbltap], input, textarea, select')) return;
      madeAt = now;
      const { clientX, clientY } = e;
      // (after the click this tap makes, as a mouse has it; no click comes: on its own a moment later)
      const fire = () => { if (el.isConnected) el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX, clientY, detail: 2 })); };
      clearTimeout(dbl?.t); dbl = { fire, t: setTimeout(() => { dbl = null; fire(); }, 250) };
    } else lastTap = { at: now, x: e.clientX, y: e.clientY, el };
  }
  let dbl: { fire: () => void; t: ReturnType<typeof setTimeout> } | null = null;
  function clicked() { const d = dbl; if (!d) return; clearTimeout(d.t); dbl = null; setTimeout(d.fire, 0); }
  function nativeDouble(e: MouseEvent) { if (e.isTrusted && e.timeStamp - madeAt < 700) { e.stopPropagation(); e.preventDefault(); } }
  // A finger held on something that has no menu of its own: its help (the title a mouse sees on
  // hover) in a bubble above it, in a finger's words. A tap anywhere puts it away.
  let tip = $state<{ text: string; x: number; y: number; below: boolean } | null>(null);
  // The message box: where the focus came from (Alt+M, F6, Tab), so it goes back there once the
  // message's button is pressed, the message goes, or Escape (R36-5)
  let boxEl = $state<HTMLDivElement>();
  let cameFrom: HTMLElement | null = null;
  function back() {
    const to = cameFrom; cameFrom = null;
    ui.holdToast(false);
    if (boxEl?.contains(document.activeElement)) (to?.isConnected ? to : document.querySelector<HTMLElement>('main.view'))?.focus({ preventScroll: true });
  }
  // (the message went by itself while the focus was in it: back where it was)
  // (and with nothing left in it, nothing holds the next message: the pointer may still be where the
  // box was, the pointer over it only counts once it moves there)
  $effect(() => { if (!ui.toastText && !ui.warns.length) { if (boxEl?.contains(document.activeElement)) back(); else ui.holdToast(false); } });
  // Alt+M: to the last message's button (brought back for a minute after it went; R36-5)
  function messageKey(e: KeyboardEvent) {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== 'KeyM' || e.repeat || document.querySelector('[aria-modal="true"]')) return;
    e.preventDefault();
    const at = document.activeElement as HTMLElement | null;
    if (at && !boxEl?.contains(at)) cameFrom = at;
    if (!ui.messageAction()) ui.toast('No message with a button just now', 2500);
  }
  let tipTimer: ReturnType<typeof setTimeout> | undefined;
  function held(e: MouseEvent) {
    const touch = !!press;
    if (press) press.native = true;
    if (!touch || e.defaultPrevented) return;
    const t = e.target as HTMLElement;
    // (a link: the browser's own menu for it, open in a new tab and the like, not its title in a bubble)
    if (!t?.closest || t.closest('input, textarea, select, [contenteditable], a[href]')) return;
    const el = t.closest<HTMLElement>('[title]'), text = el?.getAttribute('title')?.trim();
    if (!el || !text) return;
    e.preventDefault();
    const r = el.getBoundingClientRect(), below = r.top < 90;
    tip = { text: say(text), x: Math.max(12, Math.min(window.innerWidth - 12, r.left + r.width / 2)), y: below ? r.bottom + 8 : r.top - 8, below };
    clearTimeout(tipTimer); tipTimer = setTimeout(() => (tip = null), 8000);
  }
</script>

<!-- (capture: a light on the stage stops its pointerdown from bubbling, a long press there still counts) -->
<svelte:window onpointerdowncapture={down} onpointermovecapture={move} onpointerupcapture={up} onpointercancelcapture={up}
               oncontextmenu={held} ondblclickcapture={nativeDouble} onclick={clicked}
               onclickcapture={(e) => { if (swallowClick) { swallowClick = false; e.stopPropagation(); e.preventDefault(); } }}
               onkeydowncapture={menuKeys} onkeydown={messageKey} onblur={() => ui.closeMenu()} onresize={clampMenu} />

{#if ui.menu}
  <div class="ctx" role="menu" style="left:{ui.menu.x + shift.x}px;top:{ui.menu.y + shift.y}px" bind:this={menuEl}>
    {#each ui.menu.items as it, i (i)}
      {#if it.sep}<hr />
      {:else if it.heading}<div class="mh" role="presentation">{it.heading}</div>
      {:else if it.stepper}
        {@const st = it.stepper}
        <div class="step" role="group" aria-label={it.label}>
          {#if it.icon}<Icon name={it.icon} />{/if}<span class="sl">{it.label}</span>
          <button role="menuitem" class="sb" disabled={st.minusOff?.()} onclick={st.minus} aria-label="{it.label}: smaller">−</button>
          <button role="menuitem" class="sv" onclick={() => st.reset?.()} title="Back to normal" aria-label="{it.label}: {st.value()}, back to normal">{st.value()}</button>
          <button role="menuitem" class="sb" disabled={st.plusOff?.()} onclick={st.plus} aria-label="{it.label}: bigger">+</button>
        </div>
      {:else if it.href}
        <!-- (a real link: a middle-click or a long press opens it as the browser does; never with the opener or a referrer) -->
        <a role="menuitem" class="ml" href={it.href} target="_blank" rel="noopener noreferrer" data-no-longpress onclick={() => setTimeout(() => closeMenu(false), 0)}>
          {#if it.icon}<Icon name={it.icon} />{/if}<span class="mt">{it.label}{#if it.sub}<small>{it.sub}</small>{/if}</span>
        </a>
      {:else}
        <button role="menuitem" class:danger={it.danger} disabled={it.disabled} onclick={() => { closeMenu(true); it.run?.(); }}>
          {#if it.icon}<Icon name={it.icon} />{/if}{it.label}
          {#if it.keys}<span class="k">{it.keys}</span>{/if}
        </button>
      {/if}
    {/each}
  </div>
{/if}
<!-- (one box: the warnings in their own rows above the ordinary message, which can't replace them) -->
{#if tip}
  <div class="holdtip" class:below={tip.below} role="tooltip" style="left:{tip.x}px;top:{tip.y}px">{tip.text}</div>
{/if}
<!-- The messages (R36-5): the box and its two live regions are always there, empty and out of
     sight when there's nothing to say, so a screen reader hears a message as it's filled in (a
     region made together with its words is often not read). Warnings in the assertive one, the
     ordinary message in the polite one. Over it with the pointer, or the focus in it, it stays. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions (the pointer over it holds it; nothing to press on the box itself) -->
<div class="toast" class:empty={!ui.toastText && !ui.warns.length} class:stack={ui.warns.length > 0} style={ui.toastText || ui.warns.length ? toastAt : undefined}
     role="region" aria-label="Messages" bind:this={boxEl}
     onpointermove={(e) => { if (e.movementX || e.movementY) ui.holdToast(true); }} onpointerleave={() => { if (!boxEl?.contains(document.activeElement)) ui.holdToast(false); }}
     onfocusin={(e) => { const from = e.relatedTarget as HTMLElement | null; if (from && !boxEl?.contains(from)) cameFrom = from; ui.holdToast(true); }}
     onfocusout={(e) => { if (!boxEl?.contains(e.relatedTarget as Node | null)) { ui.holdToast(false); if (e.relatedTarget) cameFrom = null; } }}
     onkeydown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back(); } }}>
  <div class="tws" role="alert">
    {#each ui.warns as w (w.id)}
      <div class="tw"><Icon name="warn" size={14} /><span>{say(w.text)}</span>
        {#if w.action}<button class="primary sm" onclick={() => { const a = w.action; ui.dropWarn(w.id); back(); a?.run(); }}>{w.action.label}</button>{/if}
        <button class="ghost sm x" aria-label="Dismiss" title="Dismiss" onclick={() => { ui.dropWarn(w.id); if (!ui.warns.length && !ui.toastText) back(); }}><Icon name="close" size={12} /></button></div>
    {/each}
  </div>
  <div class="tr" role="status">
    {#if ui.toastText}<span>{say(ui.toastText)}</span>
      {#if ui.toastAction}<button class="primary sm" aria-keyshortcuts="Alt+M" onclick={() => { const a = ui.toastAction; ui.toastText = ''; ui.toastAction = null; back(); a?.run(); }}>{ui.toastAction.label}</button>{/if}{/if}
  </div>
</div>
