// A gentle word about backups (R34-10): fifty client installs live in one browser, and a stolen or
// wiped laptop takes them all. Said when a show here has had changes that are in no file (no show
// file, no backup) for two weeks or more: in Shows, and once when the app starts, never while
// anything plays, on Live, locked or for a guest; at the start at most once a day. "Not now" puts it
// off for a week.
import type { ShowMeta } from '../store/shows';
import { BACKUP_NUDGE, BACKUP_NUDGE_SAID, FILE_SAVED } from '../store/kept';

export const NUDGE_DAYS = 14;
const DAY = 864e5;

// The shows at risk: with lights or looks, and changes no file has had for NUDGE_DAYS: never saved
// and made (or, from before that was kept, last changed) that long ago, or saved that long ago and
// changed since.
export function atRisk(shows: ShowMeta[], saved: Record<string, string>, now = Date.now()): ShowMeta[] {
  return shows.filter((m) => {
    if (!m.fixtures && !m.cues) return false;
    const at = saved[m.id];
    if (!at) return now - Date.parse(m.created ?? m.modified) >= NUDGE_DAYS * DAY;
    return Date.parse(m.modified) > Date.parse(at) + 3000 && now - Date.parse(at) >= NUDGE_DAYS * DAY;
  });
}
export function nudgeText(risky: ShowMeta[]): string {
  const names = risky.slice(0, 3).map((m) => `"${m.name}"`).join(', ') + (risky.length > 3 ? ` and ${risky.length - 3} more` : '');
  return `${risky.length === 1 ? `${names} has` : `${risky.length} shows (${names}) have`} had changes in no file for over ${NUDGE_DAYS} days: they're only in this browser. A backup keeps them if this laptop goes`;
}
export const nudgeOff = (now = Date.now()) => BACKUP_NUDGE.get() > now;
export const putOff = (days = 7, now = Date.now()) => BACKUP_NUDGE.set(now + days * DAY);
// the start's word: at most once a day (Shows says it whenever it's open)
export const saidToday = (now = Date.now()) => now - BACKUP_NUDGE_SAID.get() < DAY;
export const sayingNow = (now = Date.now()) => BACKUP_NUDGE_SAID.set(now);
export const risky = (shows: ShowMeta[], now = Date.now()) => atRisk(shows, FILE_SAVED.get(), now);
