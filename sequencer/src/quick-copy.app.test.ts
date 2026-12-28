// @vitest-environment happy-dom
// A show too big for the browser's quick copy (R46-12): localStorage holds about 5 M characters a
// site; the quick copy of a bigger show is refused. That's said once and in Shows for as long as it
// lasts, the show is still saved (IndexedDB), the old copy doesn't stay, and a text that long isn't
// tried again on every save (5 MB written for nothing).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';

const db = new Map<string, string>();
function memoryStore() {
  vi.doMock('./store/shows', () => ({
    setOnBlocked: () => {},
    storeOpened: () => true,
    listShows: async () => [],
    readShow: async (id: string) => db.get(id),
    writeShow: async (m: { id: string }, json: string) => { db.set(m.id, json); },
    deleteShow: async (id: string) => { db.delete(id); },
    listMyTypes: async () => [],
    saveMyType: async () => {},
    deleteMyType: async () => {},
  }));
}
afterEach(() => { vi.doUnmock('./store/shows'); vi.restoreAllMocks(); });
const settle = async (n = 10) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

describe('R46-12 the quick copy past its room', () => {
  it('said once, in Shows, still saved, and not tried again for every save', async () => {
    memoryStore();
    const { app } = await freshApp();
    const { ui } = await import('./ui/ui.svelte');
    smallShow(app); app.checkpoint(); await app.flushSave(); await settle();
    expect(localStorage.getItem('luxdmx.seq.show')).toContain('"fixtures"');
    // (the browser's limit: 3 M characters here)
    const real = localStorage.setItem.bind(localStorage);
    let tries = 0;
    vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === 'luxdmx.seq.show') { tries++; if (v.length > 3_000_000) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }
      return real(k, v);
    });
    (app.show.meta as any).client = 'x'.repeat(3_500_000); app.checkpoint(); await app.flushSave(); await settle();
    expect(app.saved).toBe(true);
    expect(db.get(app.showId)).toContain('xxxx');
    expect(localStorage.getItem('luxdmx.seq.show')).toBeNull();        // (no old copy left to be taken for it)
    expect(app.quickBig).toBeGreaterThan(3_500_000);
    const said = ui.warns.filter((w: any) => w.text.includes("too big for the browser's quick copy"));
    expect(said).toHaveLength(1);
    expect(said[0].text).toMatch(/\(3\.5 MB, about 5 fit\)/);
    expect(said[0].action?.label).toBe('Back up all shows');
    // more edits: not said again, and the 3.5 MB not written again
    const t = tries;
    (app.show.meta as any).client += 'y'; app.checkpoint(); await app.flushSave(); await settle();
    expect(tries).toBe(t);
    expect(ui.warns.filter((w: any) => w.text.includes('too big')).length).toBe(1);
    // small again: the quick copy is back, Shows says nothing more
    (app.show.meta as any).client = 'short'; app.checkpoint(); await app.flushSave(); await settle();
    expect(localStorage.getItem('luxdmx.seq.show')).toContain('short');
    expect(app.quickBig).toBe(0);
  });
});
