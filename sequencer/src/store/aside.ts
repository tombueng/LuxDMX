// Shows kept aside in localStorage (R38-1). When the browser's store (IndexedDB) refuses a show's
// save (full) while localStorage still has room, the only copy of the latest edits is the quick copy
// (`luxdmx.seq.show`), and that one belongs to whichever show is open: opening another show used to
// write over it, and the edits were gone without a word. Now, before another show opens, the open
// show's quick copy is put aside (`luxdmx.seq.aside.<show id>`, kept.ts), where no other show writes.
// It comes back when that show is opened again, counts in Shows and in a backup, and goes the moment
// the store takes the show again.
import type { ShowMeta } from './shows';
import { SHOW_ASIDE } from './kept';

export interface Aside { meta: ShowMeta; text: string; at: string }

// false: there was no room for it either (the caller asks before going on)
export const putAside = (meta: ShowMeta, text: string): boolean => SHOW_ASIDE.of(meta.id).set({ meta: meta as unknown as Record<string, unknown>, text, at: new Date().toISOString() });
export function getAside(id: string): Aside | undefined {
  const a = SHOW_ASIDE.of(id).get() as Aside | null;
  return a && a.meta?.id === id ? a : undefined;
}
export const dropAside = (id: string) => SHOW_ASIDE.of(id).remove();
export const asideIds = (): string[] => SHOW_ASIDE.members();
export const allAside = (): Aside[] => asideIds().map(getAside).filter((a): a is Aside => !!a);
