// @vitest-environment happy-dom
// The first visit (R37-1, R37-2): the demo the app opens on starts at once and never waits for its
// 7 MB song; the song joining late never replaces or changes anything the person did meanwhile (an
// own show, an edit, a box, on stage); the other demos' songs don't come down by themselves.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp } from './app.harness';

// fetch held until the test lets it go: an MP3's first bytes (enough for isAudio) or a refusal
function slowSongs() {
  const asked: string[] = [];
  let release: (ok: boolean) => void = () => {};
  const gate = new Promise<boolean>((r) => { release = r; });
  vi.stubGlobal('fetch', async (u: string) => {
    asked.push(String(u));
    const ok = await gate;
    if (!ok) throw new TypeError('blocked');
    return new Response(new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3]), { headers: { 'content-type': 'audio/mpeg' } });
  });
  return { asked, release: (ok = true) => release(ok) };
}
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
afterEach(() => { vi.unstubAllGlobals(); });

describe('R37-2 the opening demo doesn\'t wait for its song', () => {
  it('opens and plays at once, cued to the song, and says the song is on its way', async () => {
    const { app } = await freshApp({ output: 'blind' });
    const net = slowSongs();
    const { openDemo } = await import('./ui/startDemo');
    expect(await openDemo(false)).toBe(true);
    expect(app.show.fixtures.length).toBeGreaterThan(200);
    expect(app.timeline.playing).toBe(true);
    expect(app.show.timeline.demo).toBeFalsy();               // (the song's cues, not the demo beat's)
    expect(app.show.timeline.audio).toBeUndefined();
    expect(app.timeline.coming?.title).toBe('Ready To Go');
    expect(app.canUndo).toBe(false);
    await settle();
    expect(net.asked.length).toBe(1);                          // (the demo's own song, nothing else)
    net.release(false);
  });
  it('the song in: it joins the demo as it came, no undo step, no other show', async () => {
    const { app } = await freshApp({ output: 'blind' });
    const net = slowSongs();
    const { openDemo } = await import('./ui/startDemo');
    await openDemo(false);
    const id = app.showId, join = vi.fn(async (_f: File, _show: string) => true);
    app.timeline.joinSong = join;
    net.release(true);
    await settle();
    expect(join).toHaveBeenCalledTimes(1);
    expect(join.mock.calls[0][1]).toBe(id);
    expect(app.showId).toBe(id);
    expect(app.canUndo).toBe(false);
    expect(app.timeline.coming).toBeNull();
    // (only the demo's song came down: the others wait to be asked for, R37-2)
    expect(net.asked.every((u) => u.includes('ready-to-go') || u.includes('1101668'))).toBe(true);
  });
  it('with data saver on: the demo beat, nothing downloaded', async () => {
    const { app } = await freshApp({ output: 'blind' });
    const net = slowSongs();
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { connection: { saveData: true } }));
    const { openDemo, leanLine } = await import('./ui/startDemo');
    expect(leanLine(true)).toBe(true);
    await openDemo(false);
    expect(app.show.timeline.demo).toBe(true);
    expect(app.timeline.coming).toBeNull();
    await settle();
    expect(net.asked).toEqual([]);
  });
  it('a lean line: mobile and 3G only hold back the extra songs, data saver and 2G the demo\'s own too', async () => {
    await freshApp({ output: 'blind' });
    const { leanLine } = await import('./ui/startDemo');
    const on = (c: object) => vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { connection: c }));
    on({ type: 'cellular', effectiveType: '4g' }); expect([leanLine(), leanLine(true)]).toEqual([true, false]);
    on({ effectiveType: '3g' }); expect([leanLine(), leanLine(true)]).toEqual([true, false]);
    on({ effectiveType: '2g' }); expect([leanLine(), leanLine(true)]).toEqual([true, true]);
    on({ type: 'wifi', effectiveType: '4g' }); expect([leanLine(), leanLine(true)]).toEqual([false, false]);
    on(undefined as unknown as object); expect(leanLine()).toBe(false);
  });
});

describe('R37-1 the late song never replaces what the person did', () => {
  it('an own show made meanwhile stays (the song goes on nothing, the demo beat isn\'t swapped in)', async () => {
    const { app } = await freshApp({ output: 'blind' });
    const net = slowSongs();
    const { openDemo } = await import('./ui/startDemo');
    await openDemo(false);
    await app.newShow();
    app.show.fixtures.push({ id: 'p1', name: 'P1', typeId: 'gen-rgb', mode: '', universe: 0, address: 1, x: 0.2, y: 0.2 });
    const mine = app.showId, join = vi.fn(async (_f: File, _show: string) => true);
    app.timeline.joinSong = join;
    net.release(true);
    await settle();
    expect(join).not.toHaveBeenCalled();
    expect(app.showId).toBe(mine);
    expect(app.show.fixtures.length).toBe(1);
  });
  it('an edit to the demo: the song doesn\'t go on it, and a failed song doesn\'t swap it for the beat', async () => {
    const { app } = await freshApp({ output: 'blind' });
    const net = slowSongs();
    const { openDemo } = await import('./ui/startDemo');
    await openDemo(false);
    const id = app.showId;
    app.checkpoint(); app.show.fixtures[0].name = 'Mine now'; app.markDirty(0); app.checkpoint();
    expect(app.canUndo).toBe(true);
    net.release(false);
    await settle(60);
    expect(app.showId).toBe(id);
    expect(app.show.fixtures[0].name).toBe('Mine now');
  });
  it('the song not coming, the demo untouched: the demo beat version, with sound', async () => {
    const { app } = await freshApp({ output: 'blind' });
    const net = slowSongs();
    const { openDemo } = await import('./ui/startDemo');
    await openDemo(false);
    const id = app.showId;
    net.release(false);
    await settle(60);
    expect(app.showId).not.toBe(id);
    expect(app.show.timeline.demo).toBe(true);
    expect(app.shows.some((s: { id: string }) => s.id === id)).toBe(false);   // (not a second copy)
  });
  it('on stage meanwhile: no beat version swapped in, the stage keeps its show', async () => {
    const { app } = await freshApp({ output: 'blind' });
    const net = slowSongs();
    const { openDemo } = await import('./ui/startDemo');
    await openDemo(false);
    const id = app.showId;
    app.setOutput('live');
    net.release(false);
    await settle(60);
    expect(app.showId).toBe(id);
  });
  it('the opening never starts once something was done before it got going (a dialog, on stage, another show)', async () => {
    const { app } = await freshApp({ output: 'blind' });
    slowSongs();
    const { openDemo } = await import('./ui/startDemo');
    const { ui } = await import('./ui/ui.svelte');
    const p = openDemo(false);
    ui.modal = 'myLights';
    expect(await p).toBe(false);
    expect(app.show.fixtures.length).toBe(0);
    ui.modal = null;
    app.setOutput('live');
    expect(await openDemo(false)).toBe(false);
    expect(app.show.fixtures.length).toBe(0);
  });
  it('Play the demo with its intro (Shows) while the stage is lit asks first; No keeps the show', async () => {
    const { app } = await freshApp();
    const { ui } = await import('./ui/ui.svelte');
    const { openDemo } = await import('./ui/startDemo');
    slowSongs();
    app.show.fixtures.push({ id: 'p1', name: 'P1', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.2, y: 0.2 });
    app.engine.programmer = { p1: { intensity: 1 } };
    const id = app.showId;
    const choose = vi.spyOn(ui, 'choose').mockResolvedValue(null);
    expect(await openDemo(false, true)).toBe(false);
    expect(choose).toHaveBeenCalled();
    expect(app.showId).toBe(id);
  });
});
