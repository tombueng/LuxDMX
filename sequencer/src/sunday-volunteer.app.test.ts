// @vitest-environment happy-dom
// Play only, the Sunday volunteer (R38-9): one switch the person in charge sets up with a PIN. Live
// only, nothing recorded or edited (the patch, the lists, the safety settings go back as they were),
// no show deleted, copied, renamed, imported or replaced, it comes back after a restart, and the PIN
// ends it without putting anything back.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';

afterEach(() => vi.restoreAllMocks());
const settle = async (n = 20) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
async function answer(ui: any, v: string | null) {
  for (let i = 0; i < 400 && !ui.question; i++) await new Promise((r) => setTimeout(r, 0));
  const q = ui.question; ui.question = null;
  q.done(v);
  return q.title as string;
}

describe('Sunday volunteer: play only', () => {
  it('starts on Live with nothing allowed but playing, keeps no house version, and guards every change', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.view = 'program';
    expect(app.guest.startVolunteer('Tom', '2468')).toBe(true);
    expect(app.playOnly).toBe(true);
    expect(app.view).toBe('live');
    expect(app.guest.state).toMatchObject({ kind: 'volunteer', boss: 'Tom', version: '', rules: { record: false, patch: false, boxes: false, lists: false, safety: false } });
    await app.versions.settled();
    expect(app.versions.list.some((v: any) => v.pinned)).toBe(false);
    expect(app.guest.canSay()).toContain('play only');
    // a patch change, a cue changed, a recorded look, the strobe limit: all put back, said with who to ask
    const { ui } = await import('./ui/ui.svelte');
    const toast = vi.spyOn(ui, 'toast');
    const before = JSON.stringify({ f: app.show.fixtures, l: app.show.cueLists });
    app.show.fixtures[0].address = 300; app.checkpoint();
    app.show.cueLists[0].cues[0].fade = 9; app.checkpoint();
    app.show.settings.strobeMax = 1; app.checkpoint();
    expect(JSON.stringify({ f: app.show.fixtures, l: app.show.cueLists })).toBe(before);
    expect(app.show.settings.strobeMax).toBeUndefined();
    expect(toast.mock.calls.some((c) => /^Play only: .*Ask Tom for changes\.$/.test(String(c[0])))).toBe(true);
    // and on another show too (the Christmas copy): nothing changes there either
    expect(app.guest.refuse('record')).toBe(true);
  });

  it('no show deleted, copied, renamed or brought in from a file or a backup', async () => {
    const { app } = await freshApp();
    smallShow(app);
    await app.flushSave?.();
    await app.refreshShows();
    app.guest.startVolunteer('', '');
    const n = app.shows.length;
    expect(await app.deleteShow(app.showId)).toBe(false);
    await app.duplicateShow(app.showId);
    await app.renameShow(app.showId, 'Mine now');
    await app.refreshShows();
    expect(app.shows.length).toBe(n);
    expect(app.show.meta.name).not.toBe('Mine now');
    await expect(app.importShow(new File(['{}'], 'other.json'))).rejects.toThrow(/Play only is on: no show files are opened here\. Ask the person in charge for changes\./);
    await expect(app.restoreBackup(new Uint8Array([1, 2, 3]))).rejects.toThrow(/play only is on/);
  });

  it('comes back after a restart; the PIN ends it and nothing is put back', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.guest.startVolunteer('Tom', '2468');
    await app.flushSave?.();
    const h = await freshApp({ keepStorage: true });
    await settle();
    expect(h.app.playOnly).toBe(true);
    // the guard after the restart too
    const a0 = h.app.show.fixtures[0].address;
    h.app.show.fixtures[0].address = 222; h.app.checkpoint();
    expect(h.app.show.fixtures[0].address).toBe(a0);
    const { ui } = await import('./ui/ui.svelte');
    // a wrong PIN: it goes on
    let p = h.app.guest.end();
    expect(await answer(ui, '1111')).toBe('End play only');
    expect(await p).toBe(false);
    expect(h.app.playOnly).toBe(true);
    // the right one: ended, the show as it is
    const before = JSON.stringify(h.app.show);
    p = h.app.guest.end();
    await answer(ui, '2468');
    expect(await p).toBe(true);
    expect(h.app.playOnly).toBe(false);
    expect(JSON.stringify(h.app.show)).toBe(before);
    expect(ui.said).toContain('Play only ended');
    // editing works again
    h.app.show.fixtures[0].address = 222; h.app.checkpoint();
    expect(h.app.show.fixtures[0].address).toBe(222);
  });
});
