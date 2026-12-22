// @vitest-environment happy-dom
// A play's cue that starts a song of the set (R22-8): GO into it plays the song with its timed cues
// (from its start or from a part), a jump by hand onto it doesn't, the song's own cues never start it
// again, and a song that isn't there is said.
import { describe, expect, it } from 'vitest';
import { freshApp, settle, smallShow } from './app.harness';
import { mendShow } from './model/mend';
import { emptyShow } from './model/format';
import { actionText } from './model/actions';
import type { Timeline, TimelineItem } from './model/timeline';
import type { Show } from './model/types';

const manual = { mode: 'manual' as const };
const goto = (id: string, at: number, list: string, cue: string): TimelineItem => ({ id, at, lane: `list:${list}`, do: { do: 'goto', list, cue } });

async function show(action: Record<string, unknown> = { do: 'song', song: 1 }) {
  const h = await freshApp();
  const { app } = h;
  smallShow(app);
  app.show.cueLists.push({ id: 'P', name: 'Play', end: 'stop', play: true, cues: [
    { id: 'p1', name: 'Scene 1', values: { p1: { intensity: 0.2 } }, fade: 0, advance: manual },
    { id: 'p2', name: 'Opening number', values: { p1: { intensity: 0.5 } }, fade: 0, advance: manual, actions: [action] },
    { id: 'p3', name: 'Scene 2', values: { p1: { intensity: 0.8 } }, fade: 0, advance: manual },
  ] });
  const one: Timeline = { name: 'Walk-in', duration: 20, items: [] };
  const two: Timeline = { name: 'Opening', duration: 20, items: [goto('a', 0.5, 'L', 'c2')], sections: [{ name: 'Intro', at: 0 }, { name: 'Chorus', at: 8 }] };
  app.show.timeline = one;
  app.show.setlist = { before: [], after: [two] };
  app.checkpoint();
  const wait = async () => { for (let i = 0; i < 20 && !app.timeline.playing; i++) { await settle(); await new Promise((r) => setTimeout(r, 10)); } };
  return { ...h, wait };
}

describe('a play cue starts a song', () => {
  it('GO into the cue: that song is up and playing, from its start', async () => {
    const { app, tick, wait } = await show();
    app.jump('P', 0); tick(2);
    app.go('P'); tick(2);
    await wait();
    expect(app.show.timeline.name).toBe('Opening');
    expect(app.timeline.playing).toBe(true);
    expect(app.timeline.position).toBeLessThan(2);
    expect(app.engine.status('P').index).toBe(1);          // the play stays on its cue; GO goes on with it
    await new Promise((r) => setTimeout(r, 400));            // (a GO right after the last one is a double press)
    app.go('P'); tick(2);
    expect(app.engine.status('P').index).toBe(2);
    app.timeline.pause();
  });
  it('from a part: the song starts at that part', async () => {
    const { app, tick, wait } = await show({ do: 'song', song: 1, part: 'Chorus' });
    app.jump('P', 0); tick(2);
    app.go('P'); tick(2);
    await wait();
    expect(app.timeline.playing).toBe(true);
    expect(app.timeline.position).toBeGreaterThanOrEqual(8);
    app.timeline.pause();
  });
  it('a jump by hand onto the cue (a rehearsal) doesn\'t start the music', async () => {
    const { app, tick } = await show();
    app.jump('P', 1); tick(2);
    await settle(); await new Promise((r) => setTimeout(r, 50));
    expect(app.timeline.playing).toBe(false);
    expect(app.show.timeline.name).toBe('Walk-in');
  });
  it('a song that isn\'t in the set: nothing starts', async () => {
    const { app, tick } = await show({ do: 'song', song: 5 });
    app.jump('P', 0); tick(2);
    app.go('P'); tick(2);
    await settle(); await new Promise((r) => setTimeout(r, 50));
    expect(app.timeline.playing).toBe(false);
  });
  it('in words, and a file\'s action is mended', async () => {
    const { app } = await show();
    expect(actionText(app.show, { do: 'song', song: 1, part: 'Chorus' })).toBe('play the song Opening from Chorus');
    expect(actionText(app.show, { do: 'song' })).toBe('play the song Walk-in');
    const s = JSON.parse(JSON.stringify(app.show));
    s.cueLists.find((l: any) => l.id === 'P').cues[1].actions = [{ do: 'song', song: 'two', part: 3 }];
    const notes: string[] = [];
    const a = (mendShow(s, notes, emptyShow()).cueLists.find((l: any) => l.id === 'P') as any).cues[1].actions[0];
    expect(a.do).toBe('song');
    expect(a.part).toBeUndefined();
    expect(notes.join(' ')).toMatch(/part/);
  });
});

describe('a cue that plays a song follows it when the set changes', () => {
  type App = { show: Show };
  const cueOf = (app: App) => app.show.cueLists.find((l) => l.id === 'P')!.cues.find((c) => c.id === 'p2')!;
  const songOf = (app: App) => { const a = cueOf(app).actions?.find((x) => x.do === 'song'); return a && a.do === 'song' ? a.song : undefined; };
  it('moved, a song added before it, and the song gone', async () => {
    const { app } = await show();
    const { moveSong, addSong, removeSong } = await import('./model/timeline');
    moveSong(app.show, 1, 0);
    expect(songOf(app)).toBe(0);
    addSong(app.show, { name: 'New', duration: 10, items: [] }, 0);
    expect(songOf(app)).toBe(1);
    removeSong(app.show, 1);
    expect(songOf(app)).toBeUndefined();
    expect(cueOf(app).actions).toBeUndefined();
  });
});
