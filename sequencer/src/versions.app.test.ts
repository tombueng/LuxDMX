// @vitest-environment happy-dom
// Versions (R30-3): older copies of the show kept by themselves (as it opened, every 15 minutes
// of edits, before big changes), what changed since one (R30-4), and going back to one as a
// single Undo with the show as it was kept as well. (No IndexedDB here: the versions are kept in
// memory, as in a browser that blocks it.)
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';

afterEach(() => vi.useRealTimers());

describe('versions of a show', () => {
  it('the first change of a session keeps the show as it opened; then one every 15 minutes of edits', async () => {
    const { app } = await freshApp();
    smallShow(app);
    await app.versions.settled();
    expect(app.versions.list.length).toBe(1);
    expect(app.versions.list[0].why).toBe('session');
    expect(app.versions.list[0].cues).toBe(0);                       // (as it opened: empty)
    expect(app.versions.memoryOnly).toBe(true);
    // more edits within 15 minutes: no more versions
    app.show.cueLists[0].cues[0].fade = 2; app.checkpoint();
    app.show.cueLists[0].cues[0].fade = 3; app.checkpoint();
    await app.versions.settled();
    expect(app.versions.list.length).toBe(1);
    // 16 minutes later, the next edit keeps the show as it was before it
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 16 * 60_000);
    app.show.cueLists[0].cues[0].fade = 4; app.checkpoint();
    await app.versions.settled();
    expect(app.versions.list.length).toBe(2);
    expect(app.versions.list[0].why).toBe('timed');
    expect(app.versions.list[0].cues).toBe(2);
    vi.restoreAllMocks();
  });

  it('kept before Renumber and by hand; the same show twice in a row is one version (unless by hand)', async () => {
    const { app } = await freshApp();
    smallShow(app);
    await app.versions.settled();
    app.show.cueLists[0].cues[1].num = 7; app.checkpoint();
    app.renumberCues('L');
    await app.versions.settled();
    expect(app.versions.list[0].why).toBe('renumber');
    expect(app.versions.list[0].label).toBe('Before renumbering Moods');
    const n = app.versions.list.length;
    await app.keepVersionNow(); await app.keepVersionNow();
    expect(app.versions.list.length).toBe(n + 2);
    expect(app.versions.list[0].why).toBe('hand');
  });

  it('what changed since a version: the cue, its light and its level', async () => {
    const { app } = await freshApp();
    smallShow(app);
    await app.keepVersionNow();
    const v = app.versions.list[0];
    app.show.cueLists[0].cues[1].values.p1 = { intensity: 0.8 };
    app.show.cueLists[0].cues[1].fade = 6;
    const c = await app.compareVersion(v.id);
    const late = c.changes.find((x: any) => x.cue === 'c2');
    expect(late.title).toBe('Cue 2 “Late”');
    expect(late.details).toContain('P1: 50 % → 80 %');
    expect(late.details).toContain('fade 0 s → 6 s');
    expect(c.changes.length).toBe(1);
  });

  it('going back to a version: the show is as it was, the one before is kept, and one Undo is exact', async () => {
    const { app } = await freshApp();
    smallShow(app);
    await app.keepVersionNow('Before the dress');
    const v = app.versions.list[0];
    const then = JSON.stringify(app.show);
    app.show.cueLists[0].cues[0].name = 'Changed at the dress';
    app.show.fixtures[1].address = 40;
    app.show.outputs.devices.push({ host: '10.0.0.9' });            // (a box: this computer's, stays)
    app.checkpoint();
    const before = JSON.stringify(app.show);
    expect(await app.restoreVersion(v.id)).toBe(true);
    await app.versions.settled();
    expect(app.show.cueLists[0].cues[0].name).toBe('Warm');
    expect(app.show.fixtures[1].address).toBe(2);
    expect(app.show.outputs.devices.map((d: any) => d.host)).toContain('10.0.0.9');
    const back = JSON.parse(JSON.stringify(app.show)), was = JSON.parse(then);
    back.outputs.devices = was.outputs.devices; back.meta = was.meta;
    expect(JSON.stringify(back)).toBe(JSON.stringify(was));
    expect(app.versions.list[0].why).toBe('restore');
    expect(app.versions.list[0].label).toMatch(/^Before going back to today \d/);
    // the kept one is exactly the show as it was before going back
    const c = await app.compareVersion(app.versions.list[0].id);
    expect(c.changes.some((x: any) => x.cue === 'c1' && x.details.includes('name “Changed at the dress” → “Warm”'))).toBe(true);
    app.undo();
    expect(JSON.stringify(app.show)).toBe(before);
  });

  it('at most 40 a show, the oldest go first (kept by hand: pinned, never, R35-6); deleting them goes for all of them', async () => {
    const { app } = await freshApp();
    smallShow(app);
    await app.keepVersionNow('mine');
    for (let i = 0; i < 45; i++) { app.show.cueLists[0].cues[0].fade = i; app.checkpoint(); await app.versions.keep(app.showId, app.lastSnap, 'timed', `v${i}`); }
    const auto = app.versions.list.filter((v: { pinned?: true }) => !v.pinned);
    expect(auto.length).toBe(40);
    expect(auto[0].label).toBe('v44');
    expect(auto.at(-1).label).toBe('v5');
    expect(app.versions.list.filter((v: { pinned?: true }) => v.pinned).map((v: { label?: string }) => v.label)).toEqual(['mine']);
    // (deleteShow calls this after the show's own record; no IndexedDB for shows here)
    const { listVersions, deleteVersions } = await import('./store/versions');
    await deleteVersions(app.showId);
    expect(await listVersions(app.showId)).toEqual([]);
  });
  it('a version asked for that the browser can\'t keep is said, not a button that does nothing', async () => {
    vi.doMock('./store/versions', async (orig) => ({ ...(await orig<typeof import('./store/versions')>()), putVersion: () => Promise.reject(new Error('QuotaExceededError')) }));
    try {
      const { app } = await freshApp();
      smallShow(app);
      const { ui } = await import('./ui/ui.svelte');
      const warn = vi.spyOn(ui, 'warn');
      const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(await app.keepVersionNow()).toBeUndefined();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("Couldn't keep a version"), 10000);
      expect(quiet).toHaveBeenCalled();
    } finally { vi.doUnmock('./store/versions'); vi.restoreAllMocks(); }
  });
});
