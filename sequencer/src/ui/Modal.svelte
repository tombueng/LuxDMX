<script lang="ts">
  // A dialog. Focus goes in when it opens (to whatever has autofocus, else the first control),
  // Tab stays inside, and focus goes back to what opened it when it closes. Escape closes the
  // top one (dialogs can open on top of each other: a question over the show manager).
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  // dock: in the bottom corner without darkening the page (for tools you use while watching the stage)
  // `top`: held near the top of the screen instead of centred (a search whose results come and go:
  // the field mustn't jump up and down as the list grows and shrinks)
  let { title, onclose, children, wide = false, xl = false, dock = false, top = false, asks }: { title: string; onclose: () => void; children: Snippet; wide?: boolean; xl?: boolean; dock?: boolean; asks?: () => boolean | Promise<boolean>; top?: boolean } = $props();
  const me = Symbol();
  const titleId = `dlg-${Math.random().toString(36).slice(2, 8)}`;
  let box = $state<HTMLDivElement>();
  // The body, when it's taller than the dialog: a stop of its own that the keyboard scrolls (arrows,
  // PageDown, Space, End), named after the dialog. The shortcut sheet at 200 % zoom showed a sixth
  // of itself, and Space on Close took it away (review 29).
  let bodyEl = $state<HTMLDivElement>();
  let scrolls = $state(false);
  $effect(() => {
    const b = bodyEl;
    if (!b || typeof ResizeObserver === 'undefined') return;
    const check = () => { scrolls = b.scrollHeight > b.clientHeight + 1; };
    const ro = new ResizeObserver(check);
    ro.observe(b);
    for (const c of b.children) ro.observe(c);
    const mo = new MutationObserver(() => { for (const c of b.children) ro.observe(c); check(); });
    mo.observe(b, { childList: true });
    check();
    return () => { ro.disconnect(); mo.disconnect(); };
  });
  const SCROLL_KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' ']);
  const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const focusables = () => [...(box?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((el) => el.offsetParent !== null || el === document.activeElement);
  // Where the focus goes in: whatever has autofocus, else the first control. On a touch screen not
  // into a field to type in (the on-screen keyboard came up the moment the dialog opened and hid
  // its buttons, review 25): the dialog itself then, and a tap on the field brings the keyboard. A
  // field that's what the dialog is for (a name asked, a PIN) says so with data-keyboard.
  function focusIn() {
    if (!box) return;
    const at = document.activeElement as HTMLElement | null;
    if (box.contains(at) && at !== box) { if (coarse() && typing(at)) box.focus({ preventScroll: true }); return; }
    const to = box.querySelector<HTMLElement>('[autofocus], [data-autofocus]') ?? focusables().find((el) => !el.classList.contains('x')) ?? focusables()[0];
    // (nothing but Close to press, and text to read that runs on: the text, so the keys scroll it)
    if (to?.classList.contains('x') && bodyEl && bodyEl.scrollHeight > bodyEl.clientHeight + 1) { bodyEl.focus({ preventScroll: true }); return; }
    (to && !(coarse() && typing(to)) ? to : box).focus({ preventScroll: true });
  }
  $effect(() => {
    open.push(me);
    const opener = document.activeElement as HTMLElement | null;
    // after the content is there (an autofocus input may already have taken it)
    queueMicrotask(focusIn);
    return () => {
      const i = open.indexOf(me); if (i >= 0) open.splice(i, 1);
      // (an opener that's gone, the Ctrl+K box say: where the focus was before any dialog)
      // (nothing to go back to, the first start's welcome say: the main view, so the keyboard
      // goes on from there and not from the page itself)
      const back = opener?.isConnected && opener !== document.body ? opener : outside?.isConnected ? outside : document.querySelector<HTMLElement>('main.view');
      if (back && (!document.activeElement || document.activeElement === document.body || box?.contains(document.activeElement))) back.focus({ preventScroll: true });
    };
  });
  // The same dialog going on to its next step (These are my lights -> Your show is ready): the
  // focus was on a button that's gone, so it fell to the page, Enter did nothing and a screen
  // reader heard nothing. In again, onto the new step's autofocus, and its title said.
  let said = $state(''), firstTitle = true;
  $effect(() => {
    const t = title;
    if (firstTitle) { firstTitle = false; return; }
    said = t;
    // (after the new step is drawn)
    queueMicrotask(() => { if (box && (!box.contains(document.activeElement) || document.activeElement === box)) focusIn(); });
  });
  // (a button inside that did its job and went away, the rest of the dialog staying: the focus back in)
  function lost(e: FocusEvent) {
    if (e.relatedTarget || open[open.length - 1] !== me) return;
    const from = e.target as HTMLElement;
    setTimeout(() => { if (box?.isConnected && !from.isConnected && (document.activeElement === document.body || !document.activeElement)) focusIn(); }, 0);
  }
  // (`asks`: may it close? A half-made fixture type went with one Escape or a click beside it)
  async function tryClose() { if (!asks || await asks()) onclose(); }
  function keys(e: KeyboardEvent) {
    if (open[open.length - 1] !== me) return;
    if (e.key === 'Escape') { e.stopPropagation(); void tryClose(); return; }
    // on Close (or the dialog itself) a scroll key scrolls the text, it doesn't close it
    const at0 = document.activeElement as HTMLElement | null;
    if (scrolls && bodyEl && SCROLL_KEYS.has(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey && (at0 === box || at0?.classList.contains('x'))) {
      e.preventDefault(); e.stopPropagation();
      bodyEl.focus({ preventScroll: true });
      const page = bodyEl.clientHeight * 0.85, line = 40;
      const by = e.key === 'ArrowDown' ? line : e.key === 'ArrowUp' ? -line : e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey) ? page : e.key === 'PageUp' || e.key === ' ' ? -page : e.key === 'Home' ? -1e9 : 1e9;
      bodyEl.scrollBy({ top: by, behavior: 'instant' });
      return;
    }
    if (e.key !== 'Tab' || !box) return;
    const f = focusables();
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1], at = document.activeElement as HTMLElement;
    if (e.shiftKey && (at === first || !box.contains(at))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (at === last || !box.contains(at))) { e.preventDefault(); first.focus(); }
  }
</script>

<script module lang="ts">
  const open: symbol[] = [];
  // a finger, not a mouse (a tablet or a phone): what the dialogs focus first
  const coarse = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const TYPED = new Set(['text', 'number', 'search', 'email', 'url', 'tel', 'password', '']);
  // a field that brings the on-screen keyboard up (and isn't what the dialog is there for)
  function typing(el: HTMLElement | null) {
    if (!el || el.hasAttribute('data-keyboard')) return false;
    if (el instanceof HTMLTextAreaElement || el.isContentEditable) return true;
    return el instanceof HTMLInputElement && TYPED.has(el.getAttribute('type') ?? '');
  }
  // The on-screen keyboard: what's left of the screen above it (the visual viewport) goes to the
  // dialogs as --vvh / --vvtop, so a dialog fits in it with its buttons, and the field typed in is
  // kept in sight. (Chrome on Android resizes nothing by itself, Safari only scrolls the page.)
  if (typeof window !== 'undefined' && window.visualViewport) {
    const vv = window.visualViewport, root = document.documentElement;
    const fit = () => {
      const kb = window.innerHeight - vv.height > 80;
      root.classList.toggle('kb', kb);
      if (kb) { root.style.setProperty('--vvh', `${vv.height}px`); root.style.setProperty('--vvtop', `${vv.offsetTop}px`); }
      else { root.style.removeProperty('--vvh'); root.style.removeProperty('--vvtop'); }
      const at = document.activeElement as HTMLElement | null;
      // (the boxes' address popup isn't a dialog, but has a field and its Add under it too, R48-10)
      if (kb && at?.closest('[aria-modal="true"], .pop, .trouble')) requestAnimationFrame(() => at.scrollIntoView({ block: 'nearest' }));
    };
    vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit);
  }
  // the last thing focused outside any dialog
  let outside: HTMLElement | null = null;
  if (typeof window !== 'undefined') window.addEventListener('focusin', (e) => { const t = e.target as HTMLElement; if (t !== document.body && !t.closest?.('[aria-modal="true"], .ctx')) outside = t; });
</script>

<svelte:window onkeydown={keys} />

<div class="backdrop" class:dock class:top role="presentation" onclick={(e) => { if (e.target === e.currentTarget && !dock) void tryClose(); }}>
  <div class="modal" class:wide class:xl role="dialog" aria-modal="true" aria-labelledby={titleId} tabindex="-1" bind:this={box} onfocusout={lost}>
    <!-- (a live region, not role=status: every dialog had a second "status" then, beside its own messages) -->
    <span class="sr-only" aria-live="polite" aria-atomic="true">{said}</span>
    <div class="head row">
      <h2 id={titleId}>{title}</h2>
      <span style="flex:1"></span>
      <button class="ghost x" onclick={() => void tryClose()} aria-label="Close" title="Close (Esc)"><Icon name="close" size={16} /></button>
    </div>
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (a scrolling text: the keyboard needs a stop to scroll it) -->
    <div class="body" bind:this={bodyEl} tabindex={scrolls ? 0 : undefined} role={scrolls ? 'group' : undefined} aria-labelledby={scrolls ? titleId : undefined}>{@render children()}</div>
  </div>
</div>

<style>
  /* (one column the width of the screen: a dialog is never wider than the screen, whatever a long
     menu or name inside it wants) */
  /* (above the on-screen keyboard when there is one: --vvh / --vvtop, see the module script) */
  .backdrop { position: fixed; inset: 0; top: var(--vvtop, 0px); bottom: auto; height: var(--vvh, 100%); background: #000a; display: grid; grid-template-columns: minmax(0, 1fr); place-items: center; z-index: 50; padding: max(1rem, var(--sat)) max(1rem, var(--sar)) max(1rem, var(--sab)) max(1rem, var(--sal)); }
  .modal { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; width: min(640px, 100%); max-height: min(calc(var(--vh-full) * .92), calc(var(--screen-h) - 2rem - var(--sat) - var(--sab))); display: flex; flex-direction: column; box-shadow: var(--shadow); }
  .modal.wide { width: min(1000px, 100%); }
  .modal.xl { width: min(1320px, 100%); }
  /* bottom left: over the lists, the stage and the programmer stay in view */
  .backdrop.dock { background: none; pointer-events: none; place-items: end start; }
  .backdrop.top { align-items: start; padding-top: max(5vh, var(--sat)); }
  .backdrop.dock .modal { pointer-events: auto; width: min(420px, 100%); box-shadow: 0 12px 40px #000c, 0 0 0 1px var(--line2); }
  .head { padding: .7rem .9rem .3rem; } .head h2 { margin: 0; font-size: 1.05rem; color: var(--text); text-transform: none; letter-spacing: 0; }
  .body { padding: .3rem .9rem .9rem; overflow: auto; }
  .x { color: var(--muted); }
  @media (pointer: coarse) { .x { min-width: 44px; min-height: 44px; } }   /* (Close, for a finger) */
  .modal:focus { outline: none; }
  .body:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
  /* (the keyboard up: a dialog's row of buttons at its foot stays in sight while the body scrolls under it) */
  :global(html.kb) .backdrop.top { padding-top: 1rem; }
  :global(html.kb) .body :global(.foot) { position: sticky; bottom: 0; background: var(--panel); z-index: 1; }
</style>
