// @vitest-environment happy-dom
// Handing over between volunteers (R38-8): the normal version ("Normal Sunday") and how much the show
// changed since it, who's on today on the versions, and a new session after 12 hours of nothing
// (a booth laptop left open all week).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { IDLE_MS } from './app/versions.svelte';

afterEach(() => vi.restoreAllMocks());

describe('handover between volunteers', () => {
  it('the normal version: changes since it are counted, with who made them; Back to it brings the count to 0', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const v = await app.keepVersionNow();
    await app.versions.setNormal(v.id, 'Normal Sunday');
    expect(app.versions.list.find((x: any) => x.id === v.id)).toMatchObject({ normal: true, pinned: true, label: 'Normal Sunday' });
    // Anna changes two cues
    await app.rota.set('Anna');
    app.show.cueLists[0].cues[0].fade = 4; app.checkpoint();
    app.show.cueLists[0].cues[1].name = 'Later'; app.checkpoint();
    await app.versions.settled();
    await app.rota.look();
    expect(app.rota.since).toMatchObject({ id: v.id, label: 'Normal Sunday', count: 2 });
    expect(app.rota.since.names).toEqual(['Anna']);
    // back to it: one Undo, the count is 0 again
    expect(await app.restoreVersion(v.id)).toBe(true);
    await app.versions.settled();
    await app.rota.look();
    expect(app.rota.since.count).toBe(0);
    // only one normal one per show
    const w = await app.keepVersionNow();
    await app.versions.setNormal(w.id, 'Christmas');
    expect(app.versions.list.filter((x: any) => x.normal).map((x: any) => x.label)).toEqual(['Christmas']);
    // unpinned, it's not the normal one any more (it could go for the limits)
    await app.versions.pin(w.id, false);
    expect(app.versions.list.some((x: any) => x.normal)).toBe(false);
  });

  it("who's on today goes on the versions; a name given later goes on this session's versions too", async () => {
    const { app } = await freshApp();
    smallShow(app);
    await app.versions.settled();
    const first = app.versions.list[0];
    expect(first.why).toBe('session');
    expect(first.by).toBeUndefined();
    await app.rota.set('Ben');
    await app.versions.settled();
    expect(app.versions.list.find((x: any) => x.id === first.id).by).toBe('Ben');
    const m = await app.keepVersionNow();
    expect(m.by).toBe('Ben');
    // kept in this browser for the next reload, not past 12 hours of nothing
    const { WHO_ON } = await import('./store/kept');
    expect(WHO_ON.get()?.name).toBe('Ben');
  });

  it('asks who is on once a session, only where names help (a normal version)', async () => {
    const { app } = await freshApp();
    const { ui } = await import('./ui/ui.svelte');
    const toast = vi.spyOn(ui, 'toast');
    smallShow(app);
    app.show.cueLists[0].cues[0].fade = 2; app.checkpoint();
    await app.versions.settled();
    expect(toast.mock.calls.some((c) => String(c[0]).startsWith("Who's on today?"))).toBe(false);
    const v = await app.keepVersionNow();
    await app.versions.setNormal(v.id, 'Normal Sunday');
    app.show.cueLists[0].cues[0].fade = 3; app.checkpoint();
    app.show.cueLists[0].cues[0].fade = 4; app.checkpoint();
    expect(toast.mock.calls.filter((c) => String(c[0]).startsWith("Who's on today?")).length).toBe(1);
  });

  it('a tab left open all week: after 12 hours of nothing the next change keeps a new session version, and the name is forgotten', async () => {
    const { app } = await freshApp();
    smallShow(app);
    await app.rota.set('Carla');
    await app.versions.settled();
    const sessions = () => app.versions.list.filter((x: any) => x.why === 'session').length;
    expect(sessions()).toBe(1);
    app.show.cueLists[0].cues[0].fade = 2; app.checkpoint();
    await app.versions.settled();
    expect(sessions()).toBe(1);
    // a week later, Sunday: a click, then a change
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + IDLE_MS + 60_000);
    app.activity();
    expect(app.rota.name).toBe('');
    app.show.cueLists[0].cues[0].fade = 5; app.checkpoint();
    await app.versions.settled();
    expect(sessions()).toBe(2);
    expect(app.versions.list[0]).toMatchObject({ why: 'session', cues: 2 });
    expect(app.versions.list[0].by).toBeUndefined();
    // a short gap is no new session
    vi.spyOn(Date, 'now').mockReturnValue(now + IDLE_MS + 3 * 3_600_000);
    app.activity();
    app.show.cueLists[0].cues[0].fade = 6; app.checkpoint();
    await app.versions.settled();
    expect(sessions()).toBe(2);
  });
});
