// A show file from a newer version of the app (a guest's laptop is up to date, the house one stays on
// its version for the festival): refused, and it said only which format it needs. Now it says what
// to do at the desk, with the button that does it (R32-14).
import { FormatError, FORMAT_VERSION } from '../model/format';
import { holdUpdates, updateNow } from '../pwa';
import { ui } from './ui.svelte';

export const isNewer = (e: unknown): e is FormatError => e instanceof FormatError && (!!e.needs || !!e.features?.length);

// what the refusal says
export function newerText(name: string, needs: string, held = ui.holdUpdates) {
  return `"${name}" was made with a newer LuxDMX Sequencer (it needs format ${needs}, this one reads ${FORMAT_VERSION}). Nothing here changed. To open it, ${held ? 'switch off Stay on this version and update' : 'update this one'} (best after the show), or open it on the laptop it was made on.`;
}
// a file that needs features this version doesn't have (R50-7): said like the newer format
export function featuresText(name: string, features: string[], held = ui.holdUpdates) {
  return `"${name}" uses ${features.length === 1 ? 'a feature' : 'features'} this LuxDMX Sequencer doesn't have (${features.join(', ')}): it was made with a newer one. Nothing here changed. To open it, ${held ? 'switch off Stay on this version and update' : 'update this one'} (best after the show), or open it on the laptop it was made on.`;
}
export const updateLabel = () => (ui.holdUpdates ? 'Stop staying, update now' : 'Update now');

// the button: staying on this version is switched off first (it would turn the update down)
export async function updateForNewer() {
  if (ui.holdUpdates) { ui.holdUpdates = false; await holdUpdates(false); }
  ui.toast(await updateNow(), 8000);
}

// said where a file was picked or dropped (the Shows dialog says it in its own line)
export function sayCantOpen(e: unknown, ms = 6000) {
  if (isNewer(e)) ui.warn(e.message, 20000, { label: updateLabel(), run: () => void updateForNewer() });
  else ui.toast((e as Error).message, ms);
}
