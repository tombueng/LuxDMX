// Smooth only when the system doesn't ask for less motion (R36-13: the play's list and the deck slid
// on every GO whatever it asked)
const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const scrollHow = (smooth = true): ScrollBehavior => (smooth && !still() ? 'smooth' : 'auto');
// Bring an element into view inside its own scrolling box only (scrollIntoView scrolls every box
// around it too, dragging a whole page along when a list shows its live row).
export function revealIn(box: HTMLElement | undefined | null, el: HTMLElement | undefined | null, smooth = true) {
  if (!box || !el) return;
  const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
  const behavior = scrollHow(smooth);
  if (r.top < b.top) box.scrollBy({ top: r.top - b.top - 8, behavior });
  else if (r.bottom > b.bottom) box.scrollBy({ top: r.bottom - b.bottom + 8, behavior });
  if (r.left < b.left) box.scrollBy({ left: r.left - b.left - 8, behavior });
  else if (r.right > b.right) box.scrollBy({ left: r.right - b.right + 8, behavior });
}
// The cue on stage in a play's list: with the next ones under it in view (their standby notes are
// read ahead in a dark booth). Left alone while it and `after` fit; else it goes to a quarter down.
export function revealAhead(box: HTMLElement | undefined | null, el: HTMLElement | undefined | null, after?: HTMLElement | null, smooth = true) {
  if (!box || !el) return;
  const b = box.getBoundingClientRect(), r = el.getBoundingClientRect(), a = (after ?? el).getBoundingClientRect();
  if (r.top >= b.top && a.bottom <= b.bottom) return;
  box.scrollBy({ top: r.top - b.top - b.height * 0.25, behavior: scrollHow(smooth) });
}
