// The page a key or a MIDI control plays: the one on screen (or the first), and when nothing there
// has it, the first other page that does, as a desk's fixed buttons (a pedal learned for Next song
// on the main page went dead on a Ballads page; a key the same, review 21).
import type { Page, Widget } from '../model/types';

export function pageWith(pages: Page[], here: string | undefined, has: (w: Widget) => boolean): Page | undefined {
  const cur = pages.find((p) => p.id === here) ?? pages[0];
  if (cur?.widgets.some(has)) return cur;
  return pages.find((p) => p.widgets.some(has)) ?? cur;
}
// a widget's key, as a key press gives it (case doesn't matter: Shift held or Caps Lock on)
export const keyOf = (key: string) => (w: Widget) => !!w.key && w.key.toLowerCase() === key.toLowerCase();
