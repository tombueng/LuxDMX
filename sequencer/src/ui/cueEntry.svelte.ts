// "Go to cue 47" from the keyboard on Live (R51-6), the most used keystroke on a theatre desk: on a
// page that plays a play, digits (and a point, for 47.5) go into a small field on the GO bar; Enter
// or G goes there, the same quiet jump as Ctrl+K (app.jumpSaid: said in a toast, never fires pyro or
// a machine), Backspace takes a digit back, Escape (or 8 s without a key) lets it go.
import { app } from '../app.svelte';
import { cueAt } from '../model/values';
import { ui } from './ui.svelte';

const IDLE_MS = 8000;
export const cueEntry = $state({ text: '' });
let idle: ReturnType<typeof setTimeout> | undefined;
const touch = () => { clearTimeout(idle); idle = setTimeout(() => { cueEntry.text = ''; }, IDLE_MS); };

export function clearCueEntry() { clearTimeout(idle); cueEntry.text = ''; }
// a key typed: true when the field took it
export function typeCueKey(key: string): boolean {
  const k = key === ',' ? '.' : key;
  if (/^[0-9]$/.test(k)) { if (cueEntry.text.replace('.', '').length >= 6) return true; cueEntry.text += k; touch(); return true; }
  if (k === '.') { if (!cueEntry.text.includes('.')) { cueEntry.text = (cueEntry.text || '0') + '.'; touch(); } return true; }
  if (!cueEntry.text) return false;
  if (key === 'Backspace') { cueEntry.text = cueEntry.text.slice(0, -1); touch(); return true; }
  if (key === 'Escape') { clearCueEntry(); return true; }
  if (key === 'Enter' || key === 'g' || key === 'G') { goEntry(); return true; }
  return false;
}
// Enter: to that cue of the list GO plays; a number it hasn't is said, the field keeps it to fix
export function goEntry() {
  const l = app.liveList, n = Number(cueEntry.text);
  if (!l || !cueEntry.text || !Number.isFinite(n)) { clearCueEntry(); return; }
  const k = cueAt(l, n);
  if (k < 0) { ui.toast(`${l.name} has no cue ${cueEntry.text.replace(/\.$/, '')}`, 3500); touch(); return; }
  clearCueEntry();
  ui.toast(app.jumpSaid(l.id, k), 5000);
}
