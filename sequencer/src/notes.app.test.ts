// @vitest-environment happy-dom
// The designer's notes during a run (R30-5): taken at the cue on stage without anything on stage
// changing, their own list (not the cue's standby note), ticked off, a run name, one Undo each.
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';

describe('designer notes', () => {
  it('a note during a run: the cue on stage filled in, the output goes on as it was, Undo takes it back', async () => {
    const { app, sent, tick } = await freshApp();
    smallShow(app);
    app.jump('L', 1);
    tick(5);
    const at = app.noteCueNow();
    expect(at).toEqual({ list: 'L', cue: 'c2', label: '2 Late' });
    const out = () => { sent.length = 0; tick(3); return sent.at(-1)?.data.slice(0, 2); };
    const before = out();
    app.setNotesRun('Dress 2');
    const n = app.addNote('  warmer, 3 s slower  ', at);
    expect(n).toMatchObject({ text: 'warmer, 3 s slower', list: 'L', cue: 'c2', label: '2 Late', run: 'Dress 2' });
    expect(app.engine.status('L')).toMatchObject({ running: true, at: 1 });
    expect(out()).toEqual(before);
    // (not the cue's own note: that's the operator's standby)
    expect(app.show.cueLists[0].cues[1].note).toBeUndefined();
    expect(app.addNote('   ')).toBeNull();
    app.undo();
    expect(app.show.notes).toBeUndefined();
    app.redo();
    expect(app.show.notes.length).toBe(1);
  });

  it('nothing playing: a note without a cue; tick, change, delete (with Undo in its message)', async () => {
    const { app } = await freshApp();
    smallShow(app);
    expect(app.noteCueNow()).toBeNull();
    const n = app.addNote('house lights too bright');
    expect(n.cue).toBeUndefined(); expect(n.run).toBeUndefined();
    app.tickNote(n.id, true);
    expect(app.show.notes[0].done).toBe(true);
    app.tickNote(n.id, false);
    expect('done' in app.show.notes[0]).toBe(false);
    app.editNote(n.id, 'house lights at 30');
    expect(app.show.notes[0].text).toBe('house lights at 30');
    app.deleteNote(n.id);
    expect(app.show.notes).toBeUndefined();
    app.undo();
    expect(app.show.notes[0].text).toBe('house lights at 30');
  });

  it('what changed since a version says the notes', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.addNote('one');
    await app.keepVersionNow();
    const v = app.versions.list[0];
    app.tickNote(app.show.notes[0].id, true);
    app.addNote('two');
    const c = await app.compareVersion(v.id);
    expect(c.changes.find((x: any) => x.title === 'The designer’s notes').details).toEqual(['1 new, 1 ticked off']);
  });
});
