// "How do I fire it?" (R47-2): the way from wherever someone looks (a pyro node's channels, Ctrl+K)
// to where a jack is put on a cue: a cue card picked, its Pyro section on the right (CueInspector),
// or the Pyro panel with its checklist and test cue. Nothing here arms or fires.
import { app } from '../app.svelte';
import { ui } from './ui.svelte';

export const HOW_TO_FIRE = "To fire: a cue's Pyro section, then GO with Arm held";
// the cue whose Pyro section to show: the one picked, else the one on stage, else the list's first
export function pyroCue(): { list: string; cue: string } | undefined {
  const l = app.list;
  if (!l?.cues.length) return undefined;
  const picked = app.cueSel.find((id) => l.cues.some((c) => c.id === id));
  const st = app.engine.status(l.id);
  const id = picked ?? (st.running ? st.cue : '') ?? '';
  return { list: l.id, cue: l.cues.some((c) => c.id === id) ? id : l.cues[0].id };
}
export function showCuePyro() {
  const at = pyroCue();
  if (!at) { ui.toast('No cue yet. Record with only the node selected makes one for the pyro alone (or Make a test cue in the Pyro panel), then tick its jacks under Pyro.', 9000, { label: 'Pyro panel', run: () => (ui.modal = 'pyro') }); return; }
  app.cueSel = [at.cue];
  // (the cue's settings come in on the right: its Pyro section into view, the focus on its jacks)
  setTimeout(() => {
    const sec = document.querySelector<HTMLElement>('.pyrosec');
    if (!sec) { ui.toast('The cue\'s Pyro section is with the cue cards (Program, the deck): pick the cue there.', 7000); return; }
    sec.scrollIntoView({ block: 'nearest' });
    sec.querySelector<HTMLElement>('select, button')?.focus();
  }, 60);
}
