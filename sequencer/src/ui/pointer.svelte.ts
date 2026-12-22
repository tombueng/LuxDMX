// Mouse or finger: the help says what the hand in use does. A touch screen gets "tap", "double tap"
// and "hold" where a mouse gets "click", "double-click" and "right-click", and Shift (no Shift on a
// tablet) becomes the + Add button. Goes by the last pointer used (a laptop with a touch screen
// switches as you do), and before any by the screen's main pointer.
const mq = typeof matchMedia !== 'undefined' ? matchMedia('(pointer: coarse)') : null;

class Pointer {
  coarse = $state(!!mq?.matches);
  last = $state<'' | 'mouse' | 'touch' | 'pen'>('');
  get touch() { return this.last ? this.last !== 'mouse' : this.coarse; }
}
export const pointer = new Pointer();

if (mq) mq.addEventListener?.('change', (e) => { pointer.coarse = e.matches; });
if (typeof window !== 'undefined') window.addEventListener('pointerdown', (e) => { const t = e.pointerType as typeof pointer.last; if (t && t !== pointer.last) pointer.last = t; }, { capture: true, passive: true });

// a word with its first letter as the original's
const like = (was: string, now: string) => (was[0] === was[0].toUpperCase() ? now[0].toUpperCase() + now.slice(1) : now);
// (the order matters: "double-click" before "click", "Shift+click" before both)
const WORDS: [RegExp, string | ((m: string) => string)][] = [
  [/,? ?\(Shift adds\)/g, ' (with + Add on, a tap adds)'],
  [/Shift or Ctrl to add more/g, 'with + Add on, a tap adds more'],
  [/Shift for a range, Ctrl for single ones/g, 'with + Add on, more than one'],
  [/\b(double)-click(s|ed|ing)?\b/gi, (m) => like(m, 'double tap')],
  [/\bright-click(s|ed|ing)?\b/gi, (m) => like(m, 'hold')],
  [/\bclick(s|ed|ing)?\b/gi, (m) => like(m, ({ clicks: 'taps', clicked: 'tapped', clicking: 'tapping' } as Record<string, string>)[m.toLowerCase()] ?? 'tap')],
  [/ \(or the Menu key\)/g, ''],
];
export function touchWords(s: string): string {
  let out = s;
  for (const [re, to] of WORDS) out = out.replace(re, to as string);
  return out;
}
// what to say, for the pointer in use (reactive: read in a template, it follows the hand)
export const say = (s: string): string => (pointer.touch ? touchWords(s) : s);
