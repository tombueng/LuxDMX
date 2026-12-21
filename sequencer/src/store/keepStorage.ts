// Asking the browser to keep the shows for good (navigator.storage.persist). Without it a browser
// may clear them: Safari after seven days without a visit, Chrome when the disk runs short. Asked
// once (the first save, or a start with shows already here), the answer remembered; later starts
// only look (persisted() never asks anything). Not granted: the Shows dialog says so, calmly, with
// the backup right there.
import { STORAGE_KEPT } from './kept';

type Storage = { persisted?: () => Promise<boolean>; persist?: () => Promise<boolean> };
const api = (): Storage | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as unknown as { storage?: Storage }).storage);

let asking: Promise<boolean | null> | null = null;
// true: kept for good; false: the browser may clear them; null: this browser can't say
export function askToKeep(): Promise<boolean | null> {
  return asking ??= (async () => {
    const s = api();
    if (!s?.persisted) return null;
    try { if (await s.persisted()) { STORAGE_KEPT.set(true); return true; } } catch { return null; }
    if (STORAGE_KEPT.get() !== null) return false;        // asked before: the answer stands (it isn't kept now)
    let ok = false;
    try { ok = !!(await s.persist?.()); } catch { ok = false; }
    STORAGE_KEPT.set(ok);
    return ok;
  })();
}
// (tests: forget the one ask of this page)
export const resetAsk = () => { asking = null; };
