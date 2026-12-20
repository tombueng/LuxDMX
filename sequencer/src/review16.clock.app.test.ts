// @vitest-environment happy-dom
// Review 16: the wall clock jumps (NTP corrects a laptop that was 40 s fast) and then the tab is
// reloaded (a crash, F5) while a song plays at 1:00.
import { describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow, settle } from './app.harness';

describe('wall-clock jump between the last save and a reload', () => {
  it('the song picks up where it was (not 40 s earlier, replaying what happened in between)', async () => {
    let r = await freshApp();
    smallShow(r.app);
    r.app.show.timeline = { duration: 180, items: [{ id: 't1', at: 30, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c2' } }] };
    r.app.timeline.seek(60);
    await r.app.timeline.play(false); await settle(20);
    r.app.jump('L', 1);
    r.app.pbAt = -1e9; r.tick(3);
    expect(r.app.timeline.playing).toBe(true);
    r.app.checkpoint();
    r.app.channel?.close();
    const now = Date.now();
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => now - 40_000);   // NTP pulls the clock back 40 s
    try {
      r = await freshApp({ keepStorage: true });
      await settle(20); r.tick(2);
      const pos = Math.round(r.app.timeline.position);
      expect(pos, 'resumed at 60 - 40 = 20 s: the song jumps back and replays 40 s of its moments').toBeGreaterThanOrEqual(59);
    } finally { spy.mockRestore(); }
  });
});

describe('tab crashed (Aw, Snap) and reloaded 90 s later', () => {
  it('the song and following the music come back too, not only the cues', async () => {
    let r = await freshApp();
    smallShow(r.app);
    r.app.show.timeline = { duration: 300, items: [{ id: 't1', at: 30, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c2' } }] };
    r.app.timeline.seek(60);
    await r.app.timeline.play(false); await settle(20);
    r.app.jump('L', 1);
    r.app.pbAt = -1e9; r.tick(3);
    r.app.checkpoint();
    r.app.channel?.close();
    const now = Date.now();
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => now + 90_000);
    try {
      r = await freshApp({ keepStorage: true });
      await settle(20);
      await vi.waitFor(() => { r.tick(1); expect(r.app.timeline.playing).toBe(true); }, { timeout: 5000, interval: 100 });
      r.tick(2);
      expect({ cue: r.app.status.L?.cue, songPlaying: r.app.timeline.playing, pos: Math.round(r.app.timeline.position) }, 'a crashed tab reloaded 90 s later: the song carries on too')
        .toEqual({ cue: 'c2', songPlaying: true, pos: 150 });
    } finally { spy.mockRestore(); }
  });
});
