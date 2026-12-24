// Ready for the next performance (R29-10): asked first, with what it stops, since it takes the stage
// dark at once. The same question from Live's ⋯ menu and Ctrl+K.
import { app } from '../app.svelte';
import { cueNumber } from '../model/cuenum';
import { ui } from './ui.svelte';

export function askReady(): Promise<boolean> {
  const l = app.liveList, on = app.othersOn(l?.id).map((x) => x.name), st = l ? app.engine.status(l.id) : undefined;
  const now = l && st?.running ? `${l.name} is on ${cueNumber(l, st.at)}. ${l.cues[st.at]?.name}. ` : '';
  const also = on.length ? `${on.join(', ')} ${on.length > 1 ? 'stop' : 'stops'} too. ` : '';
  const then = l?.cues.length ? `${l.name} waits before ${cueNumber(l, 0)}. ${l.cues[0].name}, GO starts it` : 'nothing plays';
  return ui.confirm('Ready for the next performance?', `${now}${also}Everything goes off at once (lists, effects, held buttons, the programmer), blackout off and the masters full, the stage dark; ${then}. Backspace on Live brings back what was on.`, 'Get ready', false);
}
