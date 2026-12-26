// "Open a backup…" from anywhere (the warning that the browser cleared the shows, R38-2): the file
// picker, then the backup put back as Shows does it (never over a show without asking)
import { app } from '../app.svelte';
import { ui } from './ui.svelte';

export function pickBackup() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.zip,application/zip';
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    try { await app.restoreBackup(f); } catch (e) { ui.warn(`"${f.name}" can't be opened as a backup: ${(e as Error).message}. Nothing here changed.`, 10000); }
  };
  input.click();
}
