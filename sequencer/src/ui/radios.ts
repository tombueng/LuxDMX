// A row of buttons that work as radio buttons (role="radiogroup" with role="radio" buttons inside),
// as the WAI-ARIA radio group pattern has it: one Tab stop, the one that's picked (or the first when
// none is); the arrow keys move to the next or the one before, round the end, and pick it; Home and
// End the first and the last. Disabled ones are passed over. `use:radios` on the group.
const ITEMS = '[role="radio"]';

function items(group: HTMLElement): HTMLElement[] {
  return [...group.querySelectorAll<HTMLElement>(ITEMS)].filter((el) => el.closest('[role="radiogroup"]') === group && !(el as HTMLButtonElement).disabled && el.getAttribute('aria-disabled') !== 'true');
}

// (the picked one takes the Tab stop; none picked: the first)
function rove(group: HTMLElement) {
  const all = [...group.querySelectorAll<HTMLElement>(ITEMS)].filter((el) => el.closest('[role="radiogroup"]') === group);
  const live = items(group), on = live.find((el) => el.getAttribute('aria-checked') === 'true') ?? live[0];
  for (const el of all) { const t = el === on ? '0' : '-1'; if (el.getAttribute('tabindex') !== t) el.setAttribute('tabindex', t); }
}

export function radios(group: HTMLElement) {
  rove(group);
  function key(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const live = items(group), at = live.indexOf(e.target as HTMLElement);
    if (at < 0 || !live.length) return;
    const n = live.length;
    const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (at + 1) % n
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (at - 1 + n) % n
      : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (to < 0) return;
    // (the page's own arrow keys, a cue list's or the console's, don't get these too)
    e.preventDefault(); e.stopPropagation();
    const el = live[to];
    el.focus();
    if (el.getAttribute('aria-checked') !== 'true') el.click();
    rove(group);
  }
  group.addEventListener('keydown', key);
  // (picked by a click, or a choice changed from outside: the Tab stop follows)
  const watch = new MutationObserver(() => rove(group));
  watch.observe(group, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-checked', 'disabled', 'aria-disabled'] });
  return { destroy() { group.removeEventListener('keydown', key); watch.disconnect(); } };
}
