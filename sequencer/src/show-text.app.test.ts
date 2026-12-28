// @vitest-environment happy-dom
// The show as text piece by piece (app/showText.ts, R46-1) and the output thread's copy from the
// pieces (output/showParts.ts, R46-5): always exactly JSON.stringify of the live show, whatever
// changed and however; the thread's copy is the same show; unchanged pieces keep their objects.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { ShowFromParts } from './output/showParts';
// (from the app's own module graph: freshApp loads the app anew, Svelte with it, and a piece made by
// another copy of Svelte's runtime never sees the app's proxies)
const fresh = async () => ({ ...(await import('./app/showText')), ...(await import('svelte/internal/client')), ...(await import('./content/demo')) });

async function rig() {
  const { app } = await freshApp();
  expect(app.addFixtures('gen-spotgobo', '', 4, 0, 'Spot')).toBe('');
  expect(app.addFixtures('gen-bar16', '', 3, 1, 'Bar')).toBe('');
  const f = app.show.fixtures;
  for (const n of ['A', 'B']) {
    const l = app.newList(n);
    for (let i = 0; i < 5; i++) l.cues.push({ id: `${n}${i}`, name: `${n} ${i}`, values: Object.fromEntries(f.map((x: any) => [x.id, { intensity: i / 5 }])), fade: 1, advance: { mode: 'manual' } });
  }
  app.checkpoint();
  return app;
}
const same = (app: any) => expect(app.showJson()).toBe(JSON.stringify(app.show));

describe('the show as text, piece by piece', () => {
  it('is JSON.stringify of the show after every kind of change', async () => {
    const app = await rig();
    same(app);
    app.show.fixtures[1].name = 'Renamed'; same(app);
    const [a, b] = app.show.cueLists.slice(-2);
    a.cues[2].values[app.show.fixtures[0].id] = { intensity: 1, color: { r: 1, g: 0, b: 0 } }; same(app);
    a.cues.splice(1, 1); same(app);
    const moved = a.cues.splice(0, 1)[0]; b.cues.unshift(moved); same(app);          // (the same cue in another list)
    b.cues.reverse(); same(app);
    a.name = 'Songs'; a.end = 'loop'; same(app);
    delete a.end; same(app);
    (a as any).extra = undefined; same(app);                     // (a key with nothing: left out, as JSON does)
    app.show.settings.stageMoves = !app.show.settings.stageMoves; same(app);
    (app.show as any).timeline = { items: [] }; same(app);
    delete (app.show as any).timeline; same(app);
    app.show.cueLists.pop(); same(app);
    app.show.cueLists.push({ id: 'n', name: 'New', end: 'stop', cues: [] }); same(app);
    // cells are raw (not proxied): replaced whole, which is seen
    a.cues[0].values[app.show.fixtures[5].id] = { cells: { 0: { intensity: 1 } } } as any; same(app);
    app.show.fixtureTypes.push({ id: 't', name: 'T', modes: [] } as any); same(app);
  });
  it('a whole other show (open, demo): the same', async () => {
    const app = await rig();
    app.replaceShow((await fresh()).buildDemo());
    same(app);
    app.show.cueLists[0].cues[0].name = 'First'; same(app);
  });
  it('Undo and Redo: the same text as the step had', async () => {
    const app = await rig();
    const before = app.showJson();
    app.checkpoint(); app.show.cueLists.at(-1).cues[3].fade = 7; app.checkpoint();
    app.undo(); same(app); expect(app.showJson()).toBe(before);
    app.redo(); same(app);
  });
  it('nothing changed: the same text, quickly (no piece made again)', async () => {
    const app = await rig();
    const t1 = app.showJson(), t2 = app.showJson();
    expect(t2).toBe(t1);
    const { ShowText } = await fresh();
    const st = new ShowText(() => app.show);
    st.text(); st.parts();
    expect(st.parts().parts).toEqual([]);           // (nothing new for the thread)
  });
  it('pieces made while an effect runs still follow the show once that effect is gone', async () => {
    const app = await rig();
    const { ShowText, effect_root, render_effect, flush } = await fresh();
    const st = new ShowText(() => app.show);
    let stop = () => {};
    stop = effect_root(() => { render_effect(() => { st.text(); }); });
    flush();
    stop();
    app.show.fixtures[0].name = 'After';
    expect(st.text()).toBe(JSON.stringify(app.show));
  });
});

describe("the thread's copy from the pieces", () => {
  it('is the same show, and only what changed goes over', async () => {
    const app = await rig();
    const { ShowText } = await fresh();
    const st = new ShowText(() => app.show), thread = new ShowFromParts();
    const send = () => { const p = st.parts(); thread.take(p.parts); return { s: thread.build(p.layout, new Set(p.parts.map((x: [number, string]) => x[0]))), n: p.parts.length }; };
    let r = send();
    expect(r.s).toEqual(JSON.parse(JSON.stringify(app.show)));
    const [a, b] = app.show.cueLists.slice(-2);
    const listB = r.s.cueLists.at(-1), fixtures = r.s.fixtures;
    a.cues[1].fade = 3;
    r = send();
    expect(r.n).toBe(1);                               // (one cue)
    expect(r.s).toEqual(JSON.parse(JSON.stringify(app.show)));
    expect(r.s.cueLists.at(-1)).toBe(listB);           // (the list that didn't change: the same object)
    expect(r.s.fixtures).toBe(fixtures);
    // a cue moved out of the show and back in: it goes over again
    const c = b.cues.pop(); r = send(); b.cues.push(c); r = send();
    expect(r.s).toEqual(JSON.parse(JSON.stringify(app.show)));
    app.replaceShow((await fresh()).buildDemo());
    r = send();
    expect(r.s).toEqual(JSON.parse(JSON.stringify(app.show)));
  });
});

describe('what the pieces answer without the proxies (R46-4)', () => {
  it("says a cue or a part is the same as a plain copy, and a cue's text", async () => {
    const app = await rig();
    const st = app.showText;
    const plain = JSON.parse(app.showJson());
    app.showJson();
    const [a] = app.show.cueLists.slice(-2);
    expect(st.same(a.cues[1], plain.cueLists.at(-2).cues[1])).toBe(true);
    expect(st.same(app.show.fixtures, plain.fixtures)).toBe(true);
    expect(st.same(a.cues[1], plain.cueLists.at(-2).cues[2])).toBe(false);
    a.cues[1].fade = 7;
    expect(st.same(a.cues[1], plain.cueLists.at(-2).cues[1])).toBe(false);
    expect(st.cueText(a.cues[1])).toBe(JSON.stringify(a.cues[1]));
    // (a part replaced: the old object isn't taken for it any more)
    const old = app.show.fixtures;
    app.show.fixtures = JSON.parse(JSON.stringify(old));
    app.showJson();
    expect(st.same(old, plain.fixtures)).toBe(false);
    expect(st.same(app.show.fixtures, plain.fixtures)).toBe(true);
  });
  it('undo puts back only what changed, the same objects for the rest', async () => {
    const app = await rig();
    const [a, b] = app.show.cueLists.slice(-2);
    const keep = b.cues[3], keepFx = app.show.fixtures[2];
    app.checkpoint();
    a.cues[1].fade = 9;
    app.checkpoint();
    app.undo();
    expect(app.show.cueLists.at(-2)!.cues[1].fade).toBe(1);
    expect(app.show.cueLists.at(-1)!.cues[3]).toBe(keep);
    expect(app.show.fixtures[2]).toBe(keepFx);
    expect(app.showJson()).toBe(JSON.stringify(app.show));
  });
});

describe('a show as it opens (R46-9)', () => {
  it("its text is the plain show's, the same as through the proxies; the pieces made in the background", async () => {
    const app = await rig();
    expect(app.lastSnap).toBe(JSON.stringify(app.show));
    const { ShowText } = await fresh();
    const st = new ShowText(() => app.show);
    const done = st.warm(1, 0);
    for (let i = 0; i < 200 && !done(); i++) await new Promise((r) => setTimeout(r, 1));
    expect(done()).toBe(true);
    expect(st.text()).toBe(JSON.stringify(app.show));
    // a show opened: its text from the plain one, Undo has nothing, the text through the pieces agrees
    const s = JSON.parse(JSON.stringify(app.show)); s.meta.name = 'Other'; s.cueLists[0].name = 'Opened';
    app.replaceShow(s);
    expect(app.lastSnap).toBe(JSON.stringify(app.show));
    expect(app.showJson()).toBe(app.lastSnap);
    expect(app.canUndo).toBe(false);
  });
  it('the app as it starts: its first text is the show as it is', async () => {
    const { app } = await freshApp();
    expect(app.lastSnap).toBe(JSON.stringify(app.show));
    expect(app.showJson()).toBe(app.lastSnap);
  });
});
