// @vitest-environment happy-dom
// What review 7 ran into: a look pressed by hand while a song plays.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

describe('a look pressed while a song plays', () => {
  it('says when the song takes it back, and Pause the song keeps it', async () => {
    const { app } = await freshApp(), { emptyShow } = await import('./model/format'), { ui } = await import('./ui/ui.svelte');
    const s = emptyShow('S');
    const cue = (id: string) => ({ id, name: id, values: {}, fade: 0, advance: { mode: 'manual' } });
    s.cueLists = [{ id: 'L', name: 'Looks', cues: [cue('a'), cue('b'), cue('c')], end: 'stop' }] as never;
    s.timeline = { duration: 60, items: [{ id: 't1', at: 0, lane: 'list:L', do: { type: 'cue', list: 'L', cue: 'a' } }, { id: 't2', at: 10, lane: 'list:L', do: { type: 'cue', list: 'L', cue: 'b' } }] } as never;
    app.replaceShow(s);
    const T = app.timeline as unknown as { playing: boolean; position: number; pause: () => void };
    T.playing = true; T.position = 4;
    ui.toastText = '';
    app.fireWidget({ id: 'w', type: 'cue', list: 'L', cue: 'c' } as never, true);
    expect(ui.toastText).toContain('comes in 6 s and takes over');
    expect(ui.toastAction?.label).toBe('Pause the song');
    // not on a list the song doesn't play, and not at every tap
    ui.toastText = '';
    app.fireWidget({ id: 'w', type: 'cue', list: 'L', cue: 'a' } as never, true);
    expect(ui.toastText).toBe('');
  });
});
