// Asking the browser to keep the shows for good (navigator.storage.persist). Without it a browser
// may clear them: Safari after seven days without a visit (unless the app is on the Home Screen),
// Chrome when the disk runs short. Chrome and Safari never show a question for it: they decide by
// themselves, by how much the site is used (bookmarked, installed, visited often), so at a first
// visit the answer is nearly always no, and a month of Sundays later it may well be yes. So it's
// asked again at the moments that change the answer (R38-7; before, the first save's no stood for
// good): the app installed or opened as one, every few starts or few days, Shows opened (not more
// than once an hour), and when the browser was found to have cleared things. Never when the browser
// says the permission is denied (Firefox asks the person once and remembers). The last answer is
// kept (`luxdmx.seq.persist`); persisted() only looks, it never asks.
import { STORAGE_ASKED, STORAGE_KEPT } from './kept';

type Storage = { persisted?: () => Promise<boolean>; persist?: () => Promise<boolean> };
const api = (): Storage | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as unknown as { storage?: Storage }).storage);

// when it's asked: 'save' a save (asked only the very first time), 'start' each start, 'install' the
// app installed, 'shows' Shows opened, 'cleared' the browser cleared what was kept, 'hand' the button
export type Moment = 'save' | 'start' | 'install' | 'shows' | 'cleared' | 'hand';
const HOUR = 36e5, DAY = 864e5;
export const ASK_EVERY_STARTS = 5, ASK_EVERY_DAYS = 3;

const standalone = () => { try { return typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches; } catch { return false; } };
async function denied(): Promise<boolean> {
  try { return (await (navigator as unknown as { permissions?: { query: (d: { name: string }) => Promise<{ state: string }> } }).permissions?.query({ name: 'persistent-storage' }))?.state === 'denied'; } catch { return false; }
}
// asked again at this moment? (not on the first ever ask: that's always)
export function askAgain(moment: Moment, now = Date.now()): boolean {
  const a = STORAGE_ASKED.get(), since = now - (a.at || 0);
  switch (moment) {
    case 'install': case 'cleared': case 'hand': return true;
    case 'shows': return since >= HOUR;
    case 'start': return (standalone() && since >= DAY) || a.starts >= ASK_EVERY_STARTS || since >= ASK_EVERY_DAYS * DAY;
    default: return false;
  }
}

let asking: Promise<boolean | null> | null = null;
let known: boolean | null | undefined;
// true: kept for good; false: the browser may clear them; null: this browser can't say
export function askToKeep(moment: Moment = 'save'): Promise<boolean | null> {
  if (moment === 'save' && known !== undefined && !asking) return Promise.resolve(known);
  return asking ??= (async () => {
    const s = api();
    if (!s?.persisted) return (known = null);
    try { if (await s.persisted()) { STORAGE_KEPT.set(true); return (known = true); } } catch { return (known = null); }
    if (STORAGE_KEPT.get() !== null && !askAgain(moment)) return (known = false);
    if (await denied()) { STORAGE_KEPT.set(false); return (known = false); }
    let ok = false;
    try { ok = !!(await s.persist?.()); } catch { ok = false; }
    STORAGE_KEPT.set(ok);
    STORAGE_ASKED.set({ at: Date.now(), starts: 0 });
    return (known = ok);
  })().finally(() => { asking = null; });
}
// a start counted (for asking again every few starts)
export function countStart() { const a = STORAGE_ASKED.get(); STORAGE_ASKED.set({ at: a.at || 0, starts: (a.starts || 0) + 1 }); }
// Safari (and every browser on an iPhone or iPad) clears a site's storage after seven days without a
// visit, unless it's on the Home Screen (or in the Dock on a Mac)
export function safariClears(): boolean {
  if (typeof navigator === 'undefined' || standalone()) return false;
  const ua = navigator.userAgent;
  const apple = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
  return apple || (/Safari\//.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Firefox/.test(ua));
}
// The Home Screen app on an iPad or iPhone keeps its own storage, apart from Safari's: the shows made
// in Safari aren't in it, and its first start looks like a first visit (R42-2). The way over: a backup.
export const HOME_SCREEN_STEPS = 'The Home Screen app starts empty (it keeps its own storage, apart from Safari), so carry your shows over: 1. Back up all shows, here in Safari. 2. Share, Add to Home Screen. 3. Open the LuxDMX icon, then Shows, Open a backup, and pick that file.';
