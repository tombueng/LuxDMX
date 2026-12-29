// Release on a play wants holding (a tap went dark in front of the audience): the same on Live's GO
// bar and on Program's deck (R51-2, it was one click there, right next to GO). A list of looks, the
// keyboard (a click with no pointer: Enter or Space on the focused button) and a screen reader
// release at once, as before. Let go too early: it says how.
import { HOLD_MS } from '../app/livePages.svelte';
import { ui } from './ui.svelte';

export const RELEASE_HOLD_SAID = 'Release: hold it a moment (a play goes dark)';

export function holdRelease(play: () => boolean, release: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined, done = false;
  const stop = () => { clearTimeout(timer); timer = undefined; };
  return {
    click(e: MouseEvent) { if (!play() || !e.detail) release(); },
    down() { if (!play()) return; done = false; stop(); timer = setTimeout(() => { done = true; timer = undefined; release(); }, HOLD_MS); },
    up() { if (!play()) return; if (timer && !done) { stop(); ui.toast(RELEASE_HOLD_SAID, 2500); } },
    leave() { if (play() && timer && !done) stop(); },
  };
}
